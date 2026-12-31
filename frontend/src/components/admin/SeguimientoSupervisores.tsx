// Seguimiento de supervisores: en qué parte del proceso va cada uno, contrato
// por contrato. Lo pidió la dirección del proyecto el 24-09-2026: el
// Administrador tiene que poder ver «a detalle en qué parte y cómo va cada
// supervisor con la información de su respectivo contrato» sin entrar al panel
// de cada uno.
//
// Todo lo que se pinta viene de GET /api/seguimiento/supervisores. El semáforo
// es el mismo cálculo que ve el supervisor en su panel (Cronograma, en el
// backend): aquí no se recalcula nada, para que el Administrador y el
// supervisor nunca vean dos estados distintos del mismo contrato.

import { useMemo, useState } from 'react'
import { Chip, type ChipType } from '@/components/ui'
import AvisoDeGuardado from '@/components/AvisoDeGuardado'
import { IconAlertTriangle, IconUsers } from '@/components/icons'
import { useGuardadoDeArchivo } from '@/hooks/useGuardadoDeArchivo'
import { diasEnPalabras, formatCOP, formatFecha, formatFechaYHoraDelCentro } from '@/services/format'
import { descargarInformeDeSeguimiento, nombreDelInforme } from '@/services/seguimientoService'
import type {
  ContratoSeguimiento,
  EstadoContrato,
  SeguimientoResponse,
  SupervisorSeguimiento,
} from '@/services/api/types'
import {
  SEMAFORO,
  estadoDocumentosFormales,
  filasDelAvance,
  pasoDelContrato,
  porcentajeDelProceso,
  supervisoresDelAvance,
  type FiltroDelAvance,
} from './filasDelAvance'
import { ResumenDelAvance } from './ResumenDelAvance'
import { TablaDeAvance, idDeLaFila, idDeLaTarjeta } from './TablaDeAvance'

const ESTADO_CONTRATO: Record<EstadoContrato, { label: string; type: ChipType }> = {
  BORRADOR: { label: 'Borrador', type: 'pending' },
  ACTIVO: { label: 'Activo', type: 'running' },
  SUSPENDIDO: { label: 'Suspendido', type: 'unassigned' },
  FINALIZADO: { label: 'Finalizado', type: 'finished' },
  CANCELADO: { label: 'Cancelado', type: 'inactive' },
}

function fechaYHora(iso: string | null | undefined) {
  return iso ? formatFechaYHoraDelCentro(iso) : '—'
}

/**
 * Avance del PROCESO, no de las entregas: cuenta sub-pasos cerrados. Un contrato
 * con todo entregado puede ir al 40 % porque le faltan las actas, y uno al 90 %
 * puede deber mercancía. Por eso se rotula así y al lado va la próxima entrega.
 */
function BarraDeAvance({ c }: { c: ContratoSeguimiento }) {
  const pct = porcentajeDelProceso(c)
  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
        <span style={{ color: 'var(--text-secondary)' }}>
          Avance del proceso: {c.subetapasCompletadas} de {c.subetapasTotales} sub-pasos completados
        </span>
        <span style={{ fontWeight: 600 }}>{pct}%</span>
      </div>
      <div
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Avance del proceso"
        style={{ height: 8, borderRadius: 4, background: 'var(--border)', overflow: 'hidden' }}
      >
        <div style={{ width: `${pct}%`, height: '100%', background: 'var(--accent)' }} />
      </div>
    </div>
  )
}

function Etapas({ c }: { c: ContratoSeguimiento }) {
  return (
    <div style={{ display: 'flex', gap: 4 }} role="group" aria-label="Avance por paso">
      {c.etapas.map((e) => (
        <div key={e.id} title={`Paso ${e.numero} — ${e.nombre}: ${e.porcentaje}%`} style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              height: 6,
              borderRadius: 3,
              background:
                e.estado === 'COMPLETADA'
                  ? 'var(--accent)'
                  : e.estado === 'EN_CURSO'
                    ? 'var(--chip-blue)'
                    : 'var(--border)',
            }}
          />
          <div
            style={{
              fontSize: 11,
              color: e.estado === 'EN_CURSO' ? 'var(--text-primary)' : 'var(--text-muted)',
              marginTop: 3,
              textAlign: 'center',
              fontWeight: e.estado === 'EN_CURSO' ? 600 : 400,
            }}
          >
            {e.numero}
          </div>
        </div>
      ))}
    </div>
  )
}

