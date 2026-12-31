// Paso 2.1 del proceso real: firma y devolución del Acta de Inicio.
//
// Según el proceso que documentó el supervisor el 15-10-2026, el acta no la
// genera SICOT: la elabora Contratación y llega por correo; el supervisor la
// firma y la devuelve respondiendo ese correo. El sistema «queda esperando»
// hasta tener dos cosas: el acta firmada y la evidencia de que se devolvió.
// Aquí se cargan las dos, y el backend no deja cerrar el paso sin ellas.

import { useRef, useState } from 'react'
import { asociarASubetapa, subirDocumento, verDocumento } from '@/services/documentoService'
import { motivoDelServidor } from '@/services/api/errores'
import { NOMBRE_ACTA_DE_GESTION } from '@/components/gestion/archivosDeLaCarga'
import { fechaDelCentro, formatBytes } from '@/services/format'
import type { DocumentoResponse } from '@/services/api/types'
import { BOTON } from './enlacesExternos'

export const NOMBRE_ACTA = 'Acta de Inicio firmada'
export const NOMBRE_EVIDENCIA = 'Evidencia del envío del acta'

interface Props {
  contratoId: number
  subetapaApiId?: number | null
  /** Documentos del contrato; de aquí salen los ya cargados en este paso. */
  documentos: DocumentoResponse[]
  onCargado: () => void
}

type Pieza = 'acta' | 'evidencia'
type Ocupado = Pieza | 'ver' | 'usar'

/** El mismo tope que el servidor (ArchivoValidator.TAMANIO_MAXIMO_BYTES). */
const TAMANIO_MAXIMO_BYTES = 20 * 1024 * 1024

/** Del más nuevo al más viejo: con «Cargar otra», la que vale es la última. */
const recientesPrimero = (documentos: DocumentoResponse[]) =>
  [...documentos].sort((a, b) => Date.parse(b.fechaSubida) - Date.parse(a.fechaSubida) || b.id - a.id)

/**
 * El acta que Gestión cargó con el contrato y todavía no es de ningún paso. Se
 * reconoce por el nombre con que la guarda la carga, o por su formato; nunca
 * una que haya redactado SICOT, que no está firmada.
 */
export function actaDeGestion(documentos: DocumentoResponse[]): DocumentoResponse | undefined {
  return recientesPrimero(documentos).find(
    (d) =>
      d.subetapaId == null &&
      d.tipo === 'PDF' &&
      !d.generadoPorIa &&
      (d.nombre.startsWith(NOMBRE_ACTA_DE_GESTION) || d.formatoCodigo === 'GCCON-F-018'),
  )
}

/**
 * Qué hay cargado en el paso, por el nombre con que lo guarda este mismo
 * componente. El acta es el PDF con su nombre (o, si no hay ninguno así, un PDF
 * que no sea la evidencia); la evidencia, el documento con su nombre o
 * cualquier otro que no sea el acta. Es la regla del backend: un PDF que no sea
 * la evidencia y dos documentos.
 *
 * Hasta el 18-10-2026 el acta era «el primer PDF»: si se cargaba primero la
 * evidencia en PDF, la pantalla la daba por el acta firmada y dejaba cerrar el
 * paso sin ella.
 */
export function piezasCargadas(documentos: DocumentoResponse[], subetapaApiId?: number | null) {
  const delPaso = recientesPrimero(documentos.filter((d) => subetapaApiId != null && d.subetapaId === subetapaApiId))
  const esEvidencia = (d: DocumentoResponse) => d.nombre.startsWith(NOMBRE_EVIDENCIA)
  const pdfs = delPaso.filter((d) => d.tipo === 'PDF')
  // Incluye la que cargó Gestión: «Acta de Inicio (cargada por Gestión)».
  const esActa = (d: DocumentoResponse) =>
    d.nombre.startsWith(NOMBRE_ACTA) || d.nombre.startsWith(NOMBRE_ACTA_DE_GESTION)
  const acta = pdfs.find(esActa) ?? pdfs.find((d) => !esEvidencia(d))
  const evidencia = delPaso.find(esEvidencia) ?? delPaso.find((d) => d !== acta && !esActa(d))
  return { acta, evidencia }
}

