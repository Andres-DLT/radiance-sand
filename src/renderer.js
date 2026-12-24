/**
 * Renderizador WebGL2 de Iluminación Global 2D mediante Radiance Cascades.
 *
 * Pipeline real en GPU (GLSL ES 3.00):
 *  - Sube dos texturas de la simulación (`uAlbedo`, `uRadOcc`: RGB = emisión, A = opacidad)
 *  - Ejecuta `N` cascadas (2..4) desde el campo lejano hasta la cascada 0:
 *      Cada cascada traza intervalos angulares crecientes (`[tStart, tEnd]`), acumula
 *      emisión + transmisión óptica del vidrio y fusiona bilinealmente con la cascada superior.
 *  - Compone el fotograma final con mapeo tonal ACES y soporte para 4 modos de inspección:
 *      0 = Combinado (GI), 1 = Solo Radiancia GI, 2 = Albedo crudo, 3 = Mapa de opacidad.
 *  - Incluye respaldo limpio Canvas 2D si WebGL2 no está disponible.
 */

const VERT_SRC = `#version 300 es
precision highp float;
const vec2 POS[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
out vec2 vUv;
void main() {
  vec2 p = POS[gl_VertexID];
  vUv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}
`;

// Shader de paso de Radiance Cascade (traza anillos de distancia por cascada y fusiona hacia abajo)
const CASCADE_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uRadOcc;
uniform sampler2D uAlbedo;
uniform sampler2D uUpperCascade;
uniform vec2 uSimSize;
uniform int uCascadeIdx;
uniform int uMaxCascade;
uniform float uGiGain;

const float TAU = 6.28318530718;

// Codificación HDR compacta compatible con FBO RGBA8 estándar (sin requerir float FBO)
vec3 encodeHdr(vec3 c) {
  return c / (vec3(1.0) + c);
}
vec3 decodeHdr(vec3 c) {
  vec3 clamped = min(c, vec3(0.992));
  return clamped / (vec3(1.0) - clamped);
}

