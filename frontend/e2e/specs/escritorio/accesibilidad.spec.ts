import axe from 'axe-core'
import { expect, test, type Page } from '@playwright/test'
import { loginComo, type Rol } from '../../fixtures/auth'

// Accesibilidad de cada pantalla, medida en un navegador de verdad.
//
// Las pruebas de componente ya pasan axe por todo lo que dejan en pantalla
// (src/test/setup.ts), pero jsdom no calcula estilos: el contraste del texto
// sobre su fondo real, con transparencias y opacidades, solo se puede medir
// aquí. Es lo que la Resolución 1519 de 2020 pide de un sitio público: WCAG
// 2.1 nivel AA.
//
// Se recorre el tema por defecto. El contraste de los cuatro temas, color por
// color, lo comprueba prefs.test.tsx; esto vigila lo que aquella prueba no ve,
// que es cómo quedan combinados en la pantalla.

const NORMAS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']

/** Pantallas de cada rol, por la entrada de la barra lateral que las abre. */
const PANTALLAS: Record<Rol, readonly string[]> = {
  SUPERVISOR: ['bandeja', 'contrato', 'alertas', 'documentos', 'registros'],
  GESTION: ['contratos'],
  ADMINISTRADOR: ['seguimiento', 'usuarios', 'firmas'],
}

interface Infraccion {
  regla: string
  impacto: string | null | undefined
  ayuda: string
  nodos: string[]
}

async function infracciones(page: Page): Promise<Infraccion[]> {
  // Por evaluate y no con una etiqueta <script>: la política de seguridad de
  // contenido de SICOT no deja ejecutar guiones en línea, y así debe seguir.
  await page.evaluate(axe.source)
  return page.evaluate(async (normas) => {
    const resultado = await (window as unknown as { axe: typeof axe }).axe.run(document, {
      runOnly: { type: 'tag', values: normas },
    })
    return resultado.violations.map((v) => ({
      regla: v.id,
      impacto: v.impact,
      ayuda: v.help,
      nodos: v.nodes.slice(0, 5).map((n) => `${n.target.join(' ')} · ${(n.failureSummary ?? '').split('\n')[1] ?? ''}`),
    }))
  }, NORMAS)
}

function describir(lista: Infraccion[]): string {
  return lista
    .map((i) => `${i.regla} (${i.impacto}): ${i.ayuda}\n${i.nodos.map((n) => `    ${n}`).join('\n')}`)
    .join('\n')
}

async function abrir(page: Page, vista: string) {
  const enlace = page.locator(`[data-tour="nav-${vista}"]`)
  await expect(enlace).toBeVisible({ timeout: 15_000 })
  await enlace.click()
  await expect(enlace).toHaveAttribute('aria-current', 'page')
  // Lo que carga cada vista llega por la API; sin esperar, axe mediría el
  // «Cargando…» y no la pantalla.
  await page.waitForLoadState('networkidle')
}

test.beforeEach(async ({ page }) => {
  // Sin transiciones: un texto a mitad de aparecer tiene un contraste que no
  // es el suyo.
  await page.emulateMedia({ reducedMotion: 'reduce' })
})

test('la pantalla de acceso cumple WCAG 2.1 AA', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByPlaceholder('usuario@sena.edu.co')).toBeVisible()
  const lista = await infracciones(page)
  expect(lista, describir(lista)).toEqual([])
})

for (const [rol, vistas] of Object.entries(PANTALLAS) as [Rol, readonly string[]][]) {
  test(`las pantallas de ${rol} cumplen WCAG 2.1 AA`, async ({ page }) => {
    await loginComo(page, rol)
    const porPantalla: string[] = []
    for (const vista of vistas) {
      await abrir(page, vista)
      const lista = await infracciones(page)
      if (lista.length > 0) porPantalla.push(`── ${vista}\n${describir(lista)}`)
    }
    expect(porPantalla, porPantalla.join('\n')).toEqual([])
  })
}
