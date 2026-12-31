import { test, expect, type APIRequestContext } from '@playwright/test'
import { API, CUENTAS_DEV, cabecerasDe, filas, loginComo } from '../../fixtures/auth'
import { pdfDeUnaPagina } from '../../fixtures/documentos'

/**
 * Gestión crea, adjunta y corrige contratos por la interfaz, contra el backend
 * de verdad (MDL-227).
 *
 * <h2>Por qué hacía falta</h2>
 * `gestion.spec.ts` recorre la tabla y la activación, pero lo que Gestión hace
 * cada vez que llega un contrato —cargar la ficha, revisar lo leído, confirmar
 * y dejar los documentos adjuntos— y lo que hace cuando hay que corregir uno
 * solo tenía pruebas de componente con los servicios simulados. Esas pruebas
 * no ven, por ejemplo, que el servidor rechace un PDF, que el adjunto se suba
 * al contrato recién creado o que la corrección (un PUT que reemplaza el
 * contrato entero) borre los campos que no se tocaron.
 *
 * <h2>Lo único que se simula</h2>
 * La lectura de la ficha (`/api/ia/extraer-contrato`): en el CI no hay modelo,
 * igual que en `proceso-gccon.spec.ts`. Todo lo demás —crear el contrato,
 * subir el PDF, la tabla, la corrección— va al backend real, y cada prueba
 * comprueba en el servidor lo que quedó guardado, no solo lo que pinta React.
 *
 * Cada prueba usa un número de contrato propio: corren en paralelo y en una
 * base de desarrollo que conserva lo de ejecuciones anteriores.
 */

const numeroUnico = (prefijo: string) => `CO1.PCCNTR.E2E-${prefijo}-${Date.now()}-${Math.floor(Math.random() * 1000)}`

const iso = (d: Date) => d.toISOString().slice(0, 10)
const dentroDe = (dias: number) => new Date(Date.now() + dias * 24 * 60 * 60 * 1000)

interface Contrato {
  id: number
  numeroContrato: string
  objeto: string
  valor: number
  contratista: string | null
  contratistaNit: string | null
  supervisorNombre: string | null
  plazo: string | null
  fechaFin: string | null
}

async function contratoPorNumero(request: APIRequestContext, numero: string): Promise<Contrato | undefined> {
  const cabeceras = await cabecerasDe(request, 'GESTION')
  const respuesta = await request.get(`${API}/api/contratos?size=500`, { headers: cabeceras })
  expect(respuesta.ok()).toBeTruthy()
  return filas<Contrato>(await respuesta.json()).find((c) => c.numeroContrato === numero)
}

async function nombreDelSupervisor(request: APIRequestContext): Promise<string> {
  const cabeceras = await cabecerasDe(request, 'GESTION')
  const respuesta = await request.get(`${API}/api/usuarios?size=500`, { headers: cabeceras })
  const supervisor = filas<{ email: string; nombre: string }>(await respuesta.json()).find(
    (u) => u.email === CUENTAS_DEV.SUPERVISOR.email,
  )
  expect(supervisor, 'no está la cuenta de supervisor sembrada por DataInitializer').toBeTruthy()
  return supervisor!.nombre
}

/** Lo que el Copiloto «leería» de la ficha; en el CI no hay modelo que lo lea. */
function lecturaDeLaFicha(numero: string) {
  return {
    idContrato: numero,
    objeto: 'Mantenimiento preventivo y correctivo de la maquinaria del taller de ebanistería.',
    proveedor: 'Servicios Técnicos del Valle S.A.S.',
    nit: '900.765.432-1',
    representanteLegal: 'Laura Patricia Gómez Ríos',
    valor: '35750000',
    vigenciaInicio: iso(dentroDe(1)),
    vigenciaFin: iso(dentroDe(180)),
    lugarEjecucion: 'Taller de ebanistería — Sede principal',
    registroPresupuestal: '81234',
    tipoContrato: 'Servicios',
  }
}