void main() {
  // Espaciado y alcance radial por cascada (intervalos disjuntos contiguos de Radiance Cascades)
  float tStart = (uCascadeIdx == 0) ? 0.5 : (4.0 * pow(3.2, float(uCascadeIdx - 1)));
  float tEnd   = 4.0 * pow(3.2, float(uCascadeIdx));
  int rayCount = (uCascadeIdx == 0) ? 16 : (uCascadeIdx == 1 ? 24 : 32);
  int stepsPerRay = (uCascadeIdx == 0) ? 8 : (uCascadeIdx == 1 ? 14 : 18);

  vec2 invSim = 1.0 / uSimSize;
  vec2 originPx = vUv * uSimSize;

  // Jitter rotacional suave por píxel para eliminar banding angular
  float hash = fract(sin(dot(floor(originPx), vec2(12.9898, 78.233))) * 43758.5453);
  float angleOffset = hash * (TAU / float(rayCount));

  vec3 totalRad = vec3(0.0);
  float totalVis = 0.0;

  for (int r = 0; r < 32; r++) {
    if (r >= rayCount) break;
    float ang = (float(r) + 0.5) * (TAU / float(rayCount)) + angleOffset;
    vec2 dir = vec2(cos(ang), sin(ang));

    vec3 rayRad = vec3(0.0);
    vec3 transmittance = vec3(1.0);
    float dt = (tEnd - tStart) / float(stepsPerRay);

    for (int s = 0; s < 18; s++) {
      if (s >= stepsPerRay) break;
      float dist = tStart + (float(s) + 0.5) * dt;
      vec2 sampleUv = (originPx + dir * dist) * invSim;
      if (sampleUv.x < 0.0 || sampleUv.x > 1.0 || sampleUv.y < 0.0 || sampleUv.y > 1.0) {
        break;
      }

      vec4 ro = texture(uRadOcc, sampleUv);
      vec3 emit = ro.rgb * (2.6 * uGiGain);
      float occ = ro.a;

      // Acumular emisión atenuada por distancia y transmisión acumulada
      float atten = 1.0 / (1.0 + dist * 0.022);
      rayRad += transmittance * emit * atten * (0.28 + 0.72 * min(1.0, dt * 0.35));

      // Oclusión óptica: piedra/madera bloquean; vidrio filtra color suavemente
      if (occ > 0.72) {
        transmittance *= max(0.0, 1.0 - occ * 1.12);
        if (max(transmittance.r, max(transmittance.g, transmittance.b)) < 0.02) break;
      } else if (occ > 0.05) {
        vec3 tint = mix(vec3(1.0), texture(uAlbedo, sampleUv).rgb + vec3(0.25), 0.55);
        transmittance *= mix(vec3(1.0), tint * (1.0 - occ * 0.32), 0.35);
      }
    }

    // Fusión de Radiance Cascade con la cascada superior (campo lejano)
    if (uCascadeIdx < uMaxCascade) {
      vec2 upperUv = clamp((originPx + dir * (tEnd * 0.35)) * invSim, vec2(0.002), vec2(0.998));
      vec4 upper = texture(uUpperCascade, upperUv);
      vec3 farRad = decodeHdr(upper.rgb);
      rayRad += transmittance * farRad * 0.88;
    }

    totalRad += rayRad;
    totalVis += (transmittance.r + transmittance.g + transmittance.b) / 3.0;
  }

  vec3 avgRad = totalRad / float(rayCount);
  float avgVis = totalVis / float(rayCount);
  fragColor = vec4(encodeHdr(avgRad), avgVis);
}
`;

const COMPOSITE_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uAlbedo;
uniform sampler2D uRadOcc;
uniform sampler2D uCascade0;
uniform float uAmbient;
uniform float uGiGain;
uniform int uViewMode;
uniform vec3 uBgColor;
uniform float uSplitX;

vec3 decodeHdr(vec3 c) {
  vec3 clamped = min(c, vec3(0.992));
  return clamped / (vec3(1.0) - clamped);
}

vec3 acesToneMap(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

void main() {
  // Invertir Y porque la simulación usa y=0 arriba y WebGL usa y=0 abajo
  vec2 uv = vec2(vUv.x, 1.0 - vUv.y);
  vec4 alb = texture(uAlbedo, uv);
  vec4 ro = texture(uRadOcc, uv);
  vec4 giSample = texture(uCascade0, uv);
  vec3 radiance = decodeHdr(giSample.rgb) * (1.25 * uGiGain);
  float visibility = giSample.a;

  // Cortina interactiva Antes (Albedo sin GI) vs. Después (Radiance Cascades GI)
  if (uSplitX >= 0.0) {
    if (abs(uv.x - uSplitX) < 0.0028) {
      fragColor = vec4(0.95, 0.93, 0.88, 1.0);
      return;
    }
    if (uv.x < uSplitX) {
      vec3 rawSplit = mix(uBgColor, alb.rgb, alb.a);
      fragColor = vec4(rawSplit, 1.0);
      return;
    }
  } else {
    if (uViewMode == 2) {
      // Albedo crudo sin GI
      vec3 raw = mix(uBgColor, alb.rgb, alb.a);
      fragColor = vec4(raw, 1.0);
      return;
    }

    if (uViewMode == 3) {
      // Mapa de opacidad óptica y visibilidad
      vec3 occVis = vec3(ro.a, visibility * 0.65, max(ro.r, max(ro.g, ro.b)));
      fragColor = vec4(occVis, 1.0);
      return;
    }

    if (uViewMode == 1) {
      // Solo campo de Radiancia GI
      vec3 onlyGi = acesToneMap(radiance * 1.45 + ro.rgb * 1.2);
      fragColor = vec4(onlyGi, 1.0);
      return;
    }
  }

  // Modo 0: Combinado (Albedo * (Ambiente*Visibilidad + GI) + Emisión directa + Halo atmosférico)
  vec3 ambientTerm = vec3(uAmbient) * (0.28 + 0.72 * visibility);
  vec3 litMaterial = alb.rgb * (ambientTerm + radiance * 1.35) + ro.rgb * 1.55;
  vec3 airGlow = uBgColor * (0.42 + 0.58 * uAmbient) + radiance * 0.72;
  vec3 finalHdr = mix(airGlow, litMaterial, alb.a);
  vec3 toneMapped = acesToneMap(finalHdr);
  fragColor = vec4(pow(toneMapped, vec3(1.0 / 1.08)), 1.0);
}
`;

