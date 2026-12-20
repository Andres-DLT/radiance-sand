/**
 * Controlador principal de Radiance Sand: bucle 60 FPS de autómatas celulares,
 * pintado continuo, cortina comparativa WebGL2 (Albedo vs. Radiance Cascades),
 * modo Guiado vs. Laboratorio, 5 micro-experimentos, recetas rápidas, ES/EN y Oscuro/Claro.
 */

import { EL, ELEMENT_META, SandSimulation } from './sim.js';
import { RadianceRenderer } from './renderer.js';
import { createTranslator } from './i18n.js';

const PALETTE_GROUPS = [
  { key: 'catSolids', ids: [EL.SAND, EL.WATER, EL.STONE, EL.WOOD, EL.GLASS, EL.EMPTY] },
  { key: 'catLight', ids: [EL.FIRE, EL.LAVA, EL.PHOSPHOR] },
  { key: 'catChem', ids: [EL.ACID, EL.ELECTRIC, EL.GUNPOWDER, EL.SMOKE] },
];

class RadianceSandApp {
  constructor() {
    this.i18n = createTranslator('es');
    this.theme = 'dark';
    this.viewMode = 'guided';
    this.activeLesson = 0;
    this.lessonsDone = new Set();
    this.lessonsVisible = true;

    this.sim = new SandSimulation(256, 160, 2026);
    this.selectedEl = EL.FIRE;
    this.brushRadius = 5;
    this.isPaused = false;
    this.isPainting = false;
    this.isDraggingSplit = false;
    this.paintButton = 0;
    this.lastGridPos = null;

    this._fpsFrames = 0;
    this._fpsTime = performance.now();

    this._cacheDom();
    this.renderer = new RadianceRenderer(this.el.canvas, this.sim.width, this.sim.height);
    this.renderer.dark = this.theme === 'dark';

    this._bindEvents();
    this.setLanguage('es');
    this.setView('guided');
    this._selectLesson(0);
    this.loadDiorama('catedral');
    this._startLoop();
  }

  _cacheDom() {
    const id = (x) => document.getElementById(x);
    this.el = {
      canvasStage: id('canvas-stage'),
      canvas: id('sand-canvas'),
      splitOverlay: id('split-overlay'),
      splitHandle: id('split-handle'),
      btnSplitCompare: id('btn-split-compare'),

      btnViewGuided: id('btn-view-guided'),
      btnViewLab: id('btn-view-lab'),
      btnOpenLab: id('btn-open-lab'),

      dioramaSelect: id('diorama-select'),
      btnLang: id('btn-lang'),
      btnTheme: id('btn-theme'),

      mFps: id('metric-fps'),
      mParticles: id('metric-particles'),
      mCascades: id('metric-cascades'),
      mRenderer: id('metric-renderer'),
      mStatus: id('metric-status'),

      lessonStrip: id('lesson-strip'),
      lessonBody: id('lesson-body'),
      btnToggleLessons: id('btn-toggle-lessons'),
      lessonTitle: id('lesson-title'),
      lessonDesc: id('lesson-desc'),
      btnLessonTry: id('btn-lesson-try'),
      btnLessonNext: id('btn-lesson-next'),

      opticsCard: id('optics-card'),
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
      recipeChips: id('recipe-chips'),
    };
  }

