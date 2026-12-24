import { expect, test } from '@playwright/test'
import { PANTALLAS, abrir, describir, infracciones } from '../../fixtures/accesibilidad'
import { loginComo, type Rol } from '../../fixtures/auth'

// Las mismas comprobaciones que e2e/specs/escritorio/accesibilidad.spec.ts, en
// pantalla de teléfono. No es un duplicado: en estrecho la barra lateral pasa a
// ser la fila inferior y muestra los rótulos, el menú de usuario esconde el
// nombre y el correo, y las tablas pasan a tarjetas. Cada uno de esos cambios
// trae su propio texto y sus propios fondos.

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
})

test('en un teléfono, la pantalla de acceso cumple WCAG 2.1 AA', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByPlaceholder('usuario@sena.edu.co')).toBeVisible()
  const lista = await infracciones(page)
  expect(lista, describir(lista)).toEqual([])
})

for (const [rol, vistas] of Object.entries(PANTALLAS) as [Rol, readonly string[]][]) {
  test(`en un teléfono, las pantallas de ${rol} cumplen WCAG 2.1 AA`, async ({ page }) => {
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