function compileShader(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error(`Shader error: ${log}`);
  }
  return sh;
}

function linkProgram(gl, vsSrc, fsSrc) {
  const prog = gl.createProgram();
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    throw new Error(`Program link error: ${gl.getProgramInfoLog(prog)}`);
  }
  return prog;
}

export class RadianceRenderer {
  constructor(canvas, simWidth, simHeight) {
    this.canvas = canvas;
    this.simW = simWidth;
    this.simH = simHeight;
    this.isWebGL2 = false;
    this.modeLabel = 'Canvas 2D';
    this.modeKey = 'rendererFallback';
    this.viewMode = 0;
    this.ambient = 0.24;
    this.giGain = 1.25;
    this.cascadeCount = 3;
    this.dark = true;
    this.splitEnabled = false;
    this.splitX = 0.5;

    this._initWebGL2();
  }

  _initWebGL2() {
    try {
      const gl = this.canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: true });
      if (!gl) return;

      this.gl = gl;
      this.cascadeProg = linkProgram(gl, VERT_SRC, CASCADE_FRAG);
      this.compProg = linkProgram(gl, VERT_SRC, COMPOSITE_FRAG);
      this.vao = gl.createVertexArray();

      this.albedoTex = this._makeTex(this.simW, this.simH, gl.NEAREST);
      this.radOccTex = this._makeTex(this.simW, this.simH, gl.LINEAR);

      // 4 cascadas con resoluciones decrecientes (1x, 1/2x, 1/4x, 1/8x)
      this.cascades = [];
      for (let c = 0; c < 4; c++) {
        const w = Math.max(16, this.simW >> c);
        const h = Math.max(16, this.simH >> c);
        const tex = this._makeTex(w, h, gl.LINEAR);
        const fbo = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
        this.cascades.push({ w, h, tex, fbo });
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);

      this.uCasc = {
        radOcc: gl.getUniformLocation(this.cascadeProg, 'uRadOcc'),
        albedo: gl.getUniformLocation(this.cascadeProg, 'uAlbedo'),
        upper: gl.getUniformLocation(this.cascadeProg, 'uUpperCascade'),
        simSize: gl.getUniformLocation(this.cascadeProg, 'uSimSize'),
        idx: gl.getUniformLocation(this.cascadeProg, 'uCascadeIdx'),
        maxC: gl.getUniformLocation(this.cascadeProg, 'uMaxCascade'),
        giGain: gl.getUniformLocation(this.cascadeProg, 'uGiGain'),
      };

      this.uComp = {
        albedo: gl.getUniformLocation(this.compProg, 'uAlbedo'),
        radOcc: gl.getUniformLocation(this.compProg, 'uRadOcc'),
        c0: gl.getUniformLocation(this.compProg, 'uCascade0'),
        ambient: gl.getUniformLocation(this.compProg, 'uAmbient'),
        giGain: gl.getUniformLocation(this.compProg, 'uGiGain'),
        viewMode: gl.getUniformLocation(this.compProg, 'uViewMode'),
        bgColor: gl.getUniformLocation(this.compProg, 'uBgColor'),
        splitX: gl.getUniformLocation(this.compProg, 'uSplitX'),
      };

