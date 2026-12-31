// Armazón común de la aplicación: barra lateral de navegación a la izquierda,
// cabecera con el título de la vista y el área de contenido.
//
// Reemplaza a la barra superior con pestañas que usaban los tres paneles: la
// navegación permanente a la izquierda es el patrón de los sistemas
// institucionales con los que ya trabaja el CTMA, deja el ancho completo para
// el contenido y hace que Supervisor, Gestión y Administración se vean como un
// mismo software y no como tres pantallas distintas.

import { useEffect, useState, type ReactNode } from 'react'
import { AvisoDeCopiaLocal } from './AvisoDeCopiaLocal'
import { CambiarContrasenaModal } from './CambiarContrasenaModal'
import { CambiosSinEnviar } from './CambiosSinEnviar'
import { AvisoDeVersionNueva } from './AvisoDeVersionNueva'
import { AvisoDeServicioCaido } from './AvisoDeServicioCaido'
import { VolvioElServidor } from './VolvioElServidor'
import { SenaLogo, UserMenu } from './ui'
import { IconChevron, IconSettings } from './icons'

export interface NavItem {
  id: string
  label: string
  /**
   * Una palabra para la fila inferior del teléfono, donde el nombre completo
   * obligaba a escribir a 8,5 px. El lector de pantalla sigue oyendo el
   * completo. Sin él se usa ROTULOS_CORTOS o, si no está, `label`.
   */
  labelCorto?: string
  icon: ReactNode
  /** Contador opcional a la derecha (p. ej. pendientes en la bandeja). */
  count?: number
  countTone?: 'alert' | 'normal'
  title?: string
  /**
   * La entrada se ve pero no se puede abrir todavía. Se usa cuando el rol tiene
   * esa sección pero aún no hay nada que mostrar (p. ej. un supervisor sin
   * contrato asignado): esconder las entradas haría creer que el sistema perdió
   * funcionalidad, y `title` explica por qué está inactiva.
   */
  disabled?: boolean
}

export interface NavGroup {
  label?: string
  items: NavItem[]
}

/** Los nombres cortos de las entradas que no caben enteras en un teléfono. */
const ROTULOS_CORTOS: Record<string, string> = {
  bandeja: 'Bandeja',
  cargar: 'Cargar ficha',
}

const RAIL_KEY = 'sicot.rail.collapsed'

/**
 * Nombre de una entrada contraída para el lector de pantalla: «Alertas, 3».
 * Contraída no hay rótulo y el contador es un punto. Abierta no se usa: el
 * nombre sale del texto visible, que es lo que pide WCAG 2.5.3 («el nombre
 * contiene lo que se lee en pantalla»; axe en el navegador, 24-12-2026).
 */
function nombreContraido(item: NavItem): string {
  return item.count !== undefined && item.count > 0 ? `${item.label}, ${item.count}` : item.label
}

/**
 * En el teléfono se ve la palabra corta y se nombra la completa. Lo que se lee
 * incluye el contador («Bandeja 5»), así que el nombre empieza por eso mismo:
 * quien maneja el teléfono por voz pide lo que lee (WCAG 2.5.3, que la suite de
 * punta a punta comprueba con axe).
 */
function nombreEnElTelefono(item: NavItem, corto: string): string {
  const seLee = item.count !== undefined && item.count > 0 ? `${corto} ${item.count}` : corto
  return item.label.toLowerCase().includes(seLee.toLowerCase()) ? item.label : `${seLee}: ${item.label}`
}

function leerColapsada(): boolean {
  try {
    return localStorage.getItem(RAIL_KEY) === '1'
  } catch {
    return false
  }
}

/** El mismo umbral que usa el bloque de pantalla estrecha de `index.css`. */
const CONSULTA_MOVIL = '(max-width: 767px)'

/**
 * En un teléfono la barra lateral se dibuja como fila inferior, y ahí el rótulo
 * de cada entrada sí cabe debajo de su icono.
 *
 * Hace falta saberlo en JavaScript y no solo en CSS porque el rótulo y el
 * contador no están ocultos: directamente **no se renderizan** cuando la barra
 * está contraída. Esa preferencia es de escritorio —se guarda por máquina— y
 * sin esto un supervisor que hubiera contraído el menú en su computador se
 * encontraría en el teléfono una fila de iconos sin una sola palabra.
 */
