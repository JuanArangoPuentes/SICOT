import { lazy, Suspense, useEffect, useState } from 'react'
import { AVATARS, FONT_OPTIONS, PRESETS, TAMANOS_DE_LETRA, usePrefs, type PresetId, type Prefs } from '@/prefs'
import { Field, Modal } from './ui'
import { CLAVE_SERVIDOR, ORIGEN_COMPILADO, apiBase } from '@/services/api/client'
import {
  avisoTraficoSinCifrar,
  enAplicacionEmpaquetada,
  queUsaLaDireccionVacia,
  sePuedeInstalarDesdeAqui,
} from '@/services/entorno'
import { AvatarIcon } from './icons'

const InstalarSicot = lazy(() => import('./InstalarSicot'))

type Section = 'presets' | 'manual' | 'copiloto' | 'servidor' | 'instalar'

/** «200 ms» no le dice nada a quien no programa. */
function velocidadEnPalabras(ms: number): string {
  if (ms === 0) return 'sin animaciones'
  return ms <= 120 ? 'rápida' : ms <= 260 ? 'normal' : 'lenta'
}

export default function Settings({
  open,
  onClose,
  initialSection = 'presets',
  haySesion = false,
  onCambioDeServidor,
}: {
  open: boolean
  onClose: () => void
  initialSection?: Section
  /** Si hay una sesión abierta que cerrar al cambiar de servidor. */
  haySesion?: boolean
  /** Cierra la sesión en este equipo, sin llamar a ningún servidor. */
  onCambioDeServidor?: () => void
}) {
  const { prefs, patch, reset } = usePrefs()
  // «Servidor» solo existe en la aplicación empaquetada (instalador y APK).
  // En la web la API es el mismo origen (ADR-009) y la CSP de nginx no deja
  // hablar con otro: la sección solo servía para dejar la aplicación sin
  // servidor, o para mandarle la sesión a uno ajeno.
  const conServidor = enAplicacionEmpaquetada()
  const seccionInicial: Section = initialSection === 'servidor' && !conServidor ? 'presets' : initialSection
  const [section, setSection] = useState<Section>(seccionInicial)
  const [confirmarVuelta, setConfirmarVuelta] = useState(false)
  // El componente queda montado: sin esto abría en la última pestaña usada, y
  // «Servidor:» en la pantalla de acceso llevaba a la galería de temas en vez
  // de al campo de la dirección (auditoría del 17-10-2026).
  useEffect(() => {
    if (open) setSection(seccionInicial)
    setConfirmarVuelta(false)
  }, [open, seccionInicial])

  if (!open) return null

  // Un tema cambia los colores, no le achica la letra a quien la pidió grande.
  const applyPreset = (id: PresetId) =>
    patch({
      preset: id,
      ...PRESETS[id].patch,
      fontSize: Math.max(prefs.fontSize, PRESETS[id].patch.fontSize ?? 0),
    })

  const colorField = (label: string, key: keyof Prefs) => (
    <Field label={label}>
      {/* Dos controles para el mismo color, y la etiqueta del <Field> solo puede
          nombrar a uno: para un lector de pantalla eran dos campos con el mismo
          nombre y ninguna forma de saber en qué se diferencian. Cada uno dice
          qué es con su propio `aria-label`. */}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <input
          type="color"
          aria-label={`${label} — selector de color`}
          value={prefs[key] as string}
          onChange={(e) => patch({ [key]: e.target.value } as Partial<Prefs>)}
          style={{ width: 52 }}
        />
        <input
          type="text"
          aria-label={`${label} — código hexadecimal`}
          value={prefs[key] as string}
          onChange={(e) => patch({ [key]: e.target.value } as Partial<Prefs>)}
          style={{ flex: 1, padding: '8px 10px', fontFamily: 'var(--font-mono)', fontSize: 12 }}
        />
      </div>
    </Field>
  )

  const sectionTitle = (t: string) => (
    <div
      style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.1em', color: 'var(--accent)', margin: '18px 0 10px' }}
    >
      {t}
    </div>
  )

  return (
    <Modal title="Configuración" onClose={onClose} width={620}>
      <div style={{ display: 'flex', gap: 6, marginBottom: 4, flexWrap: 'wrap' }}>
        {(
          [
            ['presets', 'Apariencia'],
            ['manual', 'Personalizar'],
            ['copiloto', 'Mi Copiloto IA'],
            ['servidor', 'Servidor'],
            ['instalar', 'Instalar'],
          ] as const
        )
          .filter(([id]) => (id !== 'servidor' || conServidor) && (id !== 'instalar' || sePuedeInstalarDesdeAqui()))
          .map(([id, label]) => (
            <button
              key={id}
              onClick={() => setSection(id)}
              className={section === id ? 'btn-green' : 'btn-ghost'}
              style={{ padding: '6px 12px', fontSize: 12 }}
            >
              {label}
            </button>
          ))}
      </div>

      {section === 'presets' && (
        <div role="group" aria-label="Tamaño de la letra">
          {sectionTitle('TAMAÑO DE LA LETRA')}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {TAMANOS_DE_LETRA.map(({ valor, nombre }) => (
              <button
                key={valor}
                type="button"
                aria-pressed={prefs.fontSize === valor}
                onClick={() => patch({ fontSize: valor })}
                className={prefs.fontSize === valor ? 'btn-green' : 'btn-ghost'}
                style={{ flex: '1 1 90px', padding: '9px 12px', fontSize: valor - 2 }}
              >
                {nombre}
              </button>
            ))}
          </div>
        </div>
      )}

      {section === 'presets' && (
        <div style={{ display: 'grid', gap: 8 }}>
          {sectionTitle('TEMAS')}
          {(Object.keys(PRESETS) as PresetId[]).map((id) => (
            <button
              key={id}
              aria-pressed={prefs.preset === id}
              onClick={() => applyPreset(id)}
              style={{
                textAlign: 'left',
                background: prefs.preset === id ? 'var(--accent-soft)' : 'transparent',
                border: `1px solid ${prefs.preset === id ? 'var(--accent)' : 'var(--border)'}`,
                borderRadius: 10,
                padding: '12px 14px',
                cursor: 'pointer',
                color: 'var(--text-primary)',
                fontFamily: 'var(--font-ui)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span
                  style={{
                    width: 12,
                    height: 12,
                    borderRadius: 3,
                    background: PRESETS[id].patch.colorPrimary ?? 'var(--accent)',
                  }}
                />
                <strong style={{ fontSize: 13 }}>{PRESETS[id].label}</strong>
                {prefs.preset === id && <span style={{ fontSize: 11, color: 'var(--accent)' }}>En uso</span>}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>{PRESETS[id].desc}</div>
            </button>
          ))}
        </div>
      )}

      {section === 'manual' && (
        <div>
          {sectionTitle('1. COLORES')}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0 14px' }}>
            {colorField('Color principal', 'colorPrimary')}
            {colorField('Color principal, más intenso', 'colorEmphasis')}
            {colorField('Números y códigos', 'colorAccentTech')}
            {colorField('Fondo de la pantalla', 'colorBackground')}
            {colorField('Menú y cabecera', 'colorBgRail')}
            {colorField('Tarjetas', 'colorBgCard')}
            {colorField('Encabezados de las tablas', 'colorBgElevated')}
            {colorField('Recuadros dentro de las tarjetas', 'colorBgSurface')}
            {colorField('Bordes', 'colorBorder')}
            {colorField('Texto principal', 'colorText')}
            {colorField('Texto secundario', 'colorTextSecondary')}
            {colorField('Texto tenue', 'colorTextMuted')}
            {colorField('Alerta leve', 'colorAlertLeve')}
            {colorField('Alerta crítica', 'colorAlertCritica')}
          </div>

          {sectionTitle('2. LETRA')}
          <Field label="Tipo de letra">
            <select value={prefs.fontFamily} onChange={(e) => patch({ fontFamily: e.target.value })}>
              {FONT_OPTIONS.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Grosor de la letra">
            <div style={{ display: 'flex', gap: 14, fontSize: 13, color: 'var(--text-secondary)' }}>
              {(
                [
                  [400, 'Normal'],
                  [600, 'Seminegrita'],
                  [700, 'Negrita'],
                ] as const
              ).map(([w, l]) => (
                <label key={w} style={{ display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}>
                  <input
                    type="radio"
                    name="fw"
                    checked={prefs.fontWeight === w}
                    onChange={() => patch({ fontWeight: w })}
                  />
                  {l}
                </label>
              ))}
            </div>
          </Field>

          {sectionTitle('3. ANIMACIONES')}
          <Field label={`Velocidad: ${velocidadEnPalabras(prefs.transitionMs)}`}>
            <input
              type="range"
              min={0}
              max={400}
              step={10}
              value={prefs.transitionMs}
              onChange={(e) => patch({ transitionMs: Number(e.target.value) })}
            />
          </Field>
          {/* Aquí había «Parpadeo en alertas», «Efectos hover» y una sección de
              Notificaciones (duración, posición y sonido). Ninguno movía nada:
              SICOT no tiene avisos emergentes ni sonidos, ninguna alerta
              parpadea desde el rediseño del 27-08, y «Efectos hover» solo
              quitaba la animación del cambio de color, no el cambio. */}

          {/* Las preferencias se guardan solas en cuanto cambian (ver prefs.tsx),
              así que no hay un botón "Guardar": tenerlo sugeriría que sin pulsarlo
              se pierden. Antes existía y mostraba "✓ Cambios guardados" sin
              guardar absolutamente nada. */}
          <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: '22px 0 10px' }}>
            Los cambios se guardan automáticamente en este equipo.
          </p>
          {confirmarVuelta ? (
            <div role="group" aria-label="Volver a los valores de fábrica">
              <p style={{ fontSize: 13, lineHeight: 1.5, margin: '0 0 10px' }}>
                Se quitarán los colores y la letra que eligió. El avatar y el nombre de su Copiloto se conservan.
              </p>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn-green"
                  style={{ padding: '10px 14px', fontSize: 13 }}
                  onClick={() => {
                    reset()
                    setConfirmarVuelta(false)
                  }}
                >
                  Sí, volver a los de fábrica
                </button>
                <button
                  type="button"
                  className="btn-ghost"
                  style={{ padding: '10px 14px', fontSize: 13 }}
                  onClick={() => setConfirmarVuelta(false)}
                >
                  Cancelar
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              className="btn-ghost"
              style={{ padding: '10px 14px', fontSize: 13 }}
              onClick={() => setConfirmarVuelta(true)}
            >
              Volver a los valores de fábrica
            </button>
          )}
        </div>
      )}

      {section === 'instalar' && (
        <Suspense fallback={null}>
          <InstalarSicot />
        </Suspense>
      )}

      {section === 'servidor' && conServidor && (
        <SeccionServidor sectionTitle={sectionTitle} haySesion={haySesion} onCambioDeServidor={onCambioDeServidor} />
      )}

      {section === 'copiloto' && (
        <div>
          {sectionTitle('AVATAR')}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 8 }}>
            {AVATARS.map((a) => (
              <button
                key={a.id}
                aria-pressed={prefs.avatarId === a.id}
                onClick={() => patch({ avatarId: a.id })}
                style={{
                  background: prefs.avatarId === a.id ? 'var(--accent-soft)' : 'transparent',
                  border: `1px solid ${prefs.avatarId === a.id ? 'var(--accent)' : 'var(--border)'}`,
                  borderRadius: 10,
                  padding: '14px 10px',
                  cursor: 'pointer',
                  textAlign: 'center',
                  color: 'var(--text-primary)',
                  fontFamily: 'var(--font-ui)',
                }}
              >
                <div
                  style={{
                    width: 44,
                    height: 44,
                    margin: '0 auto',
                    borderRadius: '50%',
                    color: 'var(--accent)',
                    background: 'var(--bg-card)',
                    border: '1.5px solid var(--accent-line)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <AvatarIcon id={a.id} size={22} />
                </div>
                <div style={{ fontSize: 12, fontWeight: 600, marginTop: 8 }}>{a.label}</div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2, lineHeight: 1.35 }}>{a.desc}</div>
              </button>
            ))}
          </div>

          {sectionTitle('NOMBRE')}
          <Field label="Nombre del asistente">
            <input
              type="text"
              value={prefs.avatarName}
              onChange={(e) => patch({ avatarName: e.target.value })}
              style={{ width: '100%', padding: '9px 10px' }}
            />
          </Field>
          {/* No hay «Tono de comunicación»: el que hubo se guardaba y nunca
              llegaba al modelo. Para que llegara habría que alargar el prompt
              de cada pregunta, un coste que un modelo pequeño en CPU nota. */}

          {sectionTitle('DÓNDE APARECE')}
          <div style={{ display: 'grid', gap: 8 }}>
            {(
              [
                ['ghost', 'Solo en el panel', 'Aparece en el panel del Copiloto y durante el recorrido guiado.'],
                [
                  'follower',
                  'Siempre visible',
                  'En el panel del supervisor, un avatar flotante en la esquina inferior derecha; al pulsarlo abre el Copiloto del contrato.',
                ],
              ] as const
            ).map(([m, label, desc]) => (
              <button
                key={m}
                aria-pressed={prefs.avatarMode === m}
                onClick={() => patch({ avatarMode: m })}
                style={{
                  textAlign: 'left',
                  background: prefs.avatarMode === m ? 'var(--accent-soft)' : 'transparent',
                  border: `1px solid ${prefs.avatarMode === m ? 'var(--accent)' : 'var(--border)'}`,
                  borderRadius: 10,
                  padding: '10px 12px',
                  cursor: 'pointer',
                  color: 'var(--text-primary)',
                  fontFamily: 'var(--font-ui)',
                }}
              >
                <strong style={{ fontSize: 13 }}>{label}</strong>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 3 }}>{desc}</div>
              </button>
            ))}
          </div>
        </div>
      )}
    </Modal>
  )
}

