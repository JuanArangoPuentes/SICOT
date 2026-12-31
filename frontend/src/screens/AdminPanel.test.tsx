import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AdminPanel from './AdminPanel'
import { PrefsProvider } from '@/prefs'
import { sesionAdministrador } from '@/test/dobles'
import { ApiError } from '@/services/api/client'
import type { FirmaResponse, SeguimientoResponse, UsuarioResponse } from '@/services/api/types'

/**
 * Pruebas del panel del Administrador.
 *
 * Desde el 06-11-2026 el panel es solo para supervisar a los supervisores: el
 * avance de cada uno y las cuentas y firmas con que trabajan. Estas pruebas
 * fijan eso, para que una vista de cifras generales o el catálogo de formatos
 * no vuelvan a colarse en la pantalla de la Subdirección.
 */

vi.mock('@/services/usuarioService', () => ({
  getUsuarios: vi.fn(),
  crearUsuario: vi.fn(),
  actualizarUsuario: vi.fn(),
  cambiarEstadoUsuario: vi.fn(),
  enviarCredenciales: vi.fn(),
}))
vi.mock('@/services/seguimientoService', () => ({
  getSeguimiento: vi.fn(),
}))
vi.mock('@/services/firmaService', () => ({
  getFirmas: vi.fn(),
  crearFirma: vi.fn(),
  cambiarEstadoFirma: vi.fn(),
  getMiFirma: vi.fn(),
}))

const ALEX: UsuarioResponse = {
  id: 7,
  nombre: 'Alex Fernando Zapata Ríos',
  email: 'afzapatar@sena.edu.co',
  telefono: '3001234567',
  rol: 'SUPERVISOR',
  activo: true,
  fechaCreacion: '2026-10-15T14:00:00Z',
}

function seguimientoCon(firmaVigente: boolean): SeguimientoResponse {
  return {
    supervisores: [
      {
        id: ALEX.id,
        nombre: ALEX.nombre,
        email: ALEX.email,
        activo: true,
        firmaVigente,
        contratosFinalizados: 0,
        contratos: [],
      },
    ],
    contratosSinSupervisor: [],
    resumen: {
      corte: '2026-11-06',
      frase: 'Al 06/11/2026: no hay contratos activos.',
      activos: 0,
      aTiempo: 0,
      enRiesgo: 0,
      atrasados: 0,
      sinDatos: 0,
      suspendidos: 0,
      borradores: 0,
      sinSupervisor: 0,
      supervisoresSinFirma: 0,
      pasosSinDocumento: 0,
    },
    ordenDeAtencion: [],
    generadoEn: '2026-11-06T20:00:00Z',
  }
}

function firma(id: number, firmaId: string, activa: boolean): FirmaResponse {
  return {
    id,
    usuarioId: ALEX.id,
    usuarioNombre: ALEX.nombre,
    usuarioEmail: ALEX.email,
    firmaId,
    activa,
    asignadoPorId: 1,
    asignadoPorNombre: 'Administrador SICOT',
    fechaAsignacion: '2026-11-06T20:05:00Z',
  }
}

/** La fila de la tabla que contiene `texto` (un GridRow es un div con sus celdas). */
function filaCon(texto: string): HTMLElement {
  return screen.getByText(texto).closest('span')!.parentElement as HTMLElement
}

function montar(props: Partial<React.ComponentProps<typeof AdminPanel>> = {}) {
  return render(
    <PrefsProvider>
      <AdminPanel
        vista="seguimiento"
        onCambiarVista={vi.fn()}
        usuario={sesionAdministrador()}
        onLogout={vi.fn()}
        onOpenSettings={vi.fn()}
        {...props}
      />
    </PrefsProvider>,
  )
}

