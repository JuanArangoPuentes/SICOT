import { readFileSync } from 'node:fs'
import { expect, test, type APIRequestContext } from '@playwright/test'
import { CUENTAS_DEV, loginComo, type Rol } from '../../fixtures/auth'

/**
 * Cada rol se queda en lo suyo, visto desde la interfaz y desde la API, con la
 * base poblada por la siembra de e2e (MDL-227).
 *
 * <h2>Por qué hacía falta</h2>
 * El backend prueba la autorización con MockMvc y el panel prueba sus guardas
 * con servicios simulados, pero ninguna prueba pedía, con el sistema entero
 * arriba, la pantalla o el dato de otro rol. Una guarda de ruta que se pierda
 * en un refactor de `App.tsx`, o un `@PreAuthorize` que se borre, pasaba todas
 * las compuertas.
 *
 * <h2>Lo que mira</h2>
 * - Las rutas de otro rol devuelven a cada uno a su propio panel.
 * - La API niega lo ajeno: el supervisor no lista usuarios ni crea contratos,
 *   Gestión no crea cuentas, y un contrato que no es del supervisor responde
 *   404 (no 403, para no confirmar que existe) y no sale en su listado.
 * - El supervisor descarga la bitácora de su contrato en CSV, con la cabecera
 *   y el separador que espera Excel en español.
 */

const API = process.env.E2E_API_URL || 'http://localhost:8080'

/** El panel al que `App.tsx` (`rutaDeRol`) manda a cada rol. */
const PANEL: Record<Rol, RegExp> = {
  SUPERVISOR: /\/supervisor\/bandeja$/,
  GESTION: /\/gestion$/,
  ADMINISTRADOR: /\/admin\/seguimiento$/,
}

/** Rutas que pertenecen a los otros dos roles. */
const AJENAS: Record<Rol, readonly string[]> = {
  SUPERVISOR: ['/gestion', '/admin/usuarios', '/admin/firmas'],
  GESTION: ['/supervisor/contrato', '/supervisor/registros', '/admin/usuarios'],
  ADMINISTRADOR: ['/gestion', '/supervisor/documentos'],
}

for (const rol of Object.keys(AJENAS) as Rol[]) {
  test(`${rol} vuelve a su panel si abre la pantalla de otro rol`, async ({ page }) => {
    await loginComo(page, rol)
    await expect(page).toHaveURL(PANEL[rol], { timeout: 15_000 })

    for (const ruta of AJENAS[rol]) {
      await page.goto(ruta)
      await expect(page, `${rol} abrió ${ruta}`).toHaveURL(PANEL[rol], { timeout: 10_000 })
    }
  })
}

async function tokenDe(request: APIRequestContext, rol: Rol): Promise<Record<string, string>> {
  const { email, password } = CUENTAS_DEV[rol]
  const acceso = await request.post(`${API}/api/auth/login`, { data: { email, password } })
  expect(acceso.ok(), `no se pudo iniciar sesión como ${rol}`).toBeTruthy()
  const { token } = (await acceso.json()) as { token: string }
  return { Authorization: `Bearer ${token}` }
}

/** Un contrato válido y sin supervisor; número distinto en cada ejecución. */
function contratoSinSupervisor() {
  const hoy = new Date()
  const enSeisMeses = new Date(hoy.getTime() + 180 * 24 * 60 * 60 * 1000)
  return {
    numeroContrato: `CO1.PCCNTR.E2E-AJENO-${Date.now()}`,
    objeto: 'Contrato de prueba que no está asignado a ningún supervisor.',
    valor: 1500000,
    fechaInicio: hoy.toISOString().slice(0, 10),
    fechaFin: enSeisMeses.toISOString().slice(0, 10),
    contratista: 'Proveedor de Prueba S.A.S.',
  }
}

test('la API le niega a cada rol lo que no es suyo', async ({ request }) => {
  const supervisor = await tokenDe(request, 'SUPERVISOR')
  const gestion = await tokenDe(request, 'GESTION')

  // Sin sesión, nada.
  expect((await request.get(`${API}/api/contratos`)).status()).toBe(401)

  // El supervisor no ve las cuentas ni registra contratos. Los cuerpos son
  // válidos a propósito: con uno inválido la respuesta sería 400 y no diría
  // nada de la autorización.
  expect((await request.get(`${API}/api/usuarios`, { headers: supervisor })).status()).toBe(403)
  expect(
    (await request.post(`${API}/api/contratos`, { headers: supervisor, data: contratoSinSupervisor() })).status(),
  ).toBe(403)

  // Gestión lista las cuentas (para asignar supervisor) pero no las crea.
  expect((await request.get(`${API}/api/usuarios`, { headers: gestion })).status()).toBe(200)
  // La misma clave temporal de contrasena-temporal.spec.ts.
  const temporal = 'Temporal-Quetzal-71'
  const cuenta = {
    nombre: 'Cuenta que no debe existir',
    email: `no.debe.existir.${Date.now()}@soy.sena.edu.co`,
    password: temporal,
    telefono: '3000000000',
    rol: 'GESTION',
  }
  expect((await request.post(`${API}/api/usuarios`, { headers: gestion, data: cuenta })).status()).toBe(403)

  // Un contrato que no es suyo: 404, para no confirmar que existe, y fuera de
  // su listado.
  const creado = await request.post(`${API}/api/contratos`, { headers: gestion, data: contratoSinSupervisor() })
  expect(creado.status(), await creado.text()).toBe(201)
  const ajeno = (await creado.json()) as { id: number; numeroContrato: string }

  expect((await request.get(`${API}/api/contratos/${ajeno.id}`, { headers: supervisor })).status()).toBe(404)
  expect((await request.get(`${API}/api/contratos/${ajeno.id}/cronograma`, { headers: supervisor })).status()).toBe(404)
  expect((await request.get(`${API}/api/contratos/${ajeno.id}`, { headers: gestion })).status()).toBe(200)

  const listado = await request.get(`${API}/api/contratos`, { headers: supervisor })
  expect(listado.ok()).toBeTruthy()
  const suyos = (await listado.json()) as { numeroContrato: string }[]
  expect(suyos.length, 'el supervisor no tiene contratos: la siembra no corrió').toBeGreaterThan(0)
  expect(suyos.map((c) => c.numeroContrato)).not.toContain(ajeno.numeroContrato)
})

test('el supervisor descarga en CSV la bitácora de su contrato', async ({ page }) => {
  await loginComo(page, 'SUPERVISOR')
  await expect(page).toHaveURL(PANEL.SUPERVISOR, { timeout: 15_000 })
  await page.goto('/supervisor/registros')

  // Asignar el supervisor ya deja registros en la bitácora del contrato.
  const boton = page.getByRole('button', { name: 'Descargar registros (CSV)' })
  await expect(boton).toBeEnabled({ timeout: 15_000 })

  const [descarga] = await Promise.all([page.waitForEvent('download'), boton.click()])
  expect(descarga.suggestedFilename()).toMatch(/^sicot-registros-\d{4}-\d{2}-\d{2}\.csv$/)

  const ruta = await descarga.path()
  const csv = readFileSync(ruta!, 'utf-8')
  // BOM y `;` para que Excel en español abra columnas y tildes bien.
  expect(csv.charCodeAt(0)).toBe(0xfeff)
  const [cabecera, primera] = csv.slice(1).split('\r\n')
  expect(cabecera).toBe('"Fecha";"Tipo";"Acción";"Responsable";"Descripción"')
  expect(primera, 'el CSV salió sin filas').toBeTruthy()
  expect(primera.split(';').length).toBeGreaterThanOrEqual(5)
})