function DetalleContrato({ c }: { c: ContratoSeguimiento }) {
  return (
    <div
      style={{
        marginTop: 12,
        borderTop: '1px solid var(--border)',
        paddingTop: 12,
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1fr)',
        gap: 14,
      }}
    >
      <div>
        <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}>Pasos y sub-pasos</div>
        {c.etapas.length === 0 && (
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            El contrato todavía no tiene etapas: se crean cuando el supervisor abre su panel.
          </div>
        )}
        {c.etapas.map((e) => (
          <div key={e.id} style={{ marginBottom: 8 }}>
            <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)' }}>
              Paso {e.numero} — {e.nombre} · {e.porcentaje}%
            </div>
            <ul
              style={{
                listStyle: 'none',
                margin: '4px 0 0',
                padding: 0,
                display: 'grid',
                gridTemplateColumns: 'minmax(0, 1fr)',
                gap: 2,
              }}
            >
              {e.subEtapas.map((s) => (
                <li key={s.id} style={{ fontSize: 12, display: 'flex', gap: 6, alignItems: 'baseline' }}>
                  {/* role="img": sin rol, un lector de pantalla no lee el
                      aria-label de un span, y el estado del sub-paso solo se
                      decía con el color del punto (axe, 24-12-2026). */}
                  <span
                    role="img"
                    aria-label={
                      s.estado === 'COMPLETADA' ? 'Completado' : s.estado === 'EN_CURSO' ? 'En curso' : 'Pendiente'
                    }
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: '50%',
                      flexShrink: 0,
                      background:
                        s.estado === 'COMPLETADA'
                          ? 'var(--accent)'
                          : s.estado === 'EN_CURSO'
                            ? 'var(--chip-blue)'
                            : 'var(--border)',
                    }}
                  />
                  <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-muted)', flexShrink: 0 }}>
                    {s.codigo}
                  </span>
                  <span style={{ minWidth: 0 }}>
                    {s.nombre}
                    <span style={{ color: 'var(--text-muted)' }}> · {s.responsable}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div>
        <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}>Expediente ({c.documentos.length})</div>
        {c.documentos.length === 0 && (
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Todavía no hay documentos en el expediente.</div>
        )}
        <ul
          style={{
            listStyle: 'none',
            margin: 0,
            padding: 0,
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1fr)',
            gap: 4,
          }}
        >
          {c.documentos.map((d) => (
            <li key={d.id} style={{ fontSize: 12, display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
              <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{d.nombre}</span>
              {d.subetapaCodigo && <span style={{ color: 'var(--text-muted)' }}>· sub-paso {d.subetapaCodigo}</span>}
              <span style={{ color: 'var(--text-muted)' }}>· {fechaYHora(d.fechaSubida)}</span>
              {d.generadoPorIa && <Chip text="Copiloto IA" type="document" />}
              {d.firmado ? (
                <Chip text={`Firmado ${fechaYHora(d.fechaFirma)}`} type="signed" />
              ) : (
                <Chip text="Sin firmar" type="pending" />
              )}
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

/** La próxima entrega acordada, o por qué no hay ninguna que decir. */
function textoDeLaEntrega(c: ContratoSeguimiento): string {
  if (c.proximaEntrega) {
    const { fecha, descripcion } = c.proximaEntrega
    return descripcion ? `${formatFecha(fecha)} — ${descripcion}` : formatFecha(fecha)
  }
  if (c.entregasAcordadas === 0) return 'sin fechas de entrega acordadas'
  return c.entregasAcordadas === 1
    ? 'la fecha acordada ya pasó'
    : `las ${c.entregasAcordadas} fechas acordadas ya pasaron`
}

function irA(id: string) {
  const destino = document.getElementById(id)
  if (!destino) return
  // Primero el foco sin desplazar y después el desplazamiento: así el lector de
  // pantalla y el teclado siguen desde ahí, y la tarjeta queda arriba y no
  // apenas asomada en el borde de abajo, que es donde la deja `focus()`.
  destino.focus({ preventScroll: true })
  destino.scrollIntoView?.({ block: 'start' })
}

function TarjetaContrato({ c }: { c: ContratoSeguimiento }) {
  const [abierto, setAbierto] = useState(false)
  // Solo un contrato activo corre contra su plazo; en los demás el motivo lo
  // dice el mensaje del cronograma, más abajo.
  const semaforo = c.estado === 'ACTIVO' ? SEMAFORO[c.cronograma?.semaforo ?? 'SIN_DATOS'] : null
  const formales = estadoDocumentosFormales(c)
  return (
    <div
      className="card tarjeta-avance"
      id={idDeLaTarjeta(c.id)}
      tabIndex={-1}
      role="group"
      aria-label={`Contrato ${c.numeroContrato}`}
      style={{ padding: '14px 16px', minWidth: 0 }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 6 }}>
        <span
          style={{ fontFamily: 'var(--font-mono)', fontSize: 13, color: 'var(--accent)', overflowWrap: 'anywhere' }}
        >
          {c.numeroContrato}
        </span>
        <Chip text={ESTADO_CONTRATO[c.estado].label} type={ESTADO_CONTRATO[c.estado].type} />
        {semaforo && (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12 }}>
            <span className="punto-avance" aria-hidden style={{ background: semaforo.color }} />
            {semaforo.label}
          </span>
        )}
        {c.alertasSinLeer > 0 && (
          <span
            style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, color: 'var(--alert-leve)' }}
          >
            <IconAlertTriangle size={13} /> {c.alertasSinLeer} alerta{c.alertasSinLeer === 1 ? '' : 's'} sin leer
          </span>
        )}
      </div>
      <div style={{ fontSize: 13, marginBottom: 2, overflowWrap: 'anywhere' }}>{c.objeto}</div>
      <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 10 }}>
        {c.contratista ?? 'Contratista sin registrar'} · {formatCOP(c.valor)} · {formatFecha(c.fechaInicio)} →{' '}
        {formatFecha(c.fechaFin)}
      </div>

      <BarraDeAvance c={c} />
      <div style={{ marginTop: 8 }}>
        <Etapas c={c} />
      </div>

      <div
        style={{
          fontSize: 12,
          marginTop: 10,
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr)',
          gap: 3,
          overflowWrap: 'anywhere',
        }}
      >
        <div>
          <span style={{ color: 'var(--text-muted)' }}>Va en: </span>
          <strong>{pasoDelContrato(c)}</strong>
        </div>
        {c.subetapaEnCurso && (
          <div>
            <span style={{ color: 'var(--text-muted)' }}>Trabajando en: </span>
            {c.subetapaEnCurso.codigo} {c.subetapaEnCurso.nombre}{' '}
            <span style={{ color: 'var(--text-muted)' }}>({c.subetapaEnCurso.responsable})</span>
          </div>
        )}
        {c.cronograma && <div style={{ color: 'var(--text-secondary)' }}>{c.cronograma.mensaje}</div>}
        <div>
          <span style={{ color: 'var(--text-muted)' }}>Próxima entrega acordada: </span>
          {textoDeLaEntrega(c)}
        </div>
        <div>
          {c.ultimaActividad && c.diasSinMovimiento !== null ? (
            <>
              <strong>
                {c.diasSinMovimiento === 0
                  ? 'Se movió hoy'
                  : `Sin movimiento hace ${diasEnPalabras(c.diasSinMovimiento)}`}
              </strong>
              . Lo último: {c.ultimaActividad.descripcion ?? c.ultimaActividad.accion}{' '}
              <span style={{ color: 'var(--text-muted)' }}>({fechaYHora(c.ultimaActividad.fecha)})</span>
            </>
          ) : (
            <strong>Nadie ha trabajado en este contrato todavía.</strong>
          )}
        </div>
      </div>

      <div style={{ marginTop: 10 }}>
        <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 4 }}>Documentos del supervisor</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {formales.map((f) => (
            <span
              key={f.subStepId}
              title={`${f.code} · sub-paso ${f.subStepId}`}
              style={{ display: 'inline-flex', flexWrap: 'wrap', alignItems: 'center', gap: 5, fontSize: 12 }}
            >
              {f.name}: <Chip text={f.estado.label} type={f.estado.type} />
            </span>
          ))}
        </div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
        <button
          type="button"
          className="btn-ghost"
          onClick={() => setAbierto((a) => !a)}
          aria-expanded={abierto}
          style={{ padding: '8px 12px', fontSize: 12, minHeight: 44 }}
        >
          {abierto ? 'Ocultar detalle' : 'Ver detalle del contrato'}
        </button>
        <button
          type="button"
          className="btn-ghost"
          onClick={() => irA(idDeLaFila(c.id))}
          style={{ padding: '8px 12px', fontSize: 12, minHeight: 44 }}
        >
          Volver a la tabla
        </button>
      </div>
      {abierto && <DetalleContrato c={c} />}
    </div>
  )
}

