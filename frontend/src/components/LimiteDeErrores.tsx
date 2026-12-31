import { Component, type ErrorInfo, type ReactNode } from 'react'

/**
 * Límite de errores alrededor de las pantallas de App.tsx.
 *
 * Sin él, cualquier error al pintar —o un panel que no se pudo descargar
 * porque el servidor se actualizó mientras la pestaña seguía abierta (ver
 * services/trozosPerdidos.ts)— desmontaba la aplicación entera y dejaba la
 * pantalla en blanco, sin nada que leer ni que pulsar. Aquí se dice lo que
 * pasó con honestidad y se ofrecen las dos salidas que de verdad funcionan:
 * recargar, o cerrar sesión para volver a la pantalla de acceso.
 *
 * Es una clase porque React solo deja capturar errores de render con
 * `componentDidCatch` / `getDerivedStateFromError`; no hay versión con hooks.
 */

/** ¿El error es un trozo de la aplicación que ya no está en el servidor? */
export function esTrozoPerdido(error: unknown): boolean {
  const mensaje = error instanceof Error ? error.message : String(error)
  // Los textos de Chrome, Firefox y Safari para un import() dinámico fallido.
  return /dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(
    mensaje,
  )
}

type Props = {
  children: ReactNode
  /** Sin sesión abierta no se ofrece «Cerrar sesión». */
  onCerrarSesion?: () => void
  /** Se inyecta en las pruebas; en la aplicación es `window.location.reload`. */
  recargar?: () => void
}

type Estado = { error: unknown }

export default class LimiteDeErrores extends Component<Props, Estado> {
  state: Estado = { error: null }

  static getDerivedStateFromError(error: unknown): Estado {
    return { error: error ?? new Error('Error desconocido') }
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    // A la consola, para quien diagnostique: la pantalla no muestra la traza.
    console.error('Error al pintar SICOT:', error, info.componentStack)
  }

  private recargar = () => {
    if (this.props.recargar) this.props.recargar()
    else window.location.reload()
  }

  private cerrarSesion = () => {
    this.props.onCerrarSesion?.()
    // Tras cerrar sesión se pinta la pantalla de acceso, que no depende de lo
    // que falló: se vuelve a intentar pintar en vez de quedarse en el aviso.
    this.setState({ error: null })
  }

  render() {
    if (!this.state.error) return this.props.children

    const trozo = esTrozoPerdido(this.state.error)
    return (
      <div
        role="alert"
        style={{
          minHeight: 'calc(100dvh / var(--escala))',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 16,
          padding: 24,
          textAlign: 'center',
          background: 'var(--bg-base)',
          color: 'var(--text-primary)',
        }}
      >
        <h1 style={{ fontSize: 18, margin: 0 }}>
          {trozo ? 'SICOT se actualizó mientras estaba abierto' : 'Algo falló al mostrar esta pantalla'}
        </h1>
        <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', maxWidth: 480, lineHeight: 1.6, margin: 0 }}>
          {trozo
            ? 'Esta pestaña tiene la versión anterior y no encuentra una parte de la nueva. Recargue la página para usar la versión actual.'
            : 'No es algo que usted haya hecho mal. Recargue la página; si vuelve a pasar, cierre sesión y avise al administrador del sistema.'}{' '}
          Lo que guardó sin enviar sigue en este equipo.
        </p>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
          <button className="btn-green" style={{ padding: '8px 18px', fontSize: 13 }} onClick={this.recargar}>
            Recargar
          </button>
          {this.props.onCerrarSesion && (
            <button className="btn-ghost" style={{ padding: '8px 18px', fontSize: 13 }} onClick={this.cerrarSesion}>
              Cerrar sesión
            </button>
          )}
        </div>
      </div>
    )
  }
}
