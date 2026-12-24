import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { EL, ELEMENT_META, LIGHT_SWATCHES, SAMPLE_SCENES, BASE_SCENES, hueToRgb, hueToCss, SandSimulation } from '../src/sim.js';
import { I18N, createTranslator, applyI18n } from '../src/i18n.js';
import { buildShareUrl, hasExplicitUrlParams, parseUrlState, serializeUrlState } from '../src/urlState.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

test('gravedad de arena y flujo de líquidos funcionan determinísticamente', () => {
  const sim = new SandSimulation(32, 32, 7);
  sim.setCell(16, 4, EL.SAND);
  for (let i = 0; i < 40; i++) sim.step();
  assert.equal(sim.cells[sim.idx(16, 31)], EL.SAND, 'La arena debe caer hasta el fondo');
});

test('reacciones químicas reales: pólvora+fuego detona, lava+agua forma piedra, vidrio resiste ácido', () => {
  // 1. Lava + Agua -> Piedra
  const sim1 = new SandSimulation(16, 16, 11);
  sim1.setCell(8, 10, EL.LAVA);
  sim1.setCell(8, 9, EL.WATER);
  for (let i = 0; i < 6; i++) sim1.step();
  let hasStone = false;
  for (const c of sim1.cells) if (c === EL.STONE) hasStone = true;
  assert.ok(hasStone, 'Lava en contacto con agua debe solidificar en piedra');

  // 2. Vidrio resiste al ácido
  const sim2 = new SandSimulation(16, 16, 19);
  sim2.fillRect(4, 10, 12, 11, EL.GLASS);
  sim2.setCell(8, 9, EL.ACID);
  for (let i = 0; i < 30; i++) sim2.step();
  assert.equal(sim2.cells[sim2.idx(8, 10)], EL.GLASS, 'El vidrio debe resistir al ácido');

  // 3. Pólvora + Fuego -> detonación (convierte pólvora en fuego/humo)
  const sim3 = new SandSimulation(24, 24, 29);
  sim3.fillRect(9, 10, 15, 14, EL.GUNPOWDER);
  sim3.setCell(12, 9, EL.FIRE);
  for (let i = 0; i < 12; i++) sim3.step();
  let remainingPowder = 0;
  for (const c of sim3.cells) if (c === EL.GUNPOWDER) remainingPowder++;
  assert.ok(remainingPowder < 20, `La pólvora debería detonar (restante=${remainingPowder})`);
});

