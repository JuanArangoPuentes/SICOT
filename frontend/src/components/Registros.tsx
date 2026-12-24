import { hoyEnElCentro } from '@/services/format'
import { guardarArchivo } from '@/services/guardarArchivo'
import { useGuardadoDeArchivo } from '@/hooks/useGuardadoDeArchivo'
import { useState } from 'react'
import AvisoDeGuardado from './AvisoDeGuardado'
import { Chip } from './ui'

/**
 * Una entrada de la bitácora de auditoría: una acción que alguien ejecutó
 * sobre el contrato. No es un mensaje ni una notificación — SICOT no registra
 * envíos ni acuses de recibo, así que aquí no hay destinatario ni estado de
 * entrega.
 */
export interface Registro {
  id: string
  tipo: 'Contrato' | 'Etapa' | 'Documento' | 'Firma' | 'Otro'
  /** Acción real ejecutada, legible (p. ej. "Documento firmado"). */
  accion: string
  /** Quien ejecutó la acción. */
  actor: string
  fecha: string
  asunto: string
}

const TIPOS = ['Todos', 'Contrato', 'Etapa', 'Documento', 'Firma', 'Otro'] as const

/**
 * En qué punto está la consulta de la bitácora al servidor.
 *
 * Antes solo existía la lista: con el servidor caído, o mientras la respuesta
 * venía en camino, la pantalla decía «Aún no hay acciones registradas», que
 * sobre un contrato con historia es falso. Una bitácora vacía y una bitácora
 * que no se pudo leer no son lo mismo, y quien audita tiene que saber cuál es.
 */
export type EstadoDeRegistros = 'cargando' | 'error' | 'listo'

/** El estilo que tenían los rótulos cuando eran <div>: la pantalla no cambia. */
const ETIQUETA: React.CSSProperties = {
  display: 'block',
  fontSize: 11,
  color: 'var(--text-muted)',
  marginBottom: 4,
}