      this.isWebGL2 = true;
      this.modeLabel = 'WebGL2 · Radiance Cascades';
      this.modeKey = 'rendererWebgl';
    } catch {
      this.isWebGL2 = false;
      this.modeLabel = 'Canvas 2D (Fallback)';
      this.modeKey = 'rendererFallback';
    }
  }

  _makeTex(w, h, filter) {
    const gl = this.gl;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    return tex;
  }

  render(sim) {
    sim.packTextures();
    if (!this.isWebGL2) {
      this._renderFallback2D(sim);
      return;
    }

    const gl = this.gl;
    gl.bindVertexArray(this.vao);

    // 1. Subir texturas de la simulación
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.albedoTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.simW, this.simH, gl.RGBA, gl.UNSIGNED_BYTE, sim.albedoRGBA);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.radOccTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.simW, this.simH, gl.RGBA, gl.UNSIGNED_BYTE, sim.radianceRGBA);

    // 2. Ejecutar cascadas de mayor a menor (N-1 -> 0)
    const maxC = Math.max(1, Math.min(3, this.cascadeCount - 1));
    gl.useProgram(this.cascadeProg);
    gl.uniform1i(this.uCasc.albedo, 0);
    gl.uniform1i(this.uCasc.radOcc, 1);
    gl.uniform1i(this.uCasc.upper, 2);
    gl.uniform2f(this.uCasc.simSize, this.simW, this.simH);
    gl.uniform1i(this.uCasc.maxC, maxC);
    gl.uniform1f(this.uCasc.giGain, this.giGain);

    for (let c = maxC; c >= 0; c--) {
      const target = this.cascades[c];
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
      gl.viewport(0, 0, target.w, target.h);
      gl.uniform1i(this.uCasc.idx, c);

      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, c < maxC ? this.cascades[c + 1].tex : this.radOccTex);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // 3. Composición final en pantalla
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.useProgram(this.compProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.albedoTex);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.radOccTex);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.cascades[0].tex);

    gl.uniform1i(this.uComp.albedo, 0);
    gl.uniform1i(this.uComp.radOcc, 1);
    gl.uniform1i(this.uComp.c0, 2);
    gl.uniform1f(this.uComp.ambient, this.ambient);
    gl.uniform1f(this.uComp.giGain, this.giGain);
    gl.uniform1i(this.uComp.viewMode, this.viewMode);
    gl.uniform1f(this.uComp.splitX, this.splitEnabled ? Math.max(0.02, Math.min(0.98, this.splitX)) : -1.0);
    if (this.dark) gl.uniform3f(this.uComp.bgColor, 0.08, 0.075, 0.07);
    else gl.uniform3f(this.uComp.bgColor, 0.14, 0.135, 0.125);

    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  _renderFallback2D(sim) {
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    if (!this._tmpCanvas) {
      this._tmpCanvas = document.createElement('canvas');
      this._tmpCanvas.width = this.simW;
      this._tmpCanvas.height = this.simH;
      this._tmpCtx = this._tmpCanvas.getContext('2d');
      this._imgData = this._tmpCtx.createImageData(this.simW, this.simH);
    }
    const dst = this._imgData.data;
    for (let i = 0; i < sim.size * 4; i += 4) {
      const a = sim.albedoRGBA[i + 3];
      dst[i] = a ? sim.albedoRGBA[i] : 20;
      dst[i + 1] = a ? sim.albedoRGBA[i + 1] : 19;
      dst[i + 2] = a ? sim.albedoRGBA[i + 2] : 17;
      dst[i + 3] = 255;
    }
    this._tmpCtx.putImageData(this._imgData, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this._tmpCanvas, 0, 0, this.canvas.width, this.canvas.height);

    if (this.splitEnabled) {
      const sx = Math.round(Math.max(0.02, Math.min(0.98, this.splitX)) * this.canvas.width);
      ctx.fillStyle = 'rgba(242, 237, 224, 0.95)';
      ctx.fillRect(sx - 1, 0, 3, this.canvas.height);
    }
  }
}
