import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AvisoDeVersionNueva } from './AvisoDeVersionNueva'
import { buscarActualizacion, reiniciarParaTerminar, type EstadoDeActualizacion } from '@/services/autoactualizacion'

vi.mock('@/services/autoactualizacion', () => ({
  buscarActualizacion: vi.fn(),
  reiniciarParaTerminar: vi.fn(),
  PAGINA_DE_DESCARGAS: 'https://example.test/descargas',
}))

const buscar = vi.mocked(buscarActualizacion)
const reiniciar = vi.mocked(reiniciarParaTerminar)

/** Hace que la búsqueda cuente `estado` en cuanto se abre la franja. */
function alAbrirCuenta(estado: EstadoDeActualizacion) {
  buscar.mockImplementation(async (avisar) => avisar(estado))
}

afterEach(() => {
  buscar.mockReset()
  reiniciar.mockReset()
})

describe('AvisoDeVersionNueva', () => {
  it('al día no ocupa espacio en la pantalla', () => {
    alAbrirCuenta({ fase: 'al-dia' })

    render(<AvisoDeVersionNueva />)

    expect(buscar).toHaveBeenCalledOnce()
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('mientras descarga avisa de que SICOT se cerrará un momento', async () => {
    alAbrirCuenta({ fase: 'descargando', version: '1.2.0', porcentaje: null })

    render(<AvisoDeVersionNueva />)

    expect(await screen.findByText('Actualizando SICOT a la versión 1.2.0.')).toBeTruthy()
    expect(screen.getByRole('status').textContent).toContain('Descargando…')
    expect(screen.getByRole('status').textContent).toContain('se cierra un momento')
  })

  it('con el tamaño conocido muestra el porcentaje', async () => {
    alAbrirCuenta({ fase: 'descargando', version: '1.2.0', porcentaje: 40 })

    render(<AvisoDeVersionNueva />)

    expect((await screen.findByRole('status')).textContent).toContain('Descargado 40 %.')
  })

  it('instalada ofrece reiniciar, y el botón no se puede pulsar dos veces', async () => {
    alAbrirCuenta({ fase: 'instalada', version: '1.2.0' })
    reiniciar.mockReturnValue(new Promise(() => {}))

    render(<AvisoDeVersionNueva />)

    const boton = await screen.findByRole('button', { name: 'Reiniciar ahora' })
    fireEvent.click(boton)

    expect(reiniciar).toHaveBeenCalledOnce()
    const pulsado = screen.getByRole('button', { name: 'Reiniciando…' }) as HTMLButtonElement
    expect(pulsado.disabled).toBe(true)
  })

  it('en el teléfono dice de dónde bajar la versión nueva', async () => {
    alAbrirCuenta({ fase: 'hay-que-bajarla', version: '1.2.0' })

    render(<AvisoDeVersionNueva />)

    const franja = await screen.findByRole('status')
    expect(franja.textContent).toContain('Hay una versión nueva de SICOT: la 1.2.0.')
    expect(franja.textContent).toContain('https://example.test/descargas')
  })

  it('si falló con versión conocida la nombra', async () => {
    alAbrirCuenta({ fase: 'fallo', version: '1.2.0', motivo: 'la firma no coincide' })

    render(<AvisoDeVersionNueva />)

    expect(await screen.findByText('No se pudo actualizar a la versión 1.2.0.')).toBeTruthy()
    expect(screen.getByRole('status').textContent).toContain('Sigue funcionando la versión instalada.')
  })

  it('si falló sin saber la versión no inventa una', async () => {
    alAbrirCuenta({ fase: 'fallo', version: null, motivo: 'el plugin no cargó' })

    render(<AvisoDeVersionNueva />)

    expect(await screen.findByText('No se pudo actualizar.')).toBeTruthy()
  })

  it('un aviso que llega después de cerrar la franja no se aplica', () => {
    let avisarTarde: ((estado: EstadoDeActualizacion) => void) | undefined
    buscar.mockImplementation(async (avisar) => {
      avisarTarde = avisar
    })
    const errores = vi.spyOn(console, 'error').mockImplementation(() => {})

    const { unmount } = render(<AvisoDeVersionNueva />)
    unmount()
    avisarTarde?.({ fase: 'instalada', version: '1.2.0' })

    expect(errores).not.toHaveBeenCalled()
    errores.mockRestore()
  })
})