export default function Registros({
  extra,
  estado = 'listo',
  onReintentar,
}: {
  extra: Registro[]
  estado?: EstadoDeRegistros
  onReintentar?: () => void
}) {
  const [tipo, setTipo] = useState<(typeof TIPOS)[number]>('Todos')
  const [actor, setActor] = useState('')
  const [desde, setDesde] = useState('')
  const [hasta, setHasta] = useState('')
  const guardado = useGuardadoDeArchivo()

  const toDate = (f: string) => {
    const [d, m, y] = f.slice(0, 10).split('/')
    return new Date(`${y}-${m}-${d}`)
  }

  const filtrados = extra.filter((r) => {
    if (tipo !== 'Todos' && r.tipo !== tipo) return false
    if (actor && !r.actor.toLowerCase().includes(actor.toLowerCase())) return false
    if (desde && toDate(r.fecha) < new Date(desde)) return false
    if (hasta && toDate(r.fecha) > new Date(hasta)) return false
    return true
  })

  /**
   * Descarga la bitácora que se está viendo (con los filtros aplicados) como
   * CSV. Se genera en el navegador a partir de los registros ya cargados: no
   * hay endpoint de exportación en el backend y no hace falta uno para esto.
   *
   * Separador `;` y BOM UTF-8 porque el destino real es Excel en español, que
   * con `,` mete todo en una sola columna y sin BOM rompe las tildes.
   */
  const descargarCsv = () => {
    if (filtrados.length === 0) return
    // Las comillas no bastan: Excel ejecuta como fórmula una celda que empieza
    // por =, +, -, @, tabulador o retorno, aunque vaya entre comillas. El
    // nombre de quien actuó lo escribe una persona (Gestión al invitar a un
    // supervisor), así que un «=HIPERVINCULO(…)» llegaba vivo a la hoja de
    // quien audita. Se antepone un apóstrofo, que Excel muestra como texto.
    const neutralizar = (valor: string) => (/^[=+\-@\t\r]/.test(valor) ? `'${valor}` : valor)
    const escapar = (valor: string) => `"${neutralizar(valor).replace(/"/g, '""')}"`
    const cabecera = ['Fecha', 'Tipo', 'Acción', 'Responsable', 'Descripción']
    const filas = filtrados.map((r) => [r.fecha, r.tipo, r.accion, r.actor, r.asunto].map(escapar).join(';'))
    // BOM y salto CRLF construidos por código: Excel en español necesita
    // ambos, y escribirlos como literales dejaría caracteres invisibles en
    // el archivo fuente.
    const bom = String.fromCharCode(0xfeff)
    const salto = String.fromCharCode(13, 10)
    const csv = bom + [cabecera.map(escapar).join(';'), ...filas].join(salto)
    // La fecha del Centro: desde las 7 de la noche, la de UTC ya es mañana.
    const nombre = `sicot-registros-${hoyEnElCentro()}.csv`
    // `guardarArchivo` y no un enlace `download`: en el APK de Android el
    // enlace no hacía nada, sin error ni aviso (MDL-184).
    void guardado.guardar(nombre, () => guardarArchivo(new Blob([csv], { type: 'text/csv;charset=utf-8' }), nombre))
  }

  const iconFor = (t: Registro['tipo']) =>
    t === 'Firma' ? 'F' : t === 'Documento' ? 'D' : t === 'Etapa' ? 'E' : t === 'Contrato' ? 'C' : '·'

  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: 24 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 16,
          marginBottom: 16,
          flexWrap: 'wrap',
        }}
      >
        <div>
          <div className="eyebrow">Trazabilidad del contrato</div>
          <h2 style={{ margin: '0 0 4px', fontSize: 18 }}>Registros</h2>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
            Bitácora de acciones ejecutadas sobre el contrato · {filtrados.length} de {extra.length} registros
          </p>
        </div>
        <button
          className="btn-ghost"
          onClick={descargarCsv}
          disabled={filtrados.length === 0}
          title={
            filtrados.length === 0
              ? 'No hay registros que descargar'
              : 'Descarga en CSV los registros que se ven en pantalla'
          }
          style={{
            padding: '8px 14px',
            fontSize: 12,
            opacity: filtrados.length === 0 ? 0.5 : 1,
            cursor: filtrados.length === 0 ? 'not-allowed' : 'pointer',
          }}
        >
          Descargar registros (CSV)
        </button>
      </div>

      <AvisoDeGuardado aviso={guardado.aviso} error={guardado.error} />

      {/* Filtros */}
      <div
        className="card"
        style={{
          padding: '12px 14px',
          marginBottom: 16,
          display: 'flex',
          gap: 10,
          flexWrap: 'wrap',
          alignItems: 'flex-end',
        }}
      >
        <div style={{ minWidth: 150 }}>
          {/* <label htmlFor> y no un <div> con el texto. El <div> se VE igual y
              no existe para quien usa un lector de pantalla: el control quedaba
              anunciado como «cuadro combinado» a secas, sin decir de qué. Son
              los filtros de la bitácora, así que sin esto no hay forma de saber
              qué se está filtrando. */}
          <label htmlFor="registros-tipo" style={ETIQUETA}>
            Tipo
          </label>
          <select id="registros-tipo" value={tipo} onChange={(e) => setTipo(e.target.value as typeof tipo)}>
            {TIPOS.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
        <div style={{ flex: 1, minWidth: 200 }}>
          <label htmlFor="registros-responsable" style={ETIQUETA}>
            Responsable
          </label>
          <input
            id="registros-responsable"
            type="text"
            value={actor}
            onChange={(e) => setActor(e.target.value)}
            placeholder="Nombre de quien ejecutó la acción"
            style={{ width: '100%', padding: '9px 10px' }}
          />
        </div>
        <div>
          <label htmlFor="registros-desde" style={ETIQUETA}>
            Desde
          </label>
          <input
            id="registros-desde"
            type="date"
            value={desde}
            onChange={(e) => setDesde(e.target.value)}
            style={{
              padding: '8px 10px',
              background: 'var(--bg-input)',
              border: '1px solid var(--border)',
              borderRadius: 8,
              color: 'var(--text-primary)',
              fontFamily: 'var(--font-ui)',
              fontSize: 13,
              colorScheme: 'dark',
            }}
          />
        </div>
        <div>
          <label htmlFor="registros-hasta" style={ETIQUETA}>
            Hasta
          </label>
          <input
            id="registros-hasta"
            type="date"
            value={hasta}
            onChange={(e) => setHasta(e.target.value)}
            style={{
              padding: '8px 10px',
              background: 'var(--bg-input)',
              border: '1px solid var(--border)',
              borderRadius: 8,
              color: 'var(--text-primary)',
              fontFamily: 'var(--font-ui)',
              fontSize: 13,
              colorScheme: 'dark',
            }}
          />
        </div>
        {(tipo !== 'Todos' || actor || desde || hasta) && (
          <button
            className="btn-ghost"
            style={{ padding: '8px 12px', fontSize: 12 }}
            onClick={() => {
              setTipo('Todos')
              setActor('')
              setDesde('')
              setHasta('')
            }}
          >
            Limpiar
          </button>
        )}
      </div>

      {/* Lista */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {filtrados.map((r) => (
          <div
            key={r.id}
            className="card"
            style={{ padding: '12px 14px', display: 'flex', gap: 12, alignItems: 'flex-start' }}
          >
            <div
              style={{
                width: 30,
                height: 30,
                borderRadius: 8,
                flexShrink: 0,
                background: 'var(--accent-soft)',
                border: '1px solid var(--accent-line)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 14,
              }}
            >
              {iconFor(r.tipo)}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 3 }}>
                <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.08em', color: 'var(--accent)' }}>
                  {r.tipo.toUpperCase()}
                </span>
                <span style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                  {r.fecha}
                </span>
              </div>
              <div style={{ fontSize: 13, color: 'var(--text-primary)', marginBottom: 3 }}>{r.asunto}</div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>Por: {r.actor}</div>
            </div>
            <Chip text={r.accion} type="running" />
          </div>
        ))}
        {/* Solo sin nada que mostrar: si ya había registros y falla un
            refresco de fondo, la lista buena se queda a la vista. */}
        {!filtrados.length && extra.length === 0 && estado === 'error' && (
          <div
            role="alert"
            className="card"
            style={{ padding: 24, textAlign: 'center', fontSize: 13, color: 'var(--text-secondary)' }}
          >
            <p style={{ margin: '0 0 12px' }}>
              No se pudo consultar la bitácora en el servidor. No significa que el contrato no tenga acciones
              registradas.
            </p>
            {onReintentar && (
              <button className="btn-ghost" style={{ padding: '7px 14px', fontSize: 12 }} onClick={onReintentar}>
                Reintentar
              </button>
            )}
          </div>
        )}
        {!filtrados.length && extra.length === 0 && estado === 'cargando' && (
          <div
            role="status"
            className="card"
            style={{ padding: 24, textAlign: 'center', fontSize: 13, color: 'var(--text-muted)' }}
          >
            Consultando la bitácora en el servidor…
          </div>
        )}
        {!filtrados.length && (extra.length > 0 || estado === 'listo') && (
          <div className="card" style={{ padding: 24, textAlign: 'center', fontSize: 13, color: 'var(--text-muted)' }}>
            {extra.length === 0
              ? 'Aún no hay acciones registradas para este contrato.'
              : 'No hay registros que coincidan con los filtros aplicados.'}
          </div>
        )}
      </div>
    </div>
  )
}
