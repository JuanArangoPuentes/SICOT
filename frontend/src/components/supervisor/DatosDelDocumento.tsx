// Los datos que un documento formal pide y el contrato no tiene —número de
// factura, póliza, cédulas…—, preguntados justo antes de generarlo y firmarlo.
//
// Existe porque hasta el 28 de septiembre de 2026 SICOT generaba y firmaba el
// documento de un solo golpe con esos datos marcados «[dato pendiente]», y un
// documento firmado ya no se puede regenerar: el certificado para el pago
// quedaba firmado sin factura ni cuenta bancaria. Aquí el supervisor los
// escribe antes; los que deje vacíos siguen saliendo en rojo como pendientes,
// que es honesto, pero ya no por falta de oportunidad de darlos.
//
// Desde el 30-09-2026 también pide las tablas que el formato llena fila por
// fila: las obligaciones del contrato con su cumplimiento y su evidencia, los
// amparos de la póliza y las órdenes de pago. El Informe Final real del Centro
// relaciona treinta obligaciones; SICOT solo tenía una fila pendiente y el
// documento no se podía presentar tal como salía.
//
// Desde el 31-12-2026 se siente más corto sin esconder lo que falta: lo del
// contrato que ya está escrito y las filas ya completas van plegadas, con lo
// pendiente contado a la vista; las obligaciones generales vienen escritas; la
// evidencia lleva las fotos ya cargadas; y lo que se escribe se guarda solo.
//
// Qué datos pide cada formato lo decide el backend (GET /api/ia/plantillas):
// este componente solo los presenta.

import { useEffect, useRef, useState } from 'react'
import { Field, Modal } from '@/components/ui'
import type { DocumentoResponse, PlantillaDocumento, TablasDelDocumento } from '@/services/api/types'
import { verificarEnSecop } from '@/services/contratoService'
import { fechaDelCentro, formatFechaYHoraDelCentro } from '@/services/format'
import { esPersonal, type BorradorDelDocumento } from './borradorDelDocumento'
import { CAMPOS_DEL_SECOP, datosDelSecop } from './datosQueYaSabeElContrato'
import { contarFotos, escribirCelda, leerCelda, MAX_FOTOS, MAX_FOTOS_POR_FILA } from './fotosDeLaCelda'
import { TIPO_INFORME } from './informesDeSupervision'

/**
 * La misma lectura de «no» que hace el backend al redactar
 * (RedactorDeDocumentos.esNo): si el supervisor escribe «No» en la adición,
 * el valor actualizado no hace falta, y contarlo como pendiente era falso.
 */
export function esRespuestaNegativa(valor: string | undefined): boolean {
  if (!valor) return false
  const v = valor.trim().normalize('NFD').replace(/\p{M}/gu, '').toUpperCase().replace(/\./g, '')
  return (
    v === 'NO' ||
    v === 'N/A' ||
    v === 'NA' ||
    v.startsWith('NO APLICA') ||
    v.startsWith('NINGUN') ||
    v.startsWith('NO HUBO') ||
    v.startsWith('NO SE PRESENTARON')
  )
}

type Campo = PlantillaDocumento['campos'][number]
type Tabla = NonNullable<PlantillaDocumento['tablas']>[number]

/**
 * De lo escrito, solo lo que es de este documento (la factura, el periodo, el
 * número de informe): es lo único que se guarda como borrador del sub-paso.
 * Lo del contrato ya se recuerda aparte, y guardarlo también en el borrador
 * pisaba una corrección hecha después en otro documento.
 */
export function soloLoDelDocumento(
  plantilla: PlantillaDocumento,
  valores: Record<string, string>,
): Record<string, string> {
  const propios: Record<string, string> = {}
  for (const campo of plantilla.campos) {
    const valor = valores[campo.clave]?.trim()
    if (campo.porDocumento && valor) propios[campo.clave] = valor
  }
  return propios
}

/** Las filas con algo escrito, con cada celda recortada; las vacías no cuentan ni se envían. */
export function filasConContenido(filas: string[][] | undefined, columnas: number): string[][] {
  return (filas ?? [])
    .map((fila) => Array.from({ length: columnas }, (_, i) => (fila[i] ?? '').trim()))
    .filter((fila) => fila.some((celda) => celda !== ''))
}

/**
 * Lo que de las tablas es del contrato —el texto de cada obligación, la
 * póliza— para ofrecerlo en el siguiente documento. Las columnas de este
 * documento (lo hecho en el periodo, su evidencia) se dejan vacías: ofrecer
 * la evidencia del mes pasado era invitar a firmarla como si fuera de este.
 * Una tabla sin columnas del contrato (las órdenes de pago) no se recuerda.
 */