test.describe('Gestión carga una ficha nueva', () => {
  test('crea el contrato con lo revisado y le deja adjunto el documento', async ({ page, request }) => {
    const numero = numeroUnico('FICHA')
    const supervisor = await nombreDelSupervisor(request)
    await page.route('**/api/ia/extraer-contrato', (ruta) => ruta.fulfill({ json: lecturaDeLaFicha(numero) }))

    await loginComo(page, 'GESTION')
    const cargar = page.locator('[data-tour="cargar"]')
    await expect(cargar).toBeVisible({ timeout: 15_000 })
    await cargar.click()

    const dialogo = page.getByRole('dialog', { name: 'Cargar nueva ficha de contrato' })
    await dialogo.locator('input[type="file"]').setInputFiles({
      name: 'acta-de-inicio-e2e.pdf',
      mimeType: 'application/pdf',
      buffer: pdfDeUnaPagina('Acta de inicio de prueba E2E'),
    })
    await dialogo.getByRole('button', { name: 'Revisar los datos' }).click()

    // La revisión trae lo leído, y Gestión lo puede corregir antes de crear.
    await expect(dialogo.getByLabel('Número de contrato')).toHaveValue(numero)
    await expect(dialogo.getByLabel('Contratista', { exact: true })).toHaveValue('Servicios Técnicos del Valle S.A.S.')
    await expect(dialogo.getByLabel('Tipo de contrato')).toHaveValue('Servicios')
    await dialogo.getByLabel('Lugar de ejecución').fill('Taller de ebanistería — Sede Itagüí')
    await dialogo.getByLabel('Supervisor asignado').selectOption({ label: supervisor })
    await dialogo.getByRole('button', { name: 'Crear el contrato' }).click()

    await expect(dialogo.getByText('Contrato creado.')).toBeVisible({ timeout: 15_000 })
    // Se cuentan los adjuntos que el servidor guardó, no los elegidos.
    await expect(dialogo.getByText('1 documento adjunto al contrato.')).toBeVisible()

    const fila = page.locator('.tabla-fila', { hasText: numero })
    await expect(fila).toBeVisible({ timeout: 15_000 })
    await expect(fila.locator('[data-col="Supervisor"]')).toContainText(supervisor)
    await expect(fila.locator('[data-col="Estado"]')).toContainText('Borrador')

    // En el servidor: el contrato con lo revisado, y el PDF adjunto a él.
    const creado = await contratoPorNumero(request, numero)
    expect(creado, 'el contrato no quedó en el servidor').toBeTruthy()
    expect(creado!.contratista).toBe('Servicios Técnicos del Valle S.A.S.')
    expect(creado!.contratistaNit).toBe('900.765.432-1')
    expect(Number(creado!.valor)).toBe(35_750_000)
    expect(creado!.supervisorNombre).toBe(supervisor)
    const documentos = await request.get(`${API}/api/contratos/${creado!.id}/documentos`, {
      headers: await cabecerasDe(request, 'GESTION'),
    })
    expect(documentos.ok()).toBeTruthy()
    const nombres = ((await documentos.json()) as { nombre: string }[]).map((d) => d.nombre)
    expect(nombres).toContain('acta-de-inicio-e2e.pdf')
  })

  test('si el número ya existe lo dice, no crea nada y deja corregir', async ({ page, request }) => {
    // El número de un contrato que la siembra ya creó.
    const repetido = 'CO1.PCCNTR.E2E-SEMILLA-1'
    await page.route('**/api/ia/extraer-contrato', (ruta) => ruta.fulfill({ json: lecturaDeLaFicha(repetido) }))

    await loginComo(page, 'GESTION')
    const cargar = page.locator('[data-tour="cargar"]')
    await expect(cargar).toBeVisible({ timeout: 15_000 })
    await cargar.click()

    const dialogo = page.getByRole('dialog', { name: 'Cargar nueva ficha de contrato' })
    await dialogo.locator('input[type="file"]').setInputFiles({
      name: 'ficha-repetida-e2e.pdf',
      mimeType: 'application/pdf',
      buffer: pdfDeUnaPagina('Ficha repetida'),
    })
    await dialogo.getByRole('button', { name: 'Revisar los datos' }).click()
    await dialogo.getByRole('button', { name: 'Crear el contrato' }).click()

    // El motivo es el del servidor, que dice cuál es el número repetido.
    await expect(dialogo.getByText(`Ya existe un contrato con el número ${repetido}.`)).toBeVisible({
      timeout: 15_000,
    })
    // La ventana sigue abierta con lo escrito: se corrige el número y se reintenta.
    await expect(dialogo.getByLabel('Número de contrato')).toHaveValue(repetido)
    await expect(dialogo.getByLabel('Contratista', { exact: true })).toHaveValue('Servicios Técnicos del Valle S.A.S.')

    // Y el contrato sembrado sigue siendo el suyo: el intento no lo tocó ni le
    // adjuntó el PDF de la ficha rechazada.
    const sembrado = await contratoPorNumero(request, repetido)
    expect(sembrado!.contratista).toBe('María Fernanda Ospina Restrepo')
    const documentos = await request.get(`${API}/api/contratos/${sembrado!.id}/documentos`, {
      headers: await cabecerasDe(request, 'GESTION'),
    })
    const nombres = ((await documentos.json()) as { nombre: string }[]).map((d) => d.nombre)
    expect(nombres).not.toContain('ficha-repetida-e2e.pdf')
  })
})

