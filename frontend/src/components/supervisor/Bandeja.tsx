// Bandeja de entrada del Supervisor — pantalla de aterrizaje al iniciar sesión.
//
// Centro de mando: en una sola pantalla, sin hacer clic, el supervisor ve
// cuánto lleva, en qué etapa va, si el cronograma lo respalda, qué tiene
// pendiente y qué pasó hace poco. Los indicadores detallados por etapa y la
// ficha completa siguen viviendo en la vista Contrato — aquí solo el resumen
// que responde «¿cómo voy y qué sigue?» de un vistazo.
//
// Todo lo que aparece se deriva del estado real del contrato (subetapas del
// backend, alertas no leídas, cronograma calculado por el servidor y la
// bitácora de auditoría); no hay elementos de ejemplo. Donde el backend no
// tiene un dato todavía, la pantalla lo dice en vez de inventarlo.

import { IconArrowRight, IconBell, IconCheck, IconClock, IconContract, IconInbox } from '@/components/icons'
import type { Step } from '@/types/domain'
import type { ContratoResponse, CronogramaResponse } from '@/services/api/types'
import type { Registro } from '@/components/Registros'
import { diasEnPalabras, diasHasta, formatCOP, formatFecha, vigenciaEnPalabras } from '@/services/format'

export type SeveridadItem = 'critica' | 'leve' | 'info' | 'ok'

export interface ItemBandeja {
  id: string
  severidad: SeveridadItem
  /** Familia del pendiente — se muestra como etiqueta de la fila. */
  categoria: 'Alerta' | 'Cronograma' | 'Tarea' | 'Documento' | 'Firma'
  titulo: string
  detalle: string
  fecha?: string
  accionLabel?: string
  onAccion?: () => void
  onDescartar?: () => void
}

const SEVERIDAD_META: Record<SeveridadItem, { label: string; color: string; bg: string }> = {
  critica: { label: 'CRÍTICO', color: 'var(--alert-critica)', bg: 'var(--chip-red-bg)' },
  leve: { label: 'PENDIENTE', color: 'var(--alert-leve)', bg: 'rgba(229,169,60,0.14)' },
  info: { label: 'INFORMATIVO', color: 'var(--info)', bg: 'var(--chip-blue-bg)' },
  ok: { label: 'AL DÍA', color: 'var(--accent)', bg: 'var(--accent-soft)' },
}

/** Color por tipo de registro, el mismo lenguaje de color que usa Registros.tsx. */
const COLOR_POR_TIPO: Record<Registro['tipo'], string> = {
  Contrato: 'var(--chip-gray)',
  Etapa: 'var(--info)',
  Documento: 'var(--accent)',
  Firma: 'var(--accent)',
  Otro: 'var(--text-muted)',
}

/** Saludo según la hora del equipo del supervisor. */
function saludo(): string {
  const h = new Date().getHours()
  if (h < 12) return 'Buenos días'
  if (h < 19) return 'Buenas tardes'
  return 'Buenas noches'
}

/** Miércoles, 9 de diciembre de 2026 — puramente informativo, no afecta ningún dato de abajo. */
function fechaLarga(): string {
  const texto = new Date().toLocaleDateString('es-CO', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
  return texto.charAt(0).toUpperCase() + texto.slice(1)
}

/**
 * Indicador compacto de etapa: un punto por paso del contrato, el actual
 * resaltado. Responde "¿en qué voy?" sin traer el tablero entero a la bandeja.
 */
function EtapaCompacta({ steps, onAbrir }: { steps: Step[]; onAbrir: () => void }) {
  const actual = steps.find((s) => s.status === 'active')
  return (
    <button
      type="button"
      onClick={onAbrir}
      title="Ver el contrato completo"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 7,
        flexWrap: 'wrap',
        background: 'none',
        border: 'none',
        padding: 0,
        cursor: 'pointer',
        fontFamily: 'var(--font-ui)',
      }}
    >
      {steps.map((s) => {
        const completo = s.subSteps.length > 0 && s.subSteps.every((ss) => ss.completed)
        const esActual = s.id === actual?.id
        return (
          <span
            key={s.id}
            style={{
              width: 26,
              height: 26,
              borderRadius: '50%',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 11,
              fontWeight: 700,
              fontFamily: 'var(--font-mono)',
              background: completo ? 'var(--accent)' : esActual ? 'var(--accent-soft)' : 'transparent',
              border: completo ? 'none' : `1.5px solid ${esActual ? 'var(--accent)' : 'var(--step-pending)'}`,
              color: completo ? 'var(--on-accent)' : esActual ? 'var(--accent)' : 'var(--text-muted)',
              boxShadow: esActual ? '0 0 0 3px var(--accent-glow)' : 'none',
            }}
          >
            {completo ? '✓' : s.id}
          </span>
        )
      })}
    </button>
  )
}