function TarjetaSupervisor({
  s,
  onAsignarFirma,
}: {
  s: SupervisorSeguimiento
  /** Presente solo si desde aquí se le puede asignar la firma a este supervisor. */
  onAsignarFirma?: () => void
}) {
  return (
    <section className="card" style={{ padding: 16, minWidth: 0 }} aria-label={`Supervisor ${s.nombre}`}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', marginBottom: 12 }}>
        <div
          aria-hidden
          style={{
            width: 36,
            height: 36,
            borderRadius: '50%',
            background: 'var(--accent-soft)',
            color: 'var(--accent)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontWeight: 700,
            flexShrink: 0,
          }}
        >
          {s.nombre.charAt(0).toUpperCase()}
        </div>
        <div style={{ minWidth: 0, flex: '1 1 200px' }}>
          <div style={{ fontSize: 14, fontWeight: 600, overflowWrap: 'anywhere' }}>{s.nombre}</div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', overflowWrap: 'anywhere' }}>{s.email}</div>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {s.firmaVigente ? (
            <Chip text="Firma electrónica vigente" type="vigente" />
          ) : (
            <Chip text="Sin firma electrónica" type="conflicto" />
          )}
          {!s.activo && <Chip text="Cuenta inactiva" type="inactive" />}
          <Chip
            text={`${s.contratos.length} abierto${s.contratos.length === 1 ? '' : 's'} · ${s.contratosFinalizados} finalizado${s.contratosFinalizados === 1 ? '' : 's'}`}
            type="document"
          />
        </div>
      </div>
      {!s.firmaVigente && (s.contratos.length > 0 || onAsignarFirma) && (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 10,
            alignItems: 'center',
            fontSize: 12,
            color: s.contratos.length > 0 ? 'var(--alert-critica)' : 'var(--text-muted)',
            marginBottom: 10,
          }}
        >
          <span style={{ flex: '1 1 220px', minWidth: 0 }}>
            {s.contratos.length > 0
              ? 'No podrá firmar los documentos de sus contratos hasta que tenga una firma electrónica.'
              : 'Todavía no tiene firma electrónica: la necesitará para firmar los documentos de sus contratos.'}
            {!onAsignarFirma && ' Se asigna en «Firmas electrónicas».'}
          </span>
          {onAsignarFirma && (
            <button
              className="btn-green"
              onClick={onAsignarFirma}
              style={{ padding: '8px 14px', fontSize: 12, minHeight: 44 }}
            >
              Asignar firma
            </button>
          )}
        </div>
      )}
      {s.contratos.length === 0 ? (
        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>No tiene contratos abiertos asignados.</div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 10 }}>
          {s.contratos.map((c) => (
            <TarjetaContrato key={c.id} c={c} />
          ))}
        </div>
      )}
    </section>
  )
}

