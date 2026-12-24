import axe from 'axe-core'
import { expect, type Page } from '@playwright/test'
import type { Rol } from './auth'

// Lo común a las pruebas de accesibilidad de escritorio y de teléfono: qué se
// mide (WCAG 2.1 A y AA, que es lo que pide la Resolución 1519 de 2020), en qué
// pantallas y cómo se cuenta lo que falla.

export const NORMAS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']

/** Pantallas de cada rol, por la entrada de la barra lateral que las abre. */
export const PANTALLAS: Record<Rol, readonly string[]> = {
  SUPERVISOR: ['bandeja', 'contrato', 'alertas', 'documentos', 'registros'],
  GESTION: ['contratos'],
  ADMINISTRADOR: ['seguimiento', 'usuarios', 'firmas'],
}

export interface Infraccion {
  regla: string
  impacto: string | null | undefined
  ayuda: string
  nodos: string[]
}

export async function infracciones(page: Page): Promise<Infraccion[]> {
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

export function describir(lista: Infraccion[]): string {
  return lista
    .map((i) => `${i.regla} (${i.impacto}): ${i.ayuda}\n${i.nodos.map((n) => `    ${n}`).join('\n')}`)
    .join('\n')
}

export async function abrir(page: Page, vista: string) {
  const enlace = page.locator(`[data-tour="nav-${vista}"]`)
  await expect(enlace).toBeVisible({ timeout: 15_000 })
  await enlace.click()
  await expect(enlace).toHaveAttribute('aria-current', 'page')
  // Lo que carga cada vista llega por la API; sin esperar, axe mediría el
  // «Cargando…» y no la pantalla.
  await page.waitForLoadState('networkidle')
}