/**
 * Anillo de avance — mismo número que la barra de abajo (`avanceGlobal`), en
 * otra forma. No es un cálculo propio: por eso toda esta pantalla sigue
 * mostrando el porcentaje una sola vez como cifra autorizada (el `<span>` del
 * centro), y el anillo es solo su dibujo.
 */
function AnilloAvance({ pct, size = 108, grosor = 10 }: { pct: number; size?: number; grosor?: number }) {
  const r = (size - grosor) / 2
  const c = 2 * Math.PI * r
  const recorrido = Math.max(0, Math.min(100, pct))
  return (
    <div style={{ position: 'relative', width: size, height: size, flexShrink: 0 }} aria-hidden="true">
      <svg width={size} height={size} style={{ transform: 'rotate(-90deg)', display: 'block' }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--step-pending)" strokeWidth={grosor} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--accent)"
          strokeWidth={grosor}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - recorrido / 100)}
          style={{ transition: 'stroke-dashoffset 0.4s' }}
        />
      </svg>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexDirection: 'column',
        }}
      >
        <span style={{ fontFamily: 'var(--font-display)', fontSize: size * 0.24, fontWeight: 700, lineHeight: 1 }}>
          {pct}
          <span style={{ fontSize: size * 0.13 }}>%</span>
        </span>
      </div>
    </div>
  )
}

/** Barra simple de porcentaje — el mismo trazo que ya usa «Avance del contrato», sin rol de progressbar: aquí son dos cifras de apoyo, no la autorizada. */
function BarraSimple({ pct, color }: { pct: number; color: string }) {
  return (
    <div style={{ height: 6, borderRadius: 3, background: 'var(--step-pending)', overflow: 'hidden' }}>
      <div
        style={{
          height: '100%',
          width: `${Math.max(0, Math.min(100, pct))}%`,
          background: color,
          borderRadius: 3,
          transition: 'width 0.3s',
        }}
      />
    </div>
  )
}

const SEMAFORO_META: Record<CronogramaResponse['semaforo'], { color: string; bg: string }> = {
  VERDE: { color: 'var(--accent)', bg: 'var(--accent-soft)' },
  AMARILLO: { color: 'var(--alert-leve)', bg: 'rgba(229,169,60,0.14)' },
  ROJO: { color: 'var(--alert-critica)', bg: 'var(--chip-red-bg)' },
  SIN_DATOS: { color: 'var(--text-muted)', bg: 'var(--chip-gray-bg)' },
}

