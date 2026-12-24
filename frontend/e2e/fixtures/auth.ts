import type { APIRequestContext, Page } from '@playwright/test'

// Credenciales de las cuentas de perfil "dev" sembradas por DataInitializer
// (backend/src/main/java/co/sena/sicot/config/DataInitializer.java) — las
// mismas que usan los tests de integración del backend (AuthIntegrationTest,
// ContratoIntegrationTest, etc.), para que E2E y backend compartan una sola
// fuente de datos de prueba en vez de inventar una segunda.
export const CUENTAS_DEV = {
  ADMINISTRADOR: {
    email: 'administrador@soy.sena.edu.co',
    password: 'Admin123*',
  },
  GESTION: { email: 'gestion@soy.sena.edu.co', password: 'Gestion123*' },
  SUPERVISOR: {
    email: 'supervisor@soy.sena.edu.co',
    password: 'Supervisor123*',
  },
} as const

export type Rol = keyof typeof CUENTAS_DEV

export async function loginComo(page: Page, rol: Rol) {
  const { email, password } = CUENTAS_DEV[rol]
  await login(page, email, password)
}

export async function login(page: Page, email: string, password: string) {
  await page.goto('/')
  await page.getByPlaceholder('usuario@sena.edu.co').fill(email)
  await page.getByPlaceholder('••••••••••').fill(password)
  await page.getByRole('button', { name: /Ingresar/ }).click()
}

/** El backend al que la suite habla directamente, para sembrar y comprobar. */
export const API = process.env.E2E_API_URL || 'http://localhost:8080'

/**
 * Inicia sesión por la API y devuelve la cabecera para las llamadas siguientes.
 * Es para preparar datos y para comprobar lo que quedó guardado: la prueba
 * recorre la interfaz, pero la verdad de lo que se guardó está en el servidor.
 */
export async function cabecerasDe(request: APIRequestContext, rol: Rol): Promise<Record<string, string>> {
  const { email, password } = CUENTAS_DEV[rol]
  const acceso = await request.post(`${API}/api/auth/login`, { data: { email, password } })
  if (!acceso.ok()) throw new Error(`no se pudo iniciar sesión como ${rol}: ${acceso.status()}`)
  const { token } = (await acceso.json()) as { token: string }
  return { Authorization: `Bearer ${token}` }
}

/** Las listas del backend llegan como arreglo o como página de Spring. */
export function filas<T>(cuerpo: T[] | { content?: T[] }): T[] {
  return Array.isArray(cuerpo) ? cuerpo : (cuerpo.content ?? [])
}
