import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import VistaDocumentos from './VistaDocumentos'
import { ErrorAlGuardar } from '@/services/guardarArchivo'
import { contrato, documento } from '@/test/dobles'
import type { DocumentoResponse } from '@/services/api/types'

vi.mock('@/services/documentoService', () => ({
  verificarIntegridad: vi.fn(),
  descargarDocumento: vi.fn(),
}))

/**
 * La vista de Documentos es donde el supervisor comprueba qué firmó. Cada
 * prueba fija un caso en que, hasta la auditoría del 02-10-2026, la vista
 * afirmaba algo que no sabía: «Verificando…» para siempre tras un fallo,
 * «Sin generar aún» con el servidor caído, una fecha de otro día.
 */

async function servicio() {
  return vi.mocked(await import('@/services/documentoService'))
}

async function montar(props: Partial<React.ComponentProps<typeof VistaDocumentos>> = {}) {
  const resultado = render(
    <VistaDocumentos
      contrato={contrato()}
      docsContrato={[]}
      cargando={false}
      error={false}
      onReintentar={vi.fn()}
      tieneFirma={true}
      onIrASubPaso={vi.fn()}
      {...props}
    />,
  )
  await act(async () => {})
  return resultado
}

const actaFirmada = (): DocumentoResponse =>
  documento({
    id: 7,
    nombre: 'Acta de Inicio — CTMA-2026-0184',
    generadoPorIa: true,
    estado: 'APROBADO',
    firmaId: 'FIRMA-TEST',
  })

