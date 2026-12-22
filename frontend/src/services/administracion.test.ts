import { beforeEach, describe, expect, it, vi } from 'vitest'

// Las llamadas de Administración (usuarios y firmas) no se habían ejecutado
// nunca en una prueba. Fijan el contrato con el backend: ruta, método y cuerpo
// de cada una (MDL-152).

const apiFetch = vi.fn()
vi.mock('./api/client', () => ({ apiFetch: (...args: unknown[]) => apiFetch(...args) }))

const { getUsuarios, crearUsuario, actualizarUsuario, cambiarEstadoUsuario, enviarCredenciales } =
  await import('./usuarioService')
const { getFirmas, getMiFirma, crearFirma, cambiarEstadoFirma } = await import('./firmaService')

const JSON_CT = { 'Content-Type': 'application/json' }

describe('usuarios y firmas', () => {
  beforeEach(() => {
    apiFetch.mockReset().mockResolvedValue({})
  })

  it('las consultas van por GET a su ruta', async () => {
    await getUsuarios()
    await getFirmas()
    await getMiFirma()
    expect(apiFetch.mock.calls).toEqual([['/api/usuarios'], ['/api/firmas'], ['/api/firmas/mia']])
  })

  it('crear un usuario y una firma manda el cuerpo como JSON por POST', async () => {
    const usuario = { nombre: 'Alex Zapata', email: 'alex@ejemplo.co', rol: 'SUPERVISOR' } as never
    await crearUsuario(usuario)
    await crearFirma({ usuarioId: 9 })
    expect(apiFetch).toHaveBeenNthCalledWith(1, '/api/usuarios', {
      method: 'POST',
      headers: JSON_CT,
      body: JSON.stringify(usuario),
    })
    expect(apiFetch).toHaveBeenNthCalledWith(2, '/api/firmas', {
      method: 'POST',
      headers: JSON_CT,
      body: JSON.stringify({ usuarioId: 9 }),
    })
  })

  it('corregir un usuario va por PUT, y activarlo o desactivarlo por PATCH a /estado', async () => {
    await actualizarUsuario(4, { nombre: 'Alex F. Zapata' } as never)
    await cambiarEstadoUsuario(4, { activo: false })
    await cambiarEstadoFirma(7, { activa: true })
    expect(apiFetch).toHaveBeenNthCalledWith(1, '/api/usuarios/4', {
      method: 'PUT',
      headers: JSON_CT,
      body: JSON.stringify({ nombre: 'Alex F. Zapata' }),
    })
    expect(apiFetch).toHaveBeenNthCalledWith(2, '/api/usuarios/4/estado', {
      method: 'PATCH',
      headers: JSON_CT,
      body: JSON.stringify({ activo: false }),
    })
    expect(apiFetch).toHaveBeenNthCalledWith(3, '/api/firmas/7/estado', {
      method: 'PATCH',
      headers: JSON_CT,
      body: JSON.stringify({ activa: true }),
    })
  })

  it('reenviar las credenciales va por POST y devuelve lo que diga el servidor, también si no salió', async () => {
    apiFetch.mockResolvedValue({ enviado: false, error: 'El correo no está configurado.' })
    const r = await enviarCredenciales(4, {} as never)
    expect(apiFetch).toHaveBeenCalledWith('/api/usuarios/4/enviar-credenciales', {
      method: 'POST',
      headers: JSON_CT,
      body: '{}',
    })
    expect(r).toEqual({ enviado: false, error: 'El correo no está configurado.' })
  })
})
