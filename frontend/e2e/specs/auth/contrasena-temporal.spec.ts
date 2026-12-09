import { expect, test } from '@playwright/test'
import { CUENTAS_DEV, login } from '../../fixtures/auth'

// El primer ingreso de una cuenta nueva, con el sistema entero: la contraseña
// que le asignaron solo sirve para poner una propia.

const API = process.env.E2E_API_URL || 'http://localhost:8080'

test('una cuenta nueva elige su contraseña antes de ver el panel', async ({ page, request }) => {
  const admin = CUENTAS_DEV.ADMINISTRADOR
  const acceso = await request.post(`${API}/api/auth/login`, {
    data: { email: admin.email, password: admin.password },
  })
  const { token } = (await acceso.json()) as { token: string }

  // Un correo por ejecución: los reintentos no chocan con la cuenta anterior.
  const correo = `nuevo.${Date.now()}@soy.sena.edu.co`
  const temporal = 'Temporal-Quetzal-71'
  const propia = 'Propia-Guayacan-82'
  const creada = await request.post(`${API}/api/usuarios`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { nombre: 'Persona Nueva', email: correo, password: temporal, telefono: '3000000000', rol: 'GESTION' },
  })
  expect(creada.status()).toBe(201)

  await login(page, correo, temporal)
  const dialogo = page.getByRole('dialog', { name: 'Elija su contraseña' })
  await expect(dialogo).toBeVisible()

  // Recargar no es una forma de saltárselo.
  await page.reload()
  await expect(dialogo).toBeVisible()

  await dialogo.getByLabel('Contraseña actual').fill(temporal)
  await dialogo.getByLabel(/^Contraseña nueva/).fill(propia)
  await dialogo.getByLabel('Repita la contraseña nueva').fill(propia)
  await dialogo.getByRole('button', { name: 'Cambiar contraseña' }).click()

  // Entra sin volver a iniciar sesión, y al panel de su rol.
  await expect(dialogo).toBeHidden()
  await expect(page).toHaveURL(/\/gestion/)
  await page.reload()
  await expect(dialogo).toBeHidden()
})
