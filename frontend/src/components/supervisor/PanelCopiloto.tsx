// Columna del Copiloto IA dentro de la vista "Contrato".
//
// Extraída de SupervisorPanel.tsx, que seguía siendo el archivo más grande del
// frontend después de sacarle las vistas de Documentos y Alertas. Esta columna
// es la pieza más independiente que quedaba: tiene su propio ciclo de
// conversación y no comparte estructura con el recorrido de etapas que ocupa
// el resto de la pantalla.
//
// Recibe muchas props a propósito. La alternativa —mover aquí el estado del
// chat— repartiría entre dos archivos la lógica que decide cuándo el Copiloto
// está pensando, cuándo hay una revisión de paso pendiente y cuándo se puede
// confirmar. Ese estado gobierna también el recorrido de etapas, así que vive
// en el panel y esta columna solo lo presenta.

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AvatarIcon, IconArrowRight, IconChevron } from '@/components/icons'
import type { ChatMsg, Step } from '@/types/domain'
import type { AccionCopiloto, ContratoResponse } from '@/services/api/types'

export type RevisionPaso = {
  stepId: number
  subStepId: string
  /** El Copiloto ya revisó la descripción (o falló al intentarlo). Confirmar no lo exige. */
  listaParaConfirmar: boolean
  /** Lo que el supervisor describió del paso: va como notas al documento. */
  descripcion?: string
  /** Nombre del documento que se genera y firma al confirmar, si el sub-paso lo lleva. */
  documento?: string
  /**
   * false si al paso le quedan otros sub-pasos sin cerrar: se le pregunta qué
   * hizo para las observaciones del documento, no para cerrar el paso, y el
   * botón no puede decir «Confirmar Paso 3».
   */
  cierraElPaso?: boolean
}

/** Cuánto lleva pensando antes de explicar por qué puede tardar: una respuesta normal llega antes. */
const EXPLICAR_LA_DEMORA_S = 6

/** Los segundos que lleva la espera en curso; 0 si no hay ninguna. */
function useSegundosEsperando(esperando: boolean): number {
  const [segundos, setSegundos] = useState(0)
  useEffect(() => {
    if (!esperando) return
    const inicio = Date.now()
    const reloj = setInterval(() => setSegundos(Math.floor((Date.now() - inicio) / 1000)), 1000)
    return () => {
      clearInterval(reloj)
      setSegundos(0)
    }
  }, [esperando])
  return segundos
}