  _buildPalette() {
    this.el.paletteGrid.innerHTML = '';
    const byId = new Map(ELEMENT_META.map((m) => [m.id, m]));
    for (const grp of PALETTE_GROUPS) {
      const wrap = document.createElement('div');
      wrap.className = 'palette-group';
      const kicker = document.createElement('span');
      kicker.className = 'palette-kicker';
      kicker.textContent = this.i18n.t(grp.key);
      wrap.appendChild(kicker);

      const grid = document.createElement('div');
      grid.className = 'palette-grid';
      for (const elId of grp.ids) {
        const meta = byId.get(elId);
        if (!meta) continue;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `el-chip${meta.id === this.selectedEl ? ' is-active' : ''}`;
        btn.dataset.el = String(meta.id);
        const isEmit = meta.emit[0] + meta.emit[1] + meta.emit[2] > 0;
        let badge = '';
        if (isEmit) badge = '☀';
        else if (meta.id === EL.GLASS) badge = '◈';
        else if (meta.id === EL.STONE || meta.id === EL.WOOD) badge = '■';
        else if (meta.id === EL.WATER) badge = '●';
        const name = this.i18n.lang === 'en' ? meta.en : meta.es;
        btn.innerHTML = `<i class="el-swatch" style="background:${meta.swatch}"></i><span class="el-name">${name}</span>${badge ? `<span class="el-badge mono">${badge}</span>` : ''}`;
        btn.addEventListener('click', () => this.selectElement(meta.id));
        grid.appendChild(btn);
      }
      wrap.appendChild(grid);
      this.el.paletteGrid.appendChild(wrap);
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

  setView(mode) {
    this.viewMode = mode === 'lab' ? 'lab' : 'guided';
    document.body.setAttribute('data-view', this.viewMode);
    this.el.btnViewGuided.classList.toggle('is-active', this.viewMode === 'guided');
    this.el.btnViewLab.classList.toggle('is-active', this.viewMode === 'lab');
    if (this.viewMode === 'lab') {
      this.el.opticsCard.classList.remove('is-lesson-open');
    }
  }

  setSplitEnabled(enabled, x = this.renderer.splitX) {
    this.renderer.splitEnabled = Boolean(enabled);
    this.renderer.splitX = Math.max(0.06, Math.min(0.94, x));
    this.el.splitOverlay.hidden = !this.renderer.splitEnabled;
    this.el.splitHandle.style.left = `${(this.renderer.splitX * 100).toFixed(2)}%`;
    this.el.btnSplitCompare.classList.toggle('is-active', this.renderer.splitEnabled);
    this.el.btnSplitCompare.textContent = this.renderer.splitEnabled
      ? this.i18n.t('btnSplitClose')
      : this.i18n.t('btnSplitCompare');
    if (this.renderer.splitEnabled) {
      this.renderer.viewMode = 0;
      this.el.viewModeSelect.value = '0';
    }
    this.renderer.render(this.sim);
  }

  _selectLesson(idx) {
    this.activeLesson = Math.max(0, Math.min(4, idx));
    const n = this.activeLesson + 1;
    this.el.lessonTitle.textContent = this.i18n.t(`l${n}Title`);
    this.el.lessonDesc.textContent = this.i18n.t(`l${n}Body`);
    this.el.btnLessonTry.textContent = this.i18n.t(`l${n}Action`);
    document.querySelectorAll('.lesson-tab').forEach((tab) => {
      const ti = Number(tab.dataset.lesson);
      tab.classList.toggle('is-active', ti === this.activeLesson);
      tab.classList.toggle('is-done', this.lessonsDone.has(ti));
    });
  }

  _runLesson(idx) {
    this.lessonsDone.add(idx);
    this.isPaused = false;
    this.el.btnPlayPause.textContent = this.i18n.t('btnPause');

    if (idx === 0) {
      this.el.dioramaSelect.value = 'catedral';
      this.loadDiorama('catedral');
      this.el.opticsCard.classList.remove('is-lesson-open');
      this.setSplitEnabled(true, 0.5);
    } else if (idx === 1) {
      this.setSplitEnabled(false);
      this.renderer.viewMode = 0;
      this.el.viewModeSelect.value = '0';
      this.el.dioramaSelect.value = 'catedral';
      this.sim.injectReactionDemo('glass_light');
      this.renderer.render(this.sim);
    } else if (idx === 2) {
      this.setSplitEnabled(false);
      this.renderer.viewMode = 0;
      this.el.viewModeSelect.value = '0';
      this.el.dioramaSelect.value = 'alquimia';
      this.sim.injectReactionDemo('lava_water');
      this.renderer.render(this.sim);
    } else if (idx === 3) {
      this.setSplitEnabled(false);
      this.renderer.viewMode = 0;
      this.el.viewModeSelect.value = '0';
      this.el.dioramaSelect.value = 'reactor';
      this.sim.injectReactionDemo('electric_reactor');
      this.renderer.render(this.sim);
    } else if (idx === 4) {
      this.setSplitEnabled(false);
      this.renderer.viewMode = 1;
      this.el.viewModeSelect.value = '1';
      this.el.opticsCard.classList.add('is-lesson-open');
      const helpOptics = document.getElementById('help-optics');
      const btnHelp = document.querySelector('[data-help="help-optics"]');
      if (helpOptics && btnHelp) {
        helpOptics.hidden = false;
        btnHelp.setAttribute('aria-expanded', 'true');
      }
      this.renderer.render(this.sim);
    }
    this._selectLesson(idx);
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

  _updateSplitFromPointer(ev) {
    const rect = this.el.canvasStage.getBoundingClientRect();
    if (!rect.width) return;
    const x = (ev.clientX - rect.left) / rect.width;
    this.renderer.splitX = Math.max(0.06, Math.min(0.94, x));
    this.el.splitHandle.style.left = `${(this.renderer.splitX * 100).toFixed(2)}%`;
    this.renderer.render(this.sim);
  }

  _bindEvents() {
    this.el.btnViewGuided.addEventListener('click', () => this.setView('guided'));
    this.el.btnViewLab.addEventListener('click', () => this.setView('lab'));
    this.el.btnOpenLab.addEventListener('click', () => this.setView('lab'));

    this.el.btnToggleLessons.addEventListener('click', () => {
      this.lessonsVisible = !this.lessonsVisible;
      this.el.lessonBody.hidden = !this.lessonsVisible;
      this.el.btnToggleLessons.textContent = this.lessonsVisible
        ? this.i18n.t('btnHideLessons')
        : this.i18n.t('btnShowLessons');
    });

    document.querySelectorAll('.lesson-tab').forEach((tab) => {
      tab.addEventListener('click', () => this._selectLesson(Number(tab.dataset.lesson)));
    });
    this.el.btnLessonTry.addEventListener('click', () => this._runLesson(this.activeLesson));
    this.el.btnLessonNext.addEventListener('click', () => this._selectLesson((this.activeLesson + 1) % 5));

    // Drawers educativos `?`
    document.querySelectorAll('.btn-help[data-help]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = document.getElementById(btn.dataset.help);
        if (!target) return;
        const open = target.hidden;
        target.hidden = !open;
        btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
    });

    // Recetas rápidas
    this.el.recipeChips.querySelectorAll('[data-recipe]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const kind = btn.dataset.recipe;
        this.setSplitEnabled(false);
        this.renderer.viewMode = 0;
        this.el.viewModeSelect.value = '0';
        this.sim.injectReactionDemo(kind);
        this.el.dioramaSelect.value = kind === 'electric_reactor' ? 'reactor' : 'alquimia';
        this.renderer.render(this.sim);
      });
    });

