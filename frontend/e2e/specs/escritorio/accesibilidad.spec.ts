import { expect, test } from '@playwright/test'
import { PANTALLAS, abrir, describir, infracciones } from '../../fixtures/accesibilidad'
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
