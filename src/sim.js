/**
 * Motor determinista de física y química de píxeles (autómatas celulares)
 * para Radiance Sand.
 *
 * 13 materiales con reacciones reales (incluido pincel de luz de color) + búferes RGBA
 * listos para GPU (Albedo + Emisión/Opacidad óptica para el shader WebGL2 de Radiance Cascades).
 */

export const EL = {
  EMPTY: 0,
  SAND: 1,
  WATER: 2,
  FIRE: 3,
  SMOKE: 4,
  ACID: 5,
  ELECTRIC: 6,
  GUNPOWDER: 7,
  GLASS: 8,
  WOOD: 9,
  STONE: 10,
  LAVA: 11,
  PHOSPHOR: 12,
  LIGHT: 13,
};

export const ELEMENT_META = [
  { id: EL.EMPTY, key: 'empty', es: 'Vacío', en: 'Eraser', swatch: '#2b2824', rgb: [18, 17, 15], emit: [0, 0, 0], opacity: 0, hintEs: 'Borra celdas', hintEn: 'Erase cells' },
  { id: EL.SAND, key: 'sand', es: 'Arena', en: 'Sand', swatch: '#d6a456', rgb: [216, 166, 86], emit: [0, 0, 0], opacity: 240, hintEs: 'Grano pesado que se apila', hintEn: 'Heavy granular sand' },
  { id: EL.WATER, key: 'water', es: 'Agua', en: 'Water', swatch: '#3d82c4', rgb: [64, 134, 198], emit: [0, 0, 0], opacity: 45, hintEs: 'Apaga fuego, enfría lava, conduce rayos', hintEn: 'Extinguishes fire, cools lava, conducts sparks' },
  { id: EL.FIRE, key: 'fire', es: 'Fuego', en: 'Fire', swatch: '#ef7b2c', rgb: [255, 162, 58], emit: [255, 145, 38], opacity: 30, hintEs: 'Emite luz cálida, enciende madera y pólvora', hintEn: 'Warm light emitter, ignites wood & powder' },
  { id: EL.SMOKE, key: 'smoke', es: 'Humo', en: 'Smoke', swatch: '#6d6963', rgb: [108, 104, 98], emit: [0, 0, 0], opacity: 115, hintEs: 'Sube suavemente y difunde sombra', hintEn: 'Rises gently and casts soft shadow' },
  { id: EL.ACID, key: 'acid', es: 'Ácido', en: 'Acid', swatch: '#3cc77a', rgb: [62, 206, 126], emit: [48, 225, 118], opacity: 50, hintEs: 'Corroe piedra/madera/arena (no vidrio)', hintEn: 'Corrodes stone/wood/sand (stopped by glass)' },
  { id: EL.ELECTRIC, key: 'electric', es: 'Electricidad', en: 'Electricity', swatch: '#5cb8ff', rgb: [130, 212, 255], emit: [95, 195, 255], opacity: 10, hintEs: 'Salta por agua/fósforo y detona pólvora', hintEn: 'Arcs across water/phosphor & ignites powder' },
  { id: EL.GUNPOWDER, key: 'gunpowder', es: 'Pólvora', en: 'Gunpowder', swatch: '#4a4540', rgb: [78, 72, 66], emit: [0, 0, 0], opacity: 245, hintEs: 'Explosiva al contacto con fuego o rayos', hintEn: 'Explosive on fire or electric spark' },
  { id: EL.GLASS, key: 'glass', es: 'Vidrio', en: 'Glass', swatch: '#92c9d4', rgb: [148, 206, 218], emit: [0, 0, 0], opacity: 28, hintEs: 'Resiste ácido y transmite luz filtrada', hintEn: 'Acid-proof & transmits tinted light' },
  { id: EL.WOOD, key: 'wood', es: 'Madera', en: 'Wood', swatch: '#8b5a34', rgb: [142, 92, 54], emit: [0, 0, 0], opacity: 252, hintEs: 'Sólido combustible que proyecta sombras', hintEn: 'Combustible solid casting crisp shadows' },
  { id: EL.STONE, key: 'stone', es: 'Piedra', en: 'Stone', swatch: '#7e7971', rgb: [128, 123, 114], emit: [0, 0, 0], opacity: 255, hintEs: 'Bloque opaco ideal para sombras nítidas', hintEn: 'Opaque occluder for crisp penumbras' },
  { id: EL.LAVA, key: 'lava', es: 'Lava', en: 'Lava', swatch: '#d9481e', rgb: [242, 86, 36], emit: [255, 88, 26], opacity: 220, hintEs: 'Magma brillante; con agua forma piedra', hintEn: 'Glowing magma; turns to stone with water' },
  { id: EL.PHOSPHOR, key: 'phosphor', es: 'Fósforo', en: 'Phosphor', swatch: '#f5e2a8', rgb: [250, 232, 178], emit: [245, 224, 162], opacity: 190, hintEs: 'Lámpara sólida estable para óptica 2D', hintEn: 'Steady solid emitter for 2D optics' },
  { id: EL.LIGHT, key: 'light', es: 'Luz de color', en: 'Colored light', swatch: '#d84cff', rgb: [255, 255, 255], emit: [255, 255, 255], opacity: 40, hintEs: 'Pincel de luz emisiva: elige un color o tono para teñir la iluminación global', hintEn: 'Emissive light brush: pick a color swatch or hue to tint global illumination' },
];

