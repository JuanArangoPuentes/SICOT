import { test, expect } from '@playwright/test'
import { loginComo } from '../../fixtures/auth'

/**
 * Gestión recorre sus contratos por la interfaz, contra el backend de verdad.
 *
 * <h2>Por qué hacía falta esta prueba</h2>
 * El 24-09-2026 (MDL-227) quedó registrado que falta un recorrido integral de
 * la plataforma web con la base poblada, por cada rol. El de Supervisor existe
 * desde el 20-11-2026 en `proceso-gccon.spec.ts`; el de Gestión no tenía
 * ninguno: la suite solo medía el ancho de sus columnas a distintos tamaños de
 * ventana (`registro-de-contratos.spec.ts`), nunca si Gestión podía de verdad
 * ver los datos reales de un contrato ni activar uno. `GestionPanel.tsx` tiene
 * sus propias pruebas de componente (`GestionPanel.test.tsx`), pero con los
 * servicios simulados — igual que pasaba con `SupervisorPanel.tsx` antes del
 * 20-11, nunca se ejercitaba contra el backend real.
 *
 * El «Revisión IA» que el mismo MDL-227 menciona ya no existe: se retiró
 * porque no llamaba a ninguna IA, solo desplegaba una lista fija (ver el
 * comentario junto al botón de crear el contrato, entonces en `GestionPanel.tsx`). No se
 * prueba aquí porque ya no hay nada que probar.
 *
 * <h2>Lo que esta prueba toca de punta a punta</h2>
 * Autenticación → listado de contratos con los datos que sembró
 * `datos.setup.ts` → activar un contrato en borrador (`PATCH
 * /api/contratos/{id}/estado`) → que el cambio de estado se vea sin recargar.
 *
 * <h2>Por qué no prueba asignar o cambiar el supervisor</h2>
 * El perfil «dev» solo siembra una cuenta de supervisor, y los dos contratos
 * de la semilla ya nacen con ella asignada (`datos.setup.ts`): cambiarla por
 * sí misma no ejercitaría nada que la activación no ejercite ya contra el
 * backend real. Probarlo de verdad necesita una segunda cuenta de supervisor,
 * que no existe en el perfil de desarrollo.
 */
test.describe('Gestión recorre sus contratos', () => {
  test('ve en la tabla los datos reales que sembró la siembra de e2e', async ({ page }) => {
    await loginComo(page, 'GESTION')

    const fila = page.locator('.tabla-fila', { hasText: 'CO1.PCCNTR.E2E-SEMILLA-1' })
    await expect(fila).toBeVisible({ timeout: 15_000 })

    await expect(fila.locator('[data-col="Objeto"]')).toContainText('acompañamiento técnico y pedagógico')
    // El valor se formatea como moneda; lo que importa es que lleguen las
    // cifras del contrato que se sembró, no el signo ni los separadores.
    await expect(fila.locator('[data-col="Valor"]')).toContainText('48')
    await expect(fila.locator('[data-col="Valor"]')).toContainText('000')
    // La siembra le asigna supervisor de una vez: no debe leerse «sin asignar».
    await expect(fila.locator('[data-col="Supervisor"]')).not.toContainText('Sin asignar')
  })

  test('activa un contrato en borrador, y el cambio de estado se ve sin recargar', async ({ page }) => {
    await loginComo(page, 'GESTION')

    const fila = page.locator('.tabla-fila', { hasText: 'CO1.PCCNTR.E2E-SEMILLA-2' })
    await expect(fila).toBeVisible({ timeout: 15_000 })

    // Idempotente frente a una base de desarrollo que ya trae el contrato
    // activado de una ejecución anterior (en el CI la base nace vacía y
    // siempre pasa por el botón; en una máquina de desarrollo, no).
    const botonActivar = fila.getByRole('button', { name: 'Activar' })
    if ((await botonActivar.count()) > 0) {
      await botonActivar.click()

      const dialogo = page.getByRole('dialog')
      await expect(dialogo).toBeVisible()
      await dialogo.getByRole('button', { name: 'Activar el contrato' }).click()
      await expect(dialogo).not.toBeVisible({ timeout: 15_000 })
    }

    await expect(fila.locator('[data-col="Estado"]')).toContainText('Activo', { timeout: 15_000 })
    // Vuelve a entrar en vez de solo mirar el estado que dejó la propia
    // acción: así la prueba comprueba que el cambio quedó en el backend, no
    // solo en el estado de React.
    await page.reload()
    const filaTrasRecargar = page.locator('.tabla-fila', { hasText: 'CO1.PCCNTR.E2E-SEMILLA-2' })
    await expect(filaTrasRecargar.locator('[data-col="Estado"]')).toContainText('Activo', { timeout: 15_000 })
  })
})
