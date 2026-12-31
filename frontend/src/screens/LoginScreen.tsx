// Pantalla de inicio de sesión — autenticación real contra el backend SICOT.
// Extraído 1:1 desde el App.tsx original de Figma Make — sin cambios visuales.

import { lazy, Suspense, useEffect, useState, type KeyboardEvent } from 'react'
import { Modal, SenaLogo } from '@/components/ui'
import { login, loginSinConexion } from '@/services/authService'
import { hayAccesoSinRedRecordado } from '@/services/accesoSinRed'
import { ApiError, apiBase, esCorteDelCamino } from '@/services/api/client'
import { cambiosGuardadosEnEsteEquipo } from '@/services/colaDeCambios'
import { avisoTraficoSinCifrar, mensajeSinConexion, sePuedeInstalarDesdeAqui } from '@/services/entorno'
import type { AuthResponse } from '@/services/api/types'

// Aparte: la mayoría de las veces nadie la abre.
const InstalarSicot = lazy(() => import('@/components/InstalarSicot'))

// Colores del inicio de sesión — el panel de identidad usa la superficie más
// oscura del tema (nunca negro puro) con el verde SENA como acento; el panel
// del formulario usa el lienzo base. Todo sale de los tokens del tema, así que
// cambiar de preset en Configuración también cambia esta pantalla.
const LOGIN_STYLE = {
  // Panel de identidad
  idBg: 'var(--bg-rail)',
  idText: 'var(--text-primary)',
  idTextSub: 'var(--text-secondary)',
  idTextMuted: 'var(--text-muted)',
  idBadgeBorder: 'var(--accent-line)',
  idMark: 'var(--accent-line)',
  // Panel del formulario
  formBg: 'var(--bg-base)',
  accent: 'var(--accent)',
  textPrimary: 'var(--text-primary)',
  textSecondary: 'var(--text-secondary)',
  textMuted: 'var(--text-muted)',
} as const

