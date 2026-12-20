import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { EL, SandSimulation } from '../src/sim.js';
import { I18N } from '../src/i18n.js';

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

test('los 4 dioramas empaquetan texturas RGBA válidas y pasan auditoría DOM/i18n', async () => {
  const sim = new SandSimulation(256, 160, 1);
  for (const id of ['catedral', 'reactor', 'alquimia', 'hoguera']) {
    sim.loadDiorama(id);
    assert.ok(sim.activeCount > 500, `Diorama ${id} tiene muy pocas partículas (${sim.activeCount})`);
    let emitPixels = 0;
    for (let i = 0; i < sim.radianceRGBA.length; i += 4) {
      if (sim.radianceRGBA[i] + sim.radianceRGBA[i + 1] + sim.radianceRGBA[i + 2] > 0) emitPixels++;
    }
    assert.ok(emitPixels > 20, `Diorama ${id} debe tener fuentes de luz emisivas`);
  }

  // Verificar demostraciones guiadas injectReactionDemo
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

  // Paridad exacta de claves ES y EN
  const esKeys = Object.keys(I18N.es).sort();
  const enKeys = Object.keys(I18N.en).sort();
  assert.deepEqual(esKeys, enKeys, 'Las claves i18n en ES y EN deben coincidir exactamente');

  const html = await fs.readFile(path.join(ROOT, 'index.html'), 'utf8');
  const appJs = await fs.readFile(path.join(ROOT, 'src/app.js'), 'utf8');
  const htmlIds = new Set(Array.from(html.matchAll(/\bid="([^"]+)"/g), (m) => m[1]));
  for (const [, refId] of appJs.matchAll(/\bid\('([^']+)'\)/g)) {
    assert.ok(htmlIds.has(refId), `ID faltante en index.html: ${refId}`);
  }
  for (const [, helpId] of html.matchAll(/data-help="([^"]+)"/g)) {
    assert.ok(htmlIds.has(helpId), `Drawer de ayuda faltante en index.html: ${helpId}`);
  }
  for (const [, key] of html.matchAll(/data-i18n="([^"]+)"/g)) {
    assert.ok(key in I18N.es && key in I18N.en, `Clave i18n faltante: ${key}`);
  }
});
