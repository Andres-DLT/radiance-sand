/**
 * Controlador principal de Radiance Sand: bucle 60 FPS de autómatas celulares,
 * pintado continuo, pincel de luz de color, cuadros de ejemplo, cortina comparativa WebGL2,
 * estado compartible en URL, tour de bienvenida de 3 pasos, modo Guiado/Laboratorio,
 * 5 micro-experimentos, recetas rápidas, 100% paridad ES/EN y Oscuro/Claro.
 */

import { EL, ELEMENT_META, LIGHT_SWATCHES, hueToCss, SandSimulation } from './sim.js';
import { RadianceRenderer } from './renderer.js';
import { applyI18n, createTranslator } from './i18n.js';
import { buildShareUrl, hasExplicitUrlParams, parseUrlState, serializeUrlState } from './urlState.js';

const TOUR_STORAGE_KEY = 'radiance_sand_tour_v1';

const PALETTE_GROUPS = [
  { key: 'catSolids', ids: [EL.SAND, EL.WATER, EL.STONE, EL.WOOD, EL.GLASS, EL.EMPTY] },
  { key: 'catLight', ids: [EL.FIRE, EL.LAVA, EL.PHOSPHOR, EL.LIGHT] },
  { key: 'catChem', ids: [EL.ACID, EL.ELECTRIC, EL.GUNPOWDER, EL.SMOKE] },
];

class RadianceSandApp {
  constructor() {
    this._hadExplicitUrlParams = hasExplicitUrlParams(window.location.search, window.location.hash);
    const initial = parseUrlState(window.location.search, window.location.hash);

    this.i18n = createTranslator(initial.lang || 'es');
    this.theme = initial.theme || 'dark';
    this.viewMode = initial.view || 'guided';
    this.activeLesson = initial.lesson ?? 0;
    this.lessonsDone = new Set();
    this.lessonsVisible = true;
    this.seed = initial.seed ?? 2026;
    this.currentScene = initial.scene || 'catedral';

    this.sim = new SandSimulation(256, 160, this.seed);
    this.sim.lightHue = initial.hue ?? 200;
    this.selectedEl = EL.FIRE;
    this.brushRadius = 5;
    this.isPaused = false;
    this.isPainting = false;
    this.isDraggingSplit = false;
    this.paintButton = 0;
    this.lastGridPos = null;

    this._tourStep = 0;
    this._tourOpen = false;
    this._tourReturnFocus = null;
    this._shareCopied = false;
    this._toastKey = null;
    this._toastTimer = null;
    this._urlSyncTimer = null;

    this._reducedMotionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)') || null;
    this._prefersReducedMotion = Boolean(this._reducedMotionQuery?.matches);
    this._frameCounter = 0;

    this._fpsFrames = 0;
    this._fpsTime = performance.now();

    this._cacheDom();
    this.renderer = new RadianceRenderer(this.el.canvas, this.sim.width, this.sim.height);
    this.renderer.dark = this.theme === 'dark';

    this._bindEvents();
    this.setTheme(this.theme, { syncUrl: false });
    this.setView(this.viewMode, { syncUrl: false });
    this.setLanguage(this.i18n.lang, { syncUrl: false });
    this.setLightHue(this.sim.lightHue, { selectBrush: false, syncUrl: false });
    this._selectLesson(this.activeLesson, { syncUrl: false });
    this.loadDiorama(this.currentScene, { syncUrl: false, reseed: true });

    if (initial.split) {
      this.setSplitEnabled(true, initial.splitX ?? 0.5, { syncUrl: false });
    } else {
      this.setSplitEnabled(false, initial.splitX ?? 0.5, { syncUrl: false });
    }

    if (this._hadExplicitUrlParams) {
      this._syncUrl();
    } else if (!this._isTourDismissed()) {
      this.openTour(0);
    }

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
      btnShare: id('btn-share'),
      btnTour: id('btn-tour'),
      btnTheme: id('btn-theme'),
      copyToast: id('copy-toast'),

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
      lightSwatches: id('light-swatches'),
      hueSlider: id('hue-slider'),
      hueSwatch: id('hue-swatch'),
      sceneChips: id('scene-chips'),
      recipeChips: id('recipe-chips'),

