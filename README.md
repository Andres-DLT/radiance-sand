# Radiance Sand

Sandbox interactivo de **física y química de píxeles** combinado con **Iluminación Global
2D en tiempo real mediante Radiance Cascades** implementado desde cero en shaders WebGL2
(GLSL ES 3.00), sin librerías externas.

**▶ Pruébalo en vivo: https://andres-dlt.github.io/radiance-sand/**

## Qué incluye

- **12 elementos físicos y químicos** ([`src/sim.js`](src/sim.js)): Arena, Agua, Fuego,
  Humo, Ácido, Electricidad, Pólvora, Vidrio, Madera, Piedra, Lava y Fósforo.
  - Fuego / Rayos + Pólvora → detonación en cadena con destello de luz y humo.
  - Agua + Lava → piedra sólida + vapor.
  - Ácido corroe piedra, arena, madera y pólvora, pero es contenido por el Vidrio.
  - Vidrio transmite y tiñe la luz; Piedra y Madera proyectan penumbras suaves.
- **Radiance Cascades 2D en WebGL2** ([`src/renderer.js`](src/renderer.js)): pipeline de
  2 a 4 cascadas jerárquicas con fusión del campo lejano al cercano, codificación HDR
  compatible con FBO `RGBA8`, mapeo tonal ACES y 4 vistas ópticas (*Combinado GI*, *Solo
  Radiancia*, *Albedo crudo* y *Opacidad óptica*).
- **4 dioramas instantáneos**: *Catedral de Arena y Vidrio*, *Reactor de Pólvora y Rayos*,
  *Cámara de Ácido y Lava* y *Hoguera Nocturna*, más modo **Oscuro / Claro** y **ES / EN**.

## Uso local y pruebas

```bash
npm test      # pruebas de física, reacciones químicas, dioramas y auditoría DOM/i18n
npm run serve # abre http://localhost:8767
```

## Licencia

[MIT](LICENSE) — © 2026 Andres De La Torre F.
