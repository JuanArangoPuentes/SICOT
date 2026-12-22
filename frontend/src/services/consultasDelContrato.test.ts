import { beforeEach, describe, expect, it, vi } from 'vitest'

// Las consultas del panel del supervisor que pasan por la copia local, y los
// dos cambios que sin red van a la cola de este equipo (MDL-152).

const apiFetch = vi.fn()
vi.mock('./api/client', () => ({ apiFetch: (...args: unknown[]) => apiFetch(...args) }))

const conCopiaLocal = vi.fn((_clave: string, pedir: () => Promise<unknown>) => pedir())
vi.mock('./copiaLocal', () => ({
  conCopiaLocal: (clave: string, pedir: () => Promise<unknown>) => conCopiaLocal(clave, pedir),
}))

const enviarOEncolar = vi.fn()
vi.mock('./colaDeCambios', () => ({ enviarOEncolar: (c: unknown) => enviarOEncolar(c) }))

const { getAlertasContrato, marcarAlertaLeida } = await import('./alertaService')
const { getCronograma } = await import('./cronogramaService')
const { getEtapasContrato, cambiarEstadoSubetapa } = await import('./etapaService')
const { getRegistrosContrato } = await import('./registroService')
const { getSeguimiento } = await import('./seguimientoService')

describe('las consultas del contrato', () => {
  beforeEach(() => {
    apiFetch.mockReset().mockResolvedValue([])
    conCopiaLocal.mockClear()
    enviarOEncolar.mockReset()
  })

  it('alertas, cronograma y etapas se guardan en la copia local con su ruta como clave', async () => {
    await getAlertasContrato(5)
    await getCronograma(5)
    await getEtapasContrato(5)
    expect(conCopiaLocal.mock.calls.map((c) => c[0])).toEqual([
      '/api/contratos/5/alertas',
      '/api/contratos/5/cronograma',
      '/api/contratos/5/etapas',
    ])
    expect(apiFetch.mock.calls).toEqual([
      ['/api/contratos/5/alertas'],
      ['/api/contratos/5/cronograma'],
      ['/api/contratos/5/etapas'],
    ])
  })

  it('la bitácora y el seguimiento se piden directo, sin copia local', async () => {
    await getRegistrosContrato(5)
    await getSeguimiento()
    expect(conCopiaLocal).not.toHaveBeenCalled()
    expect(apiFetch.mock.calls).toEqual([['/api/contratos/5/registros'], ['/api/seguimiento/supervisores']])
  })

  it('marcar una alerta como leída va por la cola, con o sin contrato', async () => {
    enviarOEncolar.mockResolvedValue({ enCola: false, respuesta: undefined })
    await marcarAlertaLeida(12, 5)
    await marcarAlertaLeida(13)
    expect(enviarOEncolar.mock.calls).toEqual([
      [{ tipo: 'alerta-leida', contratoId: 5, alertaId: 12 }],
      [{ tipo: 'alerta-leida', contratoId: null, alertaId: 13 }],
    ])
  })

  it('cambiar un sub-paso devuelve lo que guardó el servidor, o null si quedó en la cola', async () => {
    const guardada = { id: 32, codigo: '3.2', estado: 'COMPLETADA' }
    enviarOEncolar.mockResolvedValueOnce({ enCola: false, respuesta: guardada })
    expect(await cambiarEstadoSubetapa(5, { id: 32, codigo: '3.2' }, 'COMPLETADA')).toEqual(guardada)
    expect(enviarOEncolar).toHaveBeenCalledWith({
      tipo: 'estado-subetapa',
      contratoId: 5,
      subetapaId: 32,
      codigo: '3.2',
      estado: 'COMPLETADA',
    })

    enviarOEncolar.mockResolvedValueOnce({ enCola: true })
    expect(await cambiarEstadoSubetapa(5, { id: 32, codigo: '3.2' }, 'COMPLETADA')).toBeNull()
  })
})