      tour: id('tour'),
      tourN: id('tour-n'),
      tourTitle: id('tour-title'),
      tourBody: id('tour-body'),
      tourDots: id('tour-dots'),
      tourClose: id('tour-close'),
      tourSkip: id('tour-skip'),
      tourBack: id('tour-back'),
      tourNext: id('tour-next'),
    };
  }

  _getShareState() {
    return {
      view: this.viewMode,
      lang: this.i18n.lang,
      lesson: this.activeLesson,
      scene: this.currentScene,
      seed: this.seed,
      split: this.renderer.splitEnabled,
      splitX: this.renderer.splitX,
      theme: this.theme,
      hue: this.sim.lightHue,
    };
  }

  _syncUrl() {
    try {
      const query = serializeUrlState(this._getShareState());
      const target = `${window.location.pathname}${query}`;
      window.history.replaceState(null, '', target);
    } catch {
      // Ignorar en contextos donde history.replaceState esté restringido
    }
  }

  _scheduleUrlSync() {
    if (this._urlSyncTimer) clearTimeout(this._urlSyncTimer);
    this._urlSyncTimer = setTimeout(() => {
      this._urlSyncTimer = null;
      this._syncUrl();
    }, 160);
  }

  _isTourDismissed() {
    try {
      return window.localStorage.getItem(TOUR_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  }

  _persistTourDismissed() {
    try {
      window.localStorage.setItem(TOUR_STORAGE_KEY, '1');
    } catch {
      // Ignorar en navegación privada sin localStorage
    }
  }

  openTour(step = 0) {
    this._tourStep = Math.max(0, Math.min(2, step));
    this._tourReturnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : this.el.btnTour;
    this._tourOpen = true;
    this.el.tour.hidden = false;
    this._renderTourStep();
    this.el.tourNext.focus();
  }

  closeTour(persist = true) {
    if (persist) this._persistTourDismissed();
    this._tourOpen = false;
    this.el.tour.hidden = true;
    if (this._tourReturnFocus && typeof this._tourReturnFocus.focus === 'function') {
      this._tourReturnFocus.focus();
    }
  }

  _renderTourStep() {
    const n = this._tourStep + 1;
    this.el.tourN.textContent = String(n);
    this.el.tourTitle.textContent = this.i18n.t(`tour${n}Title`);
    this.el.tourBody.textContent = this.i18n.t(`tour${n}Body`);
    this.el.tourBack.disabled = this._tourStep === 0;
    this.el.tourNext.textContent = this._tourStep === 2
      ? this.i18n.t('tourDone')
      : this.i18n.t('tourNext');
    this.el.tourDots.querySelectorAll('.tour-dot').forEach((dot) => {
      dot.classList.toggle('is-active', Number(dot.dataset.dot) === this._tourStep);
    });
  }

  async _copyShareLink() {
    this._syncUrl();
    const url = buildShareUrl(window.location, this._getShareState());
    let copied = false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(url);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied) {
      try {
        const ta = document.createElement('textarea');
        ta.value = url;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        copied = document.execCommand('copy');
        ta.remove();
      } catch {
        copied = false;
      }
    }

    this._shareCopied = true;
    this._toastKey = copied ? 'toastCopied' : 'toastUrlReady';
    this.el.btnShare.classList.add('is-copied');
    this.el.btnShare.textContent = this.i18n.t('shareCopied');
    this.el.copyToast.textContent = this.i18n.t(this._toastKey);
    this.el.copyToast.hidden = false;

    if (this._toastTimer) clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      this._shareCopied = false;
      this._toastKey = null;
      this.el.btnShare.classList.remove('is-copied');
      this.el.btnShare.textContent = this.i18n.t('btnShare');
      this.el.copyToast.hidden = true;
      this._toastTimer = null;
    }, 2400);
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
        btn.setAttribute('aria-pressed', meta.id === this.selectedEl ? 'true' : 'false');
        const isEmit = meta.emit[0] + meta.emit[1] + meta.emit[2] > 0;
        let badge = '';
        if (meta.id === EL.LIGHT) badge = '✦';
        else if (isEmit) badge = '☀';
        else if (meta.id === EL.GLASS) badge = '◈';
        else if (meta.id === EL.STONE || meta.id === EL.WOOD) badge = '■';
        else if (meta.id === EL.WATER) badge = '●';
        const name = this.i18n.lang === 'en' ? meta.en : meta.es;
        const swColor = meta.id === EL.LIGHT ? hueToCss(this.sim.lightHue) : meta.swatch;
        const swAttr = meta.id === EL.LIGHT ? ' data-light-chip-swatch="1"' : '';
        btn.innerHTML = `<i class="el-swatch"${swAttr} style="background:${swColor}"></i><span class="el-name">${name}</span>${badge ? `<span class="el-badge mono" aria-hidden="true">${badge}</span>` : ''}`;
        btn.addEventListener('click', () => this.selectElement(meta.id));
        grid.appendChild(btn);
      }
      wrap.appendChild(grid);
      this.el.paletteGrid.appendChild(wrap);
    }
    this._updateElementHint();
  }

  _buildLightSwatches() {
    this.el.lightSwatches.innerHTML = '';
    for (const sw of LIGHT_SWATCHES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'light-swatch';
      btn.dataset.hue = String(sw.hue);
      const label = this.i18n.t(sw.key);
      btn.setAttribute('aria-label', label);
      btn.setAttribute('title', label);
      btn.style.background = hueToCss(sw.hue);
      btn.addEventListener('click', () => {
        this.setLightHue(sw.hue, { selectBrush: true, syncUrl: true });
      });
      this.el.lightSwatches.appendChild(btn);
    }
    this._syncLightSwatchUI();
  }

  _syncLightSwatchUI() {
    const css = hueToCss(this.sim.lightHue);
    this.el.hueSwatch.style.background = css;
    this.el.hueSlider.value = String(this.sim.lightHue);
    const chipSw = this.el.paletteGrid.querySelector('[data-light-chip-swatch="1"]');
    if (chipSw) chipSw.style.background = css;

    this.el.lightSwatches.querySelectorAll('.light-swatch').forEach((btn) => {
      const h = Number(btn.dataset.hue);
      const dist = Math.min(Math.abs(h - this.sim.lightHue), 256 - Math.abs(h - this.sim.lightHue));
      const active = dist <= 8;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  setLightHue(hue, { selectBrush = false, syncUrl = true } = {}) {
    this.sim.lightHue = Math.max(0, Math.min(255, Math.round(Number(hue) || 0)));
    this._syncLightSwatchUI();
    if (selectBrush) {
      this.selectElement(EL.LIGHT);
    }
    if (syncUrl) this._syncUrl();
  }

  selectElement(elId) {
    this.selectedEl = elId;
    this.el.paletteGrid.querySelectorAll('.el-chip').forEach((b) => {
      const active = Number(b.dataset.el) === elId;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    this._updateElementHint();
  }

  _updateElementHint() {
    const meta = ELEMENT_META.find((m) => m.id === this.selectedEl) || ELEMENT_META[0];
    const name = this.i18n.lang === 'en' ? meta.en : meta.es;
    const hint = this.i18n.lang === 'en' ? meta.hintEn : meta.hintEs;
    this.el.elementHint.textContent = `${name}: ${hint}`;
    this.el.mStatus.textContent = name;
  }

  _syncSceneChips() {
    this.el.sceneChips.querySelectorAll('[data-scene]').forEach((btn) => {
      const active = btn.dataset.scene === this.currentScene;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    if (this.el.dioramaSelect.value !== this.currentScene) {
      this.el.dioramaSelect.value = this.currentScene;
    }
  }

  setView(mode, { syncUrl = true } = {}) {
    this.viewMode = mode === 'lab' ? 'lab' : 'guided';
    document.body.setAttribute('data-view', this.viewMode);
    this.el.btnViewGuided.classList.toggle('is-active', this.viewMode === 'guided');
    this.el.btnViewGuided.setAttribute('aria-pressed', this.viewMode === 'guided' ? 'true' : 'false');
    this.el.btnViewLab.classList.toggle('is-active', this.viewMode === 'lab');
    this.el.btnViewLab.setAttribute('aria-pressed', this.viewMode === 'lab' ? 'true' : 'false');
    if (this.viewMode === 'lab') {
      this.el.opticsCard.classList.remove('is-lesson-open');
    }
    if (syncUrl) this._syncUrl();
  }

  setSplitEnabled(enabled, x = this.renderer.splitX, { syncUrl = true } = {}) {
    this.renderer.splitEnabled = Boolean(enabled);
    this.renderer.splitX = Math.max(0.06, Math.min(0.94, x));
    this.el.splitOverlay.hidden = !this.renderer.splitEnabled;
    this.el.splitHandle.style.left = `${(this.renderer.splitX * 100).toFixed(2)}%`;
    this.el.btnSplitCompare.classList.toggle('is-active', this.renderer.splitEnabled);
    this.el.btnSplitCompare.setAttribute('aria-pressed', this.renderer.splitEnabled ? 'true' : 'false');
    this.el.btnSplitCompare.textContent = this.renderer.splitEnabled
      ? this.i18n.t('btnSplitClose')
      : this.i18n.t('btnSplitCompare');
    if (this.renderer.splitEnabled) {
      this.renderer.viewMode = 0;
      this.el.viewModeSelect.value = '0';
    }
    this.renderer.render(this.sim);
    if (syncUrl) this._syncUrl();
  }

  _selectLesson(idx, { syncUrl = true } = {}) {
    this.activeLesson = Math.max(0, Math.min(4, idx));
    const n = this.activeLesson + 1;
    this.el.lessonTitle.textContent = this.i18n.t(`l${n}Title`);
    this.el.lessonDesc.textContent = this.i18n.t(`l${n}Body`);
    this.el.btnLessonTry.textContent = this.i18n.t(`l${n}Action`);
    document.querySelectorAll('.lesson-tab').forEach((tab) => {
      const ti = Number(tab.dataset.lesson);
      const active = ti === this.activeLesson;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
      tab.classList.toggle('is-done', this.lessonsDone.has(ti));
    });
    if (syncUrl) this._syncUrl();
  }

  _runLesson(idx) {
    this.lessonsDone.add(idx);
    this.isPaused = false;
    this.el.btnPlayPause.textContent = this.i18n.t('btnPause');

    if (idx === 0) {
      this.loadDiorama('catedral', { syncUrl: false, reseed: true });
      this.el.opticsCard.classList.remove('is-lesson-open');
      this.setSplitEnabled(true, 0.5, { syncUrl: false });
    } else if (idx === 1) {
      this.setSplitEnabled(false, this.renderer.splitX, { syncUrl: false });
      this.renderer.viewMode = 0;
      this.el.viewModeSelect.value = '0';
      this.currentScene = 'catedral';
      this._syncSceneChips();
      this.sim.injectReactionDemo('glass_light');
      this.renderer.render(this.sim);
    } else if (idx === 2) {
      this.setSplitEnabled(false, this.renderer.splitX, { syncUrl: false });
      this.renderer.viewMode = 0;
      this.el.viewModeSelect.value = '0';
      this.currentScene = 'alquimia';
      this._syncSceneChips();
      this.sim.injectReactionDemo('lava_water');
      this.renderer.render(this.sim);
    } else if (idx === 3) {
      this.setSplitEnabled(false, this.renderer.splitX, { syncUrl: false });
      this.renderer.viewMode = 0;
      this.el.viewModeSelect.value = '0';
      this.currentScene = 'reactor';
      this._syncSceneChips();
      this.sim.injectReactionDemo('electric_reactor');
      this.renderer.render(this.sim);
    } else if (idx === 4) {
      this.setSplitEnabled(false, this.renderer.splitX, { syncUrl: false });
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
    this._selectLesson(idx, { syncUrl: true });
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
      this.el.btnToggleLessons.setAttribute('aria-expanded', this.lessonsVisible ? 'true' : 'false');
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

    // Cuadros de ejemplo (1 clic: Cueva, Vitral, Lava)
    this.el.sceneChips.querySelectorAll('[data-scene]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sceneId = btn.dataset.scene;
        this.renderer.viewMode = 0;
        this.el.viewModeSelect.value = '0';
        this.loadDiorama(sceneId, { syncUrl: true, reseed: true });
      });
    });

    // Recetas rápidas
    this.el.recipeChips.querySelectorAll('[data-recipe]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const kind = btn.dataset.recipe;
        this.setSplitEnabled(false, this.renderer.splitX, { syncUrl: false });
        this.renderer.viewMode = 0;
        this.el.viewModeSelect.value = '0';
        this.sim.injectReactionDemo(kind);
        this.currentScene = kind === 'electric_reactor' ? 'reactor' : 'alquimia';
        this._syncSceneChips();
        this.renderer.render(this.sim);
        this._syncUrl();
      });
    });

    // Pincel de luz de color (deslizador continuo de tono)
    this.el.hueSlider.addEventListener('input', () => {
      this.setLightHue(Number(this.el.hueSlider.value), { selectBrush: true, syncUrl: false });
      this._scheduleUrlSync();
    });
    this.el.hueSlider.addEventListener('change', () => {
      this._syncUrl();
    });

    // Cortina comparativa Antes / Después (ratón, tacto y teclado)
    this.el.btnSplitCompare.addEventListener('click', () => this.setSplitEnabled(!this.renderer.splitEnabled, 0.5));
    this.el.splitHandle.addEventListener('pointerdown', (ev) => {
      ev.stopPropagation();
      ev.preventDefault();
      this.isDraggingSplit = true;
      this.el.splitHandle.setPointerCapture?.(ev.pointerId);
    });
    this.el.splitHandle.addEventListener('keydown', (ev) => {
      if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
      ev.preventDefault();
      const delta = (ev.shiftKey ? 0.01 : 0.05) * (ev.key === 'ArrowLeft' ? -1 : 1);
      this.setSplitEnabled(true, this.renderer.splitX + delta, { syncUrl: true });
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
      this.renderer.render(this.sim);
    });
    window.addEventListener('pointerup', () => {
      if (this.isDraggingSplit) {
        this.isDraggingSplit = false;
        this._syncUrl();
      }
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
      this.renderer.render(this.sim);
    });

    this.el.dioramaSelect.addEventListener('change', () => {
      this.loadDiorama(this.el.dioramaSelect.value, { syncUrl: true, reseed: true });
    });
    this.el.btnLang.addEventListener('click', () => this.setLanguage(this.i18n.lang === 'es' ? 'en' : 'es'));
    this.el.btnShare.addEventListener('click', () => this._copyShareLink());
    this.el.btnTour.addEventListener('click', () => this.openTour(0));
    this.el.btnTheme.addEventListener('click', () => this.setTheme(this.theme === 'dark' ? 'light' : 'dark'));

    // Eventos del tour de bienvenida
    this.el.tourSkip.addEventListener('click', () => this.closeTour(true));
    this.el.tourClose.addEventListener('click', () => this.closeTour(true));
    this.el.tourBack.addEventListener('click', () => {
      if (this._tourStep > 0) {
        this._tourStep -= 1;
        this._renderTourStep();
      }
    });
    this.el.tourNext.addEventListener('click', () => {
      if (this._tourStep < 2) {
        this._tourStep += 1;
        this._renderTourStep();
      } else {
        this.closeTour(true);
      }
    });
    this.el.tour.addEventListener('click', (ev) => {
      if (ev.target === this.el.tour) this.closeTour(true);
    });
    window.addEventListener('keydown', (ev) => {
      if (!this._tourOpen) return;
      if (ev.key === 'Escape') {
        ev.preventDefault();
        this.closeTour(true);
      } else if (ev.key === 'ArrowRight' && this._tourStep < 2) {
        ev.preventDefault();
        this._tourStep += 1;
        this._renderTourStep();
      } else if (ev.key === 'ArrowLeft' && this._tourStep > 0) {
        ev.preventDefault();
        this._tourStep -= 1;
        this._renderTourStep();
      } else if (ev.key === 'Tab') {
        const focusables = Array.from(this.el.tour.querySelectorAll('button:not([disabled])'));
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (ev.shiftKey && document.activeElement === first) {
          ev.preventDefault();
          last.focus();
        } else if (!ev.shiftKey && document.activeElement === last) {
          ev.preventDefault();
          first.focus();
        }
      }
    });

    this.el.viewModeSelect.addEventListener('change', () => {
      if (this.renderer.splitEnabled && Number(this.el.viewModeSelect.value) !== 0) {
        this.setSplitEnabled(false);
      }
      this.renderer.viewMode = Number(this.el.viewModeSelect.value);
      this.renderer.render(this.sim);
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
      this.el.mCascades.textContent = `${this.renderer.cascadeCount} ${this.i18n.t('levelsUnit')}`;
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

    this._reducedMotionQuery?.addEventListener?.('change', (ev) => {
      this._prefersReducedMotion = Boolean(ev.matches);
    });
  }

  loadDiorama(id, { syncUrl = true, reseed = false } = {}) {
    if (reseed) this.sim.reseed(this.seed);
    this.currentScene = id;
    this.sim.loadDiorama(id);
    this._syncSceneChips();
    this.el.mRenderer.textContent = this.i18n.t(this.renderer.modeKey);
    this.el.mCascades.textContent = `${this.renderer.cascadeCount} ${this.i18n.t('levelsUnit')}`;
    this.el.mParticles.textContent = this.sim.activeCount.toLocaleString(this.i18n.lang === 'en' ? 'en-US' : 'es-ES');
    this.renderer.render(this.sim);
    if (syncUrl) this._syncUrl();
  }

  setLanguage(lang, { syncUrl = true } = {}) {
    this.i18n.setLang(lang);
    document.documentElement.lang = this.i18n.lang;
    document.title = this.i18n.t('docTitle');
    this.el.btnLang.textContent = this.i18n.lang === 'es' ? 'ES / en' : 'es / EN';

    applyI18n(
      document,
      (k) => this.i18n.t(k),
      (k) => k === 'themeDark' || k === 'themeLight' || k === 'btnShare',
    );

    this.el.btnTheme.textContent = this.theme === 'dark' ? this.i18n.t('themeLight') : this.i18n.t('themeDark');
    this.el.btnShare.textContent = this._shareCopied ? this.i18n.t('shareCopied') : this.i18n.t('btnShare');
    if (this._toastKey && !this.el.copyToast.hidden) {
      this.el.copyToast.textContent = this.i18n.t(this._toastKey);
    }
    this.el.btnPlayPause.textContent = this.isPaused ? this.i18n.t('btnPlay') : this.i18n.t('btnPause');
    this.el.btnSplitCompare.textContent = this.renderer.splitEnabled
      ? this.i18n.t('btnSplitClose')
      : this.i18n.t('btnSplitCompare');
    this.el.btnToggleLessons.textContent = this.lessonsVisible
      ? this.i18n.t('btnHideLessons')
      : this.i18n.t('btnShowLessons');
    this.el.mCascades.textContent = `${this.renderer.cascadeCount} ${this.i18n.t('levelsUnit')}`;
    this.el.mRenderer.textContent = this.i18n.t(this.renderer.modeKey);
    this.el.mParticles.textContent = this.sim.activeCount.toLocaleString(this.i18n.lang === 'en' ? 'en-US' : 'es-ES');

    this._selectLesson(this.activeLesson, { syncUrl: false });
    this._buildPalette();
    this._buildLightSwatches();
    this._renderTourStep();
    if (syncUrl) this._syncUrl();
  }

  setTheme(theme, { syncUrl = true } = {}) {
    this.theme = theme === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', this.theme);
    this.renderer.dark = this.theme === 'dark';
    this.el.btnTheme.textContent = this.theme === 'dark' ? this.i18n.t('themeLight') : this.i18n.t('themeDark');
    if (syncUrl) this._syncUrl();
  }

  _startLoop() {
    const tick = (now) => {
      this._frameCounter += 1;
      const shouldStep = !this.isPaused && (!this._prefersReducedMotion || (this._frameCounter % 4 === 0));
      if (shouldStep) {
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