describe('AdminPanel', () => {
  // Ver la nota de SupervisorPanel.test.tsx: el `restoreAllMocks` global obliga
  // a fijar los valores de retorno en cada prueba, no al declarar el mock.
  beforeEach(async () => {
    localStorage.clear()
    vi.mocked((await import('@/services/usuarioService')).getUsuarios).mockResolvedValue([ALEX])
    vi.mocked((await import('@/services/firmaService')).getFirmas).mockResolvedValue([])
    vi.mocked((await import('@/services/seguimientoService')).getSeguimiento).mockResolvedValue(seguimientoCon(true))
  })

  it('el avance de los supervisores encabeza el panel con la frase del resumen', async () => {
    montar()

    expect(await screen.findByText('Al 06/11/2026: no hay contratos activos.')).toBeInTheDocument()
    expect(screen.getByText(ALEX.nombre)).toBeInTheDocument()
  })

  it('solo ofrece supervisar y gestionar cuentas: sin panel de cifras ni catálogo de formatos', async () => {
    montar()
    await screen.findByText(ALEX.nombre)

    expect(screen.getAllByText('Avance de los supervisores').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Usuarios').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Firmas electrónicas').length).toBeGreaterThan(0)
    expect(screen.queryByText('Panel de Control')).not.toBeInTheDocument()
    expect(screen.queryByText('Formatos documentales')).not.toBeInTheDocument()
  })

  /**
   * La vista activa viene de la URL (ADR-007). Si el panel dejara de respetar
   * esa prop, los enlaces profundos volverían a llevar siempre a la misma
   * pantalla — el defecto que ese ADR corrigió.
   */
  it('respeta la vista que le llega por props, no una interna', async () => {
    montar({ vista: 'usuarios' })

    expect(await screen.findByText('Cuentas de SICOT')).toBeInTheDocument()
    expect(screen.queryByText('Al 06/11/2026: no hay contratos activos.')).not.toBeInTheDocument()
  })

  it('pide al servidor las cuentas, las firmas y el avance al montar', async () => {
    const { getUsuarios } = await import('@/services/usuarioService')
    const { getFirmas } = await import('@/services/firmaService')
    const { getSeguimiento } = await import('@/services/seguimientoService')

    montar()

    await waitFor(() => {
      expect(getUsuarios).toHaveBeenCalled()
      expect(getFirmas).toHaveBeenCalled()
      expect(getSeguimiento).toHaveBeenCalled()
    })
  })

  /**
   * Un fallo del servidor no debe dejar la pantalla en blanco ni hacerse pasar
   * por una lista vacía: el administrador tiene que saber que no se consultó.
   */
  it('si no se pudieron consultar las cuentas, lo dice en vez de mostrar una tabla vacía', async () => {
    const { getUsuarios } = await import('@/services/usuarioService')
    vi.mocked(getUsuarios).mockRejectedValue(new Error('servidor caído'))

    montar({ vista: 'usuarios' })

    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudieron consultar las cuentas')
  })

  // «Recargue la página» no sirve en la app de escritorio ni en el teléfono.
  it('si no se pudieron consultar las cuentas, «Volver a consultar» las pide otra vez', async () => {
    const { getUsuarios } = await import('@/services/usuarioService')
    vi.mocked(getUsuarios).mockRejectedValueOnce(new Error('servidor caído')).mockResolvedValueOnce([ALEX])

    montar({ vista: 'usuarios' })
    const aviso = await screen.findByRole('alert')
    fireEvent.click(within(aviso).getByRole('button', { name: 'Volver a consultar' }))

    expect(await screen.findByText(ALEX.email)).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  describe('la firma del supervisor desde el avance', () => {
    it('al supervisor sin firma se le asigna desde su propia tarjeta', async () => {
      const { getSeguimiento } = await import('@/services/seguimientoService')
      const { crearFirma } = await import('@/services/firmaService')
      vi.mocked(getSeguimiento).mockResolvedValue(seguimientoCon(false))
      vi.mocked(crearFirma).mockResolvedValue({
        id: 1,
        usuarioId: ALEX.id,
        usuarioNombre: ALEX.nombre,
        usuarioEmail: ALEX.email,
        firmaId: 'FE-2026-0007',
        activa: true,
        asignadoPorId: 1,
        asignadoPorNombre: 'Administrador SICOT',
        fechaAsignacion: '2026-11-06T20:05:00Z',
      })

      montar()
      const tarjeta = await screen.findByRole('region', { name: `Supervisor ${ALEX.nombre}` })
      fireEvent.click(within(tarjeta).getByRole('button', { name: 'Asignar firma' }))

      // El diálogo abre con SU cuenta elegida, no con la primera de la lista.
      const dialogo = await screen.findByRole('dialog')
      expect(within(dialogo).getByRole('combobox')).toHaveValue(String(ALEX.id))
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Asignar firma' }))

      await waitFor(() => expect(crearFirma).toHaveBeenCalledWith({ usuarioId: ALEX.id }))
    })

    it('no ofrece el botón a quien ya tiene firma vigente', async () => {
      montar()
      const tarjeta = await screen.findByRole('region', { name: `Supervisor ${ALEX.nombre}` })

      expect(within(tarjeta).queryByRole('button', { name: 'Asignar firma' })).not.toBeInTheDocument()
    })
  })

  describe('firmas electrónicas', () => {
    it('al reasignar la firma, la anterior queda revocada en la tabla, como en el servidor', async () => {
      // El servidor revoca la firma vigente antes de crear la nueva. Hasta el
      // 21-12-2026 la tabla mostraba las dos como «Vigente» hasta recargar.
      const { getFirmas, crearFirma } = await import('@/services/firmaService')
      vi.mocked(getFirmas).mockResolvedValue([firma(1, 'FE-2026-0001', true)])
      vi.mocked(crearFirma).mockResolvedValue(firma(2, 'FE-2026-0002', true))

      montar({ vista: 'firmas' })
      await screen.findByText('FE-2026-0001')
      fireEvent.click(screen.getByRole('button', { name: '+ Asignar firma' }))
      const dialogo = await screen.findByRole('dialog')
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Asignar firma' }))
      fireEvent.click(await within(dialogo).findByRole('button', { name: 'Aceptar' }))

      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      expect(within(filaCon('FE-2026-0001')).getByText('Revocada')).toBeInTheDocument()
      expect(within(filaCon('FE-2026-0002')).getByText('Vigente')).toBeInTheDocument()
      expect(screen.getAllByText('Vigente')).toHaveLength(1)
    })

    it('cerrar la ventana con la firma ya asignada la deja en la tabla y pone al día el avance', async () => {
      // Hasta el 21-12-2026, cerrar con la X después de asignar dejaba la
      // firma fuera de la tabla, aunque ya existía en el servidor.
      const { crearFirma } = await import('@/services/firmaService')
      const { getSeguimiento } = await import('@/services/seguimientoService')
      vi.mocked(crearFirma).mockResolvedValue(firma(2, 'FE-2026-0002', true))
      vi.mocked(getSeguimiento).mockClear()

      montar({ vista: 'firmas' })
      await screen.findByText('Aún no hay firmas asignadas')
      await waitFor(() => expect(getSeguimiento).toHaveBeenCalledTimes(1))
      fireEvent.click(screen.getByRole('button', { name: '+ Asignar firma' }))
      const dialogo = await screen.findByRole('dialog')
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Asignar firma' }))
      await within(dialogo).findByText('Firma FE-2026-0002 asignada')
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Cerrar ventana' }))

      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      expect(within(filaCon('FE-2026-0002')).getByText('Vigente')).toBeInTheDocument()
      await waitFor(() => expect(getSeguimiento).toHaveBeenCalledTimes(2))
    })

    it('cerrar la ventana antes de asignar no crea ninguna firma', async () => {
      const { crearFirma } = await import('@/services/firmaService')
      vi.mocked(crearFirma).mockClear()

      montar({ vista: 'firmas' })
      await screen.findByText('Aún no hay firmas asignadas')
      fireEvent.click(screen.getByRole('button', { name: '+ Asignar firma' }))
      fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cerrar ventana' }))

      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      expect(crearFirma).not.toHaveBeenCalled()
      expect(screen.getByText('Aún no hay firmas asignadas')).toBeInTheDocument()
    })

    it('revocar una firma la marca revocada y ofrece restaurarla', async () => {
      const { getFirmas, cambiarEstadoFirma } = await import('@/services/firmaService')
      vi.mocked(getFirmas).mockResolvedValue([firma(1, 'FE-2026-0001', true)])
      vi.mocked(cambiarEstadoFirma).mockResolvedValue(firma(1, 'FE-2026-0001', false))

      montar({ vista: 'firmas' })
      await screen.findByText('FE-2026-0001')
      fireEvent.click(screen.getByRole('button', { name: 'Revocar' }))

      expect(await screen.findByRole('button', { name: 'Restaurar' })).toBeInTheDocument()
      expect(cambiarEstadoFirma).toHaveBeenCalledWith(1, { activa: false })
      expect(within(filaCon('FE-2026-0001')).getByText('Revocada')).toBeInTheDocument()
    })

    it('si el servidor no deja restaurar, muestra su motivo y se puede cerrar', async () => {
      const { getFirmas, cambiarEstadoFirma } = await import('@/services/firmaService')
      vi.mocked(getFirmas).mockResolvedValue([firma(1, 'FE-2026-0001', false)])
      vi.mocked(cambiarEstadoFirma).mockRejectedValue(
        new ApiError(409, 'La cuenta ya tiene otra firma activa. Revóquela antes de restaurar FE-2026-0001.'),
      )

      montar({ vista: 'firmas' })
      fireEvent.click(await screen.findByRole('button', { name: 'Restaurar' }))

      const aviso = await screen.findByRole('alert')
      expect(aviso).toHaveTextContent('Revóquela antes de restaurar FE-2026-0001')
      fireEvent.click(within(aviso).getByRole('button', { name: 'Cerrar' }))
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('un fallo sin respuesta del servidor también se dice, con el nombre de la persona', async () => {
      const { getFirmas, cambiarEstadoFirma } = await import('@/services/firmaService')
      vi.mocked(getFirmas).mockResolvedValue([firma(1, 'FE-2026-0001', true)])
      vi.mocked(cambiarEstadoFirma).mockRejectedValue(new TypeError('Failed to fetch'))

      montar({ vista: 'firmas' })
      fireEvent.click(await screen.findByRole('button', { name: 'Revocar' }))

      expect(await screen.findByRole('alert')).toHaveTextContent(
        `No se pudo cambiar el estado de la firma de ${ALEX.nombre}.`,
      )
    })

    it('si no se pudieron consultar las firmas, lo dice y no las da por inexistentes', async () => {
      const { getFirmas } = await import('@/services/firmaService')
      vi.mocked(getFirmas).mockRejectedValue(new Error('servidor caído'))

      montar({ vista: 'firmas' })

      expect(await screen.findByRole('alert')).toHaveTextContent('No se pudieron consultar las firmas')
      expect(screen.queryByText('Aún no hay firmas asignadas')).not.toBeInTheDocument()
    })

    it('si no se pudieron consultar las firmas, «Volver a consultar» las pide otra vez', async () => {
      const { getFirmas } = await import('@/services/firmaService')
      vi.mocked(getFirmas).mockRejectedValueOnce(new Error('servidor caído')).mockResolvedValueOnce([])

      montar({ vista: 'firmas' })
      const aviso = await screen.findByRole('alert')
      fireEvent.click(within(aviso).getByRole('button', { name: 'Volver a consultar' }))

      expect(await screen.findByText('Aún no hay firmas asignadas')).toBeInTheDocument()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })
  })

  describe('cuentas', () => {
    it('desactivar una cuenta la marca inactiva, ofrece reactivarla y pone al día el avance', async () => {
      const { cambiarEstadoUsuario } = await import('@/services/usuarioService')
      const { getSeguimiento } = await import('@/services/seguimientoService')
      vi.mocked(cambiarEstadoUsuario).mockResolvedValue({ ...ALEX, activo: false })
      vi.mocked(getSeguimiento).mockClear()

      montar({ vista: 'usuarios' })
      await screen.findByText(ALEX.nombre)
      await waitFor(() => expect(getSeguimiento).toHaveBeenCalledTimes(1))
      fireEvent.click(screen.getByRole('button', { name: 'Desactivar' }))

      expect(await screen.findByRole('button', { name: 'Reactivar' })).toBeInTheDocument()
      expect(cambiarEstadoUsuario).toHaveBeenCalledWith(ALEX.id, { activo: false })
      expect(screen.getByText('Inactivo')).toBeInTheDocument()
      // Una cuenta inactiva no recibe firma.
      expect(screen.queryByRole('button', { name: /Asignar firma/ })).not.toBeInTheDocument()
      await waitFor(() => expect(getSeguimiento).toHaveBeenCalledTimes(2))
    })

    it('si el servidor no deja desactivarla, muestra su motivo', async () => {
      const { cambiarEstadoUsuario } = await import('@/services/usuarioService')
      vi.mocked(cambiarEstadoUsuario).mockRejectedValue(
        new ApiError(409, 'Tiene asignados 2 contratos en curso: reasígnelos antes de desactivar la cuenta.'),
      )

      montar({ vista: 'usuarios' })
      fireEvent.click(await screen.findByRole('button', { name: 'Desactivar' }))

      expect(await screen.findByRole('alert')).toHaveTextContent('Tiene asignados 2 contratos en curso')
      expect(screen.getByText('Activo')).toBeInTheDocument()
    })

    it('un fallo sin respuesta del servidor se dice con el nombre de la cuenta', async () => {
      const { cambiarEstadoUsuario } = await import('@/services/usuarioService')
      vi.mocked(cambiarEstadoUsuario).mockRejectedValue(new TypeError('Failed to fetch'))

      montar({ vista: 'usuarios' })
      fireEvent.click(await screen.findByRole('button', { name: 'Desactivar' }))

      expect(await screen.findByRole('alert')).toHaveTextContent(`No se pudo cambiar el estado de ${ALEX.nombre}.`)
    })

    it('«Asignar firma» en la fila abre el diálogo con esa cuenta elegida', async () => {
      montar({ vista: 'usuarios' })
      await screen.findByText(ALEX.nombre)
      fireEvent.click(screen.getByRole('button', { name: /Asignar firma/ }))

      const dialogo = await screen.findByRole('dialog')
      expect(within(dialogo).getByRole('combobox')).toHaveValue(String(ALEX.id))
    })

    it('«Restablecer contraseña» abre el restablecimiento de esa cuenta y se puede cerrar', async () => {
      montar({ vista: 'usuarios' })
      await screen.findByText(ALEX.nombre)
      fireEvent.click(screen.getByRole('button', { name: 'Restablecer contraseña' }))

      const dialogo = await screen.findByRole('dialog')
      expect(within(dialogo).getByText('Restablecer contraseña')).toBeInTheDocument()
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Cerrar ventana' }))
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    })

    it('«+ Nuevo usuario» abre el formulario de cuenta nueva', async () => {
      montar({ vista: 'usuarios' })
      await screen.findByText(ALEX.nombre)
      fireEvent.click(screen.getByRole('button', { name: '+ Nuevo usuario' }))

      const dialogo = await screen.findByRole('dialog')
      expect(within(dialogo).getByText('Crear nuevo supervisor / gestor')).toBeInTheDocument()
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Cerrar ventana' }))
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    })
  })

  describe('el avance cuando el servidor falla', () => {
    it('con la respuesta del servidor, muestra su motivo', async () => {
      const { getSeguimiento } = await import('@/services/seguimientoService')
      vi.mocked(getSeguimiento).mockRejectedValue(new ApiError(503, 'Base de datos no disponible'))

      montar()

      expect(
        await screen.findByText('No se pudo consultar el avance de los supervisores: Base de datos no disponible'),
      ).toBeInTheDocument()
    })

    it('sin respuesta, pide revisar la conexión y usar «Actualizar»', async () => {
      const { getSeguimiento } = await import('@/services/seguimientoService')
      vi.mocked(getSeguimiento).mockRejectedValue(new TypeError('Failed to fetch'))

      montar()

      expect(await screen.findByText(/Revise la conexión y use «Actualizar»/)).toBeInTheDocument()
    })
  })

  it('el menú lateral cambia la vista por la URL', async () => {
    const onCambiarVista = vi.fn()
    montar({ onCambiarVista })
    await screen.findByText(ALEX.nombre)

    fireEvent.click(screen.getAllByText('Usuarios')[0])

    expect(onCambiarVista).toHaveBeenCalledWith('usuarios')
  })
})