    // Cortina comparativa Antes / Después
    this.el.btnSplitCompare.addEventListener('click', () => this.setSplitEnabled(!this.renderer.splitEnabled, 0.5));
    this.el.splitHandle.addEventListener('pointerdown', (ev) => {
      ev.stopPropagation();
      ev.preventDefault();
      this.isDraggingSplit = true;
      this.el.splitHandle.setPointerCapture?.(ev.pointerId);
    });
    window.addEventListener('pointermove', (ev) => {
      if (this.isDraggingSplit) {
        this._updateSplitFromPointer(ev);
        return;
      }
      if (!this.isPainting) return;
      const pt = this._canvasToGrid(ev);
      const targetEl = this.paintButton === 2 ? EL.EMPTY : this.selectedEl;
      this._paintLine(this.lastGridPos || pt, pt, targetEl);
      this.lastGridPos = pt;
    });
    window.addEventListener('pointerup', () => {
      this.isDraggingSplit = false;
      this.isPainting = false;
      this.lastGridPos = null;
    });

    this.el.canvas.addEventListener('contextmenu', (ev) => ev.preventDefault());
    this.el.canvas.addEventListener('pointerdown', (ev) => {
      if (this.isDraggingSplit) return;
      this.isPainting = true;
      this.paintButton = ev.button;
      this.el.canvas.setPointerCapture?.(ev.pointerId);
      const pt = this._canvasToGrid(ev);
      this.lastGridPos = pt;
      this.sim.paintCircle(pt.x, pt.y, this.brushRadius, ev.button === 2 ? EL.EMPTY : this.selectedEl);
    });

    this.el.dioramaSelect.addEventListener('change', () => this.loadDiorama(this.el.dioramaSelect.value));
    this.el.btnLang.addEventListener('click', () => this.setLanguage(this.i18n.lang === 'es' ? 'en' : 'es'));
    this.el.btnTheme.addEventListener('click', () => this.setTheme(this.theme === 'dark' ? 'light' : 'dark'));

    this.el.viewModeSelect.addEventListener('change', () => {
      if (this.renderer.splitEnabled && Number(this.el.viewModeSelect.value) !== 0) {
        this.setSplitEnabled(false);
      }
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
      this.el.mCascades.textContent = `${this.renderer.cascadeCount} ${this.i18n.lang === 'en' ? 'levels' : 'niveles'}`;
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
    this.el.mCascades.textContent = `${this.renderer.cascadeCount} ${this.i18n.lang === 'en' ? 'levels' : 'niveles'}`;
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
    this.el.btnSplitCompare.textContent = this.renderer.splitEnabled
      ? this.i18n.t('btnSplitClose')
      : this.i18n.t('btnSplitCompare');
    this.el.btnToggleLessons.textContent = this.lessonsVisible
      ? this.i18n.t('btnHideLessons')
      : this.i18n.t('btnShowLessons');
    this.el.mCascades.textContent = `${this.renderer.cascadeCount} ${lang === 'en' ? 'levels' : 'niveles'}`;
    this._selectLesson(this.activeLesson);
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
        this.el.mParticles.textContent = this.sim.activeCount.toLocaleString(this.i18n.lang === 'en' ? 'en-US' : 'es-ES');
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