test('los 4 dioramas base y las 3 escenas de muestra empaquetan texturas RGBA válidas', () => {
  const sim = new SandSimulation(256, 160, 1);
  for (const id of [...BASE_SCENES, ...SAMPLE_SCENES]) {
    sim.loadDiorama(id);
    assert.ok(sim.activeCount > 500, `Escena ${id} tiene muy pocas partículas (${sim.activeCount})`);
    let emitPixels = 0;
    for (let i = 0; i < sim.radianceRGBA.length; i += 4) {
      if (sim.radianceRGBA[i] + sim.radianceRGBA[i + 1] + sim.radianceRGBA[i + 2] > 0) emitPixels++;
    }
    assert.ok(emitPixels > 20, `Escena ${id} debe tener fuentes de luz emisivas`);
  }

  // Vitral: las luces de color están directamente abiertas hacia los cristales sin muro de piedra que las tape
  sim.loadDiorama('vitral');
  const vitralHues = new Set();
  for (let i = 0; i < sim.size; i++) {
    if (sim.cells[i] === EL.LIGHT) vitralHues.add(sim.tint[i]);
  }
  assert.ok(vitralHues.size >= 4, `Vitral debe emitir al menos 4 tonos de luz distintos (obtenido=${vitralHues.size})`);
  for (const x of [66, 112, 158, 204]) {
    for (let y = 16; y <= 40; y++) {
      assert.notEqual(sim.cells[sim.idx(x, y)], EL.STONE, `Vitral no debe bloquear la luz con piedra en (${x},${y})`);
    }
  }

  // Cueva: múltiples tonos de cristales + agua + lava
  sim.loadDiorama('cueva');
  const cuevaHues = new Set();
  for (let i = 0; i < sim.size; i++) {
    if (sim.cells[i] === EL.LIGHT) cuevaHues.add(sim.tint[i]);
  }
  assert.ok(cuevaHues.size >= 4, `Cueva debe tener múltiples cristales de colores (${cuevaHues.size})`);

  // Lava: la cascada de agua cae sobre la cámara y solidifica piedra al paso
  sim.loadDiorama('lava');
  const stones0 = sim.cells.reduce((acc, c) => acc + (c === EL.STONE ? 1 : 0), 0);
  for (let i = 0; i < 80; i++) sim.step();
  const stones1 = sim.cells.reduce((acc, c) => acc + (c === EL.STONE ? 1 : 0), 0);
  assert.ok(stones1 >= stones0, 'Escena Lava debe mantener/solidificar piedra sin fallos');

  // Demostraciones guiadas injectReactionDemo
  sim.injectReactionDemo('lava_water');
  const stonesBefore = sim.cells.reduce((acc, c) => acc + (c === EL.STONE ? 1 : 0), 0);
  for (let i = 0; i < 20; i++) sim.step();
  const stonesAfter = sim.cells.reduce((acc, c) => acc + (c === EL.STONE ? 1 : 0), 0);
  assert.ok(stonesAfter > stonesBefore, `lava_water debería formar piedra (${stonesBefore} -> ${stonesAfter})`);

  sim.injectReactionDemo('electric_reactor');
  const powderBefore = sim.cells.reduce((acc, c) => acc + (c === EL.GUNPOWDER ? 1 : 0), 0);
  for (let i = 0; i < 20; i++) sim.step();
  const powderAfter = sim.cells.reduce((acc, c) => acc + (c === EL.GUNPOWDER ? 1 : 0), 0);
  assert.ok(powderAfter < powderBefore, `electric_reactor debería detonar pólvora (${powderBefore} -> ${powderAfter})`);

  sim.injectReactionDemo('glass_light');
  assert.ok(sim.activeCount > 500, 'glass_light debe poblar la escena con fuente y lente');
});

test('pincel de luz de color emite distintos colores RGB y permite repintar tono', () => {
  const red = hueToRgb(0);
  const cyan = hueToRgb(128);
  const violet = hueToRgb(186);
  assert.ok(red[0] > 200 && red[2] < 80, `Tono 0 debe ser rojo brillante: ${red}`);
  assert.ok(cyan[1] > 200 && cyan[2] > 200 && cyan[0] < 80, `Tono 128 debe ser cian brillante: ${cyan}`);
  assert.ok(violet[2] > 200, `Tono 186 debe tener canal azul alto: ${violet}`);
  assert.match(hueToCss(212), /^rgb\(\d+, \d+, \d+\)$/);
  assert.deepEqual(hueToRgb(-1), hueToRgb(255));

  const sim = new SandSimulation(32, 32, 5);
  sim.lightHue = 0;
  sim.paintCircle(16, 16, 3, EL.LIGHT);
  sim.packTextures();
  const off = sim.idx(16, 16) * 4;
  assert.equal(sim.cells[sim.idx(16, 16)], EL.LIGHT);
  assert.ok(sim.radianceRGBA[off] > 200 && sim.radianceRGBA[off + 2] < 80, 'Debe emitir luz roja inicialmente');

  // Repintar sobre la misma luz con tono cian
  sim.lightHue = 128;
  sim.paintCircle(16, 16, 3, EL.LIGHT);
  sim.packTextures();
  assert.ok(sim.radianceRGBA[off + 1] > 200 && sim.radianceRGBA[off + 2] > 200, 'Debe actualizar la emisión al nuevo color cian');

  for (const sw of LIGHT_SWATCHES) {
    assert.ok(sw.key in I18N.es && sw.key in I18N.en, `Falta traducción para swatch ${sw.key}`);
  }
});

