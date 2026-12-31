import { useEffect, useState } from 'react'
import { usePrefs } from '@/prefs'
import { AvatarIcon } from './icons'

export interface TourStep {
  selector: string
  text: string
}

/**
 * Estas posiciones salen de la ventana (el cursor, la caja del elemento que se
 * explica) y la capa vive dentro de `#root`, que se amplía con el tamaño de la
 * letra. Sin deshacer esa ampliación, el recuadro del recorrido caía al lado de
 * lo que señala.
 */
const SIN_ESCALA = 'calc(1 / var(--escala, 1))'

/**
 * Capa del avatar del Copiloto.
 * - Recorrido guiado (en cualquier modo): el avatar se posiciona junto al
 *   elemento que explica.
 * - Modo «Follower»: avatar flotante que sigue suavemente el cursor, descansa
 *   abajo a la derecha y, al pulsarlo, abre el Copiloto.
 *
 * `onOpenChat` llega solo donde hay un Copiloto que abrir. Sin él no se pinta
 * el avatar flotante: antes aparecía también en Gestión y Administración, y al
 * pulsarlo solo mostraba un pulgar arriba.
 */
export default function AvatarLayer({
  tour,
  tourActive,
  onTourEnd,
  onOpenChat,
}: {
  tour: TourStep[]
  tourActive: boolean
  onTourEnd: () => void
  onOpenChat?: () => void
}) {
  const { prefs } = usePrefs()
  const [pos, setPos] = useState({ x: window.innerWidth - 110, y: window.innerHeight - 130 })
  const [step, setStep] = useState(0)
  const [rect, setRect] = useState<DOMRect | null>(null)

  const followerOn = prefs.avatarMode === 'follower' && !tourActive && onOpenChat !== undefined

  // Follower: sigue el cursor con retardo y vuelve a la esquina al quedar inactivo
  useEffect(() => {
    if (!followerOn) return
    let idle: ReturnType<typeof setTimeout>
    const move = (e: MouseEvent) => {
      setPos({
        x: Math.min(e.clientX + 26, window.innerWidth - 96),
        y: Math.min(e.clientY + 26, window.innerHeight - 96),
      })
      clearTimeout(idle)
      idle = setTimeout(() => setPos({ x: window.innerWidth - 110, y: window.innerHeight - 130 }), 1600)
    }
    window.addEventListener('mousemove', move)
    return () => {
      window.removeEventListener('mousemove', move)
      clearTimeout(idle)
    }
  }, [followerOn])

  // Recorrido guiado: localiza el elemento del paso actual
  useEffect(() => {
    if (!tourActive) {
      setRect(null)
      return
    }
    const target = document.querySelector(tour[step]?.selector ?? '')
    if (!target) {
      setRect(null)
      return
    }
    target.scrollIntoView({ behavior: 'smooth', block: 'center' })
    const update = () => setRect(target.getBoundingClientRect())
    update()
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, true)
    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update, true)
    }
  }, [tourActive, step, tour])

  useEffect(() => {
    if (tourActive) setStep(0)
  }, [tourActive])

  if (tourActive && tour.length) {
    const s = tour[step]
    const top = rect ? Math.min(rect.bottom + 16, window.innerHeight - 200) : window.innerHeight / 2
    const left = rect ? Math.min(Math.max(rect.left, 16), window.innerWidth - 400) : window.innerWidth / 2 - 190

    return (
      <>
        {rect && (
          <div
            style={{
              position: 'fixed',
              zoom: SIN_ESCALA,
              pointerEvents: 'none',
              zIndex: 300,
              top: rect.top - 6,
              left: rect.left - 6,
              width: rect.width + 12,
              height: rect.height + 12,
              border: '2px solid var(--accent)',
              borderRadius: 12,
              boxShadow: '0 0 0 9999px rgba(0,0,0,0.6), 0 0 28px var(--accent-glow)',
              transition: 'all 300ms cubic-bezier(0.4, 0, 0.2, 1)',
            }}
          />
        )}
        <div
          className="fade-in-up"
          style={{
            position: 'fixed',
            zoom: SIN_ESCALA,
            zIndex: 310,
            top,
            left,
            display: 'flex',
            alignItems: 'flex-start',
            gap: 12,
            transition: 'top 300ms cubic-bezier(0.4,0,0.2,1), left 300ms cubic-bezier(0.4,0,0.2,1)',
          }}
        >
          <div
            className="avatar-float"
            style={{
              width: 76,
              height: 76,
              borderRadius: '50%',
              flexShrink: 0,
              color: 'var(--accent)',
              background: 'var(--bg-card)',
              border: '2px solid var(--accent)',
              boxShadow: '0 0 32px var(--accent-glow)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <AvatarIcon id={prefs.avatarId} size={34} />
          </div>
          <div
            className="card"
            style={{ zoom: 'var(--escala, 1)', maxWidth: 300, padding: '14px 16px', borderColor: 'var(--accent-line)' }}
          >
            <div
              style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.1em', color: 'var(--accent)', marginBottom: 6 }}
            >
              {prefs.avatarName.toUpperCase()} · PASO {step + 1}/{tour.length}
            </div>
            <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.55 }}>{s.text}</p>
            <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
              <button
                className="btn-ghost"
                style={{ padding: '6px 10px', fontSize: 12 }}
                disabled={step === 0}
                onClick={() => setStep((v) => Math.max(0, v - 1))}
              >
                ← Anterior
              </button>
              {step < tour.length - 1 ? (
                <button
                  className="btn-green"
                  style={{ padding: '6px 12px', fontSize: 12 }}
                  onClick={() => setStep((v) => v + 1)}
                >
                  Siguiente →
                </button>
              ) : (
                <button className="btn-green" style={{ padding: '6px 12px', fontSize: 12 }} onClick={onTourEnd}>
                  Completar tutorial ✓
                </button>
              )}
              <button
                className="btn-ghost"
                style={{ padding: '6px 10px', fontSize: 12, marginLeft: 'auto' }}
                onClick={onTourEnd}
              >
                ✕
              </button>
            </div>
          </div>
        </div>
      </>
    )
  }

  if (!followerOn) return null

  return (
    <button
      onClick={onOpenChat}
      title={`${prefs.avatarName} — abrir el Copiloto`}
      aria-label={`${prefs.avatarName} — abrir el Copiloto`}
      className="avatar-float fade-in-up"
      style={{
        position: 'fixed',
        zoom: SIN_ESCALA,
        zIndex: 180,
        top: pos.y,
        left: pos.x,
        width: 64,
        height: 64,
        borderRadius: '50%',
        cursor: 'pointer',
        color: 'var(--accent)',
        background: 'var(--bg-card)',
        border: '2px solid var(--accent)',
        boxShadow: '0 0 28px var(--accent-glow)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        transition: 'top 320ms cubic-bezier(0.4,0,0.2,1), left 320ms cubic-bezier(0.4,0,0.2,1)',
      }}
    >
      <AvatarIcon id={prefs.avatarId} size={28} />
    </button>
  )
}