export function tablasDelContrato(plantilla: PlantillaDocumento, tablas: TablasDelDocumento): TablasDelDocumento {
  const recordadas: TablasDelDocumento = {}
  for (const tabla of plantilla.tablas ?? []) {
    if (!tabla.columnas.some((c) => c.delContrato)) continue
    const filas = filasConContenido(tablas[tabla.clave], tabla.columnas.length)
      .map((fila) => fila.map((celda, i) => (tabla.columnas[i].delContrato ? celda : '')))
      .filter((fila) => fila.some((celda) => celda !== ''))
    recordadas[tabla.clave] = filas
  }
  return recordadas
}

const claveDeTablas = (contratoId: number) => `sicot.tablasDelContrato.${contratoId}`

/**
 * Las tablas del contrato guardadas en este equipo (ver SupervisorPanel:
 * cláusulas y amparos públicos, no datos personales). Lo que no tenga la
 * forma esperada —otra versión de SICOT, almacenamiento bloqueado— se ignora
 * y el formulario abre vacío, que es lo mismo que pasaba antes.
 */
export function leerTablasDelContrato(contratoId: number): TablasDelDocumento {
  try {
    const crudo: unknown = JSON.parse(localStorage.getItem(claveDeTablas(contratoId)) ?? '{}')
    if (typeof crudo !== 'object' || crudo === null || Array.isArray(crudo)) return {}
    const tablas: TablasDelDocumento = {}
    for (const [clave, filas] of Object.entries(crudo)) {
      if (Array.isArray(filas) && filas.every((f) => Array.isArray(f) && f.every((c) => typeof c === 'string')))
        tablas[clave] = filas as string[][]
    }
    return tablas
  } catch {
    return {}
  }
}

export function guardarTablasDelContrato(contratoId: number, tablas: TablasDelDocumento): void {
  try {
    localStorage.setItem(claveDeTablas(contratoId), JSON.stringify(tablas))
  } catch {
    // Sin almacenamiento (ventana privada, cuota llena) se recuerda solo
    // mientras SICOT siga abierto.
  }
}

/**
 * Un opcional pasa a obligatorio cuando el dato del que depende dice que sí:
 * con una adición, el valor actualizado del contrato ya no se puede deducir y
 * sin él el informe queda con un pendiente.
 */
export function esObligatorio(campo: Campo, valores: Record<string, string>): boolean {
  if (!campo.opcional) return true
  if (!campo.dependeDe) return false
  const base = valores[campo.dependeDe]?.trim()
  return !!base && !esRespuestaNegativa(base)
}

/** Filas que admite el backend por tabla (GeneracionDocumentoService.MAX_FILAS). */
export const MAX_FILAS = 60

/** Lo que escribe el botón: la frase de los informes reales del Centro. */
export const NO_SE_REQUIRIO = 'No se requirió la obligación durante el periodo'

/**
 * Si la actividad dice que en el periodo no hubo nada que evidenciar, con la
 * misma lectura del backend (RedactorDeDocumentos.sinActividad).
 */
export function sinActividad(actividad: string | undefined): boolean {
  const v = (actividad ?? '').trim().normalize('NFD').replace(/\p{M}/gu, '').toUpperCase()
  return /^(NO SE REQUIRIO|NO REQUERID[OA]|NO APLICA|N\/A|NO SE PRESENTARON|NO SE PRESENTO)(?![A-Z0-9])/.test(v)
}

/**
 * Celdas vacías en filas que sí tienen algo escrito: salen en el documento
 * como «dato pendiente» aunque la tabla no esté vacía, y el contador lo dice
 * para que no se firme creyendo que estaba completa.
 *
 * `evidencia` es la columna de la evidencia, si la hay: vacía no cuenta cuando
 * la actividad de al lado dice que no hubo nada, porque el documento la deja en
 * blanco.
 */
export function celdasVacias(filas: string[][] | undefined, columnas: number, evidencia = -1): number {
  return filasConContenido(filas, columnas).reduce(
    (n, fila) => n + fila.filter((c, i) => c === '' && !(i === evidencia && i > 0 && sinActividad(fila[i - 1]))).length,
    0,
  )
}

const columnaDeEvidencia = (tabla: Tabla) => tabla.columnas.findIndex((c) => c.admiteFotos)

/** Con más filas que estas, la tabla se abre plegada: dieciséis obligaciones eran una pantalla sin fin. */
const FILAS_A_LA_VISTA = 3

const ESTILO_ACCION: React.CSSProperties = { padding: '7px 12px', fontSize: 12 }
const ESTILO_NOTA: React.CSSProperties = {
  fontSize: 12,
  color: 'var(--text-muted)',
  margin: '0 0 10px',
  lineHeight: 1.45,
}

