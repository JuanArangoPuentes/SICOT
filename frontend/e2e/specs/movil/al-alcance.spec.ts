import { expect, test, type Page } from '@playwright/test'
import { abrir, PANTALLAS } from '../../fixtures/accesibilidad'
import { loginComo, type Rol } from '../../fixtures/auth'

// Lo que armazon.spec.ts no mide: que cada control se pueda TOCAR y que cada
// texto se pueda LEER en un teléfono.
//
// armazon.spec.ts comprueba que nada se sale del ancho de la pantalla. Eso no
// basta: un botón puede estar dentro del ancho y aun así quedar debajo de la
// fila de navegación fija o de un aviso, y entonces el dedo pulsa lo que está
// encima. Y un rótulo puede caber «a medias»: con `overflow: hidden` el
// navegador lo recorta sin dar ningún error, y el supervisor lee «Cargar evid»
// sin saber qué falta.
//
// Las dos medidas son hechos del navegador, no impresiones:
//
// - **Tapado:** se lleva cada control a la vista (como lo haría el dedo al
//   desplazar) y se pregunta al navegador qué elemento hay en su centro. Si es
//   otro, y probando arriba, al centro y abajo sigue siendo otro, el control
//   no se puede pulsar.
// - **Cortado:** un elemento con texto propio cuyo contenido es más ancho que
//   su caja y que recorta lo que sobra. Los puntos suspensivos cuentan como
//   corte si el texto completo no queda en `title` o en el nombre accesible:
//   con ellos el supervisor sabe que falta algo, pero no qué.

async function controlesTapados(page: Page) {
  return page.evaluate(async () => {
    const esperar = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    const describir = (el: Element) => {
      const texto = (el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ')
      return `${el.tagName.toLowerCase()} «${texto.slice(0, 40)}»`
    }
    const visible = (el: Element) => {
      const estilo = getComputedStyle(el)
      if (estilo.display === 'none' || estilo.visibility === 'hidden' || Number(estilo.opacity) === 0) return false
      const caja = el.getBoundingClientRect()
      return caja.width >= 1 && caja.height >= 1
    }
    const libre = (el: Element) => {
      const caja = el.getBoundingClientRect()
      const x = caja.left + caja.width / 2
      const y = caja.top + caja.height / 2
      if (x < 0 || y < 0 || x > window.innerWidth || y > window.innerHeight) return false
      const arriba = document.elementFromPoint(x, y)
      if (!arriba) return false
      if (el === arriba || el.contains(arriba)) return true
      // Una etiqueta que envuelve al campo también lo activa.
      if (arriba instanceof HTMLLabelElement && arriba.control === el) return true
      return false
    }

    const tapados: string[] = []
    const controles = Array.from(
      document.querySelectorAll(
        'button, a[href], input:not([type="hidden"]), select, textarea, [role="button"], [role="tab"]',
      ),
    ).filter(visible)
    for (const el of controles) {
      // Un control desactivado no se pulsa de todos modos.
      if ((el as HTMLButtonElement).disabled) continue
      let alcanzable = false
      for (const bloque of ['center', 'start', 'end'] as const) {
        el.scrollIntoView({ block: bloque, inline: 'nearest' })
        await esperar()
        if (libre(el)) {
          alcanzable = true
          break
        }
      }
      if (!alcanzable) {
        const caja = el.getBoundingClientRect()
        const encima = document.elementFromPoint(caja.left + caja.width / 2, caja.top + caja.height / 2)
        tapados.push(`${describir(el)} queda bajo ${encima ? describir(encima) : 'nada (fuera de la pantalla)'}`)
      }
    }
    return tapados
  })
}

async function textosCortados(page: Page) {
  return page.evaluate(() => {
    const cortados: string[] = []
    for (const el of Array.from(document.body.querySelectorAll('*'))) {
      // Solo elementos con texto propio: el contenedor de una tarjeta mide lo
      // mismo que sus hijos y no aporta nada.
      const textoPropio = Array.from(el.childNodes)
        .filter((n) => n.nodeType === Node.TEXT_NODE)
        .map((n) => n.textContent ?? '')
        .join('')
        .trim()
      if (!textoPropio) continue
      const estilo = getComputedStyle(el)
      if (estilo.display === 'none' || estilo.visibility === 'hidden') continue
      const caja = el.getBoundingClientRect()
      if (caja.width < 1 || caja.height < 1) continue
      const recorta = estilo.overflowX === 'hidden' || estilo.overflowX === 'clip'
      if (!recorta) continue
      if (el.scrollWidth <= el.clientWidth + 1) continue
      // Un texto oculto a propósito para lectores de pantalla (sr-only) mide
      // 1 px y está recortado por diseño.
      if (caja.width <= 2 || caja.height <= 2) continue
      const completo = el.getAttribute('title') || el.closest('[title]')?.getAttribute('title') || ''
      const nombre = el.closest('[aria-label]')?.getAttribute('aria-label') || ''
      if (estilo.textOverflow === 'ellipsis' && (completo.includes(textoPropio) || nombre.includes(textoPropio)))
        continue
      cortados.push(
        `${el.tagName.toLowerCase()} «${textoPropio.slice(0, 50)}» (${el.scrollWidth} px de texto en ${el.clientWidth} px${
          estilo.textOverflow === 'ellipsis' ? ', con puntos suspensivos y sin el texto completo' : ''
        })`,
      )
    }
    return cortados
  })
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
})

for (const [rol, vistas] of Object.entries(PANTALLAS) as [Rol, readonly string[]][]) {
  test(`en un teléfono, cada control de ${rol} se puede tocar y cada texto se lee entero`, async ({ page }) => {
    test.setTimeout(30_000 + 20_000 * vistas.length)
    await loginComo(page, rol)
    const hallazgos: string[] = []
    for (const vista of vistas) {
      await abrir(page, vista)
      const tapados = await controlesTapados(page)
      const cortados = await textosCortados(page)
      for (const t of tapados) hallazgos.push(`${vista} · tapado: ${t}`)
      for (const c of cortados) hallazgos.push(`${vista} · cortado: ${c}`)
    }
    expect(hallazgos, hallazgos.join('\n')).toEqual([])
  })
}