export default function Bandeja({
  nombre,
  contrato,
  steps,
  avanceGlobal,
  items,
  errorAlertas,
  onReintentarAlertas,
  cronograma,
  registros,
  onIrAContrato,
  onAbrirCopiloto,
  onIrARegistros,
  onContinuarPaso,
}: {
  nombre: string
  contrato: ContratoResponse
  steps: Step[]
  /**
   * Avance global del contrato, ya calculado por el panel. Llega de fuera para
   * que sea exactamente el mismo número que muestra la vista Contrato: dos
   * cálculos del «mismo» porcentaje acaban divergiendo.
   */
  avanceGlobal: number
  items: ItemBandeja[]
  /** El servicio de alertas no respondió: no se puede afirmar que no haya ninguna. */
  errorAlertas: boolean
  /** Vuelve a pedir las alertas. «Recargue la página» no sirve en la app de escritorio ni en el teléfono. */
  onReintentarAlertas?: () => void
  /**
   * El cronograma lo calcula el backend (FR-002): aquí solo se pinta. `null`
   * mientras no ha llegado o el contrato no tiene datos suficientes — en ese
   * caso la tarjeta lo dice en vez de mostrar barras en 0.
   */
  cronograma?: CronogramaResponse | null
  /** Últimas entradas de la bitácora del contrato, más reciente primero. */
  registros: Registro[]
  onIrAContrato: () => void
  /**
   * «Abrir el Copiloto» llevaba solo a la vista Contrato: si el supervisor
   * había plegado el panel, llegaba a la vista sin copiloto (22-12-2026).
   */
  onAbrirCopiloto?: () => void
  /** A la vista Registros — opcional porque no todo lugar que monta la Bandeja tiene esa vista. */
  onIrARegistros?: () => void
  onContinuarPaso: (stepId: number) => void
}) {
  const pasoActivo =
    steps.find((s) => s.status === 'active') ?? steps.find((s) => s.subSteps.some((ss) => !ss.completed))
  const subPasoActual = pasoActivo?.subSteps.find((ss) => !ss.completed)
  const todosLosSubPasos = steps.flatMap((s) => s.subSteps)
  const subPasosCerrados = todosLosSubPasos.filter((ss) => ss.completed).length
  // «Cerrado» exige que haya algo cerrado: con etapas que llegan sin
  // sub-pasos, `every` sobre listas vacías daba verdadero y la Bandeja decía
  // «SUPERVISIÓN CERRADA» junto a un avance del 0 %. Es la misma cuenta que
  // usa avanceGlobal: cerrado si y solo si el avance es 100 %.
  const todoCerrado = todosLosSubPasos.length > 0 && subPasosCerrados === todosLosSubPasos.length
  const criticos = items.filter((i) => i.severidad === 'critica').length
  const primerNombre = nombre.split(' ')[0]

  const diasDeVigencia = diasHasta(contrato.fechaFin)

  const hayCronograma = !!cronograma && cronograma.semaforo !== 'SIN_DATOS'
  const semaforoMeta = cronograma ? SEMAFORO_META[cronograma.semaforo] : SEMAFORO_META.SIN_DATOS

  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: '26px 24px 32px', minWidth: 0 }}>
      <div style={{ maxWidth: 1280, margin: '0 auto' }}>
        {/* ── Saludo ── */}
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'space-between',
            gap: 14,
            flexWrap: 'wrap',
            marginBottom: 20,
          }}
        >
          <h2 style={{ fontSize: 24, letterSpacing: '-0.02em' }}>
            {saludo()}, {primerNombre}
          </h2>
          <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>{fechaLarga()}</span>
        </div>

        {/* ── Fila 1: paso actual + cronograma ── */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, marginBottom: 16, alignItems: 'stretch' }}>
          <div className="card" style={{ flex: '1 1 540px', padding: '22px 24px', minWidth: 0 }}>
            {steps.length === 0 ? (
              <p style={{ margin: 0, fontSize: 14.5, color: 'var(--text-secondary)', lineHeight: 1.65 }}>
                Las etapas de su contrato todavía no se han cargado desde el servidor.
              </p>
            ) : (
              <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', alignItems: 'center' }}>
                <AnilloAvance pct={avanceGlobal} />
                <div style={{ flex: '1 1 320px', minWidth: 0 }}>
                  {todoCerrado ? (
                    <>
                      <div
                        style={{
                          display: 'inline-flex',
                          fontSize: 10.5,
                          fontWeight: 700,
                          letterSpacing: '0.09em',
                          color: 'var(--accent)',
                          background: 'var(--accent-soft)',
                          padding: '3px 9px',
                          borderRadius: 999,
                          marginBottom: 8,
                        }}
                      >
                        SUPERVISIÓN CERRADA
                      </div>
                      <p
                        style={{
                          margin: 0,
                          fontSize: 14.5,
                          color: 'var(--text-secondary)',
                          lineHeight: 1.6,
                          maxWidth: 520,
                        }}
                      >
                        Su contrato{' '}
                        <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--accent-tech)' }}>
                          {contrato.numeroContrato}
                        </span>{' '}
                        está cerrado: no quedan sub-pasos pendientes de su parte.
                      </p>
                    </>
                  ) : pasoActivo ? (
                    <>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
                        <span
                          style={{
                            fontFamily: 'var(--font-mono)',
                            fontSize: 11.5,
                            fontWeight: 700,
                            letterSpacing: '0.06em',
                            color: 'var(--accent)',
                            background: 'var(--accent-soft)',
                            padding: '3px 9px',
                            borderRadius: 999,
                          }}
                        >
                          PASO {pasoActivo.id} DE {steps.length}
                        </span>
                      </div>
                      <h3 style={{ fontSize: 19, letterSpacing: '-0.01em', marginBottom: 6 }}>{pasoActivo.title}</h3>
                      {subPasoActual && (
                        <p
                          style={{
                            margin: '0 0 14px',
                            fontSize: 13.5,
                            color: 'var(--text-secondary)',
                            lineHeight: 1.5,
                          }}
                        >
                          Siguiente:{' '}
                          <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--accent)' }}>
                            {subPasoActual.id}
                          </span>{' '}
                          {subPasoActual.label}
                        </p>
                      )}
                      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                        <button
                          className="btn-green"
                          onClick={() => onContinuarPaso(pasoActivo.id)}
                          style={{
                            padding: '10px 18px',
                            fontSize: 13.5,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 8,
                          }}
                        >
                          Continuar el Paso {pasoActivo.id} <IconArrowRight size={13} />
                        </button>
                        <button
                          className="btn-ghost"
                          onClick={onIrAContrato}
                          style={{ padding: '10px 16px', fontSize: 13.5 }}
                        >
                          Ver el contrato
                        </button>
                      </div>
                    </>
                  ) : (
                    <p style={{ margin: 0, fontSize: 14.5, color: 'var(--text-secondary)', lineHeight: 1.65 }}>
                      Su contrato{' '}
                      <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--accent-tech)' }}>
                        {contrato.numeroContrato}
                      </span>{' '}
                      no tiene un paso activo en curso.
                    </p>
                  )}
                </div>
              </div>
            )}

            {steps.length > 0 && (
              <div style={{ marginTop: 18, paddingTop: 16, borderTop: '1px solid var(--border)' }}>
                <EtapaCompacta steps={steps} onAbrir={onIrAContrato} />
                <div style={{ marginTop: 14 }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'baseline',
                      justifyContent: 'space-between',
                      gap: 10,
                      marginBottom: 6,
                    }}
                  >
                    <span
                      style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: '0.09em', color: 'var(--text-muted)' }}
                    >
                      AVANCE DEL CONTRATO
                    </span>
                    <span
                      style={{
                        fontFamily: 'var(--font-display)',
                        fontSize: 15,
                        fontWeight: 700,
                        color: 'var(--accent)',
                        lineHeight: 1,
                      }}
                    >
                      {avanceGlobal}
                      <span style={{ fontSize: 11 }}>%</span>
                    </span>
                  </div>
                  <div
                    role="progressbar"
                    aria-label="Avance del contrato"
                    aria-valuenow={avanceGlobal}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    style={{ height: 7, borderRadius: 4, background: 'var(--step-pending)', overflow: 'hidden' }}
                  >
                    <div
                      style={{
                        height: '100%',
                        width: `${avanceGlobal}%`,
                        background: 'var(--accent)',
                        borderRadius: 4,
                        transition: 'width 0.3s',
                      }}
                    />
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 5 }}>
                    {subPasosCerrados} de {todosLosSubPasos.length} sub-pasos cerrados
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* ── Cronograma ── */}
          <div className="card" style={{ flex: '1 1 300px', maxWidth: 400, padding: '20px 22px', minWidth: 0 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                marginBottom: 10,
              }}
            >
              <h3 style={{ fontSize: 15 }}>Cronograma</h3>
              {hayCronograma && cronograma && (
                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: 700,
                    letterSpacing: '0.04em',
                    color: semaforoMeta.color,
                    background: semaforoMeta.bg,
                    padding: '3px 9px',
                    borderRadius: 999,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {cronograma.diasDeAtraso !== null && cronograma.diasDeAtraso > 0
                    ? `${diasEnPalabras(cronograma.diasDeAtraso)} de atraso`
                    : 'AL DÍA'}
                </span>
              )}
            </div>

            {hayCronograma && cronograma ? (
              <>
                <p style={{ margin: '0 0 14px', fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                  {cronograma.mensaje}
                </p>
                {cronograma.fraccionDePlazo !== null && cronograma.fraccionDeAvance !== null && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 14 }}>
                    <div>
                      <div
                        style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, marginBottom: 4 }}
                      >
                        <span style={{ color: 'var(--text-secondary)' }}>Plazo transcurrido</span>
                        <span style={{ fontFamily: 'var(--font-mono)' }}>
                          {Math.round(cronograma.fraccionDePlazo * 100)}%
                        </span>
                      </div>
                      <BarraSimple pct={cronograma.fraccionDePlazo * 100} color="var(--info)" />
                    </div>
                    <div>
                      <div
                        style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, marginBottom: 4 }}
                      >
                        <span style={{ color: 'var(--text-secondary)' }}>Avance real</span>
                        <span style={{ fontFamily: 'var(--font-mono)' }}>
                          {Math.round(cronograma.fraccionDeAvance * 100)}%
                        </span>
                      </div>
                      <BarraSimple pct={cronograma.fraccionDeAvance * 100} color="var(--accent)" />
                    </div>
                  </div>
                )}
              </>
            ) : (
              <p style={{ margin: '0 0 14px', fontSize: 12.5, color: 'var(--text-muted)', lineHeight: 1.5 }}>
                {cronograma?.mensaje ??
                  'Todavía no hay datos suficientes para calcular el cronograma de este contrato.'}
              </p>
            )}

            <div
              style={{
                display: 'flex',
                gap: 14,
                flexWrap: 'wrap',
                paddingTop: 12,
                borderTop: '1px solid var(--border)',
              }}
            >
              <div style={{ flex: '1 1 90px', minWidth: 0 }}>
                <div style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: '0.07em', color: 'var(--text-muted)' }}>
                  VIGENCIA
                </div>
                <div style={{ fontFamily: 'var(--font-display)', fontSize: 15, fontWeight: 700 }}>
                  {vigenciaEnPalabras(diasDeVigencia)}
                </div>
              </div>
              <div style={{ flex: '1 1 90px', minWidth: 0 }}>
                <div style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: '0.07em', color: 'var(--text-muted)' }}>
                  TERMINA
                </div>
                <div style={{ fontFamily: 'var(--font-display)', fontSize: 15, fontWeight: 700 }}>
                  {formatFecha(contrato.fechaFin)}
                </div>
              </div>
              <div style={{ flex: '1 1 90px', minWidth: 0 }}>
                <div style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: '0.07em', color: 'var(--text-muted)' }}>
                  VALOR
                </div>
                <div style={{ fontFamily: 'var(--font-display)', fontSize: 15, fontWeight: 700 }}>
                  {formatCOP(contrato.valor)}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ── Fila 2: pendientes + copiloto/actividad ── */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'flex-start' }}>
          <div className="card" style={{ flex: '2 1 480px', minWidth: 0, padding: '18px 20px' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 12 }}>
              <h3 style={{ fontSize: 15.5 }}>Alertas y pendientes</h3>
              <span
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: 12.5,
                  color: criticos ? 'var(--alert-critica)' : 'var(--text-muted)',
                }}
              >
                {items.length === 0
                  ? 'nada pendiente'
                  : `${items.length} en total${criticos > 0 ? ` · ${criticos} crítico(s)` : ''}`}
              </span>
            </div>

            {errorAlertas && (
              <div
                className="card"
                style={{
                  padding: '12px 15px',
                  marginBottom: 10,
                  borderColor: 'var(--alert-critica)',
                  background: 'var(--chip-red-bg)',
                  display: 'flex',
                  gap: 10,
                  alignItems: 'flex-start',
                }}
              >
                <span
                  className="inbox-icon"
                  style={{ background: 'var(--chip-red-bg)', color: 'var(--alert-critica)' }}
                >
                  !
                </span>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--alert-critica)' }}>
                    No se pudieron consultar las alertas del contrato
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 2, lineHeight: 1.5 }}>
                    Puede haber alertas pendientes que no se están mostrando aquí.
                  </div>
                  {onReintentarAlertas && (
                    <button
                      type="button"
                      className="btn-ghost"
                      onClick={onReintentarAlertas}
                      style={{ marginTop: 8, padding: '6px 12px', fontSize: 12 }}
                    >
                      Volver a consultar
                    </button>
                  )}
                </div>
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {items.map((item) => {
                const meta = SEVERIDAD_META[item.severidad]
                return (
                  <div key={item.id} className={`inbox-row ${item.severidad}`}>
                    <span className="inbox-icon" style={{ background: meta.bg, color: meta.color }}>
                      {item.severidad === 'ok' ? (
                        <IconCheck size={15} />
                      ) : item.categoria === 'Cronograma' ? (
                        <IconClock size={16} />
                      ) : item.categoria === 'Alerta' ? (
                        <IconBell size={16} />
                      ) : item.categoria === 'Documento' || item.categoria === 'Firma' ? (
                        <IconContract size={16} />
                      ) : (
                        <IconInbox size={16} />
                      )}
                    </span>

                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 3 }}>
                        <span style={{ fontSize: 9, fontWeight: 800, letterSpacing: '0.11em', color: meta.color }}>
                          {meta.label}
                        </span>
                        <span
                          style={{
                            fontSize: 10.5,
                            color: 'var(--text-muted)',
                            letterSpacing: '0.05em',
                            textTransform: 'uppercase',
                          }}
                        >
                          {item.categoria}
                        </span>
                        {item.fecha && (
                          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5, color: 'var(--text-muted)' }}>
                            {item.fecha}
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--text-primary)', lineHeight: 1.4 }}>
                        {item.titulo}
                      </div>
                      <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.55, marginTop: 2 }}>
                        {item.detalle}
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                      {item.accionLabel && item.onAccion && (
                        <button
                          type="button"
                          onClick={item.onAccion}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                            whiteSpace: 'nowrap',
                            padding: '6px 12px',
                            fontSize: 11.5,
                            fontWeight: 600,
                            borderRadius: 7,
                            cursor: 'pointer',
                            background: 'transparent',
                            border: `1px solid ${meta.color}`,
                            color: meta.color,
                            fontFamily: 'var(--font-ui)',
                          }}
                        >
                          {item.accionLabel} <IconArrowRight size={11} />
                        </button>
                      )}
                      {item.onDescartar && (
                        <button
                          type="button"
                          onClick={item.onDescartar}
                          title="Marcar como leída"
                          aria-label="Marcar como leída"
                          style={{
                            background: 'none',
                            border: 'none',
                            color: 'var(--text-muted)',
                            cursor: 'pointer',
                            fontSize: 18,
                            lineHeight: 1,
                            padding: '0 2px',
                          }}
                        >
                          ×
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}

              {items.length === 0 && (
                <div className="card" style={{ padding: '34px 20px', textAlign: 'center' }}>
                  <div
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: '50%',
                      margin: '0 auto 12px',
                      background: 'var(--accent-soft)',
                      border: '1px solid var(--accent-line)',
                      color: 'var(--accent)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <IconCheck size={18} />
                  </div>
                  <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--accent)', marginBottom: 4 }}>
                    Sin pendientes en su bandeja
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                    No hay alertas ni sub-pasos esperando por usted en este momento.
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* ── Columna derecha: copiloto + actividad reciente ── */}
          <div
            style={{ flex: '1 1 300px', maxWidth: 380, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 16 }}
          >
            <div className="card" style={{ padding: '18px 20px', borderColor: 'var(--accent-line)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
                <span
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 10,
                    background: 'var(--accent-soft)',
                    color: 'var(--accent)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    fontSize: 15,
                  }}
                >
                  🤖
                </span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 600 }}>Copiloto SICOT</div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Lo guía paso a paso en su contrato</div>
                </div>
              </div>
              <p style={{ margin: '0 0 14px', fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                {todoCerrado
                  ? 'Su supervisión está cerrada. Pregúntele cualquier cosa sobre lo ya hecho en el contrato.'
                  : pasoActivo && subPasoActual
                    ? `Le falta ${subPasoActual.id} — ${subPasoActual.label}. Puede guiarlo paso a paso.`
                    : 'Puede preguntarle por cualquier paso del proceso GCCON-P-010.'}
              </p>
              <button
                className="btn-ghost"
                onClick={onAbrirCopiloto ?? onIrAContrato}
                style={{ padding: '8px 14px', fontSize: 12.5, width: '100%', justifyContent: 'center' }}
              >
                Abrir el Copiloto
              </button>
            </div>

            <div className="card" style={{ padding: '18px 20px', flex: 1 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  marginBottom: 12,
                }}
              >
                <h3 style={{ fontSize: 14 }}>Actividad reciente</h3>
                {onIrARegistros && (
                  <button
                    type="button"
                    onClick={onIrARegistros}
                    style={{
                      background: 'none',
                      border: 'none',
                      padding: 0,
                      fontSize: 11.5,
                      fontWeight: 600,
                      color: 'var(--accent)',
                      cursor: 'pointer',
                      fontFamily: 'var(--font-ui)',
                    }}
                  >
                    Ver registros
                  </button>
                )}
              </div>
              {registros.length === 0 ? (
                <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)' }}>Sin actividad registrada todavía.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {registros.slice(0, 3).map((r) => (
                    <div key={r.id} style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                      <span
                        style={{
                          width: 8,
                          height: 8,
                          borderRadius: '50%',
                          marginTop: 5,
                          flexShrink: 0,
                          background: COLOR_POR_TIPO[r.tipo],
                        }}
                      />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 12.5, lineHeight: 1.4 }}>{r.accion}</div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                          {r.actor} · {r.fecha}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