/**
 * Dirección del servidor del Centro.
 *
 * <h2>Por qué esta pantalla existe</h2>
 * La aplicación web se compila con la dirección de su propio despliegue dentro,
 * y para la web eso basta. Pero la <b>aplicación de escritorio del supervisor</b>
 * se distribuye compilada, como instalador: si la dirección viajara incrustada,
 * el ejecutable que descarga un supervisor apuntaría para siempre a un servidor
 * concreto, y mover el servidor obligaría a recompilar y volver a publicar el
 * instalador para todo el mundo.
 *
 * <p>Guardándola aquí, el instalador es <b>un único artefacto válido para
 * cualquier despliegue</b> y cada máquina apunta al servidor que le corresponde.
 * Vacío significa «la dirección con la que se compiló»: en el despliegue web con
 * proxy es el mismo origen, pero en el APK y el instalador no (ver
 * queUsaLaDireccionVacia).
 */
function SeccionServidor({
  sectionTitle,
  haySesion,
  onCambioDeServidor,
}: {
  sectionTitle: (t: string) => React.ReactNode
  haySesion: boolean
  onCambioDeServidor?: () => void
}) {
  const [valor, setValor] = useState(() => {
    try {
      return localStorage.getItem(CLAVE_SERVIDOR) ?? ''
    } catch {
      return ''
    }
  })
  const [guardado, setGuardado] = useState(false)
  const [sesionCerrada, setSesionCerrada] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const avisoSinCifrar = avisoTraficoSinCifrar(valor)

  const guardar = () => {
    const limpio = valor.trim()
    // Se valida antes de guardar: una dirección mal escrita deja la aplicación
    // sin poder hablar con nada, y el síntoma —todo falla— no señala la causa.
    if (limpio !== '' && !/^https?:\/\/[^\s/]+/i.test(limpio)) {
      setError('Escriba una dirección completa, empezando por http:// o https://')
      setGuardado(false)
      return
    }
    // La dirección efectiva de antes, para saber si de verdad cambió (escribir
    // la misma, o vaciar el campo cuando ya se usaba la compilada, no cambia
    // nada y no tiene por qué cerrar la sesión).
    const antes = apiBase()
    try {
      if (limpio === '') localStorage.removeItem(CLAVE_SERVIDOR)
      else localStorage.setItem(CLAVE_SERVIDOR, limpio)
      setError(null)
      setGuardado(true)
      // Con la sesión abierta, la siguiente petición llevaría el token de un
      // servidor —y la cola de cambios sin enviar— al otro. Se cierra solo en
      // este equipo y sin llamar a nadie: avisar del cierre también saldría
      // hacia la dirección nueva.
      const cambio = apiBase() !== antes
      if (cambio && haySesion && onCambioDeServidor) {
        onCambioDeServidor()
        setSesionCerrada(true)
      } else {
        setSesionCerrada(false)
      }
    } catch {
      setError('No se pudo guardar en este equipo. Revise los permisos del navegador.')
    }
  }

  return (
    <div>
      {sectionTitle('SERVIDOR DEL CENTRO')}
      <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.6, marginTop: 0 }}>
        Dirección del servidor de SICOT al que se conecta esta instalación. Cámbiela solo si el área de sistemas se lo
        indica.
      </p>

      <Field label="Dirección del servidor">
        <input
          id="sicot-servidor"
          type="url"
          inputMode="url"
          spellCheck={false}
          // https:// y sin puerto, como se despliega el servidor del Centro
          // (ADR-009). El ejemplo anterior, http://IP:8080, era justo lo que
          // el APK bloquea y además se saltaba el proxy con TLS.
          placeholder="https://servidor-del-centro"
          // Todo el ancho y con relleno. Sin esto quedaba con el ancho por
          // omisión del navegador (179 px en la aplicación de escritorio,
          // medido el 05-11-2026) y cortaba la dirección: con
          // `http://192.168.137.185:8443` no se veía el puerto, que es justo lo
          // que hay que comprobar antes de guardar. Monoespaciada, como la
          // dirección de «Conectando ahora a…» de debajo.
          style={{
            width: '100%',
            boxSizing: 'border-box',
            padding: '10px 12px',
            fontFamily: 'var(--font-mono)',
            fontSize: 14,
          }}
          value={valor}
          onChange={(e) => {
            setValor(e.target.value)
            setGuardado(false)
            setError(null)
          }}
        />
      </Field>

      {/* Aviso del tráfico sin cifrar.
          Aparece mientras se escribe y no al guardar, porque el objetivo es que
          nadie llegue a guardar una dirección con la que la aplicación se va a
          quedar muda. Es el pendiente que ADR-012 dejó escrito en voz alta: en
          una compilación de publicación de Android las peticiones a http:// no
          salen y no hay ningún error en pantalla que lo explique.
          Desde el 15-12-2026 (hallazgo M11) avisa también en el escritorio,
          donde http:// sí sale pero sin cifrar, si el servidor no es este
          equipo ni una red privada. Avisa y no bloquea: guardar sigue
          permitido (ver avisoTraficoSinCifrar en services/entorno.ts). */}
      {avisoSinCifrar && (
        <div
          role="status"
          style={{
            marginTop: 12,
            padding: '10px 14px',
            borderRadius: 10,
            border: '1px solid var(--alert-leve)',
            background: 'var(--bg-elevated)',
            color: 'var(--text-secondary)',
            fontSize: 12.5,
            lineHeight: 1.6,
          }}
        >
          {avisoSinCifrar}
        </div>
      )}

      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginTop: 12 }}>
        <button className="btn-green" onClick={guardar} style={{ padding: '7px 16px', fontSize: 13 }}>
          Guardar dirección
        </button>
        {guardado && (
          <span style={{ fontSize: 12.5, color: 'var(--accent)' }}>
            {sesionCerrada
              ? 'Guardada. Se cerró la sesión en este equipo porque cambió el servidor: vuelva a entrar en el nuevo.'
              : 'Guardada. Se usará en la próxima consulta al servidor.'}
          </span>
        )}
        {error && <span style={{ fontSize: 12.5, color: 'var(--alert-critica)' }}>{error}</span>}
      </div>

      <div
        className="surface"
        style={{ marginTop: 18, padding: '11px 14px', fontSize: 12.5, color: 'var(--text-muted)', lineHeight: 1.6 }}
      >
        Conectando ahora a{' '}
        <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--accent-tech)' }}>
          {apiBase() === '' ? 'el mismo origen de la aplicación' : apiBase()}
        </span>
        . {queUsaLaDireccionVacia(ORIGEN_COMPILADO)}
      </div>
    </div>
  )
}
