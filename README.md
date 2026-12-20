# Radiance Sand

[**Abrir el simulador**](https://andres-dlt.github.io/radiance-sand/) · [Simulación](src/sim.js) · [Shaders](src/renderer.js) · [Pruebas](test/sand.test.mjs)

Dibuja una lámpara de fósforo y coloca delante una pared. ¿Qué cambia si sustituyes la piedra por vidrio? Radiance Sand permite estudiar **cómo la materia emite, filtra y bloquea la luz** en una cuadrícula de píxeles. Es un laboratorio para aprender gráficos en tiempo real y autómatas celulares desde el navegador.

## Prueba una hipótesis con la escena en pausa

1. Pulsa **Pausar** y **Limpiar**. Pinta un punto grande de **Fósforo** y, a su lado, una línea vertical de **Piedra**. Deja algo de espacio entre ambos.
2. En **Vista óptica**, cambia de **Albedo sin luz** a **Solo Radiancia GI**. En la primera vista verás el color del material. En la segunda podrás distinguir la zona iluminada y la sombra detrás del muro.
3. Pinta **Vidrio** sobre el centro de la línea y elige **Opacidad óptica**. El vidrio bloquea menos luz que la piedra. Vuelve a **Combinado (GI)** para observar la luz filtrada a través de la abertura.
4. Agrega **Arena** en la parte superior y pulsa **+1 paso** varias veces. Podrás seguir la caída grano a grano sin perder la iluminación de referencia.

Las cuatro vistas requieren **WebGL2**. Si el navegador solo ofrece Canvas 2D, la aplicación dibuja el color base de las celdas. Puedes usar el pincel con el dedo o el ratón y borrar con el botón derecho.

## De una celda a la imagen final

```mermaid
flowchart LR
  A["Pincel o diorama"] --> B["Reglas de vecindad en CPU"]
  B --> C["Color del material"]
  B --> D["Emisión y opacidad"]
  D --> E["Cascadas de luz en GPU"]
  C --> E
  C --> F["Composición y tono ACES"]
  E --> F
```

| Componente | Decisión de diseño |
| --- | --- |
| [Simulación en JavaScript](src/sim.js) | Cada celda representa un material. Las reglas locales resuelven movimiento y reacciones. Dos texturas RGBA separan el color base de la emisión y la opacidad. |
| [WebGL2 y GLSL ES 3.00](src/renderer.js) | Entre dos y cuatro *Radiance Cascades* estiman la luz en intervalos de distancia. Cada nivel lejano usa una cuadrícula más pequeña. La pasada cercana integra el resultado del nivel anterior. |
| [Composición](src/renderer.js) | La radiancia de alto rango dinámico se codifica en texturas `RGBA8`. El mapeo tonal ACES comprime los brillos para mostrarlos en pantalla. |
| [Interacción](src/app.js) | El pincel, la pausa y el avance por pasos controlan el estado físico. Los ajustes de luz ambiente, intensidad GI y cascadas permiten comparar imágenes de ese mismo estado. |

Para estudiar el coste del cálculo, mantén la simulación en pausa y alterna entre dos y cuatro cascadas. El número de pasadas cambia con ese ajuste. La fluidez depende de la GPU y del navegador.

## Cuatro escenas para explorar los doce materiales

| Diorama | Qué observar |
| --- | --- |
| Catedral de Arena y Vidrio | La **arena** cae por gravedad. El **vidrio** filtra la luz del **fósforo**, una fuente estable. |
| Reactor de Pólvora y Rayos | La **electricidad** o el **fuego** encienden la **pólvora**. La reacción en cadena produce destellos y **humo**. |
| Cámara de Ácido y Lava | El **ácido** corroe la **piedra** y el vidrio lo contiene. Al contactar el **agua** con la **lava**, la simulación genera piedra y representa el vapor con celdas de humo. |
| Hoguera Nocturna | La **madera** arde y la iluminación cambia mientras el fuego se consume. |

Las reacciones son reglas visuales discretas. Los parámetros del simulador carecen de calibración química. La interfaz ofrece [español e inglés](src/i18n.js) y temas claro y oscuro.

## Ejecución local y verificación

El proyecto usa módulos JavaScript sin dependencias externas. Desde la raíz, con Node.js 22 o posterior, npm y Python 3, ejecuta lo siguiente.

```bash
npm test
npm run serve
```

Abre [localhost:8767](http://localhost:8767). Si tu instalación de Python se llama `python`, usa `python -m http.server 8767` en lugar de `npm run serve`.

La [suite](test/sand.test.mjs) fija la semilla en `7` y suelta un grano en `(16, 4)` dentro de una cuadrícula de 32 × 32. Tras 40 pasos debe estar en `(16, 31)`. También comprueba las reacciones, los datos de las texturas de los cuatro dioramas y la correspondencia de controles y traducciones. Para validar los shaders en una GPU concreta, repite la prueba de la lámpara en el navegador.

## Licencia

[MIT](LICENSE) — © 2026 Andres De La Torre F.