/** Tono 0..255 → RGB saturado y brillante (pincel de luz de color). */
export function hueToRgb(h255) {
  const norm = (((Number(h255) || 0) % 256) + 256) % 256;
  const h = (norm / 256) * 6;
  const f = h - Math.floor(h);
  const q = Math.round(255 * (1 - 0.85 * f));
  const t = Math.round(255 * (0.15 + 0.85 * f));
  const lo = 38;
  const k = Math.floor(h) % 6;
  const rgb = [[255, t, lo], [q, 255, lo], [lo, 255, t], [lo, q, 255], [t, lo, 255], [255, lo, q]][k];
  return rgb;
}

export function hueToCss(h255) {
  const [r, g, b] = hueToRgb(h255);
  return `rgb(${r}, ${g}, ${b})`;
}

export const LIGHT_SWATCHES = [
  { hue: 0, key: 'swatchRed' },
  { hue: 26, key: 'swatchAmber' },
  { hue: 86, key: 'swatchEmerald' },
  { hue: 128, key: 'swatchCyan' },
  { hue: 158, key: 'swatchCobalt' },
  { hue: 186, key: 'swatchViolet' },
  { hue: 212, key: 'swatchMagenta' },
  { hue: 238, key: 'swatchRose' },
];

export const SAMPLE_SCENES = ['cueva', 'vitral', 'lava'];
export const BASE_SCENES = ['catedral', 'reactor', 'alquimia', 'hoguera'];

export class SandSimulation {
  constructor(width = 256, height = 160, seed = 2026) {
    this.width = width;
    this.height = height;
    this.size = width * height;
    this.cells = new Uint8Array(this.size);
    this.life = new Uint8Array(this.size);
    this.variant = new Uint8Array(this.size);
    this.updated = new Uint8Array(this.size);
    this.tint = new Uint8Array(this.size);
    this.lightHue = 200;
    this.currentScene = 'catedral';
    this.seed = seed;

    // Búferes RGBA empaquetados para subida directa a texturas WebGL2
    this.albedoRGBA = new Uint8Array(this.size * 4);
    this.radianceRGBA = new Uint8Array(this.size * 4);

    this.tickCount = 0;
    this.activeCount = 0;
    this._rng = (seed >>> 0) || 1;
  }

  _rand() {
    let x = this._rng;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this._rng = x >>> 0;
    return this._rng / 4294967296;
  }

  _randInt(n) {
    return Math.floor(this._rand() * n);
  }

  idx(x, y) {
    return y * this.width + x;
  }

  inBounds(x, y) {
    return x >= 0 && x < this.width && y >= 0 && y < this.height;
  }

  clear() {
    this.cells.fill(EL.EMPTY);
    this.life.fill(0);
    this.variant.fill(0);
    this.tint.fill(0);
    this.tickCount = 0;
    this.activeCount = 0;
  }

  setCell(x, y, type) {
    if (!this.inBounds(x, y)) return;
    const i = this.idx(x, y);
    this.cells[i] = type;
    this.variant[i] = this._randInt(255);
    this.tint[i] = type === EL.LIGHT ? this.lightHue : 0;
    if (type === EL.FIRE) this.life[i] = 18 + this._randInt(26);
    else if (type === EL.SMOKE) this.life[i] = 45 + this._randInt(50);
    else if (type === EL.ELECTRIC) this.life[i] = 10 + this._randInt(14);
    else if (type === EL.ACID) this.life[i] = 4;
    else this.life[i] = 0;
  }

