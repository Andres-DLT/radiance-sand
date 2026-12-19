/**
 * Controlador principal de Radiance Sand: bucle 60 FPS de autómatas celulares,
 * pintado continuo por interpolación de segmentos, shader WebGL2 Radiance Cascades,
 * dioramas, ES/EN y Claro/Oscuro.
 */

import { EL, ELEMENT_META, SandSimulation } from './sim.js';
import { RadianceRenderer } from './renderer.js';
import { createTranslator } from './i18n.js';

class RadianceSandApp {
  constructor() {
    this.i18n = createTranslator('es');
    this.theme = 'dark';
    this.sim = new SandSimulation(256, 160, 2026);
    this.selectedEl = EL.FIRE;
    this.brushRadius = 5;
    this.isPaused = false;
    this.isPainting = false;
    this.paintButton = 0;
    this.lastGridPos = null;

    this._fpsFrames = 0;
    this._fpsTime = performance.now();

    this._cacheDom();
    this.renderer = new RadianceRenderer(this.el.canvas, this.sim.width, this.sim.height);
    this.renderer.dark = this.theme === 'dark';

    this._buildPalette();
    this._bindEvents();
    this.loadDiorama('catedral');
    this._startLoop();
  }

  _cacheDom() {
    const id = (x) => document.getElementById(x);
    this.el = {
      canvas: id('sand-canvas'),
      dioramaSelect: id('diorama-select'),
      btnLang: id('btn-lang'),
      btnTheme: id('btn-theme'),

      mFps: id('metric-fps'),
      mParticles: id('metric-particles'),
      mCascades: id('metric-cascades'),
      mRenderer: id('metric-renderer'),
      mStatus: id('metric-status'),

      viewModeSelect: id('view-mode-select'),
      brushSlider: id('brush-slider'),
      brushValue: id('brush-value'),
      ambientSlider: id('ambient-slider'),
      ambientValue: id('ambient-value'),
      giSlider: id('gi-slider'),
      giValue: id('gi-value'),
      cascadesSlider: id('cascades-slider'),
      cascadesValue: id('cascades-value'),

      btnPlayPause: id('btn-play-pause'),
      btnStep: id('btn-step'),
      btnClear: id('btn-clear'),
      paletteGrid: id('element-palette'),
      elementHint: id('element-hint'),
    };
  }

