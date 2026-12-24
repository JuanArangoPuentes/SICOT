import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
import { API, cabecerasDe, login, loginComo } from '../../fixtures/auth'

/**
 * El Administrador gestiona cuentas y firmas por la interfaz, contra el backend
 * de verdad (MDL-227).
 *
 * <h2>Por qué hacía falta</h2>
 * `administracion.spec.ts` solo mide que los botones de cada cuenta quepan a
 * 1024 px. Lo que el Administrador hace de verdad —dar de alta a un supervisor,
 * asignarle la firma con la que firma sus actas, revocarla, desactivar una
 * cuenta— tenía pruebas de componente con los servicios simulados, que no ven
 * si la cuenta nueva puede entrar, si la firma queda en el servidor o si una
 * cuenta desactivada deja de poder iniciar sesión.
 *
 * Cada prueba usa un correo propio: corren en paralelo y en una base de
 * desarrollo que conserva lo de ejecuciones anteriores.
 */

const correoUnico = (prefijo: string) => `${prefijo}.${Date.now()}.${Math.floor(Math.random() * 1000)}@soy.sena.edu.co`

const CLAVE_TEMPORAL = 'Temporal-Quetzal-71'

async function crearCuenta(request: APIRequestContext, correo: string, nombre: string): Promise<void> {
  const creada = await request.post(`${API}/api/usuarios`, {
    headers: await cabecerasDe(request, 'ADMINISTRADOR'),
    data: { nombre, email: correo, password: CLAVE_TEMPORAL, telefono: '3001234567', rol: 'SUPERVISOR' },
  })
  expect(creada.status(), await creada.text()).toBe(201)
}

/** Por la barra lateral y no con goto: ver la nota de administracion.spec.ts. */
async function irA(page: Page, vista: 'usuarios' | 'firmas') {
  const enlace = page.locator(`[data-tour="nav-${vista}"]`)
  await expect(enlace).toBeVisible({ timeout: 15_000 })
  await enlace.click()
}

test('da de alta una cuenta, y esa cuenta entra con su contraseña temporal', async ({ page, browser }) => {
  const correo = correoUnico('alta')
  await loginComo(page, 'ADMINISTRADOR')
  await irA(page, 'usuarios')
  await page.getByRole('button', { name: '+ Nuevo usuario' }).click()

  const alta = page.getByRole('dialog', { name: 'Crear nuevo supervisor / gestor' })
  await alta.getByLabel('Nombre completo (requerido)').fill('Supervisora de Prueba E2E')
  await alta.getByLabel('Correo institucional del SENA').fill(correo)
  await alta.getByLabel('Número de teléfono (requerido)').fill('3001112233')
  await alta.getByLabel('Rol en SICOT').selectOption('Supervisor')
  await alta.getByRole('button', { name: 'Crear usuario' }).click()

  const hecho = page.getByRole('dialog', { name: 'Usuario creado' })
  await expect(hecho.getByText('Usuario creado exitosamente')).toBeVisible({ timeout: 15_000 })
  // En el CI no hay servidor de correo: se espera a que termine el intento,
  // que es cuando la ventana deja la contraseña a la vista para compartirla.
  await expect(hecho.getByText('Enviando correo…')).toBeHidden({ timeout: 15_000 })
  const temporal = (await hecho.getByText(/^Contraseña temporal:/).innerText())
    .replace('Contraseña temporal:', '')
    .trim()
  expect(temporal.length).toBeGreaterThanOrEqual(12)
  await hecho.getByRole('button', { name: 'Aceptar' }).click()

  const fila = page.locator('.data-grid-row', { hasText: correo })
  await expect(fila).toBeVisible()
  await expect(fila).toContainText('Supervisor')
  await expect(fila).toContainText('Activo')

  // La cuenta nueva entra en otra sesión con lo que se le dio, y lo primero
  // que ve es la obligación de elegir su propia contraseña.
  const otra = await browser.newContext()
  const suPagina = await otra.newPage()
  await login(suPagina, correo, temporal)
  await expect(suPagina.getByRole('dialog', { name: 'Elija su contraseña' })).toBeVisible({ timeout: 15_000 })
  await otra.close()
})

test('asigna la firma desde la fila de la cuenta y la revoca', async ({ page, request }) => {
  const correo = correoUnico('firma')
  const nombre = 'Supervisor Con Firma E2E'
  await crearCuenta(request, correo, nombre)

  await loginComo(page, 'ADMINISTRADOR')
  await irA(page, 'usuarios')
  const fila = page.locator('.data-grid-row', { hasText: correo })
  await expect(fila).toBeVisible({ timeout: 15_000 })
  await fila.getByRole('button', { name: /Asignar firma/ }).click()

  const dialogo = page.getByRole('dialog', { name: 'Asignar firma electrónica' })
  // Abre con la cuenta de la fila ya elegida, no con la primera de la lista.
  await expect(dialogo).toContainText(correo)
  await dialogo.getByRole('button', { name: 'Asignar firma' }).click()
  await expect(dialogo.getByText(/^Firma .+ asignada$/)).toBeVisible({ timeout: 15_000 })
  await dialogo.getByRole('button', { name: 'Aceptar' }).click()
  await expect(dialogo).toBeHidden()

  await irA(page, 'firmas')
  const firma = page.locator('.data-grid-row', { hasText: correo })
  await expect(firma).toContainText('Vigente', { timeout: 15_000 })
  await firma.getByRole('button', { name: 'Revocar' }).click()
  await expect(firma).toContainText('Revocada')

  // En el servidor, no solo en la tabla.
  const firmas = await request.get(`${API}/api/firmas`, { headers: await cabecerasDe(request, 'ADMINISTRADOR') })
  expect(firmas.ok()).toBeTruthy()
  const cuerpo = (await firmas.json()) as
    | { usuarioEmail: string; activa: boolean }[]
    | { content: { usuarioEmail: string; activa: boolean }[] }
  const lista = Array.isArray(cuerpo) ? cuerpo : cuerpo.content
  const suyas = lista.filter((f) => f.usuarioEmail === correo)
  expect(suyas).toHaveLength(1)
  expect(suyas[0].activa).toBe(false)
})

test('una cuenta desactivada deja de entrar, y vuelve a entrar al reactivarla', async ({ page, browser, request }) => {
  const correo = correoUnico('baja')
  await crearCuenta(request, correo, 'Supervisor Que Se Va E2E')

  await loginComo(page, 'ADMINISTRADOR')
  await irA(page, 'usuarios')
  const fila = page.locator('.data-grid-row', { hasText: correo })
  await expect(fila).toBeVisible({ timeout: 15_000 })
  await fila.getByRole('button', { name: 'Desactivar' }).click()
  await expect(fila).toContainText('Inactivo', { timeout: 15_000 })

  const intento = async () =>
    request.post(`${API}/api/auth/login`, { data: { email: correo, password: CLAVE_TEMPORAL } })
  expect((await intento()).status()).toBe(401)

  // Por la pantalla de acceso, la persona ve que no entra y se queda ahí.
  const otra = await browser.newContext()
  const suPagina = await otra.newPage()
  await login(suPagina, correo, CLAVE_TEMPORAL)
  await expect(suPagina.getByRole('alert')).toBeVisible({ timeout: 15_000 })
  await expect(suPagina.getByRole('dialog', { name: 'Elija su contraseña' })).toHaveCount(0)
  await otra.close()

  await fila.getByRole('button', { name: 'Reactivar' }).click()
  await expect(fila).toContainText('Activo', { timeout: 15_000 })
  expect((await intento()).ok()).toBeTruthy()
})