describe('VistaDocumentos', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('si la verificación de integridad falla, no se queda en «Verificando…» y deja reintentarla', async () => {
    const documentos = await servicio()
    documentos.verificarIntegridad.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await montar({ docsContrato: [actaFirmada()] })

    expect(screen.queryByText('Verificando…')).not.toBeInTheDocument()
    expect(screen.getAllByText('No se pudo verificar').length).toBeGreaterThan(0)

    documentos.verificarIntegridad.mockResolvedValueOnce({
      documentoId: 7,
      nombre: 'Acta de Inicio — CTMA-2026-0184',
      estado: 'INTEGRO',
      hashRegistrado: 'a',
      hashActual: 'a',
      firmaId: 'FIRMA-TEST',
    } as never)
    await act(async () => fireEvent.click(screen.getAllByRole('button', { name: /reintentar la verificación/i })[0]))

    expect(documentos.verificarIntegridad).toHaveBeenCalledTimes(2)
    expect(screen.queryByText('No se pudo verificar')).not.toBeInTheDocument()
    expect(screen.getAllByText('Íntegro').length).toBeGreaterThan(0)
  })

  it('tiene a mano los pasos para cargar en el SECOP II lo firmado, con el número del contrato', async () => {
    await montar({ contrato: contrato({ numeroContrato: 'CO1.PCCNTR.10057820' }) })

    const titulo = screen.getByRole('button', { name: /cómo cargar un documento firmado en el secop ii/i })
    fireEvent.click(titulo)

    expect(titulo).toHaveAttribute('aria-expanded', 'true')
    // En la búsqueda del SECOP se escribe la parte de números, como en la captura de Alex.
    expect(screen.getByText('10057820')).toBeInTheDocument()
    expect(
      screen.getByText(
        'Se abre el contrato. En el menú numerado de la izquierda, haga clic en «Ejecución del contrato» (el número 7).',
      ),
    ).toBeInTheDocument()
  })

  it('si no se pudieron consultar los documentos, lo dice en vez de «Sin generar aún»', async () => {
    const onReintentar = vi.fn()
    await montar({ error: true, onReintentar })

    expect(screen.queryByText('Sin generar aún')).not.toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent(/no se pudieron consultar los documentos/i)
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(onReintentar).toHaveBeenCalled()
  })

  it('mientras consulta los documentos no afirma que estén sin generar', async () => {
    await montar({ cargando: true })

    expect(screen.queryByText('Sin generar aún')).not.toBeInTheDocument()
    expect(screen.getByText(/consultando los documentos del contrato/i)).toBeInTheDocument()
  })

  it('con la consulta hecha y sin documentos, sí dice que están sin generar', async () => {
    await montar()

    // Los cuatro que arma SICOT; el Acta de Inicio la elabora Contratación.
    expect(screen.getAllByText('Sin generar aún')).toHaveLength(4)
  })

  it('la fecha de carga es la del Centro, no la de UTC', async () => {
    // 30/09 a las 20:15 en Colombia.
    await montar({ docsContrato: [documento({ fechaSubida: '2026-10-01T01:15:00Z' })] })

    expect(screen.getByText(/30\/09\/2026/)).toBeInTheDocument()
    expect(screen.queryByText(/01\/10\/2026/)).not.toBeInTheDocument()
  })

  it('un segundo toque en «Descargar» no abre otra descarga mientras la primera sigue', async () => {
    const documentos = await servicio()
    let terminar: (r: 'navegador') => void = () => {}
    documentos.descargarDocumento.mockReturnValue(new Promise((r) => (terminar = r)))
    await montar({ docsContrato: [documento()] })

    fireEvent.click(screen.getByRole('button', { name: 'Descargar' }))
    const ocupado = screen.getByRole('button', { name: 'Descargando…' })
    expect(ocupado).toBeDisabled()
    fireEvent.click(ocupado)
    expect(documentos.descargarDocumento).toHaveBeenCalledTimes(1)

    await act(async () => terminar('navegador'))
    expect(screen.getByRole('button', { name: 'Descargar' })).toBeEnabled()
  })

  it('si el teléfono no deja guardar el archivo, lo dice con su motivo y no invita a reintentar', async () => {
    const documentos = await servicio()
    documentos.descargarDocumento.mockRejectedValue(new ErrorAlGuardar('No queda espacio en el dispositivo'))
    await montar({ docsContrato: [documento()] })

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Descargar' })))

    const aviso = screen.getByRole('alert')
    expect(aviso).toHaveTextContent(/no se pudo guardar «Acta de Inicio» en este equipo/i)
    expect(aviso).toHaveTextContent('No queda espacio en el dispositivo')
    expect(aviso).not.toHaveTextContent(/intente de nuevo/i)
  })

  it('si el servidor no respondió a la descarga, no culpa al archivo', async () => {
    const documentos = await servicio()
    documentos.descargarDocumento.mockRejectedValue(new TypeError('Failed to fetch'))
    await montar({ docsContrato: [documento()] })

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Descargar' })))

    expect(screen.getByRole('alert')).toHaveTextContent(/no hubo respuesta del servidor de SICOT/i)
  })

  describe('sello de integridad', () => {
    const verificacion = (estado: string) =>
      ({
        documentoId: 7,
        nombre: 'Acta de Inicio — CTMA-2026-0184',
        estado,
        hashRegistrado: 'a',
        hashActual: 'b',
        firmaId: 'FIRMA-TEST',
      }) as never

    it('si el contenido cambió después de firmar, lo marca como alterado', async () => {
      const documentos = await servicio()
      documentos.verificarIntegridad.mockResolvedValue(verificacion('ALTERADO'))
      await montar({ docsContrato: [actaFirmada()] })

      expect(screen.getByText('⚠ Alterado')).toBeInTheDocument()
      expect(screen.queryByText('Íntegro')).not.toBeInTheDocument()
    })

    it('un documento firmado antes de registrar huellas no se da por íntegro', async () => {
      const documentos = await servicio()
      documentos.verificarIntegridad.mockResolvedValue(verificacion('NO_VERIFICABLE'))
      await montar({ docsContrato: [actaFirmada()] })

      expect(screen.getByText('Sin huella registrada')).toBeInTheDocument()
      expect(screen.queryByText('Íntegro')).not.toBeInTheDocument()
    })

    it('un estado que la vista no conoce no pinta ningún sello', async () => {
      const documentos = await servicio()
      documentos.verificarIntegridad.mockResolvedValue(verificacion('DESCONOCIDO'))
      await montar({ docsContrato: [actaFirmada()] })

      expect(screen.queryByText('Verificando…')).not.toBeInTheDocument()
      expect(screen.queryByText('Íntegro')).not.toBeInTheDocument()
      expect(screen.queryByText('No se pudo verificar')).not.toBeInTheDocument()
    })

    describe('firma de SICOT y sello de tiempo', () => {
      const conFirma = (firmaCriptografica: string, selloDeTiempo: string, estado = 'INTEGRO') =>
        ({
          ...(verificacion(estado) as object),
          firmaCriptografica,
          selloDeTiempo,
          selloFecha: selloDeTiempo === 'SIN_SELLO' ? null : '2026-12-18T19:30:00Z',
        }) as never

      it('con firma y sello válidos dice que está firmado por SICOT y cuándo se selló', async () => {
        const documentos = await servicio()
        documentos.verificarIntegridad.mockResolvedValue(conFirma('VALIDA', 'VALIDO'))
        await montar({ docsContrato: [actaFirmada()] })

        expect(screen.getByText('Íntegro')).toBeInTheDocument()
        // 19:30 UTC son las 14:30 en Colombia.
        expect(screen.getByText('Firma de SICOT · sellado 18/12/2026 14:30')).toBeInTheDocument()
      })

      it('sin sello solo menciona la firma de SICOT, sin alarma', async () => {
        const documentos = await servicio()
        documentos.verificarIntegridad.mockResolvedValue(conFirma('VALIDA', 'SIN_SELLO'))
        await montar({ docsContrato: [actaFirmada()] })

        expect(screen.getByText('Firma de SICOT')).toBeInTheDocument()
        expect(screen.queryByText(/⚠/)).not.toBeInTheDocument()
      })

      it('una clave que no es de SICOT se avisa aunque el contenido coincida', async () => {
        const documentos = await servicio()
        documentos.verificarIntegridad.mockResolvedValue(conFirma('CLAVE_NO_RECONOCIDA', 'SIN_SELLO'))
        await montar({ docsContrato: [actaFirmada()] })

        expect(screen.getByText('⚠ Clave no reconocida')).toBeInTheDocument()
        expect(screen.queryByText('Firma de SICOT')).not.toBeInTheDocument()
      })

      it('un sello que no corresponde se avisa', async () => {
        const documentos = await servicio()
        documentos.verificarIntegridad.mockResolvedValue(conFirma('VALIDA', 'INVALIDO'))
        await montar({ docsContrato: [actaFirmada()] })

        expect(screen.getByText('⚠ Sello de tiempo inválido')).toBeInTheDocument()
      })

      it('una firma que no corresponde ya la cuenta «Alterado»: no se repite', async () => {
        const documentos = await servicio()
        documentos.verificarIntegridad.mockResolvedValue(conFirma('INVALIDA', 'VALIDO', 'ALTERADO'))
        await montar({ docsContrato: [actaFirmada()] })

        expect(screen.getByText('⚠ Alterado')).toBeInTheDocument()
        expect(screen.queryByText(/Firma de SICOT/)).not.toBeInTheDocument()
      })

      it('un servidor anterior a la firma criptográfica no pinta nada de más', async () => {
        const documentos = await servicio()
        documentos.verificarIntegridad.mockResolvedValue(verificacion('INTEGRO'))
        await montar({ docsContrato: [actaFirmada()] })

        expect(screen.getByText('Íntegro')).toBeInTheDocument()
        expect(screen.queryByText(/Firma de SICOT/)).not.toBeInTheDocument()
      })

      it('tras un fallo de red, el reintento trae también la firma de SICOT', async () => {
        const documentos = await servicio()
        documentos.verificarIntegridad.mockRejectedValueOnce(new TypeError('Failed to fetch'))
        await montar({ docsContrato: [actaFirmada()] })
        expect(screen.queryByText('Firma de SICOT')).not.toBeInTheDocument()

        documentos.verificarIntegridad.mockResolvedValueOnce(conFirma('VALIDA', 'SIN_SELLO'))
        await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Reintentar la verificación' })))

        expect(screen.getByText('Firma de SICOT')).toBeInTheDocument()
      })
    })

    it('solo consulta la integridad de lo firmado', async () => {
      const documentos = await servicio()
      documentos.verificarIntegridad.mockResolvedValue(verificacion('INTEGRO'))
      await montar({ docsContrato: [documento({ id: 3 }), actaFirmada()] })

      expect(documentos.verificarIntegridad).toHaveBeenCalledTimes(1)
      expect(documentos.verificarIntegridad).toHaveBeenCalledWith(1, 7)
    })

    it('un resultado que llega después de salir de la vista no se aplica', async () => {
      const documentos = await servicio()
      let responder: (v: never) => void = () => {}
      documentos.verificarIntegridad.mockReturnValue(new Promise((r) => (responder = r)))
      const { unmount } = await montar({ docsContrato: [actaFirmada()] })

      unmount()
      // La vista ya no está: el resultado tardío se descarta sin romper nada
      // y no dispara una segunda consulta.
      await act(async () => responder(verificacion('INTEGRO')))
      expect(documentos.verificarIntegridad).toHaveBeenCalledTimes(1)
    })
  })

  it('sin firma electrónica avisa que hay que pedirla al Administrador', async () => {
    await montar({ tieneFirma: false })
    expect(screen.getByText('Falta su firma electrónica.')).toBeInTheDocument()
  })

  it('con firma, o sin saber todavía si la hay, no muestra ese aviso', async () => {
    await montar({ tieneFirma: null })
    expect(screen.queryByText('Falta su firma electrónica.')).not.toBeInTheDocument()
  })

  it('un documento generado sin firmar ofrece ir a su sub-paso a firmarlo', async () => {
    const onIrASubPaso = vi.fn()
    await montar({
      onIrASubPaso,
      docsContrato: [documento({ id: 9, nombre: 'Informe de Supervisión — CTMA', generadoPorIa: true })],
    })

    expect(screen.getAllByText('Sin generar aún')).toHaveLength(3)
    fireEvent.click(screen.getByRole('button', { name: /ir a firmar/i }))
    expect(onIrASubPaso).toHaveBeenCalledWith('3.4', 3)
  })

  it('un documento subido a mano con el nombre de un formato no cuenta como generado por SICOT', async () => {
    await montar({ docsContrato: [documento({ nombre: 'Informe de Supervisión', generadoPorIa: false })] })

    expect(screen.getAllByText('Sin generar aún')).toHaveLength(4)
    expect(screen.queryByRole('button', { name: /ir a firmar/i })).not.toBeInTheDocument()
  })

  it('en la lista del contrato dice el formato, quién firmó y si lo generó SICOT', async () => {
    await montar({
      docsContrato: [
        documento({
          id: 4,
          nombre: 'Informe Final',
          estado: 'APROBADO',
          formatoCodigo: 'GCCON-F-087',
          generadoPorIa: true,
          firmadoPorNombre: 'Ana Supervisora',
        }),
      ],
    })

    expect(screen.getByText(/GCCON-F-087 · PDF/)).toHaveTextContent(/Generado por SICOT · Firmado por Ana Supervisora/)
  })

  // «Pendiente» en una factura ya cargada hacía creer que faltaba algo con
  // ella (31-12-2026): cada documento dice lo que se sabe de él.
  it('lo cargado dice «Cargado», lo generado sin firma «Sin firmar» y lo firmado «Firmado»', async () => {
    await montar({ docsContrato: [documento({ nombre: 'Factura' })] })
    expect(screen.getByText('Cargado')).toBeInTheDocument()
    expect(screen.queryByText('Pendiente')).not.toBeInTheDocument()

    cleanup()
    await montar({ docsContrato: [documento({ nombre: 'Otro', generadoPorIa: true })] })
    expect(screen.getByText('Sin firmar')).toBeInTheDocument()

    cleanup()
    await montar({ docsContrato: [documento({ nombre: 'Otro', estado: 'APROBADO', firmaId: 'F' })] })
    expect(screen.getByText('Firmado')).toBeInTheDocument()
  })

  // ── Varios Informes de Supervisión (31-12-2026) ─────────────────────────

  const informe = (parcial: Partial<DocumentoResponse>) =>
    documento({ nombre: 'Informe de Supervisión Nro. 01 — CTMA', generadoPorIa: true, ...parcial })

  it('con un informe firmado ofrece hacer el siguiente, con su número', async () => {
    const onInformeSiguiente = vi.fn()
    const uno = informe({ id: 1, numeroInforme: '01', estado: 'APROBADO', firmaId: 'F' })
    await montar({ onInformeSiguiente, docsContrato: [uno] })

    expect(screen.getByText('Nro. 01 firmado')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Hacer el informe siguiente (Nro. 02)' }))
    expect(onInformeSiguiente).toHaveBeenCalledTimes(1)
  })

  it('con el siguiente a medias sigue diciendo que el primero está firmado, y ofrece terminarlo', async () => {
    const uno = informe({ id: 1, estado: 'APROBADO', firmaId: 'F' })
    const dos = informe({ id: 2, nombre: 'Informe de Supervisión Nro. 02 — CTMA', numeroInforme: '02' })
    await montar({ onInformeSiguiente: vi.fn(), docsContrato: [dos, uno] })

    expect(screen.getByRole('button', { name: 'Terminar el informe Nro. 02' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /ir a firmar/i })).not.toBeInTheDocument()
  })

  it('sin informes firmados, o con el contrato terminado, no lo ofrece', async () => {
    await montar({ onInformeSiguiente: vi.fn(), docsContrato: [informe({ id: 1, numeroInforme: '01' })] })
    expect(screen.queryByRole('button', { name: /informe siguiente/i })).not.toBeInTheDocument()

    cleanup()
    const uno = informe({ id: 1, numeroInforme: '01', estado: 'APROBADO', firmaId: 'F' })
    await montar({
      contrato: contrato({ estado: 'FINALIZADO' }),
      onInformeSiguiente: vi.fn(),
      docsContrato: [uno],
    })
    expect(screen.queryByRole('button', { name: /informe siguiente/i })).not.toBeInTheDocument()
  })

  it('en una foto muestra aparte lo que dicen sus metadatos de captura', async () => {
    await montar({ docsContrato: [documento({ tipo: 'IMAGEN', nombre: 'foto.jpg' })] })
    expect(screen.getByText(/la foto no trae fecha ni ubicación en sus metadatos/i)).toBeInTheDocument()
  })

  it('si el archivo quedó guardado donde usted eligió, lo confirma', async () => {
    const documentos = await servicio()
    documentos.descargarDocumento.mockResolvedValue('guardado')
    await montar({ docsContrato: [documento()] })

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Descargar' })))

    expect(screen.getByRole('status')).toHaveTextContent('«Acta de Inicio» quedó guardado donde usted eligió.')
  })

  it('en el navegador no pinta confirmación propia: la da el gestor de descargas', async () => {
    const documentos = await servicio()
    documentos.descargarDocumento.mockResolvedValue('navegador')
    await montar({ docsContrato: [documento()] })

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Descargar' })))

    expect(screen.queryByText(/quedó guardado/)).not.toBeInTheDocument()
  })
})