export default function ActaFirmadaYEnvio({ contratoId, subetapaApiId, documentos, onCargado }: Props) {
  const [cargando, setCargando] = useState<Ocupado | null>(null)
  const [error, setError] = useState<string | null>(null)
  const campoActa = useRef<HTMLInputElement>(null)
  const campoEvidencia = useRef<HTMLInputElement>(null)
  const { acta, evidencia } = piezasCargadas(documentos, subetapaApiId)
  // Solo mientras el paso no tenga acta: con una ya cargada, ofrecer otra
  // confunde sobre cuál vale.
  const deGestion = acta || !subetapaApiId ? undefined : actaDeGestion(documentos)

  const hacer = async (que: Ocupado, accion: () => Promise<unknown>, siFalla: string) => {
    setError(null)
    setCargando(que)
    try {
      await accion()
    } catch (e) {
      setError(motivoDelServidor(e, siFalla))
    } finally {
      setCargando(null)
    }
  }

  const cargar = async (pieza: Pieza, archivo: File | undefined) => {
    if (!archivo) return
    if (pieza === 'acta' && archivo.type !== 'application/pdf' && !archivo.name.toLowerCase().endsWith('.pdf')) {
      setError('El acta firmada tiene que ser el PDF que le envió Contratación, firmado.')
      return
    }
    // Se mira antes de subir: un escaneo de 30 MB viajaba entero por los datos
    // del teléfono para que el servidor lo rechazara al final, y lo que
    // volvía no decía cuánto pesaba ni cuánto se admite (revisión del
    // 23-12-2026). Mismo aviso que la foto de evidencia.
    if (archivo.size > TAMANIO_MAXIMO_BYTES) {
      setError(
        `El archivo pesa ${(archivo.size / 1024 / 1024).toFixed(1)} MB y el máximo son 20 MB. ` +
          'Escanéelo con menos resolución o expórtelo de nuevo y cárguelo.',
      )
      return
    }
    await hacer(
      pieza,
      async () => {
        await subirDocumento(contratoId, archivo, {
          nombre: pieza === 'acta' ? NOMBRE_ACTA : NOMBRE_EVIDENCIA,
          subetapaId: subetapaApiId ?? undefined,
        })
        onCargado()
      },
      'No se pudo cargar el archivo. Intente de nuevo.',
    )
  }

  const elegir = (pieza: Pieza) => (pieza === 'acta' ? campoActa : campoEvidencia).current?.click()

  const fila = (pieza: Pieza, titulo: string, ayuda: string, cargado: DocumentoResponse | undefined) => (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
      <span aria-hidden style={{ width: 14, color: cargado ? 'var(--accent)' : 'var(--text-muted)', fontWeight: 700 }}>
        {cargado ? '✓' : '○'}
      </span>
      <span style={{ fontSize: 12, color: 'var(--text-primary)', minWidth: 210 }}>{titulo}</span>
      {cargado ? (
        <>
          <span style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
            cargada{cargado.tamanioBytes != null ? ` · ${formatBytes(cargado.tamanioBytes)}` : ''}
            {cargado.subidoPorNombre ? ` · ${cargado.subidoPorNombre}` : ''}
          </span>
          {/* Un archivo equivocado se cambiaba solo pidiéndole al Administrador
              que lo borrara. El anterior queda en el contrato: aquí se muestra
              el último. */}
          <button
            type="button"
            className="btn-ghost"
            style={BOTON}
            aria-label={`Cargar otra: ${titulo}`}
            disabled={cargando !== null}
            onClick={() => elegir(pieza)}
          >
            {cargando === pieza ? 'Cargando…' : 'Cargar otra'}
          </button>
        </>
      ) : (
        <>
          <button
            type="button"
            className="btn-green"
            style={{ ...BOTON, opacity: cargando ? 0.6 : 1 }}
            disabled={cargando !== null}
            onClick={() => elegir(pieza)}
          >
            {cargando === pieza ? 'Cargando…' : 'Cargar'}
          </button>
          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{ayuda}</span>
        </>
      )}
    </div>
  )

  return (
    <div style={{ paddingLeft: 26, display: 'flex', flexDirection: 'column', gap: 6, marginTop: 6 }}>
      <span style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
        Contratación le envía el Acta de Inicio por correo. Fírmela, devuélvala respondiendo ese mismo correo y cargue
        aquí las dos cosas:
      </span>
      <input
        ref={campoActa}
        type="file"
        accept="application/pdf"
        style={{ display: 'none' }}
        onChange={(e) => {
          void cargar('acta', e.target.files?.[0])
          e.target.value = ''
        }}
      />
      <input
        ref={campoEvidencia}
        type="file"
        accept="application/pdf,image/jpeg,image/png"
        style={{ display: 'none' }}
        onChange={(e) => {
          void cargar('evidencia', e.target.files?.[0])
          e.target.value = ''
        }}
      />
      {fila('acta', 'Acta de Inicio firmada', 'PDF', acta)}
      {deGestion && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', paddingLeft: 22 }}>
          <span style={{ fontSize: 12, color: 'var(--text-primary)' }}>
            Gestión ya cargó el acta el {fechaDelCentro(deGestion.fechaSubida)}. Si es la que usted firmó, no la cargue
            otra vez.
          </span>
          <button
            type="button"
            className="btn-ghost"
            style={BOTON}
            aria-label="Ver el acta que cargó Gestión"
            disabled={cargando !== null}
            onClick={() =>
              void hacer(
                'ver',
                () => verDocumento(contratoId, deGestion.id, deGestion.nombre),
                'No se pudo abrir el acta. Intente de nuevo.',
              )
            }
          >
            {cargando === 'ver' ? 'Abriendo…' : 'Ver'}
          </button>
          <button
            type="button"
            className="btn-green"
            style={BOTON}
            disabled={cargando !== null}
            onClick={() =>
              void hacer(
                'usar',
                async () => {
                  await asociarASubetapa(contratoId, deGestion.id, subetapaApiId!)
                  onCargado()
                },
                'No se pudo usar esa acta. Intente de nuevo.',
              )
            }
          >
            {cargando === 'usar' ? 'Guardando…' : 'Usar esta, ya está firmada'}
          </button>
        </div>
      )}
      {fila('evidencia', 'Evidencia de que la devolvió', 'pantallazo o PDF del correo enviado', evidencia)}
      {acta && evidencia ? (
        <span style={{ fontSize: 11.5, color: 'var(--accent)' }}>Listo: ya puede marcar el paso como completado.</span>
      ) : (
        <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
          El paso no se puede cerrar hasta cargar{' '}
          {!acta && !evidencia ? 'las dos' : acta ? 'la evidencia del envío' : 'el acta firmada'}.
        </span>
      )}
      {!subetapaApiId && (
        <span style={{ fontSize: 11.5, color: 'var(--alert-leve)' }}>
          Este paso todavía no existe en el servidor; los archivos quedarían en el contrato sin asociarse al paso.
        </span>
      )}
      {error && (
        <span role="alert" style={{ fontSize: 11.5, color: 'var(--alert-critica)' }}>
          {error}
        </span>
      )}
    </div>
  )
}