/** Las fotos de una celda de evidencia: las que lleva y el botón para agregar otra de las ya cargadas. */
function FotosDeLaFila({
  donde,
  elegidas,
  fotos,
  cupo,
  onCambio,
}: {
  /** «la fila 2 de Obligaciones generales», para el nombre accesible de los botones. */
  donde: string
  elegidas: number[]
  fotos: DocumentoResponse[]
  /** Cuántas más caben en el documento. */
  cupo: number
  onCambio: (fotos: number[]) => void
}) {
  const [eligiendo, setEligiendo] = useState(false)
  const nombre = (id: number) => fotos.find((f) => f.id === id)?.nombre
  const libres = fotos.filter((f) => !elegidas.includes(f.id))
  const caben = elegidas.length < MAX_FOTOS_POR_FILA && cupo > 0
  return (
    <div style={{ marginBottom: 12 }}>
      {elegidas.map((id) => (
        <div
          key={id}
          className="fila-apilable"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            padding: '6px 10px',
            marginBottom: 6,
            border: '1px solid var(--border)',
            borderRadius: 6,
            fontSize: 12.5,
          }}
        >
          <span style={{ overflowWrap: 'anywhere' }}>
            {nombre(id) ? `Foto: ${nombre(id)}` : 'Esta foto ya no está en el contrato. Quítela para poder generar.'}
          </span>
          <button
            type="button"
            className="btn-ghost"
            style={{ padding: '3px 10px', fontSize: 12, flexShrink: 0 }}
            aria-label={`Quitar la foto ${nombre(id) ?? ''} de ${donde}`}
            onClick={() => onCambio(elegidas.filter((f) => f !== id))}
          >
            Quitar foto
          </button>
        </div>
      ))}
      {caben && libres.length > 0 && (
        <button
          type="button"
          className="btn-ghost"
          style={ESTILO_ACCION}
          aria-expanded={eligiendo}
          aria-label={`Agregar foto de la entrega a ${donde}`}
          onClick={() => setEligiendo((v) => !v)}
        >
          {eligiendo ? 'Cerrar la lista de fotos' : 'Agregar foto de la entrega'}
        </button>
      )}
      {eligiendo && caben && (
        <ul
          aria-label="Fotos cargadas en el contrato"
          style={{ listStyle: 'none', margin: '6px 0 0', padding: 0, maxHeight: 220, overflowY: 'auto' }}
        >
          {libres.map((f) => (
            <li key={f.id}>
              <button
                type="button"
                className="btn-ghost"
                style={{ ...ESTILO_ACCION, width: '100%', textAlign: 'left', marginBottom: 4 }}
                onClick={() => {
                  onCambio([...elegidas, f.id])
                  setEligiendo(false)
                }}
              >
                <span style={{ overflowWrap: 'anywhere' }}>{f.nombre}</span>
                <span style={{ color: 'var(--text-muted)' }}> · cargada el {fechaDelCentro(f.fechaSubida)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** Una tabla del formato: una tarjeta por fila, con un campo por columna. */
function EditorDeTabla({
  tabla,
  filas,
  sugerida,
  periodico,
  fotos,
  cupoDeFotos,
  onCambio,
}: {
  tabla: Tabla
  filas: string[][]
  /** Las filas vienen propuestas por SICOT, no escritas por el supervisor. */
  sugerida: boolean
  /** El documento relata lo hecho en un periodo: ahí cabe «No se requirió en el periodo». */
  periodico: boolean
  fotos: DocumentoResponse[]
  cupoDeFotos: number
  onCambio: (filas: string[][]) => void
}) {
  const evidencia = columnaDeEvidencia(tabla)
  const faltan = (fila: string[]) => celdasVacias([fila], tabla.columnas.length, evidencia)
  const vacia = (fila: string[]) => fila.every((c) => !c.trim())
  // Qué filas están plegadas, por posición. Una tabla larga abre con la
  // primera incompleta a la vista; las demás dicen en su renglón qué les falta.
  const [plegadas, setPlegadas] = useState<boolean[]>(() => {
    if (filas.length <= FILAS_A_LA_VISTA) return []
    const primera = filas.findIndex((f) => faltan(f) > 0)
    return filas.map((_, i) => i !== primera)
  })
  const plegar = (i: number, si: boolean) =>
    setPlegadas((prev) => filas.map((_, j) => (j === i ? si : (prev[j] ?? false))))
  const cambiarCelda = (fila: number, columna: number, valor: string) =>
    onCambio(filas.map((f, i) => (i === fila ? f.map((c, j) => (j === columna ? valor : c)) : f)))
  const agregar = useRef<HTMLButtonElement>(null)
  // Tras quitar una fila el foco pasa a «Agregar fila»: si se quedaba donde
  // estaba, el «Quitar» de la fila siguiente ocupaba su lugar y un doble clic
  // o un Enter repetido borraba también esa (revisión del 01-10-2026).
  const quitar = (i: number) => {
    onCambio(filas.filter((_, j) => j !== i))
    setPlegadas((prev) => prev.filter((_, j) => j !== i))
    // Después de dibujar: con la tabla llena, el botón aparece solo al quitar.
    setTimeout(() => agregar.current?.focus(), 0)
  }
  return (
    <fieldset
      style={{
        border: '1px solid var(--border)',
        borderRadius: 8,
        padding: '10px 12px 12px',
        margin: '4px 0 16px',
        // Un fieldset no baja de su contenido: sin esto, el resumen de una fila
        // plegada ensanchaba el formulario en un teléfono.
        minWidth: 0,
      }}
    >
      <legend style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)', padding: '0 4px' }}>
        {tabla.opcional ? `${tabla.etiqueta} (opcional)` : tabla.etiqueta}
      </legend>
      <p style={ESTILO_NOTA}>{tabla.ayuda}</p>
      {sugerida && tabla.avisoDeSugeridas && (
        <p style={{ ...ESTILO_NOTA, color: 'var(--alert-leve)' }}>{tabla.avisoDeSugeridas}</p>
      )}
      {evidencia >= 0 && fotos.length === 0 && (
        <p style={ESTILO_NOTA}>
          Para poner fotos en la evidencia, cárguelas primero en el sub-paso 3.2 y vuelva a abrir este formulario.
        </p>
      )}
      {filas.map((fila, i) => {
        const plegada = plegadas[i] ?? false
        const pendientes = faltan(fila)
        const estado = vacia(fila) ? 'vacía' : pendientes === 0 ? 'completa' : `faltan ${pendientes}`
        const donde = `la fila ${i + 1} de ${tabla.etiqueta}`
        return (
          <div
            key={i}
            role="group"
            aria-label={`${tabla.etiqueta}, fila ${i + 1}`}
            style={{
              borderTop: i > 0 ? '1px dashed var(--border)' : 'none',
              paddingTop: i > 0 ? 10 : 0,
              marginBottom: 6,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <button
                type="button"
                aria-expanded={!plegada}
                aria-label={`${plegada ? 'Abrir' : 'Plegar'} ${donde}: ${estado}`}
                onClick={() => plegar(i, !plegada)}
                style={{
                  flex: 1,
                  minWidth: 0,
                  display: 'flex',
                  gap: 6,
                  alignItems: 'center',
                  background: 'none',
                  border: 'none',
                  padding: '6px 0',
                  font: 'inherit',
                  fontSize: 12,
                  color: 'var(--text-secondary)',
                  textAlign: 'left',
                  cursor: 'pointer',
                }}
              >
                <span aria-hidden="true">{plegada ? '▸' : '▾'}</span>
                <span style={{ whiteSpace: 'nowrap' }}>Fila {i + 1}</span>
                {plegada && (
                  <span
                    style={{
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      color: 'var(--text-muted)',
                    }}
                  >
                    {fila[0]}
                  </span>
                )}
                <span
                  style={{
                    marginLeft: 'auto',
                    whiteSpace: 'nowrap',
                    color: pendientes > 0 ? 'var(--alert-leve)' : 'var(--text-muted)',
                  }}
                >
                  {estado}
                </span>
              </button>
              <button
                type="button"
                className="btn-ghost"
                style={{ padding: '3px 10px', fontSize: 12 }}
                aria-label={`Quitar ${donde}`}
                onClick={(e) => {
                  // El segundo clic de un doble clic no quita otra fila.
                  if (e.detail > 1) return
                  quitar(i)
                }}
              >
                Quitar
              </button>
            </div>
            {periodico && evidencia > 0 && !fila[evidencia - 1]?.trim() && (
              // Fuera de lo plegado: de dieciséis obligaciones, en un periodo
              // normal la mitad no se requiere, y así cada una es un toque.
              <button
                type="button"
                className="btn-ghost"
                style={{ ...ESTILO_ACCION, margin: '2px 0 8px' }}
                aria-label={`No se requirió en el periodo: ${donde}`}
                onClick={() => {
                  cambiarCelda(i, evidencia - 1, NO_SE_REQUIRIO)
                  if (filas.length > FILAS_A_LA_VISTA && fila[0]?.trim()) plegar(i, true)
                }}
              >
                No se requirió en el periodo
              </button>
            )}
            {!plegada &&
              tabla.columnas.map((columna, j) => {
                const { texto, fotos: citadas } = leerCelda(fila[j])
                return (
                  <div key={j}>
                    <Field label={`${columna.etiqueta} (fila ${i + 1})`}>
                      <textarea
                        // Varias tablas tienen una columna «Obligación»: el nombre
                        // accesible dice de cuál es cada campo.
                        aria-label={`${columna.etiqueta} (fila ${i + 1}) de ${tabla.etiqueta}`}
                        value={columna.admiteFotos ? texto : (fila[j] ?? '')}
                        onChange={(e) =>
                          cambiarCelda(
                            i,
                            j,
                            columna.admiteFotos ? escribirCelda(e.target.value, citadas) : e.target.value,
                          )
                        }
                        placeholder={`Ej.: ${columna.ejemplo}`}
                        maxLength={1500}
                        rows={columna.ejemplo.length > 40 ? 2 : 1}
                        style={{
                          width: '100%',
                          padding: '8px 10px',
                          resize: 'vertical',
                          font: 'inherit',
                          fontSize: 13,
                        }}
                      />
                    </Field>
                    {columna.admiteFotos && (fotos.length > 0 || citadas.length > 0) && (
                      <FotosDeLaFila
                        donde={donde}
                        elegidas={citadas}
                        fotos={fotos}
                        cupo={cupoDeFotos}
                        onCambio={(ids) => cambiarCelda(i, j, escribirCelda(texto, ids))}
                      />
                    )}
                  </div>
                )
              })}
          </div>
        )
      })}
      {filas.length < MAX_FILAS ? (
        <button
          ref={agregar}
          type="button"
          className="btn-ghost"
          style={ESTILO_ACCION}
          onClick={() => onCambio([...filas, tabla.columnas.map(() => '')])}
        >
          + Agregar fila a «{tabla.etiqueta}»
        </button>
      ) : (
        <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: 0 }}>
          El formato admite hasta {MAX_FILAS} filas en esta tabla.
        </p>
      )}
    </fieldset>
  )
}

/** Un dato del formato: una línea, un párrafo o una casilla. */
function CampoDelFormato({
  campo,
  obligatorio,
  valor,
  nota,
  onCambio,
}: {
  campo: Campo
  obligatorio: boolean
  valor: string
  /** De dónde salió el valor o qué revisar de él. */
  nota?: string | null
  onCambio: (valor: string) => void
}) {
  if (campo.casilla) {
    return (
      <label
        style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', marginBottom: 8, fontSize: 13 }}
      >
        <input
          type="checkbox"
          checked={valor === 'SI'}
          onChange={(e) => onCambio(e.target.checked ? 'SI' : '')}
          style={{ width: 20, height: 20, flexShrink: 0 }}
        />
        {campo.etiqueta}
      </label>
    )
  }
  const comun = {
    value: valor,
    onChange: (e: { target: { value: string } }) => onCambio(e.target.value),
    placeholder: `Ej.: ${campo.ejemplo}`,
  }
  return (
    <div>
      <Field label={obligatorio ? campo.etiqueta : `${campo.etiqueta} (opcional)`}>
        {campo.largo ? (
          <textarea
            {...comun}
            maxLength={2000}
            rows={3}
            style={{ width: '100%', padding: '9px 10px', resize: 'vertical', font: 'inherit', fontSize: 13 }}
          />
        ) : (
          <input type="text" {...comun} maxLength={600} style={{ width: '100%', padding: '9px 10px' }} />
        )}
      </Field>
      {nota && (
        <p role="status" style={{ ...ESTILO_NOTA, margin: '-6px 0 12px' }}>
          {nota}
        </p>
      )}
    </div>
  )
}

/** Con qué abre cada tabla: lo ya escrito, las filas sugeridas o una vacía para empezar. */
function filasParaEmpezar(tablas: Tabla[], escritas: TablasDelDocumento) {
  const filas: TablasDelDocumento = {}
  const sugeridas = new Set<string>()
  for (const t of tablas) {
    const previas = filasConContenido(escritas[t.clave], t.columnas.length)
    if (previas.length > 0) filas[t.clave] = previas
    else if (t.filasSugeridas?.length) {
      filas[t.clave] = filasConContenido(t.filasSugeridas, t.columnas.length)
      sugeridas.add(t.clave)
    } else filas[t.clave] = [t.columnas.map(() => '')]
  }
  return { filas, sugeridas }
}

/** Lo que el supervisor escribió en el formulario. `notas`, solo si el formulario las pidió. */
type AlTerminar = (datos: Record<string, string>, tablas: TablasDelDocumento, notas?: string) => void

export default function DatosDelDocumento({
  plantilla,
  iniciales,
  tablasIniciales = {},
  notas: notasIniciales,
  fotos = [],
  contratoId,
  recuperado = null,
  onGuardarBorrador,
  onConfirmar,
  onCancelar,
}: {
  plantilla: PlantillaDocumento
  /** Lo que el supervisor ya escribió para otro documento de este contrato (su cédula, la fecha de suscripción…). */
  iniciales: Record<string, string>
  /** Las filas ya escritas: las de este documento si se canceló antes, o las obligaciones del contrato. */
  tablasIniciales?: TablasDelDocumento
  /** Lo que ya escribió para las observaciones. Sin valor, el formulario no las pide. */
  notas?: string
  /** Las fotos cargadas en el contrato, para la columna de evidencia. */
  fotos?: DocumentoResponse[]
  /** Con él se ofrece lo que el SECOP II publica del contrato. */
  contratoId?: number
  /**
   * El borrador del equipo que ya viene mezclado en `iniciales`, y con qué se
   * empieza si el supervisor lo descarta. null si no había.
   */
  recuperado?: {
    borrador: BorradorDelDocumento
    sinEl: { datos: Record<string, string>; tablas: TablasDelDocumento }
  } | null
  /** Guarda lo escrito en este equipo y dice si pudo. Se llama un segundo después de cada cambio. */
  onGuardarBorrador?: (escrito: Omit<BorradorDelDocumento, 'guardadoEn'>) => boolean
  onConfirmar: AlTerminar
  /** Recibe lo escrito, para no perderlo si el supervisor vuelve a abrir el formulario. */
  onCancelar: AlTerminar
}) {
  const tablas = plantilla.tablas ?? []
  const soloDeLaPlantilla = (dados: Record<string, string>) => {
    const v: Record<string, string> = {}
    for (const c of plantilla.campos) if (dados[c.clave]) v[c.clave] = dados[c.clave]
    return v
  }
  const [valores, setValores] = useState<Record<string, string>>(() => soloDeLaPlantilla(iniciales))
  const [inicio, setInicio] = useState(() => filasParaEmpezar(tablas, tablasIniciales))
  const [filas, setFilas] = useState<TablasDelDocumento>(inicio.filas)
  const [notas, setNotas] = useState(notasIniciales ?? '')
  const pideNotas = notasIniciales !== undefined
  const [hayRecuperado, setHayRecuperado] = useState(recuperado !== null)

  // Los opcionales no se cuentan: el plazo se deduce de las fechas y el correo
  // del contratista no siempre existe; que falten no deja nada pendiente. Una
  // tabla cuenta como un dato: pendiente si no tiene ninguna fila escrita.
  const obligatorios = plantilla.campos.filter((c) => esObligatorio(c, valores))
  const falta = (c: Campo) => esObligatorio(c, valores) && !valores[c.clave]?.trim()
  const tablasObligatorias = tablas.filter((t) => !t.opcional)
  const tablasVacias = tablasObligatorias.filter(
    (t) => filasConContenido(filas[t.clave], t.columnas.length).length === 0,
  )
  const vacios = obligatorios.filter(falta).length + tablasVacias.length
  const totalObligatorios = obligatorios.length + tablasObligatorias.length
  const celdasSinLlenar = tablas.reduce(
    (n, t) => n + celdasVacias(filas[t.clave], t.columnas.length, columnaDeEvidencia(t)),
    0,
  )
  const cupoDeFotos = MAX_FOTOS - Object.values(filas).reduce((n, f) => n + contarFotos(f), 0)

  const limpios = () => {
    const l: Record<string, string> = {}
    for (const [clave, valor] of Object.entries(valores)) if (valor.trim()) l[clave] = valor.trim()
    return l
  }
  const tablasLimpias = () => {
    const l: TablasDelDocumento = {}
    for (const t of tablas) l[t.clave] = filasConContenido(filas[t.clave], t.columnas.length)
    return l
  }
  const terminar = (alTerminar: AlTerminar) =>
    pideNotas ? alTerminar(limpios(), tablasLimpias(), notas.trim()) : alTerminar(limpios(), tablasLimpias())
  const cancelar = () => terminar(onCancelar)

  // El borrador se guarda solo, un segundo después del último cambio: a cada
  // tecla sería escribir el informe entero en el disco por cada letra. Lo que
  // trae el formulario al abrir no es un cambio.
  const [guardado, setGuardado] = useState(false)
  const alAbrir = useRef({ valores, filas, notas })
  useEffect(() => {
    if (!onGuardarBorrador) return
    const a = alAbrir.current
    if (a.valores === valores && a.filas === filas && a.notas === notas) return
    const espera = setTimeout(
      () => setGuardado(onGuardarBorrador({ datos: limpios(), tablas: tablasLimpias(), notas: notas.trim() })),
      1000,
    )
    return () => clearTimeout(espera)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- se guarda al cambiar lo escrito, no con cada función nueva
  }, [valores, filas, notas])

  const empezarDeNuevo = () => {
    if (!recuperado) return
    const limpio = filasParaEmpezar(tablas, recuperado.sinEl.tablas)
    setValores(soloDeLaPlantilla(recuperado.sinEl.datos))
    setInicio(limpio)
    setFilas(limpio.filas)
    setNotas('')
    setHayRecuperado(false)
  }

  // Lo que el SECOP II publica se ofrece en los campos vacíos, sin esperar: la
  // consulta sale a internet y puede tardar o no responder, y el formulario
  // sirve igual sin ella.
  const [delSecop, setDelSecop] = useState<Record<string, string>>({})
  useEffect(() => {
    const vacios = plantilla.campos.filter((c) => CAMPOS_DEL_SECOP.includes(c.clave) && !iniciales[c.clave]?.trim())
    if (contratoId === undefined || vacios.length === 0) return
    let vigente = true
    verificarEnSecop(contratoId)
      .then((secop) => {
        if (!vigente) return
        const publicado = datosDelSecop(secop)
        const ofrecidos = Object.fromEntries(
          vacios.filter((c) => publicado[c.clave]).map((c) => [c.clave, publicado[c.clave]]),
        )
        setDelSecop(ofrecidos)
        setValores((prev) => {
          const siguiente = { ...prev }
          for (const [clave, valor] of Object.entries(ofrecidos)) if (!prev[clave]?.trim()) siguiente[clave] = valor
          return siguiente
        })
      })
      .catch(() => {
        // Sin red hacia el SECOP II los campos quedan vacíos, como siempre.
      })
    return () => {
      vigente = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- una consulta por formulario abierto
  }, [])

  const notaDe = (campo: Campo): string | null => {
    const valor = valores[campo.clave]?.trim()
    if (valor && valor === delSecop[campo.clave]) return 'Según el SECOP II; compárelo con su soporte.'
    // Solo el Informe de Supervisión certifica el cumplimiento con texto fijo.
    if (campo.clave === 'multas' && plantilla.tipo === TIPO_INFORME && valor && !esRespuestaNegativa(valor))
      return (
        'Declaró multas o sanciones, y el numeral de cumplimiento de este formato certifica que el contratista ' +
        'cumplió a cabalidad. Lea ese numeral en el borrador y explique lo ocurrido en las observaciones antes de firmar.'
      )
    return null
  }

  const pintar = (campos: Campo[]) =>
    campos.map((c) => (
      <CampoDelFormato
        key={c.clave}
        campo={c}
        obligatorio={esObligatorio(c, valores)}
        valor={valores[c.clave] ?? ''}
        nota={notaDe(c)}
        onCambio={(valor) => setValores((prev) => ({ ...prev, [c.clave]: valor }))}
      />
    ))
  const deEste = plantilla.campos.filter((c) => c.porDocumento)
  const delContrato = plantilla.campos.filter((c) => !c.porDocumento)
  const agrupar = deEste.length > 0 && delContrato.length > 0
  const faltanDelContrato = delContrato.filter(falta).length
  // Se decide al abrir: si se plegara al escribir el último dato, el campo
  // desaparecería debajo del cursor.
  const [contratoAbierto, setContratoAbierto] = useState(faltanDelContrato > 0)

  // El código va en el título solo si ya existe: «(PENDIENTE_DE_DEFINIR)» es
  // la marca interna de un formato sin código oficial, no algo que leer.
  const titulo = plantilla.codigo.startsWith('PENDIENTE')
    ? `Datos para ${plantilla.nombre}`
    : `Datos para ${plantilla.nombre} (${plantilla.codigo})`

  return (
    <Modal title={titulo} onClose={cancelar} width={tablas.length > 0 ? 640 : 560} cerrarAlTocarFuera={false}>
      <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: '0 0 14px', lineHeight: 1.5 }}>
        Estos datos van en el formato pero no están registrados en el contrato. Escríbalos como aparecen en sus
        soportes. Lo que deje vacío saldrá en el documento como «dato pendiente», en rojo; después de firmado ya no se
        puede corregir. Antes de firmar verá el borrador completo.
      </p>
      {hayRecuperado && recuperado && (
        <div
          role="status"
          className="fila-apilable"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            padding: '10px 12px',
            marginBottom: 14,
            borderRadius: 8,
            border: '1px solid var(--accent-line)',
            background: 'var(--accent-soft)',
            fontSize: 12.5,
            lineHeight: 1.5,
          }}
        >
          <span>
            Aquí está lo que dejó escrito el {formatFechaYHoraDelCentro(recuperado.borrador.guardadoEn)} en este equipo.
            {plantilla.campos.some(esPersonal) &&
              ' Las cédulas, las cuentas y los correos no se guardan: escríbalos de nuevo si le faltan.'}
          </span>
          <button
            type="button"
            className="btn-ghost"
            style={{ ...ESTILO_ACCION, flexShrink: 0 }}
            onClick={empezarDeNuevo}
          >
            Empezar de nuevo
          </button>
        </div>
      )}
      {agrupar ? (
        <>
          <h3 style={{ fontSize: 13, margin: '0 0 10px' }}>De este documento</h3>
          {pintar(deEste)}
          <details
            open={contratoAbierto}
            onToggle={(e) => setContratoAbierto(e.currentTarget.open)}
            style={{ borderTop: '1px solid var(--border)', marginBottom: 14 }}
          >
            <summary style={{ fontSize: 13, fontWeight: 600, padding: '13px 0', cursor: 'pointer' }}>
              Del contrato ·{' '}
              <span
                style={{ fontWeight: 400, color: faltanDelContrato > 0 ? 'var(--alert-leve)' : 'var(--text-muted)' }}
              >
                {faltanDelContrato > 0
                  ? `${faltanDelContrato === 1 ? 'falta' : 'faltan'} ${faltanDelContrato}`
                  : 'ya están escritos; ábralos si quiere revisarlos'}
              </span>
            </summary>
            {pintar(delContrato)}
          </details>
        </>
      ) : (
        pintar(plantilla.campos)
      )}
      {tablas.map((t) => (
        <EditorDeTabla
          // Al empezar de nuevo la tabla se monta otra vez, con sus filas plegadas como al abrir.
          key={`${t.clave}-${hayRecuperado}`}
          tabla={t}
          filas={filas[t.clave] ?? []}
          sugerida={inicio.sugeridas.has(t.clave)}
          periodico={plantilla.tipo === TIPO_INFORME}
          fotos={fotos}
          cupoDeFotos={cupoDeFotos}
          onCambio={(nuevas) => setFilas((prev) => ({ ...prev, [t.clave]: nuevas }))}
        />
      ))}
      {pideNotas && (
        <>
          <Field label="Observaciones: qué hizo o verificó, y qué novedades hubo">
            <textarea
              value={notas}
              onChange={(e) => setNotas(e.target.value)}
              placeholder="Ej.: Revisé los 30 ítems contra la ficha técnica y quedaron en la bodega. Sin novedades."
              maxLength={4000}
              rows={3}
              style={{ width: '100%', padding: '9px 10px', resize: 'vertical', font: 'inherit', fontSize: 13 }}
            />
          </Field>
          {!notas.trim() && (
            <p style={{ ...ESTILO_NOTA, margin: '-6px 0 12px' }}>
              Si las deja vacías, el apartado de observaciones saldrá como «dato pendiente».
            </p>
          )}
        </>
      )}
      <p
        style={{
          fontSize: 12,
          color: vacios + celdasSinLlenar > 0 ? 'var(--alert-leve)' : 'var(--text-muted)',
          margin: '4px 0 12px',
        }}
      >
        {vacios > 0
          ? `${vacios} de ${totalObligatorios} datos obligatorios quedarán marcados como pendientes.`
          : celdasSinLlenar === 0
            ? 'Todos los datos del formato están completos.'
            : ''}
        {celdasSinLlenar > 0 &&
          ` ${celdasSinLlenar === 1 ? 'Una celda' : `${celdasSinLlenar} celdas`} de las tablas ${celdasSinLlenar === 1 ? 'está vacía y saldrá' : 'están vacías y saldrán'} como «dato pendiente».`}
      </p>
      <p role="status" style={ESTILO_NOTA}>
        {guardado ? 'Borrador guardado en este equipo.' : ''}
      </p>
      <div style={{ display: 'flex', gap: 10 }}>
        <button className="btn-ghost" style={{ flex: 1, padding: '10px 0', fontSize: 13 }} onClick={cancelar}>
          Cancelar
        </button>
        <button
          className="btn-green"
          style={{ flex: 2, padding: '10px 0', fontSize: 13 }}
          onClick={() => terminar(onConfirmar)}
        >
          Generar y revisar
        </button>
      </div>
    </Modal>
  )
}