test.describe('Gestión corrige un contrato', () => {
  test('guarda lo corregido y conserva lo que no se tocó', async ({ page, request }) => {
    const numero = numeroUnico('CORREGIR')
    const cabeceras = await cabecerasDe(request, 'GESTION')
    const creado = await request.post(`${API}/api/contratos`, {
      headers: cabeceras,
      data: {
        numeroContrato: numero,
        objeto: 'Objeto tal como llegó en la ficha, con un error de digitación.',
        valor: 12_000_000,
        fechaInicio: iso(dentroDe(1)),
        fechaFin: iso(dentroDe(120)),
        tipoContrato: 'Servicios',
        contratista: 'Consultores Andinos S.A.S.',
        contratistaNit: '901.111.222-3',
        representanteLegal: 'Andrés Felipe Mejía',
        lugarEjecucion: 'Sede principal',
      },
    })
    expect(creado.ok(), `no se pudo crear ${numero}: ${await creado.text()}`).toBeTruthy()

    await loginComo(page, 'GESTION')
    const fila = page.locator('.tabla-fila', { hasText: numero })
    await expect(fila).toBeVisible({ timeout: 15_000 })
    await fila.getByRole('button', { name: 'Editar' }).click()

    const dialogo = page.getByRole('dialog', { name: `Corregir ${numero}` })
    await expect(dialogo.getByLabel('Contratista', { exact: true })).toHaveValue('Consultores Andinos S.A.S.')
    const objetoCorregido = 'Consultoría para la actualización del plan de mantenimiento de los talleres.'
    await dialogo.getByLabel('Objeto').fill(objetoCorregido)
    await dialogo.getByLabel('Plazo de ejecución').fill('Cuatro (04) meses')
    const nuevoFin = iso(dentroDe(150))
    await dialogo.getByLabel('Fin de la vigencia').fill(nuevoFin)
    await dialogo.getByRole('button', { name: 'Guardar los cambios' }).click()
    await expect(dialogo).toBeHidden({ timeout: 15_000 })

    await expect(fila.locator('[data-col="Objeto"]')).toContainText('actualización del plan de mantenimiento')
    // Tras recargar: el cambio está en el servidor, no solo en el estado de React.
    await page.reload()
    await expect(page.locator('.tabla-fila', { hasText: numero }).locator('[data-col="Objeto"]')).toContainText(
      'actualización del plan de mantenimiento',
      { timeout: 15_000 },
    )

    const guardado = await contratoPorNumero(request, numero)
    expect(guardado!.objeto).toBe(objetoCorregido)
    expect(guardado!.plazo).toBe('Cuatro (04) meses')
    expect(guardado!.fechaFin).toBe(nuevoFin)
    // El PUT reemplaza el contrato entero: lo que no se tocó tiene que seguir ahí.
    expect(guardado!.contratista).toBe('Consultores Andinos S.A.S.')
    expect(guardado!.contratistaNit).toBe('901.111.222-3')
    expect(Number(guardado!.valor)).toBe(12_000_000)
  })
})