export default function SeguimientoSupervisores({
  datos,
  error,
  cargando,
  onActualizar,
  onAsignarFirma,
  puedeAsignarFirma,
}: {
  datos: SeguimientoResponse | null
  error: string
  cargando: boolean
  onActualizar: () => void
  /** Abre la asignación de firma para ese supervisor (el panel del Administrador). */
  onAsignarFirma?: (s: SupervisorSeguimiento) => void
  /** Si la cuenta de ese supervisor admite una firma desde aquí (activa y conocida). */
  puedeAsignarFirma?: (s: SupervisorSeguimiento) => boolean
}) {
  const [busqueda, setBusqueda] = useState('')
  const [filtro, setFiltro] = useState<FiltroDelAvance>(null)
  const [descargando, setDescargando] = useState(false)
  const informe = useGuardadoDeArchivo()

  const filas = useMemo(() => (datos ? filasDelAvance(datos, filtro, busqueda) : []), [datos, filtro, busqueda])
  const supervisores = datos ? supervisoresDelAvance(datos, filas, filtro, busqueda) : []
  const sinSupervisor = filas.filter((f) => f.supervisor === null).map((f) => f.contrato)
  const total = datos ? datos.ordenDeAtencion.length : 0
  const seFiltra = filtro !== null || busqueda.trim() !== ''

  const descargar = async () => {
    if (descargando) return
    setDescargando(true)
    await informe.guardar(nombreDelInforme(), descargarInformeDeSeguimiento)
    setDescargando(false)
  }
  const verTodos = () => {
    setFiltro(null)
    setBusqueda('')
  }

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 14 }}>
      {error && (
        <div
          role="alert"
          style={{
            padding: '10px 14px',
            border: '1px solid var(--chip-red)',
            background: 'var(--chip-red-bg)',
            borderRadius: 8,
            fontSize: 13,
          }}
        >
          {error}
        </div>
      )}

      {datos && <ResumenDelAvance resumen={datos.resumen} filtro={filtro} onFiltrar={setFiltro} />}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
        <input
          type="search"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          placeholder="Buscar supervisor, contrato o contratista"
          aria-label="Buscar supervisor, contrato o contratista"
          style={{ flex: '1 1 240px', minWidth: 0, fontSize: 16, padding: '9px 12px' }}
        />
        {total > 0 && (
          <button
            type="button"
            className="btn-green"
            onClick={() => void descargar()}
            disabled={descargando}
            style={{ padding: '9px 14px', fontSize: 12.5, minHeight: 44 }}
          >
            {descargando ? 'Preparando el informe…' : 'Descargar informe (PDF)'}
          </button>
        )}
        <button
          type="button"
          className="btn-ghost"
          onClick={onActualizar}
          disabled={cargando}
          style={{ padding: '9px 14px', fontSize: 12.5, minHeight: 44 }}
        >
          {cargando ? 'Actualizando…' : 'Actualizar'}
        </button>
        {datos && (
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Datos del {fechaYHora(datos.generadoEn)}</span>
        )}
      </div>
      <AvisoDeGuardado aviso={informe.aviso} error={informe.error} />

      {!datos && !error && (
        <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Consultando el avance de los supervisores…</div>
      )}

      {seFiltra && total > 0 && (
        <div role="status" style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', fontSize: 12.5 }}>
          <span>
            {filas.length === 0
              ? 'Ningún contrato coincide con lo que busca.'
              : `Se muestran ${filas.length} de ${total} contratos. El informe en PDF los trae todos.`}
          </span>
          <button type="button" className="btn-ghost" onClick={verTodos} style={{ padding: '6px 12px', fontSize: 12 }}>
            Ver todos
          </button>
        </div>
      )}

      {filas.length > 0 && <TablaDeAvance filas={filas} onAbrir={(id) => irA(idDeLaTarjeta(id))} />}

      {datos && datos.supervisores.length > 0 && total === 0 && (
        <div className="card" style={{ padding: '24px 16px', textAlign: 'center' }}>
          <div style={{ fontSize: 13, fontWeight: 600 }}>No hay contratos abiertos</div>
          <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 4 }}>
            Cuando Gestión registre un contrato y le asigne supervisor, su avance se verá aquí.
          </div>
        </div>
      )}

      {(supervisores.length > 0 || sinSupervisor.length > 0) && (
        <h2 style={{ fontSize: 15, margin: '8px 0 0' }}>Detalle por supervisor</h2>
      )}

      {sinSupervisor.length > 0 && (
        <section
          className="card"
          aria-label="Contratos abiertos sin supervisor"
          style={{ padding: 16, borderColor: 'var(--alert-leve)' }}
        >
          <h3
            style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14, fontWeight: 600, margin: '0 0 6px' }}
          >
            <IconAlertTriangle size={16} /> Contratos abiertos sin supervisor ({sinSupervisor.length})
          </h3>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 10 }}>
            Gestión les asigna supervisor desde su panel. Incluye los de una cuenta que ya no tiene el rol Supervisor.
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 10 }}>
            {sinSupervisor.map((c) => (
              <TarjetaContrato key={c.id} c={c} />
            ))}
          </div>
        </section>
      )}

      {datos && datos.supervisores.length === 0 && (
        <div className="card" style={{ padding: '32px 16px', textAlign: 'center' }}>
          <IconUsers size={26} style={{ opacity: 0.4, margin: '0 auto 10px' }} />
          <div style={{ fontSize: 13, fontWeight: 600 }}>Todavía no hay supervisores registrados</div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            Créelos en «Usuarios» con el rol Supervisor, o Gestión los invita por correo al asignarles un contrato.
          </div>
        </div>
      )}

      {supervisores.map((s) => (
        <TarjetaSupervisor
          key={s.id}
          s={s}
          onAsignarFirma={
            onAsignarFirma && (puedeAsignarFirma ? puedeAsignarFirma(s) : s.activo)
              ? () => onAsignarFirma(s)
              : undefined
          }
        />
      ))}
    </div>
  )
}
