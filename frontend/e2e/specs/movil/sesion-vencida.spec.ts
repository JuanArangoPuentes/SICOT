import { expect, test, type Page } from '@playwright/test'
import { loginComo, type Rol } from '../../fixtures/auth'

// La sesión que deja de valer a mitad del trabajo, en pantalla de teléfono.
//
// Es uno de los puntos que el recorrido del APK nunca había visto (MDL-226):
// qué pasa dentro de la aplicación cuando el token deja de valer mientras la
// persona sigue usándola. En el teléfono es lo normal: el token dura 8 horas y
// la aplicación queda abierta en segundo plano de un día para otro.
//
// **Cómo se provoca.** No se falsifica la respuesta con `page.route`: se cierra
// la sesión de verdad en el servidor, con el mismo token que tiene la
// aplicación (POST /api/cuenta/cerrar-sesion, como haría otro equipo de la
// misma persona). Desde ese momento el backend responde 401 a ese token, igual
// que a uno vencido, y la aplicación tiene que darse cuenta sola en su próxima
// petición.
//
// **Qué se espera.** Que vuelva a la pantalla de acceso con el aviso de sesión
// vencida (AVISO_SESION_VENCIDA en App.tsx), sin dejar el panel a medias, y que
// la misma persona pueda volver a entrar y seguir.

const AVISO = 'Su sesión venció; vuelva a entrar.'

/** A dónde llega cada rol al entrar (rutaDeRol en App.tsx). */
const ENTRADAS: Record<Exclude<Rol, 'SUPERVISOR'>, RegExp> = {
  GESTION: /\/gestion/,
  ADMINISTRADOR: /\/admin\//,
}

async function cerrarLaSesionEnElServidor(page: Page) {
  const token = await page.evaluate(() => {
    const guardada = localStorage.getItem('sicot.session')
    return guardada ? (JSON.parse(guardada) as { token?: string }).token : undefined
  })
  expect(token, 'la aplicación guarda el token de la sesión').toBeTruthy()
  const respuesta = await page.request.post('/api/cuenta/cerrar-sesion', {
    headers: { Authorization: `Bearer ${token}` },
  })
  expect(respuesta.status()).toBe(204)
}

test('el supervisor vuelve al acceso con el aviso cuando su sesión deja de valer', async ({ page }) => {
  await loginComo(page, 'SUPERVISOR')
  await expect(page.locator('[data-tour="nav-bandeja"]')).toBeVisible({ timeout: 15_000 })

  await cerrarLaSesionEnElServidor(page)

  // La siguiente vista pide datos al servidor con el token que ya no vale.
  await page.locator('[data-tour="nav-alertas"]').click()

  await expect(page).toHaveURL(/\/login$/, { timeout: 15_000 })
  await expect(page.getByText(AVISO)).toBeVisible()
  await expect(page.locator('[data-tour="nav-bandeja"]')).toHaveCount(0)

  // Y vuelve a entrar sin nada raro: el token viejo no queda pegado.
  await loginComo(page, 'SUPERVISOR')
  await expect(page.locator('[data-tour="nav-bandeja"]')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByText(AVISO)).toHaveCount(0)
})

test('al volver a abrir la aplicación con una sesión cerrada en el servidor, pide entrar', async ({ page }) => {
  // El caso del teléfono que se queda con la aplicación en segundo plano: al
  // volver, lo primero que hace es recargar con el token guardado.
  await loginComo(page, 'SUPERVISOR')
  await expect(page.locator('[data-tour="nav-bandeja"]')).toBeVisible({ timeout: 15_000 })

  await cerrarLaSesionEnElServidor(page)
  await page.reload()

  await expect(page).toHaveURL(/\/login$/, { timeout: 15_000 })
  await expect(page.getByText(AVISO)).toBeVisible()
})

for (const [rol, entrada] of Object.entries(ENTRADAS) as [keyof typeof ENTRADAS, RegExp][]) {
  test(`${rol}: la sesión que deja de valer devuelve al acceso con el aviso`, async ({ page }) => {
    await loginComo(page, rol)
    await expect(page).toHaveURL(entrada, { timeout: 15_000 })

    await cerrarLaSesionEnElServidor(page)
    await page.reload()

    await expect(page).toHaveURL(/\/login$/, { timeout: 15_000 })
    await expect(page.getByText(AVISO)).toBeVisible()
  })
}