export default function LoginScreen({
  onLogin,
  onOpenSettings,
  aviso,
}: {
  onLogin: (auth: AuthResponse) => void
  onOpenSettings?: () => void
  /** Por qué se llegó aquí, si no fue por decisión propia (hoy, la sesión vencida). */
  aviso?: string | null
}) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [verInstalacion, setVerInstalacion] = useState(false)
  // Lo que se hizo sin red y espera a que su dueño entre con conexión. Se dice
  // aquí porque es justo donde se decide entrar, y porque tras volver la red
  // es la pantalla a la que se llega (la sesión sin conexión no tiene token).
  const [guardados, setGuardados] = useState(0)
  useEffect(() => {
    void cambiosGuardadosEnEsteEquipo().then(setGuardados)
    // El panel del supervisor se descarga aparte (carga diferida en App.tsx).
    // Si este equipo puede entrar sin red, se trae ahora, mientras todavía
    // hay con qué: en la versión web, entrar sin red con el panel sin
    // descargar dejaba la pantalla en blanco. La app de escritorio y el APK
    // llevan sus archivos dentro y no lo necesitan, pero tampoco les estorba.
    if (hayAccesoSinRedRecordado()) void import('@/screens/SupervisorPanel').catch(() => {})
  }, [])
  const s = LOGIN_STYLE

  const attempt = async () => {
    if (busy) return
    const correo = email.trim().toLowerCase()
    if (!correo || !password) {
      setError('Ingrese correo y contraseña.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const auth = await login(correo, password)
      onLogin(auth)
    } catch (e) {
      // Sin camino al servidor, el último supervisor que entró aquí con red
      // puede abrir una sesión sin conexión (ADR-015, punto 4). Si no puede,
      // se dice por qué, junto al aviso de siempre sobre la conexión.
      if (esCorteDelCamino(e)) {
        const sinRed = await loginSinConexion(correo, password)
        if (sinRed.ok) {
          onLogin({ ...sinRed.auth, sinConexion: true } as AuthResponse)
          return
        }
        setError(`${mensajeSinConexion(apiBase())} ${sinRed.motivo}`)
        return
      }
      if (e instanceof ApiError && e.esDemasiadasSolicitudes) {
        // El backend responde 429 con Retry-After tras varios intentos
        // fallidos. Decir cuánto falta evita que la persona siga probando
        // contraseñas —lo que solo alarga el bloqueo— y que crea que el
        // sistema está caído.
        const minutos = e.reintentarEnSegundos ? Math.ceil(e.reintentarEnSegundos / 60) : null
        setError(
          minutos
            ? `${e.message} Podrá volver a intentarlo en unos ${minutos} minuto${minutos === 1 ? '' : 's'}.`
            : e.message,
        )
      } else {
        setError(e instanceof ApiError ? e.message : mensajeSinConexion(apiBase()))
      }
    } finally {
      setBusy(false)
    }
  }

  const handleKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter') attempt()
  }

  return (
    <div
      className="login-split"
      style={{
        display: 'flex',
        minHeight: 'calc(100dvh / var(--escala))',
        background: s.formBg,
        fontFamily: "'IBM Plex Sans', system-ui, sans-serif",
      }}
    >
      {/* ── Left: Identity panel (60%) — fondo verde SENA ── */}
      <div
        className="login-identity"
        style={{
          flex: '0 0 60%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '48px 56px',
          background: s.idBg,
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        {/* Cuadrícula técnica sobre verde */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            backgroundImage: `linear-gradient(rgba(63,197,90,0.07) 1px, transparent 1px), linear-gradient(90deg, rgba(63,197,90,0.07) 1px, transparent 1px)`,
            backgroundSize: '32px 32px',
          }}
        />

        {/* Glow inferior */}
        <div
          style={{
            position: 'absolute',
            bottom: -180,
            left: -60,
            width: 500,
            height: 500,
            borderRadius: '50%',
            background: `radial-gradient(circle, var(--accent-glow) 0%, transparent 70%)`,
            pointerEvents: 'none',
          }}
        />

        {/* Marcas de registro en esquinas */}
        {(['top-left', 'top-right', 'bottom-left', 'bottom-right'] as const).map((corner) => {
          const top = corner.startsWith('top')
          const left = corner.endsWith('left')
          return (
            <svg
              key={corner}
              className="identity-marca"
              aria-hidden="true"
              width="28"
              height="28"
              viewBox="0 0 28 28"
              fill="none"
              style={{
                position: 'absolute',
                top: top ? 12 : undefined,
                bottom: !top ? 12 : undefined,
                left: left ? 12 : undefined,
                right: !left ? 12 : undefined,
                opacity: 0.5,
                pointerEvents: 'none',
                color: 'var(--accent)',
              }}
            >
              <line x1="14" y1="0" x2="14" y2="28" stroke="currentColor" strokeWidth="1" />
              <line x1="0" y1="14" x2="28" y2="14" stroke="currentColor" strokeWidth="1" />
              <circle cx="14" cy="14" r="4" stroke="currentColor" strokeWidth="1" fill="none" />
              <polyline points="8,0 0,0 0,8" stroke="currentColor" strokeWidth="1" fill="none" />
              <polyline points="20,0 28,0 28,8" stroke="currentColor" strokeWidth="1" fill="none" />
              <polyline points="0,20 0,28 8,28" stroke="currentColor" strokeWidth="1" fill="none" />
              <polyline points="28,20 28,28 20,28" stroke="currentColor" strokeWidth="1" fill="none" />
            </svg>
          )
        })}

        {/* Logo + wordmark */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, position: 'relative' }}>
          <div
            style={{
              background: 'var(--accent-soft)',
              border: '1px solid var(--accent-line)',
              borderRadius: 10,
              padding: 6,
            }}
          >
            <SenaLogo size={36} />
          </div>
          <div>
            <div
              style={{
                fontFamily: "'Space Grotesk', system-ui, sans-serif",
                fontSize: 22,
                fontWeight: 700,
                color: s.idText,
                letterSpacing: '-0.01em',
              }}
            >
              SICOT
            </div>
            <div style={{ fontSize: 11, color: s.idTextMuted, letterSpacing: '0.06em', fontWeight: 500 }}>
              CTMA · SENA
            </div>
          </div>
        </div>

        {/* Center content */}
        <div className="identity-centro" style={{ position: 'relative' }}>
          <div
            style={{
              display: 'inline-block',
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: '0.1em',
              color: s.idText,
              border: `1px solid ${s.idBadgeBorder}`,
              padding: '4px 12px',
              borderRadius: 4,
              marginBottom: 24,
            }}
          >
            CENTRO TECNOLÓGICO DEL MOBILIARIO
          </div>

          <h1
            className="identity-titulo"
            style={{
              fontFamily: "'Space Grotesk', system-ui, sans-serif",
              fontSize: 36,
              fontWeight: 700,
              lineHeight: 1.2,
              color: s.idText,
              margin: '0 0 12px',
              letterSpacing: '-0.02em',
            }}
          >
            Sistema Inteligente
            <br />
            de Gestión y<br />
            Acompañamiento
            <br />
            de Contratos
          </h1>

          <p
            className="identity-tagline"
            style={{
              fontSize: 15,
              color: s.idTextSub,
              margin: '0 0 40px',
              lineHeight: 1.6,
              maxWidth: 380,
              fontStyle: 'italic',
            }}
          >
            «Precisión en cada etapa del contrato»
          </p>

          {/* Separador decorativo */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, opacity: 0.45 }}>
            <div style={{ flex: 1, height: 1, background: 'var(--accent)' }} />
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" style={{ color: 'var(--accent)' }}>
              <line x1="6" y1="0" x2="6" y2="12" stroke="currentColor" strokeWidth="1" />
              <line x1="0" y1="6" x2="12" y2="6" stroke="currentColor" strokeWidth="1" />
              <circle cx="6" cy="6" r="2.5" stroke="currentColor" strokeWidth="1" fill="none" />
            </svg>
            <div style={{ flex: 1, height: 1, background: 'var(--accent)' }} />
          </div>
        </div>

        {/* Bottom version */}
        <div className="identity-version" style={{ fontSize: 12, color: s.idTextMuted, position: 'relative' }}>
          SICOT v{__VERSION_DE_SICOT__} · GCCON-P-010
        </div>
      </div>

      {/* ── Right: Form panel (40%) — fondo blanco ── */}
      <div
        className="login-form-panel"
        style={{
          flex: '0 0 40%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          background: s.formBg,
          borderLeft: '1px solid var(--border)',
          padding: '48px 40px',
        }}
      >
        <div style={{ width: '100%', maxWidth: 340 }}>
          {/* Form header */}
          <div style={{ marginBottom: 32, textAlign: 'center' }}>
            <div className="login-logo" style={{ display: 'flex', justifyContent: 'center', marginBottom: 16 }}>
              <SenaLogo size={48} />
            </div>
            <h2
              style={{
                fontFamily: "'Space Grotesk', system-ui, sans-serif",
                fontSize: 20,
                fontWeight: 600,
                color: s.textPrimary,
                margin: '0 0 6px',
                letterSpacing: '-0.01em',
              }}
            >
              Acceso al sistema
            </h2>
            <p style={{ fontSize: 13, color: s.textSecondary, margin: 0 }}>
              Sistema de Gestión y Supervisión
              <br />
              de Contratos — CTMA
            </p>
          </div>

          {/* Email field */}
          <div style={{ marginBottom: 14 }}>
            <label
              htmlFor="login-email"
              style={{ display: 'block', fontSize: 12, fontWeight: 500, color: s.textSecondary, marginBottom: 6 }}
            >
              Correo institucional
            </label>
            <div style={{ position: 'relative' }}>
              <span
                style={{
                  position: 'absolute',
                  left: 12,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: s.textMuted,
                  fontSize: 13,
                  fontFamily: 'var(--font-mono)',
                }}
              >
                @
              </span>
              <input
                id="login-email"
                name="email"
                autoComplete="username"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                onKeyDown={handleKey}
                placeholder="usuario@sena.edu.co"
                style={{
                  width: '100%',
                  padding: '12px 12px 12px 36px',
                  fontSize: 14,
                }}
              />
            </div>
          </div>

          {/* Password field */}
          <div style={{ marginBottom: 6 }}>
            <label
              htmlFor="login-password"
              style={{ display: 'block', fontSize: 12, fontWeight: 500, color: s.textSecondary, marginBottom: 6 }}
            >
              Contraseña
            </label>
            <div style={{ position: 'relative' }}>
              <span
                style={{
                  position: 'absolute',
                  left: 12,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: s.textMuted,
                  fontSize: 11,
                  fontFamily: 'var(--font-mono)',
                  letterSpacing: '-0.04em',
                }}
              >
                ••
              </span>
              <input
                id="login-password"
                name="password"
                autoComplete="current-password"
                type={showPw ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onKeyDown={handleKey}
                placeholder="••••••••••"
                style={{
                  width: '100%',
                  padding: '12px 46px 12px 36px',
                  fontSize: 14,
                }}
              />
              <button
                type="button"
                onClick={() => setShowPw((v) => !v)}
                aria-label={showPw ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                title={showPw ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                style={{
                  position: 'absolute',
                  // De alto a bajo del campo: medía 18 px y en un teléfono no
                  // se acertaba con el dedo.
                  right: 0,
                  top: 0,
                  width: 44,
                  height: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: 'none',
                  border: 'none',
                  color: s.textSecondary,
                  cursor: 'pointer',
                  padding: 0,
                }}
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  {showPw ? (
                    <>
                      <path d="M3 3l18 18" />
                      <path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" />
                      <path d="M9.9 4.2A10.8 10.8 0 0 1 12 4c5 0 8.7 4 10 8a11.8 11.8 0 0 1-3.1 4.8" />
                      <path d="M6.6 6.6C4.8 7.8 3.5 9.7 2 12c1.3 4 5 8 10 8 1 0 2-.2 2.9-.5" />
                    </>
                  ) : (
                    <>
                      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
                      <circle cx="12" cy="12" r="3" />
                    </>
                  )}
                </svg>
              </button>
            </div>
          </div>

          {/* Arriba del error y no en su lugar: quien vuelve tras vencer la
              sesión puede además escribir mal la contraseña, y las dos cosas
              son verdad a la vez. */}
          {aviso && (
            <p
              role="status"
              style={{
                fontSize: 12,
                color: 'var(--text-secondary)',
                margin: '8px 0 0',
                padding: '8px 12px',
                border: '1px solid var(--alert-leve)',
                borderRadius: 6,
                lineHeight: 1.5,
              }}
            >
              {aviso}
            </p>
          )}

          {error && (
            <div
              role="alert"
              aria-live="polite"
              style={{
                fontSize: 12,
                color: 'var(--alert-critica)',
                margin: '8px 0 0',
                padding: '8px 12px',
                background: 'var(--chip-red-bg)',
                border: '1px solid var(--alert-critica)',
                borderRadius: 6,
              }}
            >
              {error}
            </div>
          )}

          {guardados > 0 && (
            <p
              role="status"
              style={{
                fontSize: 12,
                color: s.textSecondary,
                margin: '10px 0 0',
                padding: '8px 12px',
                border: '1px solid var(--alert-leve)',
                borderRadius: 6,
                lineHeight: 1.5,
              }}
            >
              {guardados === 1
                ? 'Hay 1 cambio hecho sin conexión en este equipo. Cuando entre con conexión la cuenta que lo hizo, podrá revisarlo y enviarlo al servidor.'
                : `Hay ${guardados} cambios hechos sin conexión en este equipo. Cuando entre con conexión la cuenta que los hizo, podrá revisarlos y enviarlos al servidor.`}
            </p>
          )}

          {/* Submit */}
          <button
            className="btn-green"
            onClick={attempt}
            disabled={busy}
            style={{
              width: '100%',
              padding: '13px 0',
              fontSize: 15,
              marginTop: 24,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              borderRadius: 8,
              fontFamily: "'Space Grotesk', system-ui, sans-serif",
              fontWeight: 600,
              letterSpacing: '0.01em',
              opacity: busy ? 0.6 : undefined,
              cursor: busy ? 'default' : 'pointer',
            }}
          >
            {busy ? 'Verificando…' : 'Ingresar →'}
          </button>

          {/* Ayuda de acceso.
              Es un texto, no un botón: SICOT no tiene autoservicio de
              restablecimiento de contraseña — la asigna el Administrador desde
              su panel. Un botón "¿Olvidó su contraseña?" que no hace nada solo
              hace perder el tiempo a quien no puede entrar. */}
          <p style={{ marginTop: 20, textAlign: 'center', fontSize: 12, color: s.textMuted, lineHeight: 1.6 }}>
            ¿Olvidó su contraseña? Solicite una nueva al Administrador del sistema; se la enviará a su correo
            institucional.
          </p>

          {/* Acceso al servidor desde el propio inicio de sesión.
              Sin esto, una instalación recién hecha —de escritorio o de
              Android— queda en un punto muerto: apunta a la dirección por
              defecto de compilación, no puede alcanzar el servidor del Centro,
              y la única pantalla donde se cambia la dirección estaba detrás de
              un inicio de sesión que por eso mismo no puede completarse.
              Se muestra la dirección vigente y no solo un enlace, porque cuando
              algo falla lo primero que hay que saber es contra qué servidor se
              estaba intentando entrar. */}
          {onOpenSettings && (
            <p style={{ marginTop: 14, textAlign: 'center', fontSize: 11.5, color: s.textMuted, lineHeight: 1.6 }}>
              Servidor:{' '}
              <button
                type="button"
                onClick={onOpenSettings}
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: 11.5,
                  color: s.accent,
                  background: 'none',
                  border: 'none',
                  padding: '4px 2px',
                  textDecoration: 'underline',
                  cursor: 'pointer',
                }}
              >
                {apiBase() || 'mismo origen'}
              </button>
            </p>
          )}

          {/* Si la dirección ya guardada va a quedar bloqueada (Android) o va a
              llevar la contraseña sin cifrar (http:// a un servidor que no es
              este equipo ni una red privada, en cualquier plataforma: hallazgo
              M11), se dice ANTES de que alguien intente entrar, justo debajo
              de la dirección del servidor. Sin esto, el síntoma que ve el usuario
              es un inicio de sesión que no responde, y el diagnóstico natural
              —«el servidor está caído»— es falso. Es la mitad del problema de
              ADR-012 que se puede resolver sin saber todavía el nombre del
              servidor del Centro; la otra mitad, la excepción de seguridad de
              red, sigue esperando ese dato. */}
          {avisoTraficoSinCifrar(apiBase()) && (
            <p
              role="status"
              style={{
                marginTop: 10,
                padding: '10px 12px',
                borderRadius: 10,
                border: `1px solid var(--border)`,
                fontSize: 11.5,
                color: s.textSecondary,
                lineHeight: 1.6,
              }}
            >
              {avisoTraficoSinCifrar(apiBase())}
            </p>
          )}

          {/* No sale en la aplicación ya instalada, ni en la de escritorio, ni en
              el APK: ahí no hay nada que instalar. */}
          {sePuedeInstalarDesdeAqui() && (
            <p style={{ margin: '10px 0 0', textAlign: 'center' }}>
              <button
                type="button"
                onClick={() => setVerInstalacion(true)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: s.accent,
                  fontFamily: 'inherit',
                  fontSize: 13,
                  textDecoration: 'underline',
                  padding: '12px 8px',
                  cursor: 'pointer',
                }}
              >
                Instalar SICOT en este equipo
              </button>
            </p>
          )}

          <div style={{ marginTop: 20, padding: '12px 0', borderTop: `1px solid var(--border)`, textAlign: 'center' }}>
            <span style={{ fontSize: 11, fontWeight: 600, letterSpacing: '0.06em', color: s.textMuted }}>
              ACCESO RESTRINGIDO · SISTEMA INSTITUCIONAL
            </span>
          </div>
        </div>
      </div>

      {verInstalacion && (
        <Modal title="Instalar SICOT" onClose={() => setVerInstalacion(false)}>
          <Suspense fallback={null}>
            <InstalarSicot />
          </Suspense>
        </Modal>
      )}
    </div>
  )
}