function useEsMovil(): boolean {
  const [esMovil, setEsMovil] = useState(
    () => typeof window !== 'undefined' && window.matchMedia(CONSULTA_MOVIL).matches,
  )
  useEffect(() => {
    const mq = window.matchMedia(CONSULTA_MOVIL)
    const alCambiar = (e: MediaQueryListEvent) => setEsMovil(e.matches)
    mq.addEventListener('change', alCambiar)
    setEsMovil(mq.matches)
    return () => mq.removeEventListener('change', alCambiar)
  }, [])
  return esMovil
}

export default function AppShell({
  roleBadge,
  groups,
  activeId,
  onNavigate,
  usuario,
  avatarColor,
  avatarTextColor,
  onLogout,
  onOpenSettings,
  title,
  subtitle,
  actions,
  barra,
  children,
}: {
  /** Etiqueta del módulo/rol — se muestra en la cabecera y bajo la marca. */
  roleBadge: string
  groups: NavGroup[]
  activeId: string
  onNavigate: (id: string) => void
  usuario: { nombre: string; email: string }
  avatarColor?: string
  avatarTextColor?: string
  onLogout: () => void
  onOpenSettings: () => void
  title: string
  subtitle?: string
  actions?: ReactNode
  /**
   * Franja de ancho completo entre la cabecera y el contenido, para lo que
   * cambia el contexto de toda la pantalla (el contrato en supervisión). No va
   * en `actions`: la cabecera tiene alto fijo y ahí no cabía sin tapar el menú
   * del usuario a 800 px.
   */
  barra?: ReactNode
  children: ReactNode
}) {
  const [collapsed, setCollapsed] = useState<boolean>(leerColapsada)
  const [cambiandoContrasena, setCambiandoContrasena] = useState(false)
  const esMovil = useEsMovil()
  // En la fila inferior del teléfono siempre se ven rótulo y contador, sea cual
  // sea la preferencia de escritorio guardada en esta máquina.
  const compacta = collapsed && !esMovil

  useEffect(() => {
    try {
      localStorage.setItem(RAIL_KEY, collapsed ? '1' : '0')
    } catch {
      // Preferencia de comodidad: si el almacenamiento está bloqueado, la barra
      // simplemente vuelve a abrirse en la próxima sesión.
    }
  }, [collapsed])

  return (
    <div className="app-shell">
      {/* ── Barra lateral ── */}
      <nav className={`rail${compacta ? ' collapsed' : ''}`} aria-label="Navegación principal">
        <div className="rail-brand">
          <SenaLogo size={30} />
          {!compacta && (
            <div className="rail-label" style={{ minWidth: 0 }}>
              <div
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: 15,
                  fontWeight: 700,
                  lineHeight: 1.1,
                  letterSpacing: '-0.01em',
                }}
              >
                SICOT
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', letterSpacing: '0.08em', lineHeight: 1.3 }}>
                CTMA · SENA
              </div>
            </div>
          )}
        </div>

        <div className="rail-scroll" style={{ flex: 1, overflowY: 'auto', overflowX: 'hidden', paddingBottom: 8 }}>
          {groups.map((grupo, gi) => (
            <div className="rail-group" key={grupo.label ?? gi}>
              {grupo.label && !compacta && <div className="rail-section rail-label">{grupo.label}</div>}
              {grupo.label && compacta && <div style={{ height: 14 }} />}
              {grupo.items.map((item) => {
                const corto = item.labelCorto ?? ROTULOS_CORTOS[item.id] ?? item.label
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-tour={`nav-${item.id}`}
                    className={`nav-item${activeId === item.id ? ' active' : ''}`}
                    onClick={() => {
                      if (!item.disabled) onNavigate(item.id)
                    }}
                    // `aria-disabled` y no `disabled`: un botón deshabilitado no
                    // recibe el foco, y quien navega con el teclado nunca oía en
                    // el `title` por qué la entrada está inactiva.
                    aria-current={activeId === item.id ? 'page' : undefined}
                    aria-disabled={item.disabled || undefined}
                    // Sin esto, contraída, un lector de pantalla leía el `title`
                    // (que en las inactivas es la explicación, no el nombre) y
                    // nada del contador.
                    aria-label={
                      compacta
                        ? nombreContraido(item)
                        : esMovil && corto !== item.label
                          ? nombreEnElTelefono(item, corto)
                          : undefined
                    }
                    title={item.title ?? item.label}
                    style={{
                      ...(compacta ? { justifyContent: 'center', padding: '10px 0' } : {}),
                      ...(item.disabled ? { opacity: 0.45, cursor: 'not-allowed' } : {}),
                    }}
                  >
                    <span className="nav-icon">{item.icon}</span>
                    {!compacta && <span className="rail-label">{esMovil ? corto : item.label}</span>}
                    {/* El espacio no se ve (es un contenedor flex) pero separa
                      rótulo y contador en el nombre: «Alertas 3» y no
                      «Alertas3». */}
                    {!compacta && item.count !== undefined && item.count > 0 && ' '}
                    {!compacta && item.count !== undefined && item.count > 0 && (
                      <span className={`nav-count ${item.countTone === 'alert' ? 'alert' : 'normal'}`}>
                        {item.count}
                      </span>
                    )}
                    {compacta && item.count !== undefined && item.count > 0 && (
                      <span
                        style={{
                          position: 'absolute',
                          top: 6,
                          right: 12,
                          width: 7,
                          height: 7,
                          borderRadius: '50%',
                          background: item.countTone === 'alert' ? 'var(--alert-critica)' : 'var(--accent)',
                        }}
                      />
                    )}
                  </button>
                )
              })}
            </div>
          ))}
        </div>

        <div className="rail-footer">
          <button
            type="button"
            className="nav-item"
            onClick={onOpenSettings}
            title="Configuración"
            aria-label={esMovil ? 'Ajustes: Configuración' : undefined}
            style={compacta ? { justifyContent: 'center', padding: '10px 0' } : undefined}
          >
            <span className="nav-icon">
              <IconSettings size={16} />
            </span>
            {!compacta && <span className="rail-label">{esMovil ? 'Ajustes' : 'Configuración'}</span>}
          </button>
          {/* En un teléfono la barra no es una columna que se pueda contraer,
              sino la fila inferior de navegación: el botón deja de tener
              sentido y se oculta desde index.css. La preferencia guardada se
              respeta igual cuando se vuelve a abrir en un escritorio. */}
          <button
            type="button"
            className="nav-item rail-colapsar"
            onClick={() => setCollapsed((v) => !v)}
            title={collapsed ? 'Expandir el menú' : 'Contraer el menú'}
            aria-label={collapsed ? 'Expandir el menú' : 'Contraer el menú'}
            style={compacta ? { justifyContent: 'center', padding: '10px 0' } : undefined}
          >
            <span className="nav-icon">
              <IconChevron
                size={15}
                style={{ transform: collapsed ? 'none' : 'rotate(180deg)', transition: 'transform var(--t)' }}
              />
            </span>
            {/* Las mismas palabras que su aria-label: con «Contraer menú» a la
                vista y «Contraer el menú» como nombre, quien maneja el equipo
                por voz no sabía qué decir (WCAG 2.5.3). */}
            {!compacta && <span className="rail-label">Contraer el menú</span>}
          </button>
        </div>
      </nav>

      {/* ── Contenido ── */}
      <div className="app-main">
        <header className="app-header">
          <div className="app-header-titulo">
            <h1
              style={{
                fontSize: 16,
                lineHeight: 1.2,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {title}
            </h1>
            {subtitle && (
              <div className="app-header-sub" title={subtitle}>
                {subtitle}
              </div>
            )}
          </div>
          <span className="role-badge">{roleBadge}</span>
          <div className="app-header-hueco" />
          <div className="app-header-acciones">{actions}</div>
          <UserMenu
            label={usuario.nombre}
            email={usuario.email}
            avatarColor={avatarColor}
            avatarTextColor={avatarTextColor}
            onLogout={onLogout}
            onCambiarContrasena={() => setCambiandoContrasena(true)}
            onDark={false}
          />
        </header>
        {cambiandoContrasena && (
          <CambiarContrasenaModal correo={usuario.email} onClose={() => setCambiandoContrasena(false)} />
        )}

        {/* Encima de todo lo demás y en los tres paneles: si lo que se ve no
            vino del servidor, eso manda sobre cualquier otra cosa en pantalla. */}
        <VolvioElServidor onEntrarDeNuevo={onLogout} />
        <AvisoDeCopiaLocal />
        {/* Justo debajo: lo que se hizo sin red y todavía no está en el
            expediente, y lo que el servidor no aceptó (ADR-015). */}
        <CambiosSinEnviar />
        {/* Y debajo, lo que le pasa a la instalación misma: que se está
            actualizando, o que hay versión nueva que bajar (ADR-017). */}
        <AvisoDeVersionNueva />
        {/* Y lo que le pasa al servidor: qué parte no va a funcionarle ahora
            mismo, qué sí puede seguir haciendo, y que ya hay alguien avisado.
            Antes de esto, un Ollama caído se descubría pulsando el botón del
            asistente y recibiendo un error, una vez tras otra. */}
        <AvisoDeServicioCaido />
        {barra && <div className="app-barra">{barra}</div>}
        <div className="app-content">{children}</div>
      </div>
    </div>
  )
}