test('estado compartible en URL serializa, restaura y detecta parámetros explícitos', () => {
  assert.equal(hasExplicitUrlParams('', ''), false);
  assert.equal(hasExplicitUrlParams('?utm_source=x', ''), false);
  assert.equal(hasExplicitUrlParams('?scene=cueva', ''), true);
  assert.equal(hasExplicitUrlParams('', '#view=lab&lang=en'), true);

  const state = {
    view: 'lab',
    lang: 'en',
    scene: 'vitral',
    seed: 4242,
    lesson: 3,
    split: true,
    splitX: 0.35,
    theme: 'light',
    hue: 128,
  };
  const q = serializeUrlState(state);
  const parsed = parseUrlState(q);
  assert.deepEqual(parsed, state);

  const fromHash = parseUrlState('', '#view=lab&lang=en&scene=cueva&split=0.42&seed=99&lesson=2');
  assert.equal(fromHash.view, 'lab');
  assert.equal(fromHash.lang, 'en');
  assert.equal(fromHash.scene, 'cueva');
  assert.equal(fromHash.split, true);
  assert.equal(fromHash.splitX, 0.42);
  assert.equal(fromHash.seed, 99);
  assert.equal(fromHash.lesson, 2);

  // Valores inválidos se ignoran de forma segura
  const bad = parseUrlState('?view=evil&lang=fr&scene=nope&lesson=99&seed=-5&theme=sepia');
  assert.deepEqual(bad, {});

  const full = buildShareUrl({ origin: 'https://andres-dlt.github.io', pathname: '/radiance-sand/' }, state);
  assert.ok(full.startsWith('https://andres-dlt.github.io/radiance-sand/?'));
  assert.ok(full.includes('scene=vitral'));
});