  _buildPalette() {
    this.el.paletteGrid.innerHTML = '';
    for (const meta of ELEMENT_META) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `el-chip${meta.id === this.selectedEl ? ' is-active' : ''}`;
      btn.dataset.el = String(meta.id);
      const isEmit = meta.emit[0] + meta.emit[1] + meta.emit[2] > 0;
      btn.innerHTML = `<i class="el-swatch" style="background:${meta.swatch}"></i><span class="el-name">${this.i18n.lang === 'en' ? meta.en : meta.es}</span>${isEmit ? '<span class="el-emit mono">☀</span>' : ''}`;
      btn.addEventListener('click', () => this.selectElement(meta.id));
      this.el.paletteGrid.appendChild(btn);
    }
    this._updateElementHint();
  }

  selectElement(elId) {
    this.selectedEl = elId;
    this.el.paletteGrid.querySelectorAll('.el-chip').forEach((b) => {
      b.classList.toggle('is-active', Number(b.dataset.el) === elId);
    });
    this._updateElementHint();
  }

  _updateElementHint() {
    const meta = ELEMENT_META[this.selectedEl] || ELEMENT_META[0];
    const name = this.i18n.lang === 'en' ? meta.en : meta.es;
    const hint = this.i18n.lang === 'en' ? meta.hintEn : meta.hintEs;
    this.el.elementHint.textContent = `${name}: ${hint}`;
    this.el.mStatus.textContent = name;
  }

  _canvasToGrid(ev) {
    const rect = this.el.canvas.getBoundingClientRect();
    const x = Math.floor(((ev.clientX - rect.left) / rect.width) * this.sim.width);
    const y = Math.floor(((ev.clientY - rect.top) / rect.height) * this.sim.height);
    return {
      x: Math.max(0, Math.min(this.sim.width - 1, x)),
      y: Math.max(0, Math.min(this.sim.height - 1, y)),
    };
  }

  _paintLine(a, b, elId) {
    const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y)));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = a.x + (b.x - a.x) * t;
      const y = a.y + (b.y - a.y) * t;
      this.sim.paintCircle(x, y, this.brushRadius, elId);
    }
  }

  _bindEvents() {
    this.el.canvas.addEventListener('contextmenu', (ev) => ev.preventDefault());
    this.el.canvas.addEventListener('pointerdown', (ev) => {
      this.isPainting = true;
      this.paintButton = ev.button;
      this.el.canvas.setPointerCapture?.(ev.pointerId);
      const pt = this._canvasToGrid(ev);
      this.lastGridPos = pt;
      this.sim.paintCircle(pt.x, pt.y, this.brushRadius, ev.button === 2 ? EL.EMPTY : this.selectedEl);
    });
    this.el.canvas.addEventListener('pointermove', (ev) => {
      if (!this.isPainting) return;
      const pt = this._canvasToGrid(ev);
      const targetEl = this.paintButton === 2 ? EL.EMPTY : this.selectedEl;
      this._paintLine(this.lastGridPos || pt, pt, targetEl);
      this.lastGridPos = pt;
    });
    window.addEventListener('pointerup', () => {
      this.isPainting = false;
      this.lastGridPos = null;
    });

    this.el.dioramaSelect.addEventListener('change', () => this.loadDiorama(this.el.dioramaSelect.value));
    this.el.btnLang.addEventListener('click', () => this.setLanguage(this.i18n.lang === 'es' ? 'en' : 'es'));
    this.el.btnTheme.addEventListener('click', () => this.setTheme(this.theme === 'dark' ? 'light' : 'dark'));

    this.el.viewModeSelect.addEventListener('change', () => {
      this.renderer.viewMode = Number(this.el.viewModeSelect.value);
    });
    this.el.brushSlider.addEventListener('input', () => {
      this.brushRadius = Number(this.el.brushSlider.value);
      this.el.brushValue.textContent = `${this.brushRadius} px`;
    });
    this.el.ambientSlider.addEventListener('input', () => {
      this.renderer.ambient = Number(this.el.ambientSlider.value);
      this.el.ambientValue.textContent = this.renderer.ambient.toFixed(2);
    });
    this.el.giSlider.addEventListener('input', () => {
      this.renderer.giGain = Number(this.el.giSlider.value);
      this.el.giValue.textContent = `${this.renderer.giGain.toFixed(2)}×`;
    });
    this.el.cascadesSlider.addEventListener('input', () => {
      this.renderer.cascadeCount = Number(this.el.cascadesSlider.value);
      this.el.cascadesValue.textContent = String(this.renderer.cascadeCount);
      this.el.mCascades.textContent = `${this.renderer.cascadeCount} niveles`;
    });

    this.el.btnPlayPause.addEventListener('click', () => {
      this.isPaused = !this.isPaused;
      this.el.btnPlayPause.textContent = this.isPaused ? this.i18n.t('btnPlay') : this.i18n.t('btnPause');
    });
    this.el.btnStep.addEventListener('click', () => {
      this.sim.step();
      this.renderer.render(this.sim);
    });
    this.el.btnClear.addEventListener('click', () => {
      this.sim.clear();
      this.renderer.render(this.sim);
    });
  }

  loadDiorama(id) {
    this.sim.loadDiorama(id);
    this.el.mRenderer.textContent = this.renderer.modeLabel;
    this.el.mCascades.textContent = `${this.renderer.cascadeCount} niveles`;
    this.renderer.render(this.sim);
  }

  setLanguage(lang) {
    this.i18n.setLang(lang);
    document.documentElement.lang = lang;
    this.el.btnLang.textContent = lang === 'es' ? 'ES / en' : 'es / EN';
    document.querySelectorAll('[data-i18n]').forEach((n) => {
      const k = n.getAttribute('data-i18n');
      if (k === 'themeDark' || k === 'themeLight') return;
      n.textContent = this.i18n.t(k);
    });
    this.el.btnTheme.textContent = this.theme === 'dark' ? this.i18n.t('themeLight') : this.i18n.t('themeDark');
    this.el.btnPlayPause.textContent = this.isPaused ? this.i18n.t('btnPlay') : this.i18n.t('btnPause');
    this._buildPalette();
  }

  setTheme(theme) {
    this.theme = theme === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', this.theme);
    this.renderer.dark = this.theme === 'dark';
    this.el.btnTheme.textContent = this.theme === 'dark' ? this.i18n.t('themeLight') : this.i18n.t('themeDark');
  }

  _startLoop() {
    const tick = (now) => {
      if (!this.isPaused) {
        this.sim.step();
      }
      this.renderer.render(this.sim);

      this._fpsFrames++;
      if (now - this._fpsTime >= 500) {
        const fps = (this._fpsFrames * 1000) / (now - this._fpsTime);
        this.el.mFps.textContent = `${Math.round(fps)} FPS`;
        this.el.mParticles.textContent = this.sim.activeCount.toLocaleString('es-ES');
        this._fpsFrames = 0;
        this._fpsTime = now;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__radianceSand = new RadianceSandApp();
});
