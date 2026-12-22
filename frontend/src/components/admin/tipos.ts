// Tipos, tablas de traducción y ayudantes compartidos por el panel de
// Administración y sus modales.
//
// Viven aquí y no dentro de AdminPanel.tsx porque los cuatro modales extraídos
// también los necesitan: dejarlos en la pantalla obligaría a que los modales
// importaran desde ella, invirtiendo la dependencia (una pieza dependiendo de
// quien la usa).

import type { FirmaResponse, Rol, UsuarioResponse } from '@/services/api/types'
import { fechaDelCentro } from '@/services/format'

export interface UserRow {
  id: string
  nombre: string
  correo: string
  telefono: string
  rol: string
  activo: boolean
  /** Rol y teléfono tal como los devuelve la API — los exige PUT /api/usuarios/{id}. */
  rolApi: Rol
  telefonoApi: string | null
}

export interface FirmaRow {
  id: string
  usuarioId: string
  usuario: string
  correo: string
  firmaId: string
  fecha: string
  activa: boolean
}

export const ROL_LABEL: Record<Rol, string> = {
  ADMINISTRADOR: 'Administrador',
  GESTION: 'Gestor de Contratación',
  SUPERVISOR: 'Supervisor',
}

export const mapUser = (u: UsuarioResponse): UserRow => ({
  id: String(u.id),
  nombre: u.nombre,
  correo: u.email,
  telefono: u.telefono ?? '—',
  rol: ROL_LABEL[u.rol],
  activo: u.activo,
  rolApi: u.rol,
  telefonoApi: u.telefono,
})

export const mapFirma = (f: FirmaResponse): FirmaRow => ({
  id: String(f.id),
  usuarioId: String(f.usuarioId),
  usuario: f.usuarioNombre,
  correo: f.usuarioEmail,
  firmaId: f.firmaId,
  fecha: fechaDelCentro(f.fechaAsignacion),
  activa: f.activa,
})

// Contraseña inicial de una cuenta real. Se usa `crypto.getRandomValues`, no
// `Math.random()`: `Math.random()` no es criptográficamente seguro — su estado
// interno se puede reconstruir observando unas pocas salidas, así que quien vea
// una contraseña generada podría predecir las siguientes.
//
// El descarte de `byte >= limite` evita el sesgo de módulo: 256 no es múltiplo
// de 61 (el tamaño del alfabeto), así que un `% chars.length` directo haría más
// probables los primeros caracteres del alfabeto.
//
// El alfabeto omite a propósito los caracteres ambiguos (I, l, 1, O, 0) porque
// esta contraseña se dicta o se transcribe a mano al entregarla.
/**
 * Cuántos caracteres. Dieciséis, los mismos que genera el backend en
 * `ClaveGenerada` para un supervisor invitado.
 *
 * Eran DOCE, y doce dejó de tener margen el 20-11-2026: ese día el servidor
 * subió su mínimo a doce exactos (`PoliticaDeContrasena.MINIMO_CARACTERES`), de
 * modo que esta contraseña quedaba justo en el límite y cualquier ajuste futuro
 * del mínimo —o un recorte accidental— la habría vuelto inválida, con el
 * síntoma de «no se puede crear ningún usuario» en la cara del administrador.
 * Dieciséis le da holgura y la iguala con la del backend, que es la otra mitad
 * del mismo mecanismo.
 */
export const LARGO_DE_CLAVE_TEMPORAL = 16

export const randomPassword = () => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789#$%&'
  const limite = 256 - (256 % chars.length)
  const salida: string[] = []
  const buffer = new Uint8Array(32)

  while (salida.length < LARGO_DE_CLAVE_TEMPORAL) {
    crypto.getRandomValues(buffer)
    for (const byte of buffer) {
      if (salida.length === LARGO_DE_CLAVE_TEMPORAL) break
      if (byte < limite) salida.push(chars[byte % chars.length])
    }
  }

  return salida.join('')
}