const enMinutos = (s: number) => (s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`)

function Burbuja({ avatarId, children }: { avatarId: string; children: ReactNode }) {
  return (
    <div style={{ display: 'flex', gap: 6, alignItems: 'flex-start' }}>
      <div className="copiloto-avatar" aria-hidden="true">
        <AvatarIcon id={avatarId} size={13} />
      </div>
      {children}
    </div>
  )
}

export default function PanelCopiloto({
  prefs,
  contrato,
  chatMsgs,
  pensando,
  respuestaEnCurso = '',
  tutorialMode,
  revisionPaso,
  revisando = false,
  activeStep,
  chatInput,
  sugerencias,
  onCerrar,
  onCambiarEntrada,
  onEnviar,
  onSugerencia,
  onIniciarPaso,
  onConfirmarRevision,
  onCancelarRevision,
  onDejarDeEsperar,
  onAccion,
}: {
  prefs: { avatarId: string; avatarName: string }
  contrato: ContratoResponse
  chatMsgs: ChatMsg[]
  pensando: boolean
  /**
   * Lo que el Copiloto lleva escrito de la respuesta en curso. Vacío mientras
   * el modelo todavía lee el contrato (o con un servidor sin respuesta en vivo).
   */
  respuestaEnCurso?: string
  tutorialMode: boolean
  revisionPaso: RevisionPaso | null
  /** La revisión del paso está esperando al modelo (no una pregunta suelta). */
  revisando?: boolean
  activeStep: Step | undefined
  chatInput: string
  sugerencias: ReadonlyArray<{ label: string; question: string }>
  onCerrar: () => void
  onCambiarEntrada: (texto: string) => void
  onEnviar: () => void
  onSugerencia: (pregunta: string) => void
  onIniciarPaso: (stepId: number) => void
  onConfirmarRevision: () => void
  onCancelarRevision: () => void
  /**
   * Detener la respuesta de una pregunta. Durante la revisión de un paso no se
   * ofrece: ahí se deja de esperar confirmando o cancelando.
   */
  onDejarDeEsperar?: () => void
  /** El supervisor pulsó el botón de la acción que ofrecía una respuesta. */
  onAccion: (accion: AccionCopiloto) => void
}) {
  const segundos = useSegundosEsperando(pensando)

  // Si el sub-paso lleva documento, confirmar también lo firma: el botón lo
  // dice, para que nadie firme un acta sin saberlo. Y dice si se confirma sin
  // la revisión del Copiloto, que es de apoyo y nunca obligatoria.
  const confirmar =
    revisionPaso?.cierraElPaso === false
      ? `Continuar con la firma de ${revisionPaso.documento}`
      : revisionPaso?.documento
        ? `Confirmar Paso ${revisionPaso.stepId} y firmar ${revisionPaso.documento}`
        : `Confirmar Paso ${revisionPaso?.stepId} como completado`
  const sinDescribir = revisionPaso?.cierraElPaso === false ? 'sin observaciones' : 'sin revisión'
  const etiquetaConfirmar = revisionPaso?.listaParaConfirmar
    ? confirmar
    : revisando
      ? `${confirmar} sin esperar la revisión`
      : `${confirmar} ${sinDescribir}`

  // La lista se abre por el último mensaje, no por el primero.
  //
  // Mientras el panel desbordaba la pantalla esto no se notaba: no había
  // desplazamiento que colocar. Al acotarlo, la lista empezó a abrirse arriba
  // del todo, así que quien oculta el Copiloto para mirar el contrato y lo
  // vuelve a mostrar se encontraba el mensaje de bienvenida y la conversación
  // aparentemente perdida. Se desplaza al final al montar y cada vez que
  // llega un mensaje, que es donde la persona estaba mirando.
  const listaDeMensajes = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const lista = listaDeMensajes.current
    if (lista) lista.scrollTop = lista.scrollHeight
  }, [chatMsgs.length, pensando, respuestaEnCurso])

  return (
    <div
      data-tour="copiloto"
      className="split-aside"
      style={{
        width: 420,
        minWidth: 340,
        flexShrink: 0,
        borderLeft: '1px solid var(--border)',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        background: 'var(--bg-rail)',
      }}
    >
      <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)', flexShrink: 0 }}>
        {/* Donde el Copiloto tapa el contrato, volver a él tiene que decirse con
            todas las letras: el botón de ocultar es un icono arriba a la
            derecha, y quien no lo reconozca se queda sin el contrato. */}
        <button type="button" className="btn-ghost volver-al-contrato" onClick={onCerrar}>
          <span aria-hidden="true" style={{ display: 'inline-flex', transform: 'rotate(180deg)' }}>
            <IconArrowRight size={13} />
          </span>
          Volver al contrato
        </button>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div className="copiloto-avatar copiloto-avatar-grande" aria-hidden="true">
            <AvatarIcon id={prefs.avatarId} size={18} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 13.5, fontWeight: 600 }}>{prefs.avatarName}</div>
            <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
              Asistente contractual · {contrato.numeroContrato}
            </div>
          </div>
          <div style={{ flex: 1 }} />
          <button
            type="button"
            className="cerrar-copiloto"
            onClick={onCerrar}
            title="Ocultar el panel del Copiloto"
            aria-label="Ocultar el panel del Copiloto"
          >
            <IconChevron size={15} />
          </button>
        </div>
      </div>

      {/* Mensajes.

          `minHeight: 0` no es decorativo: un hijo flexible no se encoge por
          debajo de su contenido salvo que se diga, y sin eso esta lista empuja
          hacia abajo el compositor en lugar de desplazarse ella. Es la mitad
          del arreglo del panel recortado en pantalla estrecha; la otra mitad
          es el tope de altura de `.split-aside` en index.css. */}
      <div
        ref={listaDeMensajes}
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          padding: '14px 14px 8px',
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
        }}
      >
        {/* La conversación terminada es lo que se anuncia a un lector de
            pantalla. La respuesta que se está escribiendo va aparte y sin
            anunciar: con ella dentro, cada palabra nueva volvía a leer el
            texto desde el principio. */}
        <div
          role="log"
          aria-label="Conversación con el Copiloto"
          style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
        >
          {chatMsgs.map((m, i) => (
            <div
              key={i}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: m.role === 'user' ? 'flex-end' : 'flex-start',
              }}
            >
              {m.role === 'ai' ? (
                <Burbuja avatarId={prefs.avatarId}>
                  <div className="copiloto-msg" style={{ maxWidth: '92%' }}>
                    {m.text}
                  </div>
                </Burbuja>
              ) : (
                <div className="user-msg" style={{ maxWidth: '88%' }}>
                  {m.text}
                </div>
              )}
              {/* Lo que el servidor armó sin modelo no se presenta como IA. */}
              {m.origen === 'sistema' && (
                <div
                  title="SICOT la armó con los datos del contrato y el procedimiento, sin el modelo de IA"
                  style={{ paddingLeft: 30, marginTop: 3, fontSize: 11, color: 'var(--text-muted)' }}
                >
                  Respuesta del sistema
                </div>
              )}
              {/* La acción no se ejecuta al llegar la respuesta: solo si el
                  supervisor pulsa el botón. */}
              {m.accion && (
                <div style={{ paddingLeft: 30, marginTop: 6 }}>
                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={() => m.accion && onAccion(m.accion)}
                    style={{
                      padding: '7px 13px',
                      fontSize: 12.5,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    {m.accion.etiqueta} <IconArrowRight size={11} />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>

        {pensando && respuestaEnCurso && (
          <Burbuja avatarId={prefs.avatarId}>
            <div className="copiloto-msg" data-testid="respuesta-en-curso" style={{ maxWidth: '92%' }}>
              {respuestaEnCurso}
              <span style={{ color: 'var(--text-muted)' }}> ▍</span>
            </div>
          </Burbuja>
        )}

        {pensando && !respuestaEnCurso && (
          <Burbuja avatarId={prefs.avatarId}>
            <div className="copiloto-msg" style={{ maxWidth: '92%', color: 'var(--text-secondary)' }}>
              <span role="status">Pensando…</span>
              {segundos > 0 && (
                <span aria-hidden="true" style={{ color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
                  {' '}
                  {enMinutos(segundos)}
                </span>
              )}
              {/* En un teléfono, apagarse la pantalla o cambiar de aplicación
                  corta la petición: SICOT pide la pantalla encendida, pero no
                  todos los WebView lo permiten. */}
              {segundos >= EXPLICAR_LA_DEMORA_S && (
                <div style={{ marginTop: 6, fontSize: 12.5, color: 'var(--text-muted)' }}>
                  La primera respuesta sobre un contrato puede tardar uno o varios minutos, según el equipo del
                  servidor; las siguientes, segundos. Puede seguir trabajando en el contrato mientras tanto. En el
                  teléfono, deje SICOT en pantalla.
                </div>
              )}
            </div>
          </Burbuja>
        )}

        {pensando && !revisando && onDejarDeEsperar && (
          <div style={{ paddingLeft: 30 }}>
            <button
              type="button"
              className="btn-ghost"
              onClick={onDejarDeEsperar}
              style={{ padding: '7px 13px', fontSize: 12.5 }}
            >
              Dejar de esperar
            </button>
          </div>
        )}

        {!tutorialMode && !pensando && !revisionPaso && activeStep && (
          <div style={{ paddingLeft: 30 }}>
            <button
              type="button"
              className="btn-green"
              onClick={() => onIniciarPaso(activeStep.id)}
              style={{
                padding: '8px 16px',
                fontSize: 13,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 7,
              }}
            >
              {activeStep.subSteps.some((ss) => ss.completed) ? 'Continuar el Paso' : 'Iniciar Paso'} {activeStep.id}{' '}
              <IconArrowRight size={12} />
            </button>
          </div>
        )}

        {/* La revisión es consultiva: confirmar y cancelar están desde el
            principio, también mientras el modelo revisa. Antes solo aparecían
            cuando la revisión había terminado, y el supervisor quedaba atrapado
            describiendo y esperando minutos para cerrar cada paso. Con una
            pregunta suelta en curso no se ofrece confirmar: es la suya. */}
        {revisionPaso && (
          <div
            style={{
              paddingLeft: 30,
              display: 'flex',
              gap: 8,
              flexWrap: 'wrap',
            }}
          >
            {(!pensando || revisando) && (
              <button
                type="button"
                className="btn-green"
                onClick={onConfirmarRevision}
                style={{ padding: '8px 16px', fontSize: 13 }}
              >
                {etiquetaConfirmar}
              </button>
            )}
            <button
              type="button"
              className="btn-ghost"
              onClick={onCancelarRevision}
              style={{ padding: '8px 16px', fontSize: 13 }}
            >
              Cancelar, quiero revisar algo antes
            </button>
          </div>
        )}
      </div>

      {/* Sugerencias rápidas. Son preguntas: con una revisión del paso abierta
          van al chat igual que cualquiera escrita, sin tomarse por la
          descripción. */}
      <div className="sugerencias-del-copiloto" role="group" aria-label="Preguntas de un toque">
        {sugerencias.map(({ label, question }) => (
          <button
            key={label}
            type="button"
            className="sugerencia-del-copiloto"
            onClick={() => onSugerencia(question)}
            disabled={pensando}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Entrada */}
      <div
        style={{
          padding: '8px 12px 12px',
          borderTop: '1px solid var(--border)',
          display: 'flex',
          gap: 8,
          flexShrink: 0,
        }}
      >
        <input
          type="text"
          value={chatInput}
          onChange={(e) => onCambiarEntrada(e.target.value)}
          onKeyDown={(e) => {
            // Mientras piensa se puede ir escribiendo la siguiente, pero no
            // mandarla: se atiende una a la vez.
            if (e.key === 'Enter' && !pensando) onEnviar()
          }}
          placeholder={
            revisionPaso && !revisionPaso.listaParaConfirmar && !pensando
              ? 'Describa qué hizo o verificó en este paso…'
              : pensando
                ? 'Puede ir escribiendo la siguiente…'
                : // Solo lo que de verdad se atiende: preguntas, y las órdenes de
                  // ir a una pantalla que el servidor resuelve sin el modelo.
                  'Pregunte, o pida «llévame al paso 3»…'
          }
          // Sin etiqueta visible: el lector de pantalla necesita un nombre, y el
          // placeholder cambia según el momento (no sirve de etiqueta).
          aria-label="Mensaje para el Copiloto"
          style={{ flex: 1, minWidth: 0, padding: '9px 12px' }}
        />
        <button
          type="button"
          className="btn-green"
          onClick={onEnviar}
          // Botón de solo icono: sin esto, un lector de pantalla lo anuncia como
          // «botón» a secas (visto en el APK el 24-09-2026).
          aria-label="Enviar al Copiloto"
          disabled={pensando}
          style={{ padding: '8px 14px', fontSize: 13, display: 'inline-flex', alignItems: 'center' }}
        >
          <IconArrowRight size={14} />
        </button>
      </div>
    </div>
  )
}
