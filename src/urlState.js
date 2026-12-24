/**
 * Serialización y restauración de estado compartible en la URL (query/hash)
 * para Radiance Sand. Sin dependencias externas, 100% determinista y testeable.
 */

export const VALID_SCENES = [
  'catedral',
  'reactor',
  'alquimia',
  'hoguera',
  'cueva',
  'vitral',
  'lava',
];

const RECOGNIZED_PARAMS = [
  'view',
  'lang',
  'lesson',
  'scene',
  'seed',
  'split',
  'splitX',
  'theme',
  'hue',
];

function toSearchParams(search = '', hash = '') {
  const cleanSearch = String(search || '').replace(/^\?/, '');
  if (cleanSearch) return new URLSearchParams(cleanSearch);
  const cleanHash = String(hash || '').replace(/^#/, '');
  if (cleanHash && cleanHash.includes('=')) return new URLSearchParams(cleanHash);
  return new URLSearchParams();
}

/**
 * Devuelve true si la URL entrante contiene al menos un parámetro de estado explícito.
 * Se usa al arrancar (antes de replaceState) para saltar el tour de bienvenida automáticamente.
 */
export function hasExplicitUrlParams(search = '', hash = '') {
  const params = toSearchParams(search, hash);
  return RECOGNIZED_PARAMS.some((k) => params.has(k));
}

/**
 * Parsea y valida los parámetros de estado desde query o hash.
 * Solo incluye campos válidos presentes en la URL.
 */
export function parseUrlState(search = '', hash = '') {
  const params = toSearchParams(search, hash);
  const out = {};

  const view = params.get('view');
  if (view === 'guided' || view === 'lab') out.view = view;

  const lang = params.get('lang');
  if (lang === 'es' || lang === 'en') out.lang = lang;

  if (params.has('lesson')) {
    const n = Number.parseInt(params.get('lesson'), 10);
    if (Number.isFinite(n) && n >= 0 && n <= 4) out.lesson = n;
  }

  const scene = params.get('scene');
  if (scene && VALID_SCENES.includes(scene)) out.scene = scene;

  if (params.has('seed')) {
    const s = Number.parseInt(params.get('seed'), 10);
    if (Number.isFinite(s) && s > 0) out.seed = s >>> 0;
  }

  if (params.has('split')) {
    const raw = params.get('split');
    if (raw === '1' || raw === 'true') {
      out.split = true;
    } else if (raw === '0' || raw === 'false') {
      out.split = false;
    } else {
      const f = Number.parseFloat(raw);
      if (Number.isFinite(f) && f > 0 && f < 1) {
        out.split = true;
        out.splitX = Math.max(0.06, Math.min(0.94, f));
      }
    }
  }

  if (params.has('splitX')) {
    const fx = Number.parseFloat(params.get('splitX'));
    if (Number.isFinite(fx)) {
      out.splitX = Math.max(0.06, Math.min(0.94, fx));
    }
  }

  const theme = params.get('theme');
  if (theme === 'dark' || theme === 'light') out.theme = theme;

  if (params.has('hue')) {
    const h = Number.parseInt(params.get('hue'), 10);
    if (Number.isFinite(h)) {
      out.hue = Math.max(0, Math.min(255, h));
    }
  }

  return out;
}

/**
 * Serializa el estado actual de la aplicación a una cadena de query limpia (`?view=...`).
 */
export function serializeUrlState(state) {
  const params = new URLSearchParams();
  params.set('view', state.view === 'lab' ? 'lab' : 'guided');
  params.set('lang', state.lang === 'en' ? 'en' : 'es');
  params.set('scene', VALID_SCENES.includes(state.scene) ? state.scene : 'catedral');
  if (Number.isFinite(state.seed) && state.seed > 0) {
    params.set('seed', String(state.seed >>> 0));
  }
  const lesson = Math.max(0, Math.min(4, Number.parseInt(state.lesson ?? 0, 10) || 0));
  params.set('lesson', String(lesson));

  if (state.split) {
    params.set('split', '1');
    const sx = Math.max(0.06, Math.min(0.94, Number(state.splitX ?? 0.5)));
    params.set('splitX', sx.toFixed(2));
  } else {
    params.set('split', '0');
  }

  if (state.theme === 'light') {
    params.set('theme', 'light');
  }
  if (Number.isFinite(state.hue) && state.hue !== 200) {
    params.set('hue', String(Math.max(0, Math.min(255, Math.round(state.hue)))));
  }

  return `?${params.toString()}`;
}

/**
 * Construye una URL completa compartible manteniendo origin y pathname.
 */
export function buildShareUrl(locationLike, state) {
  const origin = locationLike?.origin && locationLike.origin !== 'null' ? locationLike.origin : '';
  const pathname = locationLike?.pathname || '/';
  return `${origin}${pathname}${serializeUrlState(state)}`;
}