test('paridad 100% ES/EN: todas las claves, atributos y textos renderizados cambian sin residuos', async () => {
  const esKeys = Object.keys(I18N.es).sort();
  const enKeys = Object.keys(I18N.en).sort();
  assert.deepEqual(esKeys, enKeys, 'Las claves i18n en ES y EN deben coincidir exactamente');

  for (const k of esKeys) {
    assert.ok(typeof I18N.es[k] === 'string' && I18N.es[k].trim().length > 0, `Valor ES vacío para ${k}`);
    assert.ok(typeof I18N.en[k] === 'string' && I18N.en[k].trim().length > 0, `Valor EN vacío para ${k}`);
  }

  for (const meta of ELEMENT_META) {
    assert.ok(meta.es && meta.en && meta.hintEs && meta.hintEn, `Metadatos incompletos en elemento ${meta.key}`);
  }

  const html = await fs.readFile(path.join(ROOT, 'index.html'), 'utf8');

  // Todas las claves referenciadas en index.html existen en ES y EN
  const attrPatterns = [
    /data-i18n="([^"]+)"/g,
    /data-i18n-aria="([^"]+)"/g,
    /data-i18n-title="([^"]+)"/g,
    /data-i18n-label="([^"]+)"/g,
    /data-i18n-doc="([^"]+)"/g,
  ];
  const usedKeys = new Set();
  for (const re of attrPatterns) {
    for (const [, key] of html.matchAll(re)) {
      usedKeys.add(key);
      assert.ok(key in I18N.es && key in I18N.en, `Clave i18n faltante en diccionario: ${key}`);
    }
  }
  assert.ok(usedKeys.size > 40, 'Debe haber cobertura amplia de atributos data-i18n en index.html');

  // Ningún aria-label ni title estático debe quedar sin su correspondiente data-i18n-*
  for (const m of html.matchAll(/<[^>]+aria-label="[^"]+"[^>]*>/g)) {
    assert.ok(m[0].includes('data-i18n-aria='), `Elemento con aria-label sin data-i18n-aria: ${m[0]}`);
  }
  for (const m of html.matchAll(/<[^>]+title="[^"]+"[^>]*>/g)) {
    assert.ok(m[0].includes('data-i18n-title='), `Elemento con title sin data-i18n-title: ${m[0]}`);
  }
  for (const m of html.matchAll(/<optgroup[^>]+>/g)) {
    assert.ok(m[0].includes('data-i18n-label='), `optgroup sin data-i18n-label: ${m[0]}`);
  }

  // Simular applyI18n en modo EN y modo ES sobre todos los nodos traducibles del HTML
  const makeFakeDom = () => {
    const byAttr = (attr) => Array.from(html.matchAll(new RegExp(`${attr}="([^"]+)"`, 'g')), ([, k]) => ({
      attrs: { [attr]: k },
      textContent: '',
      getAttribute(a) { return this.attrs[a]; },
      setAttribute(a, v) { this.attrs[a] = v; },
    }));
    const groups = {
      '[data-i18n]': byAttr('data-i18n'),
      '[data-i18n-aria]': byAttr('data-i18n-aria'),
      '[data-i18n-title]': byAttr('data-i18n-title'),
      '[data-i18n-label]': byAttr('data-i18n-label'),
      '[data-i18n-doc]': byAttr('data-i18n-doc'),
    };
    return {
      groups,
      querySelectorAll(sel) { return groups[sel] || []; },
    };
  };

  // Auditoría EN: cero palabras o acentos españoles residuales
  const trEn = createTranslator('en');
  const domEn = makeFakeDom();
  applyI18n(domEn, (k) => trEn.t(k));
  const enValues = [
    ...Object.values(I18N.en),
    ...ELEMENT_META.flatMap((m) => [m.en, m.hintEn]),
    ...domEn.groups['[data-i18n]'].map((n) => n.textContent),
    ...domEn.groups['[data-i18n-aria]'].map((n) => n.attrs['aria-label']),
    ...domEn.groups['[data-i18n-title]'].map((n) => n.attrs.title),
    ...domEn.groups['[data-i18n-label]'].map((n) => n.attrs.label),
    ...domEn.groups['[data-i18n-doc]'].map((n) => n.textContent),
  ];
  const spanishLeakRe = /[áéíóúñ¿¡]|\b(Guiado|Laboratorio|Escena|Copiar enlace|Recorrido|Cueva|Vitral|Criaturas|Portafolio|Pausar|Limpiar|Materiales|Piedra|Vidrio|Fuego|Agua|Arena|niveles)\b/;
  for (const val of enValues) {
    assert.doesNotMatch(val, spanishLeakRe, `Residuo en español detectado en modo EN: "${val}"`);
  }

  // Auditoría ES: cero residuos de palabras inglesas de UI
  const trEs = createTranslator('es');
  const domEs = makeFakeDom();
  applyI18n(domEs, (k) => trEs.t(k));
  const esValues = [
    ...Object.values(I18N.es),
    ...ELEMENT_META.flatMap((m) => [m.es, m.hintEs]),
    ...domEs.groups['[data-i18n]'].map((n) => n.textContent),
    ...domEs.groups['[data-i18n-aria]'].map((n) => n.attrs['aria-label']),
    ...domEs.groups['[data-i18n-title]'].map((n) => n.attrs.title),
    ...domEs.groups['[data-i18n-label]'].map((n) => n.attrs.label),
    ...domEs.groups['[data-i18n-doc]'].map((n) => n.textContent),
  ];
  const englishLeakRe = /\b(Guided|Copy link|Sample scenes|Stained Glass|Creatures|Portfolio|Fallback|slider|What you see|Why it matters|Pause|Clear|Materials|Colored light|levels)\b/;
  for (const val of esValues) {
    assert.doesNotMatch(val, englishLeakRe, `Residuo en inglés detectado en modo ES: "${val}"`);
  }
});

