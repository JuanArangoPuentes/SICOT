// Configuración común de las pruebas de Vitest.
//
// `jest-dom` añade aserciones que describen intención en vez de estructura
// (`toBeInTheDocument`, `toBeDisabled`, `toHaveAccessibleName`), lo que hace
// que una prueba fallida diga qué dejó de funcionar para el usuario y no qué
// nodo del DOM cambió.

import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import axe from 'axe-core'
import { afterEach, beforeEach, vi } from 'vitest'

/**
 * Las reglas de axe que en jsdom no dicen nada: no hay colores calculados
 * (el contraste lo comprueba prefs.test.tsx con los valores de cada tema) y
 * una prueba de componente monta un trozo de pantalla, sin los puntos de
 * referencia (`main`, `nav`) de la página entera.
 */
const AXE_SIN_SENTIDO_EN_JSDOM = { 'color-contrast': { enabled: false }, region: { enabled: false } }

/**
 * Lo que quedó en pantalla al terminar cada prueba pasa por axe, y una
 * infracción hace fallar la prueba. Así una prueba que no trata de
 * accesibilidad también la vigila: el 24-12-2026, la primera pasada sobre las
 * 1024 pruebas encontró títulos que saltaban del h1 al h3 en las tres pantallas
 * y puntos de estado cuyo aria-label ningún lector leía.
 */
async function sinInfraccionesDeAccesibilidad() {
  if (!document.body.innerHTML.trim()) return
  const { violations } = await axe.run(document.body, { rules: AXE_SIN_SENTIDO_EN_JSDOM })
  if (violations.length === 0) return
  const detalle = violations
    .flatMap((v) => v.nodes.map((n) => `  ${v.id} (${v.impact}): ${n.html.slice(0, 160)}\n    ${v.help}`))
    .join('\n')
  throw new Error(`axe encontró problemas de accesibilidad en lo que dejó la prueba:\n${detalle}`)
}

afterEach(async () => {
  try {
    await sinInfraccionesDeAccesibilidad()
  } finally {
    // Desmonta lo montado en la prueba anterior. Sin esto, dos pruebas que
    // busquen el mismo texto encuentran dos coincidencias y fallan por un
    // motivo que no tiene nada que ver con lo que estaban comprobando.
    cleanup()
    vi.restoreAllMocks()
  }
})

beforeEach(() => {
  // Cada prueba arranca sin sesión guardada: el cliente HTTP y session.ts leen
  // localStorage, y una sesión heredada de otra prueba cambiaría el resultado.
  localStorage.clear()
})

// jsdom no implementa scrollIntoView: no tiene disposición ni ventana real que
// desplazar, así que el método sencillamente no existe en sus elementos.
//
// Se define aquí, y no en la prueba que se tropezó con él, porque no es una
// particularidad de esa prueba: cualquier vista que lleve el copiloto —o
// cualquier otra lista que se autodesplace— revienta igual en cuanto se monte.
// El panel del Supervisor lo usa para mantener a la vista el último mensaje del
// chat. Es una carencia del entorno de pruebas, no del componente.
if (!Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = function scrollIntoView() {}
}

// jsdom tampoco implementa matchMedia, por el mismo motivo: no tiene una
// ventana real cuyo ancho consultar. El armazón lo usa para saber si está en un
// teléfono, porque el rótulo de cada entrada de navegación no se oculta con CSS
// sino que no se renderiza, y esa decisión hay que tomarla en JavaScript.
//
// Se declara "no coincide": las pruebas de componente describen el
// comportamiento de escritorio, que es el que todas ellas afirman. El
// comportamiento en pantalla estrecha se comprueba en las pruebas de extremo a
// extremo con un viewport de teléfono de verdad, que es donde tiene sentido —
// una media query simulada no prueba que algo quepa en la pantalla.
if (!window.matchMedia) {
  window.matchMedia = (query: string): MediaQueryList =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }) as MediaQueryList
}