  paintCircle(cx, cy, radius, type) {
    const r2 = radius * radius;
    const x0 = Math.max(0, Math.floor(cx - radius));
    const x1 = Math.min(this.width - 1, Math.ceil(cx + radius));
    const y0 = Math.max(0, Math.floor(cy - radius));
    const y1 = Math.min(this.height - 1, Math.ceil(cy + radius));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx;
        const dy = y - cy;
        if (dx * dx + dy * dy > r2) continue;
        // Dispersión orgánica en polvos y fuego
        if ((type === EL.SAND || type === EL.GUNPOWDER || type === EL.FIRE || type === EL.ELECTRIC) && radius > 2) {
          if (this._rand() > 0.65) continue;
        }
        const idx = this.idx(x, y);
        const cur = this.cells[idx];
        if (type === EL.EMPTY || cur === EL.EMPTY || type === EL.FIRE || type === EL.ELECTRIC || (type === EL.LIGHT && cur === EL.LIGHT)) {
          this.setCell(x, y, type);
        }
      }
    }
  }

  fillRect(x0, y0, x1, y1, type) {
    for (let y = Math.max(0, y0); y <= Math.min(this.height - 1, y1); y++) {
      for (let x = Math.max(0, x0); x <= Math.min(this.width - 1, x1); x++) {
        this.setCell(x, y, type);
      }
    }
  }

  _swap(i, j) {
    const tc = this.cells[i];
    const tl = this.life[i];
    const tv = this.variant[i];
    const tt = this.tint[i];
    this.cells[i] = this.cells[j];
    this.life[i] = this.life[j];
    this.variant[i] = this.variant[j];
    this.tint[i] = this.tint[j];
    this.cells[j] = tc;
    this.life[j] = tl;
    this.variant[j] = tv;
    this.tint[j] = tt;
    this.updated[i] = 1;
    this.updated[j] = 1;
  }

  _explode(cx, cy, radius) {
    const r2 = radius * radius;
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (dx * dx + dy * dy > r2) continue;
        const nx = cx + dx;
        const ny = cy + dy;
        if (!this.inBounds(nx, ny)) continue;
        const ni = this.idx(nx, ny);
        const cur = this.cells[ni];
        if (cur === EL.STONE || cur === EL.GLASS) continue;
        if (cur === EL.GUNPOWDER) {
          this.setCell(nx, ny, EL.FIRE);
          this.life[ni] = 35;
        } else if (this._rand() < 0.72) {
          this.setCell(nx, ny, this._rand() < 0.7 ? EL.FIRE : EL.SMOKE);
        }
        this.updated[ni] = 1;
      }
    }
  }

  /** Avanza la simulación un paso discreto con todas las reglas físicas y químicas. */
  step() {
    this.tickCount += 1;
    this.updated.fill(0);
    const W = this.width;
    const H = this.height;
    const flip = (this.tickCount & 1) === 1;

    // Barrido de abajo hacia arriba para gravedad y líquidos
    for (let y = H - 1; y >= 0; y--) {
      for (let xi = 0; xi < W; xi++) {
        const x = flip ? W - 1 - xi : xi;
        const i = y * W + x;
        if (this.updated[i]) continue;
        const type = this.cells[i];
        if (type === EL.EMPTY || type === EL.STONE || type === EL.GLASS || type === EL.WOOD || type === EL.PHOSPHOR || type === EL.LIGHT) {
          continue;
        }

        if (type === EL.SAND || type === EL.GUNPOWDER) {
          this._stepPowder(x, y, i, type);
        } else if (type === EL.WATER) {
          this._stepWater(x, y, i);
        } else if (type === EL.LAVA) {
          this._stepLava(x, y, i);
        } else if (type === EL.ACID) {
          this._stepAcid(x, y, i);
        } else if (type === EL.FIRE) {
          this._stepFire(x, y, i);
        } else if (type === EL.SMOKE) {
          this._stepSmoke(x, y, i);
        } else if (type === EL.ELECTRIC) {
          this._stepElectric(x, y, i);
        }
      }
    }
  }

  _stepPowder(x, y, i, type) {
    if (type === EL.GUNPOWDER) {
      for (const [dx, dy] of [[0, -1], [0, 1], [1, 0], [-1, 0]]) {
        const nx = x + dx;
        const ny = y + dy;
        if (!this.inBounds(nx, ny)) continue;
        const nt = this.cells[this.idx(nx, ny)];
        if (nt === EL.FIRE || nt === EL.LAVA || nt === EL.ELECTRIC) {
          this._explode(x, y, 7);
          return;
        }
      }
    }
    if (y + 1 >= this.height) return;
    const below = this.idx(x, y + 1);
    const bType = this.cells[below];
    if (bType === EL.EMPTY || bType === EL.WATER || bType === EL.SMOKE || bType === EL.FIRE) {
      this._swap(i, below);
      return;
    }
    const dir = this._rand() < 0.5 ? -1 : 1;
    for (const d of [dir, -dir]) {
      const nx = x + d;
      if (nx < 0 || nx >= this.width) continue;
      const diag = this.idx(nx, y + 1);
      const dt = this.cells[diag];
      if (dt === EL.EMPTY || dt === EL.WATER || dt === EL.SMOKE) {
        this._swap(i, diag);
        return;
      }
    }
  }

  _stepWater(x, y, i) {
    if (y + 1 < this.height) {
      const below = this.idx(x, y + 1);
      if (this.cells[below] === EL.EMPTY || this.cells[below] === EL.SMOKE) {
        this._swap(i, below);
        return;
      }
      const dir = this._rand() < 0.5 ? -1 : 1;
      for (const d of [dir, -dir]) {
        const nx = x + d;
        if (nx >= 0 && nx < this.width) {
          const diag = this.idx(nx, y + 1);
          if (this.cells[diag] === EL.EMPTY) {
            this._swap(i, diag);
            return;
          }
        }
      }
    }
    const dir = this._rand() < 0.5 ? -1 : 1;
    for (let dist = 1; dist <= 3; dist++) {
      const nx = x + dir * dist;
      if (nx < 0 || nx >= this.width) break;
      const side = this.idx(nx, y);
      if (this.cells[side] === EL.EMPTY) {
        this._swap(i, side);
        return;
      }
      if (this.cells[side] !== EL.WATER) break;
    }
  }

  _stepLava(x, y, i) {
    // Reacciones con vecinos: agua -> piedra + humo, madera/pólvora -> fuego
    const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]];
    for (const [dx, dy] of dirs) {
      const nx = x + dx;
      const ny = y + dy;
      if (!this.inBounds(nx, ny)) continue;
      const ni = this.idx(nx, ny);
      const nt = this.cells[ni];
      if (nt === EL.WATER) {
        this.setCell(x, y, EL.STONE);
        this.setCell(nx, ny, EL.SMOKE);
        this.updated[i] = 1;
        this.updated[ni] = 1;
        return;
      }
      if (nt === EL.GUNPOWDER) {
        this._explode(nx, ny, 6);
        return;
      }
      if (nt === EL.WOOD && this._rand() < 0.08) {
        this.setCell(nx, ny, EL.FIRE);
      }
    }
    // Flujo viscoso (más lento que agua)
    if (this._rand() > 0.45) return;
    this._stepWater(x, y, i);
  }

  _stepAcid(x, y, i) {
    const dirs = [[0, 1], [1, 0], [-1, 0], [0, -1]];
    for (const [dx, dy] of dirs) {
      const nx = x + dx;
      const ny = y + dy;
      if (!this.inBounds(nx, ny)) continue;
      const ni = this.idx(nx, ny);
      const nt = this.cells[ni];
      // El vidrio resiste al ácido; piedra, arena, madera y pólvora se corroen
      if (nt === EL.STONE || nt === EL.SAND || nt === EL.WOOD || nt === EL.GUNPOWDER) {
        if (this._rand() < 0.14) {
          this.setCell(nx, ny, this._rand() < 0.3 ? EL.SMOKE : EL.EMPTY);
          if (this.life[i] > 1) {
            this.life[i] -= 1;
          } else {
            this.setCell(x, y, EL.SMOKE);
          }
          this.updated[i] = 1;
          this.updated[ni] = 1;
          return;
        }
      }
    }
    this._stepWater(x, y, i);
  }

  _stepFire(x, y, i) {
    if (this.life[i] <= 1) {
      this.setCell(x, y, this._rand() < 0.35 ? EL.SMOKE : EL.EMPTY);
      this.updated[i] = 1;
      return;
    }
    this.life[i] -= 1;

    const dirs = [[0, -1], [1, 0], [-1, 0], [0, 1]];
    for (const [dx, dy] of dirs) {
      const nx = x + dx;
      const ny = y + dy;
      if (!this.inBounds(nx, ny)) continue;
      const ni = this.idx(nx, ny);
      const nt = this.cells[ni];
      if (nt === EL.WATER) {
        this.setCell(x, y, EL.SMOKE);
        this.updated[i] = 1;
        return;
      }
      if (nt === EL.GUNPOWDER) {
        this._explode(nx, ny, 7);
        return;
      }
      if (nt === EL.WOOD && this._rand() < 0.045) {
        this.setCell(nx, ny, EL.FIRE);
        this.life[ni] = 28 + this._randInt(20);
      }
    }

    if (y > 0) {
      const nx = x + (this._randInt(3) - 1);
      const ny = y - 1;
      if (this.inBounds(nx, ny) && this.cells[this.idx(nx, ny)] === EL.EMPTY) {
        this._swap(i, this.idx(nx, ny));
      }
    }
  }

  _stepSmoke(x, y, i) {
    if (this.life[i] <= 1 || y === 0) {
      this.setCell(x, y, EL.EMPTY);
      return;
    }
    this.life[i] -= 1;
    if (this._rand() < 0.65) {
      const nx = x + (this._randInt(3) - 1);
      const ny = y - 1;
      if (this.inBounds(nx, ny) && this.cells[this.idx(nx, ny)] === EL.EMPTY) {
        this._swap(i, this.idx(nx, ny));
      }
    }
  }

  _stepElectric(x, y, i) {
    if (this.life[i] <= 1) {
      this.setCell(x, y, EL.EMPTY);
      return;
    }
    this.life[i] -= 1;

    // Saltos rápidos de arco eléctrico hacia agua/pólvora/aire
    for (let tries = 0; tries < 3; tries++) {
      const dx = this._randInt(3) - 1;
      const dy = this._randInt(3) - 1;
      if (dx === 0 && dy === 0) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (!this.inBounds(nx, ny)) continue;
      const ni = this.idx(nx, ny);
      const nt = this.cells[ni];
      if (nt === EL.GUNPOWDER) {
        this._explode(nx, ny, 7);
        return;
      }
      if (nt === EL.WATER && this._rand() < 0.55) {
        // Propaga destello por el agua sin destruirla
        const jx = nx + (this._randInt(3) - 1);
        const jy = ny + (this._randInt(3) - 1);
        if (this.inBounds(jx, jy) && this.cells[this.idx(jx, jy)] === EL.EMPTY) {
          this.setCell(jx, jy, EL.ELECTRIC);
          this.life[this.idx(jx, jy)] = 6;
        }
      }
      if (nt === EL.EMPTY) {
        this._swap(i, ni);
        return;
      }
    }
  }

  /** Empaqueta Albedo y Emisión+Opacidad en buffers RGBA para el shader WebGL2. */
  packTextures() {
    const cells = this.cells;
    const variant = this.variant;
    const life = this.life;
    const tint = this.tint;
    const alb = this.albedoRGBA;
    const rad = this.radianceRGBA;
    let count = 0;

    for (let i = 0; i < this.size; i++) {
      const t = cells[i];
      const meta = ELEMENT_META[t] || ELEMENT_META[0];
      const off = i * 4;
      if (t === EL.EMPTY) {
        alb[off] = 0;
        alb[off + 1] = 0;
        alb[off + 2] = 0;
        alb[off + 3] = 0;
        rad[off] = 0;
        rad[off + 1] = 0;
        rad[off + 2] = 0;
        rad[off + 3] = 0;
        continue;
      }
      count++;
      const jitter = ((variant[i] & 31) - 16) * 0.9;
      alb[off] = Math.max(0, Math.min(255, Math.round(meta.rgb[0] + jitter)));
      alb[off + 1] = Math.max(0, Math.min(255, Math.round(meta.rgb[1] + jitter * 0.8)));
      alb[off + 2] = Math.max(0, Math.min(255, Math.round(meta.rgb[2] + jitter * 0.6)));
      alb[off + 3] = 255;

      let eScale = 1.0;
      if (t === EL.FIRE) eScale = 0.45 + Math.min(1, life[i] / 30) * 0.55;
      if (t === EL.LIGHT) {
        const c = hueToRgb(tint[i]);
        alb[off] = c[0]; alb[off + 1] = c[1]; alb[off + 2] = c[2];
        rad[off] = c[0]; rad[off + 1] = c[1]; rad[off + 2] = c[2];
        rad[off + 3] = meta.opacity;
        continue;
      }
      rad[off] = Math.min(255, Math.round(meta.emit[0] * eScale));
      rad[off + 1] = Math.min(255, Math.round(meta.emit[1] * eScale));
      rad[off + 2] = Math.min(255, Math.round(meta.emit[2] * eScale));
      rad[off + 3] = meta.opacity;
    }
    this.activeCount = count;
  }

  /** Carga uno de los 4 dioramas ópticos/químicos diseñados a mano. */
  reseed(seed) {
    this.seed = seed >>> 0;
    this._rng = (this.seed) || 1;
  }

  /** Pinta un bloque de luz de color con un tono concreto (0..255). */
  fillLight(x0, y0, x1, y1, hue) {
    const prev = this.lightHue;
    this.lightHue = hue;
    this.fillRect(x0, y0, x1, y1, EL.LIGHT);
    this.lightHue = prev;
  }

  loadDiorama(presetId) {
    this.clear();
    this.currentScene = presetId;
    const W = this.width;
    const H = this.height;

    if (presetId === 'catedral') {
      // Suelo y arcos de piedra que proyectan sombras suaves dramáticas
      this.fillRect(0, H - 8, W - 1, H - 1, EL.STONE);
      this.fillRect(28, 34, 34, H - 9, EL.STONE);
      this.fillRect(W - 35, 34, W - 29, H - 9, EL.STONE);
      // Techo con rendijas ópticas (efecto catedral)
      this.fillRect(28, 30, 88, 35, EL.STONE);
      this.fillRect(104, 30, 152, 35, EL.STONE);
      this.fillRect(168, 30, W - 29, 35, EL.STONE);
      // Lámparas de fósforo sobre las rendijas y lente central de vidrio
      this.fillRect(92, 16, 100, 22, EL.PHOSPHOR);
      this.fillRect(156, 16, 164, 22, EL.PHOSPHOR);
      this.fillRect(108, 66, 148, 72, EL.GLASS);
      // Pilar interior y brasero de lava a la izquierda + estanque de agua y arena cayendo
      this.fillRect(72, 92, 78, 128, EL.STONE);
      this.fillRect(42, H - 16, 64, H - 9, EL.LAVA);
      this.fillRect(164, H - 22, 214, H - 9, EL.WATER);
      this.fillRect(114, 42, 142, 62, EL.SAND);
      // Cámara de ácido contenido en vidrio a la derecha
      this.fillRect(184, 72, 212, 96, EL.GLASS);
      this.fillRect(187, 75, 209, 93, EL.EMPTY);
      this.fillRect(188, 82, 208, 92, EL.ACID);
    } else if (presetId === 'reactor') {
      this.fillRect(0, H - 8, W - 1, H - 1, EL.STONE);
      this.fillRect(50, 48, 205, 53, EL.GLASS);
      this.fillRect(50, 54, 54, 118, EL.GLASS);
      this.fillRect(201, 54, 205, 118, EL.GLASS);
      this.fillRect(88, 82, 168, 92, EL.GUNPOWDER);
      this.fillRect(64, 106, 190, 118, EL.WATER);
      this.fillRect(118, 26, 138, 34, EL.PHOSPHOR);
      this.paintCircle(128, 76, 5, EL.ELECTRIC);
      this.fillRect(20, 90, 40, H - 9, EL.WOOD);
      this.fillRect(216, 90, 236, H - 9, EL.SAND);
    } else if (presetId === 'alquimia') {
      this.fillRect(0, H - 8, W - 1, H - 1, EL.STONE);
      // Vasija de vidrio con ácido goteando sobre puente de madera/piedra sobre lava
      this.fillRect(96, 22, 160, 56, EL.GLASS);
      this.fillRect(100, 22, 156, 52, EL.EMPTY);
      this.fillRect(126, 53, 130, 56, EL.EMPTY);
      this.fillRect(102, 34, 154, 51, EL.ACID);
      this.fillRect(70, 92, 186, 99, EL.WOOD);
      this.fillRect(86, 100, 170, 106, EL.STONE);
      this.fillRect(44, H - 20, 212, H - 9, EL.LAVA);
      this.fillRect(24, 52, 44, 62, EL.PHOSPHOR);
      this.fillRect(212, 52, 232, 62, EL.PHOSPHOR);
    } else if (presetId === 'cueva') {
      // Cueva de cristales: bóveda esculpida, estalactitas, cristales de luz de color, prisma de vidrio, lago y fisura de lava
      this.fillRect(0, 0, W - 1, 12, EL.STONE);
      this.fillRect(0, H - 12, W - 1, H - 1, EL.STONE);
      this.fillRect(0, 0, 14, H - 1, EL.STONE);
      this.fillRect(W - 15, 0, W - 1, H - 1, EL.STONE);
      // Estalactitas escalonadas en el techo
      this.fillRect(36, 13, 56, 26, EL.STONE);
      this.fillRect(42, 27, 50, 36, EL.STONE);
      this.fillRect(96, 13, 114, 22, EL.STONE);
      this.fillRect(101, 23, 109, 30, EL.STONE);
      this.fillRect(154, 13, 178, 25, EL.STONE);
      this.fillRect(160, 26, 172, 34, EL.STONE);
      this.fillRect(200, 13, 220, 32, EL.STONE);
      this.fillRect(206, 33, 214, 42, EL.STONE);
      // Repisas y estalagmitas en el suelo
      this.fillRect(58, H - 30, 116, H - 13, EL.STONE);
      this.fillRect(72, H - 42, 92, H - 31, EL.STONE);
      this.fillRect(172, H - 38, 226, H - 13, EL.STONE);
      this.fillRect(188, H - 50, 210, H - 39, EL.STONE);
      // Prisma de vidrio central que filtra las luces cruzadas
      this.fillRect(122, 68, 140, 86, EL.GLASS);
      // Cristales emisivos de luz de color (cian, violeta, magenta, esmeralda, ámbar)
      this.fillLight(43, 37, 49, 44, 128);
      this.fillLight(102, 31, 108, 37, 186);
      this.fillLight(162, 35, 170, 42, 212);
      this.fillLight(207, 43, 213, 50, 86);
      this.fillLight(77, H - 49, 86, H - 43, 132);
      this.fillLight(194, H - 57, 204, H - 51, 26);
      // Lago subterráneo + fisura cálida de lava + arena fina cayendo
      this.fillRect(117, H - 24, 171, H - 13, EL.WATER);
      this.fillRect(15, H - 24, 57, H - 13, EL.LAVA);
      this.fillRect(124, 34, 138, 46, EL.SAND);
    } else if (presetId === 'vitral') {
      // Vitral: nave gótica con parteluces de piedra, cristales de vidrio y haces de luz de color abiertos sin bloqueo
      this.fillRect(0, H - 8, W - 1, H - 1, EL.STONE);
      this.fillRect(0, 0, W - 1, 7, EL.STONE);
      this.fillRect(18, 8, 26, H - 9, EL.STONE);
      this.fillRect(W - 27, 8, W - 19, H - 9, EL.STONE);
      // Parteluces verticales estrechos que enmarcan 4 ventanales altos con paso de luz limpio
      this.fillRect(42, 8, 47, 98, EL.STONE);
      this.fillRect(88, 8, 93, 98, EL.STONE);
      this.fillRect(134, 8, 139, 98, EL.STONE);
      this.fillRect(180, 8, 185, 98, EL.STONE);
      this.fillRect(226, 8, 231, 98, EL.STONE);
      const lancets = [
        { x0: 48, x1: 87, hue: 0 },     // Rubí
        { x0: 94, x1: 133, hue: 26 },   // Ámbar dorado
        { x0: 140, x1: 179, hue: 128 }, // Cian esmeralda
        { x0: 186, x1: 225, hue: 196 }, // Violeta / cobalto
      ];
      for (const l of lancets) {
        // Fuente emisiva superior dentro del arco + vitral de vidrio translúcido debajo
        this.fillLight(l.x0 + 6, 12, l.x1 - 6, 22, l.hue);
        this.fillRect(l.x0 + 1, 25, l.x1 - 1, 88, EL.GLASS);
      }
      // Altar de piedra y pilares bajos que proyectan sombras multicolores sobre agua y arena
      this.fillRect(118, H - 30, 155, H - 22, EL.STONE);
      this.fillRect(131, H - 21, 142, H - 9, EL.STONE);
      this.fillRect(52, H - 17, 112, H - 9, EL.WATER);
      this.fillRect(162, H - 19, 222, H - 9, EL.SAND);
    } else if (presetId === 'lava') {
      // Cámara volcánica: lago de lava ardiente, arcos de basalto, isla central, cascada de agua y cristal mineral frío
      this.fillRect(0, 0, W - 1, 10, EL.STONE);
      this.fillRect(0, H - 8, W - 1, H - 1, EL.STONE);
      this.fillRect(0, H - 36, W - 1, H - 9, EL.LAVA);
      // Acantilados y arcos volcánicos que proyectan sombras ascendentes
      this.fillRect(0, 11, 28, H - 37, EL.STONE);
      this.fillRect(W - 29, 11, W - 1, H - 37, EL.STONE);
      this.fillRect(29, 11, 66, 26, EL.STONE);
      this.fillRect(W - 67, 11, W - 30, 28, EL.STONE);
      this.fillRect(29, 64, 54, 72, EL.STONE);
      // Isla central sobre el magma y pasarela de vidrio
      this.fillRect(98, H - 54, 158, H - 37, EL.STONE);
      this.fillRect(112, H - 62, 144, H - 55, EL.STONE);
      this.fillRect(166, 76, 204, 82, EL.GLASS);
      // Fisura superior con agua cayendo sobre la isla y hacia la lava (reacción en vivo → piedra + humo)
      this.fillRect(104, 11, 118, 26, EL.STONE);
      this.fillRect(138, 11, 152, 26, EL.STONE);
      this.fillRect(120, 16, 136, 36, EL.WATER);
      // Antorcha de madera ardiendo a la izquierda y veta cristalina cian a la derecha para contraste térmico
      this.fillRect(34, 56, 48, 63, EL.WOOD);
      this.fillRect(37, 48, 45, 55, EL.FIRE);
      this.fillLight(206, 34, 216, 42, 132);
    } else {
      // Hoguera nocturna
      this.fillRect(0, H - 8, W - 1, H - 1, EL.STONE);
      this.fillRect(106, H - 30, 150, H - 9, EL.WOOD);
      this.fillRect(114, H - 38, 142, H - 31, EL.FIRE);
      this.fillRect(46, H - 56, 62, H - 9, EL.STONE);
      this.fillRect(194, H - 48, 210, H - 9, EL.STONE);
      this.fillRect(68, H - 24, 100, H - 9, EL.SAND);
      this.fillRect(156, H - 24, 188, H - 9, EL.SAND);
    }

    this.packTextures();
  }

  /** Prepara y dispara una demostración química u óptica determinista para el modo guiado. */
  injectReactionDemo(kind) {
    if (kind === 'glass_light') {
      this.loadDiorama('catedral');
      // Fuente luminosa intensa justo encima de la lente de vidrio para resaltar transmisión y sombras
      this.fillRect(118, 45, 138, 58, EL.FIRE);
      this.fillRect(122, 59, 134, 65, EL.LAVA);
      // Bloques laterales de vidrio coloreado y piedra para contrastar sombra dura vs. luz filtrada
      this.fillRect(58, 66, 70, 90, EL.GLASS);
      this.fillRect(46, 72, 54, 84, EL.PHOSPHOR);
    } else if (kind === 'lava_water') {
      this.loadDiorama('alquimia');
      // Columna de agua cayendo directamente sobre el estanque de lava para formar piedra y humo
      this.fillRect(92, 112, 164, 136, EL.WATER);
    } else if (kind === 'electric_reactor') {
      this.loadDiorama('reactor');
      // Pulsos eléctricos sobre agua y pólvora para detonar reacción en cadena luminosa
      this.paintCircle(128, 96, 7, EL.ELECTRIC);
      this.paintCircle(104, 108, 6, EL.ELECTRIC);
      this.paintCircle(152, 108, 6, EL.ELECTRIC);
    } else if (kind === 'acid_corrode') {
      this.loadDiorama('alquimia');
      // Refuerza el chorro de ácido sobre el puente de madera y piedra (contenido arriba por vidrio)
      this.fillRect(102, 26, 154, 52, EL.ACID);
      this.fillRect(122, 58, 134, 86, EL.ACID);
    }
    this.packTextures();
  }
}