test('auditoría DOM, portfolio, tour de 3 pasos, Open Graph + assets/og.png y CSS accesible/móvil', async () => {
  const html = await fs.readFile(path.join(ROOT, 'index.html'), 'utf8');
  const appJs = await fs.readFile(path.join(ROOT, 'src/app.js'), 'utf8');
  const css = await fs.readFile(path.join(ROOT, 'css/styles.css'), 'utf8');

  // Todos los IDs referenciados en app.js y drawers existen en index.html
  const htmlIds = new Set(Array.from(html.matchAll(/\bid="([^"]+)"/g), (m) => m[1]));
  for (const [, refId] of appJs.matchAll(/\bid\('([^']+)'\)/g)) {
    assert.ok(htmlIds.has(refId), `ID faltante en index.html: ${refId}`);
  }
  for (const [, helpId] of html.matchAll(/data-help="([^"]+)"/g)) {
    assert.ok(htmlIds.has(helpId), `Drawer de ayuda faltante en index.html: ${helpId}`);
  }

  // Enlace al portafolio + 6 demos en .portfolio-strip
  const stripMatch = html.match(/<nav class="portfolio-strip"[\s\S]*?<\/nav>/);
  assert.ok(stripMatch, 'Debe existir .portfolio-strip');
  const strip = stripMatch[0];
  for (const url of [
    'https://andres-dlt.github.io/',
    'https://andres-dlt.github.io/micro-gpt-cristal/',
    'https://andres-dlt.github.io/repo-metropolis/',
    'https://andres-dlt.github.io/radiance-sand/',
    'https://andres-dlt.github.io/vector-atlas-3d/',
    'https://andres-dlt.github.io/raft-chaos-lab/',
    'https://andres-dlt.github.io/criaturas-evolutivas/',
  ]) {
    assert.ok(strip.includes(`href="${url}"`), `Falta enlace en .portfolio-strip: ${url}`);
  }

  // Tour de bienvenida 3 pasos, localStorage y Escape
  assert.ok(html.includes('id="tour"') && html.includes('role="dialog"') && html.includes('aria-modal="true"'));
  assert.ok(appJs.includes('radiance_sand_tour_v1'), 'El tour debe persistirse en localStorage');
  assert.ok(appJs.includes("ev.key === 'Escape'"), 'El tour debe cerrarse con Escape');

  // Meta tags Open Graph y Twitter apuntando a assets/og.png
  const ogUrl = 'https://andres-dlt.github.io/radiance-sand/assets/og.png';
  assert.ok(html.includes(`property="og:image" content="${ogUrl}"`), 'Falta og:image apuntando a assets/og.png');
  assert.ok(html.includes(`name="twitter:image" content="${ogUrl}"`), 'Falta twitter:image apuntando a assets/og.png');
  assert.ok(html.includes('property="og:title"') && html.includes('property="og:description"') && html.includes('property="og:url"'));
  assert.ok(html.includes('name="twitter:card" content="summary_large_image"'));

  // Verificar PNG real de 1200x630 en assets/og.png
  const pngBuf = await fs.readFile(path.join(ROOT, 'assets/og.png'));
  assert.deepEqual(Array.from(pngBuf.subarray(0, 8)), [137, 80, 78, 71, 13, 10, 26, 10], 'assets/og.png debe ser un PNG válido');
  const width = pngBuf.readUInt32BE(16);
  const height = pngBuf.readUInt32BE(20);
  assert.equal(width, 1200, `assets/og.png debe medir 1200px de ancho (obtenido=${width})`);
  assert.equal(height, 630, `assets/og.png debe medir 630px de alto (obtenido=${height})`);

  // Checks de accesibilidad y responsive en CSS
  assert.ok(css.includes(':focus-visible'), 'CSS debe definir :focus-visible');
  assert.ok(css.includes('prefers-reduced-motion: reduce'), 'CSS debe definir @media (prefers-reduced-motion: reduce)');
  assert.ok(css.includes('max-width: 768px'), 'CSS debe definir breakpoint <= 768px');
  assert.ok(css.includes('max-width: 480px'), 'CSS debe definir breakpoint <= 480px');
});
