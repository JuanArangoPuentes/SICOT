// Panel de Gestión y Contratación — carga de fichas de contrato, tabla de
// contratos y flujo de asignación al supervisor.
// Extraído 1:1 desde el App.tsx original de Figma Make — sin cambios visuales.

import { useEffect, useRef, useState } from 'react'
import AppShell, { type NavGroup } from '@/components/AppShell'
import { Chip, Modal, type ChipType } from '@/components/ui'
import { IconClipboardList, IconContract, IconPlay, IconUpload } from '@/components/icons'
import type {
  AuthResponse,
  ContratoResponse,
  EstadoContrato,
  InvitacionDeSupervisorResponse,
} from '@/services/api/types'
import {
  getContratos,
  actualizarContrato,
  asignarSupervisor,
  cambiarEstadoContrato,
  invitarSupervisor,
} from '@/services/contratoService'
import { BotonCopiar } from '@/components/supervisor/enlacesExternos'
import { getUsuarios } from '@/services/usuarioService'
import { useAlVolverALaVentana } from '@/hooks/useAlVolverALaVentana'
import { motivoDelServidor } from '@/services/api/errores'
import { formatCOP, formatFecha } from '@/services/format'
import Aviso from '@/components/gestion/Aviso'
import CamposDelContrato from '@/components/gestion/CamposDelContrato'
import CargaDeDocumentos, { estaCerrado, type SupervisorOption } from '@/components/gestion/CargaDeDocumentos'
import {
  cuerpoDeLaCorreccion,
  formularioDe,
  revisarFormulario,
  type Campo,
  type FormularioDeContrato,
} from '@/components/gestion/formularioDelContrato'
import { mismaPersona } from '@/components/gestion/lecturaDeLaFicha'

// Columnas del registro de contratos. Antes eran cinco anchos fijos que
// sumaban 820 px más el objeto con lo que sobrara: en un portátil de 1280 px
// el contenedor mide 976 px y al objeto le quedaban 63 px, una palabra por
// línea (medido el 24-09-2026). Con mínimos y proporciones, el objeto se lleva
// la mayor parte del ancho y ninguna columna baja de lo que necesita.
//
// La séptima columna (ACCIONES) se añadió con la corrección y la activación del
// contrato: hasta entonces la tabla solo se podía mirar. Al entrar se llevó el
// poco ancho libre que quedaba y el objeto bajó a 195 px, así que la prueba de
// extremo a extremo que vigila esos 200 px falló: los mínimos sumaban 900 px más
// 60 px de separaciones sobre los 976 px que mide el contenedor a 1280 px. Se
// recortó lo que cada columna podía ceder sin apretar su contenido y el mínimo
// del objeto subió a 210 px, para que el margen no dependa del ancho sobrante.
const COLUMNAS_REGISTRO =
  'minmax(130px, 1.2fr) minmax(210px, 2.6fr) minmax(110px, 1.2fr) minmax(85px, 0.8fr) minmax(95px, 0.9fr) minmax(115px, 1.1fr) minmax(120px, 1fr)'

const ESTADO_ROW: Record<EstadoContrato, { label: string; type: ChipType }> = {
  ACTIVO: { label: 'Activo', type: 'vigente' },
  BORRADOR: { label: 'Borrador', type: 'pending' },
  SUSPENDIDO: { label: 'Suspendido', type: 'unassigned' },
  FINALIZADO: { label: 'Finalizado', type: 'finished' },
  CANCELADO: { label: 'Cancelado', type: 'inactive' },
}

const mapContratoRow = (c: ContratoResponse) => ({
  // El contrato tal como lo devolvió la API: lo necesitan las acciones de la
  // fila, que mandan de vuelta al backend campos que la tabla no pinta.
  contrato: c,
  id: c.numeroContrato,
  object: c.objeto,
  supervisor: c.supervisorNombre ?? '— Sin asignar —',
  statusLabel: ESTADO_ROW[c.estado].label,
  statusType: ESTADO_ROW[c.estado].type,
  value: formatCOP(c.valor),
  vigencia: `${formatFecha(c.fechaInicio)} – ${formatFecha(c.fechaFin)}`,
})

export default function GestionPanel({
  usuario,
  onLogout,
  onOpenSettings,
  onStartTour,
}: {
  usuario: AuthResponse
  onLogout: () => void
  onOpenSettings: () => void
  onStartTour: () => void
}) {
  // La ventana de carga: null cerrada, 'nueva' para registrar un contrato, o el
  // contrato al que se le va a agregar un documento.
  const [carga, setCarga] = useState<ContratoResponse | 'nueva' | null>(null)
  const [lastProcessedContract, setLastProcessedContract] = useState<{ id: string; supervisor: string } | null>(null)

  const [contratos, setContratos] = useState<ReturnType<typeof mapContratoRow>[]>([])
  // Sin esto, una consulta fallida o en curso se veía como «Aún no tiene
  // contratos registrados»: un dato falso presentado como real.
  const [cargandoContratos, setCargandoContratos] = useState(true)
  const [errorContratos, setErrorContratos] = useState('')
  // Asignar o cambiar el supervisor de un contrato ya creado.
  const [contratoParaAsignar, setContratoParaAsignar] = useState<ContratoResponse | null>(null)
  const [supervisorElegido, setSupervisorElegido] = useState('')
  const [busyAsignar, setBusyAsignar] = useState(false)
  const [errorAsignar, setErrorAsignar] = useState('')
  const [supervisores, setSupervisores] = useState<SupervisorOption[]>([])
  // Si la lista no se pudo consultar, una lista vacía no dice que el designado
  // no tenga cuenta: no se afirma ni se abre la invitación sola.
  const [supervisoresConsultados, setSupervisoresConsultados] = useState(false)
  // Las dos formas de poner supervisor. Hasta el 26-10-2026 solo existía la
  // primera: uno que no estuviera ya en SICOT no se podía asignar desde aquí,
  // había que pedirle al Administrador que le creara la cuenta y le mandara la
  // clave, y mientras tanto el contrato se quedaba sin supervisor.
  const [formaDeAsignar, setFormaDeAsignar] = useState<'DE_LA_LISTA' | 'POR_CORREO'>('DE_LA_LISTA')
  const [invitado, setInvitado] = useState({ nombre: '', email: '', telefono: '' })
  const [invitacion, setInvitacion] = useState<InvitacionDeSupervisorResponse | null>(null)

  // Corrección de los datos generales y activación del contrato
  const [contratoEnEdicion, setContratoEnEdicion] = useState<ContratoResponse | null>(null)
  const [edicion, setEdicion] = useState<FormularioDeContrato | null>(null)
  const [busyEditar, setBusyEditar] = useState(false)
  const [errorEditar, setErrorEditar] = useState('')
  const [erroresDeCampo, setErroresDeCampo] = useState<Partial<Record<Campo, string>>>({})
  const camposDeLaCorreccion = useRef<HTMLDivElement>(null)
  const [contratoParaActivar, setContratoParaActivar] = useState<ContratoResponse | null>(null)
  const [busyActivar, setBusyActivar] = useState(false)
  const [errorActivar, setErrorActivar] = useState('')

  // Tabla de contratos reales (GET /api/contratos)
  useEffect(() => {
    let cancelado = false
    getContratos()
      .then((lista) => {
        if (!cancelado) setContratos(lista.map(mapContratoRow))
      })
      .catch((err) => {
        console.error('No se pudieron cargar los contratos:', err)
        if (!cancelado)
          setErrorContratos('No se pudieron consultar los contratos. Revise la conexión y vuelva a intentarlo.')
      })
      .finally(() => {
        if (!cancelado) setCargandoContratos(false)
      })
    return () => {
      cancelado = true
    }
  }, [])

  // Supervisores para asignación. No se preselecciona el primero de la lista:
  // ese supervisor recibía el aviso de una designación que nadie hizo
  // (auditoría del 17-10-2026).
  const recargarSupervisores = async () => {
    const lista = await getUsuarios()
    setSupervisores(
      lista.filter((u) => u.rol === 'SUPERVISOR' && u.activo).map((u) => ({ id: u.id, nombre: u.nombre })),
    )
    setSupervisoresConsultados(true)
  }

  useEffect(() => {
    recargarSupervisores().catch((err) => console.error('No se pudieron cargar los supervisores:', err))
  }, [])

  const recargarContratos = async () => {
    const lista = await getContratos()
    setContratos(lista.map(mapContratoRow))
    setErrorContratos('')
  }

  // Después de un cambio que el servidor ya aceptó (crear, corregir, activar,
  // asignar, invitar), la tabla se recarga, pero un fallo de esa recarga no
  // deshace lo hecho y no puede contarse como fallo del cambio. Hasta el
  // 21-12-2026 caía en el mismo `catch`: un contrato creado se anunciaba como
  // «No se pudo crear el contrato» (y al reintentar se duplicaba o chocaba con
  // el número), y en una invitación cuyo correo no salió se perdía la clave,
  // que solo viaja en esa respuesta, dejando una cuenta con la que nadie puede
  // entrar. La tabla se pone al día en la siguiente recarga.
  const recargarTrasUnCambio = () =>
    recargarContratos().catch((err) => console.debug('No se pudo refrescar la tabla de contratos:', err))

  // Al volver a la ventana, la tabla se pone al día: un contrato que el otro
  // equipo creó, activó o reasignó aparece sin recargar la página. Un fallo de
  // fondo no toca lo que ya se ve ni enciende el aviso de error: la tabla buena
  // sigue ahí, y decir «no se pudieron consultar» sobre datos que sí están
  // sería peor que no decir nada.
  useAlVolverALaVentana(() => {
    recargarContratos().catch((err) => console.debug('No se pudo refrescar la tabla de contratos:', err))
  })

  const reintentarContratos = () => {
    setCargandoContratos(true)
    setErrorContratos('')
    recargarContratos()
      .catch(() =>
        setErrorContratos('No se pudieron consultar los contratos. Revise la conexión y vuelva a intentarlo.'),
      )
      .finally(() => setCargandoContratos(false))
  }

  const abrirEdicion = (c: ContratoResponse) => {
    setContratoEnEdicion(c)
    setEdicion(formularioDe(c))
    setErrorEditar('')
    setErroresDeCampo({})
  }

  const cerrarEdicion = () => {
    setContratoEnEdicion(null)
    setEdicion(null)
    setErrorEditar('')
  }

  const guardarEdicion = async () => {
    if (!contratoEnEdicion || !edicion || busyEditar) return
    const errores = revisarFormulario(edicion, camposDeLaCorreccion.current)
    setErroresDeCampo(errores)
    if (Object.keys(errores).length > 0) return
    setBusyEditar(true)
    setErrorEditar('')
    try {
      await actualizarContrato(contratoEnEdicion.id, cuerpoDeLaCorreccion(edicion, contratoEnEdicion))
      await recargarTrasUnCambio()
      cerrarEdicion()
    } catch (e) {
      setErrorEditar(motivoDelServidor(e, 'No se pudo guardar el contrato.'))
    } finally {
      setBusyEditar(false)
    }
  }

  /**
   * @param nombreDeLaDesignacion el supervisor que nombra la designación. Si
   *   tiene cuenta en SICOT queda elegido en la lista; si no, el diálogo abre en
   *   «invitar por correo» con su nombre escrito, y Gestión solo añade el correo
   *   y el teléfono.
   */
  const abrirAsignacion = (c: ContratoResponse, nombreDeLaDesignacion?: string) => {
    const conCuenta = nombreDeLaDesignacion && supervisores.find((s) => mismaPersona(s.nombre, nombreDeLaDesignacion))
    setContratoParaAsignar(c)
    setSupervisorElegido(String((conCuenta ? conCuenta.id : c.supervisorId) ?? ''))
    setErrorAsignar('')
    // Con la lista vacía —un SICOT recién instalado— elegir de ella no lleva a
    // ninguna parte: se abre directo en el correo.
    setFormaDeAsignar(supervisores.length > 0 && (conCuenta || !nombreDeLaDesignacion) ? 'DE_LA_LISTA' : 'POR_CORREO')
    setInvitado({ nombre: nombreDeLaDesignacion ?? '', email: '', telefono: '' })
    setInvitacion(null)
  }

  // El aviso «Contrato creado» guarda una copia del supervisor del contrato
  // recién cargado. Sin esto, tras la invitación que se abre sola seguía
  // diciendo «Sin asignar» con el supervisor ya puesto en la tabla.
  const alAsignarSupervisor = (c: ContratoResponse) =>
    setLastProcessedContract((p) =>
      p && p.id === c.numeroContrato && c.supervisorNombre ? { ...p, supervisor: c.supervisorNombre } : p,
    )

  const cerrarAsignacion = () => {
    setContratoParaAsignar(null)
    setInvitacion(null)
  }

  const asignarDeLaLista = async () => {
    if (!contratoParaAsignar || busyAsignar) return
    if (!supervisorElegido) {
      setErrorAsignar('Elija el supervisor.')
      return
    }
    setBusyAsignar(true)
    setErrorAsignar('')
    try {
      alAsignarSupervisor(await asignarSupervisor(contratoParaAsignar.id, Number(supervisorElegido)))
      await recargarTrasUnCambio()
      setContratoParaAsignar(null)
    } catch (e) {
      setErrorAsignar(motivoDelServidor(e, 'No se pudo asignar el supervisor.'))
    } finally {
      setBusyAsignar(false)
    }
  }

  /**
   * Le crea la cuenta al supervisor si no la tiene, le manda sus datos de
   * acceso y le asigna el contrato, de una vez.
   *
   * No cierra el diálogo al terminar: lo que responde el servidor es
   * justamente lo que Gestión tiene que leer. Si el correo no pudo salir, la
   * clave viaja SOLO en esa respuesta, y cerrar aquí la perdería y dejaría una
   * cuenta creada con la que nadie puede entrar.
   */
  const invitarYAsignar = async () => {
    if (!contratoParaAsignar || busyAsignar) return
    const datos = {
      nombre: invitado.nombre.trim(),
      email: invitado.email.trim(),
      telefono: invitado.telefono.trim(),
    }
    if (!datos.nombre || !datos.email || !datos.telefono) {
      setErrorAsignar('Escriba el nombre, el correo y el teléfono del supervisor.')
      return
    }
    setBusyAsignar(true)
    setErrorAsignar('')
    try {
      const hecho = await invitarSupervisor(contratoParaAsignar.id, datos)
      alAsignarSupervisor(hecho.contrato)
      await recargarTrasUnCambio()
      // La cuenta nueva tiene que aparecer en la lista para la próxima
      // asignación; si falla, no es motivo para dar por mala la invitación.
      await recargarSupervisores().catch(() => {})
      setInvitacion(hecho)
    } catch (e) {
      setErrorAsignar(motivoDelServidor(e, 'No se pudo invitar al supervisor.'))
    } finally {
      setBusyAsignar(false)
    }
  }

  const guardarAsignacion = () => (formaDeAsignar === 'POR_CORREO' ? invitarYAsignar() : asignarDeLaLista())

  const activarContrato = async () => {
    if (!contratoParaActivar || busyActivar) return
    setBusyActivar(true)
    setErrorActivar('')
    try {
      await cambiarEstadoContrato(contratoParaActivar.id, 'ACTIVO')
      await recargarTrasUnCambio()
      setContratoParaActivar(null)
    } catch (e) {
      setErrorActivar(motivoDelServidor(e, 'No se pudo activar el contrato.'))
    } finally {
      setBusyActivar(false)
    }
  }

  const navGroups: NavGroup[] = [
    {
      label: 'Gestión y contratación',
      items: [
        { id: 'contratos', label: 'Contratos', icon: <IconContract size={17} />, count: contratos.length },
        {
          id: 'cargar',
          label: 'Cargar nueva ficha',
          icon: <IconUpload size={17} />,
          title: 'Registrar un contrato con su Acta de Inicio o su Designación',
        },
      ],
    },
  ]

  return (
    <AppShell
      roleBadge="Panel Gestión"
      groups={navGroups}
      activeId="contratos"
      onNavigate={(id) => {
        if (id === 'cargar') setCarga('nueva')
      }}
      usuario={usuario}
      avatarColor="#7c3aed"
      avatarTextColor="#ffffff"
      onLogout={onLogout}
      onOpenSettings={onOpenSettings}
      title="Contratos"
      subtitle="Carga de fichas, registro y asignación al supervisor"
      actions={
        <>
          <button
            className="btn-ghost"
            onClick={onStartTour}
            style={{ padding: '7px 13px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <IconPlay size={10} /> Tutorial
          </button>
          <button
            data-tour="cargar"
            className="btn-green"
            onClick={() => setCarga('nueva')}
            style={{ padding: '8px 15px', fontSize: 12.5 }}
          >
            + Cargar nueva ficha
          </button>
        </>
      }
    >
      <div style={{ flex: 1, overflowY: 'auto', padding: '20px 24px', minWidth: 0 }}>
        {/* Solo se muestra tras crear un contrato en esta visita. */}
        {lastProcessedContract && (
          <div
            data-tour="ficha"
            className="card"
            style={{
              padding: '14px 16px',
              marginBottom: 20,
              borderLeft: '4px solid var(--accent)',
              display: 'flex',
              alignItems: 'center',
              gap: 16,
            }}
          >
            <div
              style={{
                width: 40,
                height: 40,
                borderRadius: '50%',
                background: 'var(--chip-green-bg)',
                border: '1.5px solid var(--chip-green)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 18,
                flexShrink: 0,
              }}
            >
              ✓
            </div>
            <div style={{ flex: 1 }}>
              <div
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  color: 'var(--accent)',
                  letterSpacing: '0.06em',
                  marginBottom: 2,
                }}
              >
                CONTRATO CREADO
              </div>
              {/* No se dice "el Copiloto asignó automáticamente": la asignación la
                  hace una persona en el formulario. La IA solo propuso datos a
                  partir del documento cargado, y siempre pasan por confirmación. */}
              <div style={{ fontSize: 13, color: 'var(--text-primary)' }}>
                <strong>{lastProcessedContract.id}</strong> · Supervisor: {lastProcessedContract.supervisor}.
              </div>
            </div>
            {lastProcessedContract.supervisor !== '— Sin asignar —' ? (
              <Chip text="Asignado" type="done" />
            ) : (
              <Chip text="Sin supervisor" type="pending" />
            )}
          </div>
        )}

        {/* Contracts table */}
        {/* `tabla-adaptable`: pasa a tarjetas cuando la tabla no cabe en su
            contenedor, no solo en un teléfono (ver index.css). */}
        <div data-tour="tabla" className="card tabla-adaptable" style={{ overflow: 'hidden' }}>
          <div
            style={{
              padding: '12px 16px',
              borderBottom: '1px solid var(--border)',
              fontSize: 12,
              fontWeight: 600,
              color: 'var(--text-muted)',
              letterSpacing: '0.06em',
              background: 'var(--bg-surface)',
            }}
          >
            REGISTRO DE CONTRATOS
          </div>
          {/* Header row */}
          <div
            className="tabla-cabecera"
            style={{
              display: 'grid',
              gridTemplateColumns: COLUMNAS_REGISTRO,
              padding: '8px 16px',
              borderBottom: '1px solid var(--border)',
              fontSize: 11,
              fontWeight: 600,
              color: 'var(--text-muted)',
              letterSpacing: '0.04em',
              gap: 12,
              background: 'var(--bg-surface)',
            }}
          >
            <span>CONTRATO</span>
            <span>OBJETO</span>
            <span>SUPERVISOR</span>
            <span>ESTADO</span>
            <span>VALOR</span>
            <span>VIGENCIA</span>
            <span>ACCIONES</span>
          </div>
          {/* Empty state */}
          {contratos.length === 0 && cargandoContratos && (
            <div style={{ padding: '40px 16px', textAlign: 'center', fontSize: 12.5, color: 'var(--text-muted)' }}>
              Consultando los contratos…
            </div>
          )}
          {contratos.length === 0 && !cargandoContratos && errorContratos && (
            <div role="alert" style={{ padding: '32px 16px', textAlign: 'center' }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 8 }}>
                {errorContratos}
              </div>
              <button className="btn-ghost" onClick={reintentarContratos} style={{ padding: '6px 14px', fontSize: 12 }}>
                Reintentar
              </button>
            </div>
          )}
          {contratos.length === 0 && !cargandoContratos && !errorContratos && (
            <div style={{ padding: '40px 16px', textAlign: 'center' }}>
              <IconClipboardList size={26} style={{ opacity: 0.5, margin: '0 auto 8px' }} />
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 4 }}>
                Aún no tiene contratos registrados
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Oprima «Cargar nueva ficha» y elija el Acta de Inicio o la Designación. SICOT lee sus datos y usted los
                revisa antes de crear el contrato.
              </div>
            </div>
          )}
          {/* Data rows */}
          {contratos.map((c) => (
            <div
              key={c.contrato.id}
              className="tabla-fila"
              style={{
                display: 'grid',
                gridTemplateColumns: COLUMNAS_REGISTRO,
                padding: '12px 16px',
                borderBottom: '1px solid var(--border)',
                fontSize: 13,
                gap: 12,
                alignItems: 'center',
                transition: 'background 0.1s',
                cursor: 'default',
              }}
            >
              <span
                data-col="Contrato"
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: 11,
                  color: 'var(--accent-tech)',
                  overflowWrap: 'anywhere',
                }}
              >
                {c.id}
              </span>
              <span data-col="Objeto" style={{ color: 'var(--text-primary)', fontSize: 12 }}>
                {c.object}
              </span>
              <span
                data-col="Supervisor"
                style={{
                  color: c.supervisor === '— Sin asignar —' ? 'var(--text-muted)' : 'var(--text-secondary)',
                  fontSize: 12,
                  fontStyle: c.supervisor === '— Sin asignar —' ? 'italic' : 'normal',
                }}
              >
                {c.supervisor}
              </span>
              <span data-col="Estado">
                <Chip text={c.statusLabel} type={c.statusType} />
              </span>
              <span
                data-col="Valor"
                style={{ color: 'var(--text-primary)', fontFamily: 'var(--font-mono)', fontSize: 12 }}
              >
                {c.value}
              </span>
              <span data-col="Vigencia" style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                {c.vigencia}
              </span>
              <span data-col="Acciones" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button
                  className="btn-ghost"
                  onClick={() => abrirEdicion(c.contrato)}
                  style={{ padding: '5px 10px', fontSize: 11.5 }}
                  title={`Corregir los datos generales de ${c.id}`}
                >
                  Editar
                </button>
                {/* Lo habitual es registrar el contrato con la designación y que
                    el acta firmada llegue después: sin esto no tenía por dónde
                    entrar. Un contrato cerrado no admite documentos nuevos, así
                    que ahí no se ofrece. */}
                {!estaCerrado(c.contrato) && (
                  <button
                    className="btn-ghost"
                    onClick={() => setCarga(c.contrato)}
                    style={{ padding: '5px 10px', fontSize: 11.5 }}
                    aria-label={`Cargar acta u otro documento en ${c.id}`}
                    title={`Agregar un documento a ${c.id} y completar sus datos`}
                  >
                    Cargar acta u otro documento
                  </button>
                )}
                {/* El botón ya no depende de que haya supervisores en SICOT.
                    Esa condición escondía la asignación justo cuando más falta
                    hacía —un SICOT recién instalado, sin ningún supervisor
                    todavía— y dejaba los contratos sin a quién asignárselos:
                    ahora desde aquí se invita a uno por su correo. */}
                <button
                  className="btn-ghost"
                  onClick={() => abrirAsignacion(c.contrato)}
                  style={{ padding: '5px 10px', fontSize: 11.5 }}
                  title={`Asignar o cambiar el supervisor de ${c.id}`}
                >
                  {c.contrato.supervisorId ? 'Cambiar supervisor' : 'Asignar supervisor'}
                </button>
                {/* Solo desde BORRADOR: es la única transición de contrato que el
                    backend tiene confirmada (TransicionesDeEstado.validarContrato
                    cierra «volver a BORRADOR» y deja el resto sin definir). Lo que
                    hace un contrato activo ya pasado el BORRADOR —suspenderlo,
                    finalizarlo— no se ofrece aquí porque no se sabe con qué
                    trámite del Centro se corresponde. */}
                {c.contrato.estado === 'BORRADOR' && (
                  <button
                    className="btn-green"
                    onClick={() => {
                      setContratoParaActivar(c.contrato)
                      setErrorActivar('')
                    }}
                    style={{ padding: '5px 10px', fontSize: 11.5 }}
                    title={`Activar el contrato ${c.id}`}
                  >
                    Activar
                  </button>
                )}
              </span>
            </div>
          ))}
        </div>
      </div>

      {carga && (
        <CargaDeDocumentos
          contrato={carga === 'nueva' ? null : carga}
          contratos={contratos.map((c) => c.contrato)}
          supervisores={supervisores}
          supervisoresConsultados={supervisoresConsultados}
          onCerrar={() => setCarga(null)}
          onCreado={async (creado, sup) => {
            setLastProcessedContract({ id: creado.numeroContrato, supervisor: sup ?? '— Sin asignar —' })
            await recargarTrasUnCambio()
          }}
          onCompletado={recargarTrasUnCambio}
          onAsignar={(c, nombre) => {
            setCarga(null)
            abrirAsignacion(c, nombre)
          }}
        />
      )}

      {/* Corrección de los datos generales (PUT /api/contratos/{id}) */}
      {contratoEnEdicion && edicion && (
        // Sin cerrar al tocar fuera: son veinte campos, y un toque en el telón
        // —fácil de dar sin querer en un portátil táctil o en un teléfono—
        // descartaba la corrección entera sin aviso (revisión del 24-12-2026).
        <Modal
          title={`Corregir ${contratoEnEdicion.numeroContrato}`}
          onClose={cerrarEdicion}
          width={600}
          cerrarAlTocarFuera={false}
        >
          {/* Se dice que lo vacío queda vacío porque estos campos alimentan los
              documentos del supervisor: un campo en blanco sale como pendiente
              en el documento, no lo rellena nadie. */}
          <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: '0 0 14px', lineHeight: 1.5 }}>
            Se guarda exactamente lo que escriba aquí. Lo que deje vacío queda vacío en el contrato y aparecerá como
            pendiente en los documentos que se generen con él. El supervisor asignado no se cambia desde esta ventana.
          </p>
          <CamposDelContrato
            ref={camposDeLaCorreccion}
            form={edicion}
            onCambio={(cambios) => setEdicion((antes) => antes && { ...antes, ...cambios })}
            errores={erroresDeCampo}
          />

          {errorEditar && (
            <div style={{ marginTop: 12 }}>
              <Aviso tono="error">{errorEditar}</Aviso>
            </div>
          )}

          <div style={{ display: 'flex', gap: 10, marginTop: 20, flexWrap: 'wrap' }}>
            <button
              className="btn-ghost"
              onClick={cerrarEdicion}
              style={{ flex: 1, padding: '10px 0', fontSize: 13, minWidth: 110 }}
            >
              Cancelar
            </button>
            <button
              className="btn-green"
              onClick={guardarEdicion}
              disabled={busyEditar}
              style={{
                flex: 2,
                padding: '10px 0',
                fontSize: 13,
                minWidth: 170,
                opacity: busyEditar ? 0.6 : 1,
                cursor: busyEditar ? 'default' : 'pointer',
              }}
            >
              {busyEditar ? 'Guardando…' : 'Guardar los cambios'}
            </button>
          </div>
        </Modal>
      )}

      {/* Hasta el 18-10-2026 no había dónde asignar o cambiar el supervisor de
          un contrato ya creado: uno que nació sin él se quedaba para siempre en
          la etapa 1, y un supervisor que se iba no se podía desactivar. */}
      {contratoParaAsignar && (
        <Modal
          title={contratoParaAsignar.supervisorId ? 'Cambiar el supervisor' : 'Asignar el supervisor'}
          onClose={cerrarAsignacion}
          width={460}
        >
          {invitacion ? (
            <ResultadoDeLaInvitacion
              invitacion={invitacion}
              correo={invitado.email.trim()}
              onCerrar={cerrarAsignacion}
            />
          ) : (
            <>
              <p style={{ fontSize: 13, color: 'var(--text-primary)', margin: '0 0 10px', lineHeight: 1.6 }}>
                Contrato <strong>{contratoParaAsignar.numeroContrato}</strong>
                {contratoParaAsignar.supervisorNombre
                  ? `, hoy a cargo de ${contratoParaAsignar.supervisorNombre}.`
                  : ', todavía sin supervisor.'}
              </p>
              <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', margin: '0 0 12px', lineHeight: 1.6 }}>
                SICOT le avisa al supervisor y, si el contrato no tenía, da por hecha la designación (paso 1).
              </p>

              <div
                role="radiogroup"
                aria-label="Cómo poner el supervisor"
                style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}
              >
                {(
                  [
                    ['DE_LA_LISTA', 'Uno que ya trabaja en SICOT'],
                    ['POR_CORREO', 'Invitar a uno nuevo por su correo'],
                  ] as const
                ).map(([valor, etiqueta]) => (
                  <label
                    key={valor}
                    style={{
                      display: 'flex',
                      gap: 8,
                      alignItems: 'center',
                      fontSize: 12.5,
                      color: 'var(--text-primary)',
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="radio"
                      name="forma-de-asignar"
                      checked={formaDeAsignar === valor}
                      onChange={() => {
                        setFormaDeAsignar(valor)
                        setErrorAsignar('')
                      }}
                    />
                    {etiqueta}
                  </label>
                ))}
              </div>

              {formaDeAsignar === 'DE_LA_LISTA' ? (
                <label style={{ display: 'block', fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>
                  Supervisor
                  <select
                    value={supervisorElegido}
                    onChange={(e) => setSupervisorElegido(e.target.value)}
                    style={{ display: 'block', width: '100%', marginTop: 4 }}
                  >
                    <option value="">— Elija el supervisor —</option>
                    {supervisores.map((s) => (
                      <option key={s.id} value={String(s.id)}>
                        {s.nombre}
                      </option>
                    ))}
                  </select>
                  {supervisores.length === 0 && (
                    <span style={{ display: 'block', marginTop: 6, fontSize: 12, color: 'var(--text-secondary)' }}>
                      No hay ningún supervisor activo en SICOT todavía. Invite a uno por su correo.
                    </span>
                  )}
                </label>
              ) : (
                <>
                  <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', margin: '0 0 12px', lineHeight: 1.6 }}>
                    A ese correo le llegan el usuario y la clave con los que entrará después de instalar SICOT. Si ya
                    tiene cuenta, conserva su clave y solo se le asigna el contrato.
                  </p>
                  <div style={{ display: 'grid', gap: 10 }}>
                    {(
                      [
                        // El ejemplo del nombre es genérico a propósito: un
                        // nombre real de alguien del Centro en un campo vacío
                        // se lee como si ya estuviera escrito.
                        ['nombre', 'Nombre completo', 'text', 'Nombre y apellidos'],
                        ['email', 'Correo', 'email', 'nombre@sena.edu.co'],
                        ['telefono', 'Teléfono', 'tel', '3001234567'],
                      ] as const
                    ).map(([campo, etiqueta, tipo, ejemplo]) => (
                      <label key={campo} style={{ display: 'block', fontSize: 11, color: 'var(--text-muted)' }}>
                        {etiqueta}
                        <input
                          type={tipo}
                          value={invitado[campo]}
                          placeholder={ejemplo}
                          onChange={(e) => setInvitado({ ...invitado, [campo]: e.target.value })}
                          style={{ display: 'block', width: '100%', marginTop: 4, padding: '8px 12px', fontSize: 13 }}
                        />
                      </label>
                    ))}
                  </div>
                  {/* Se dice aquí y no después: el teléfono se guarda con la
                      cuenta porque es dato obligatorio del usuario, pero SICOT
                      no manda mensajes de texto y no los va a mandar mientras
                      eso exija una pasarela de pago. */}
                  <p style={{ fontSize: 11.5, color: 'var(--text-muted)', margin: '10px 0 0', lineHeight: 1.6 }}>
                    El teléfono queda guardado con la cuenta. Los datos de acceso salen solo por correo: SICOT no envía
                    mensajes de texto.
                  </p>
                </>
              )}

              {errorAsignar && (
                <div style={{ marginTop: 12 }}>
                  <Aviso tono="error">{errorAsignar}</Aviso>
                </div>
              )}

              <div style={{ display: 'flex', gap: 10, marginTop: 20, flexWrap: 'wrap' }}>
                <button
                  className="btn-ghost"
                  onClick={cerrarAsignacion}
                  style={{ flex: 1, padding: '10px 0', fontSize: 13, minWidth: 110 }}
                >
                  Cancelar
                </button>
                <button
                  className="btn-green"
                  onClick={guardarAsignacion}
                  disabled={busyAsignar}
                  style={{ flex: 1, padding: '10px 0', fontSize: 13, minWidth: 110 }}
                >
                  {busyAsignar
                    ? formaDeAsignar === 'POR_CORREO'
                      ? 'Invitando…'
                      : 'Asignando…'
                    : formaDeAsignar === 'POR_CORREO'
                      ? 'Invitar y asignar'
                      : 'Guardar'}
                </button>
              </div>
            </>
          )}
        </Modal>
      )}

      {/* Activación del contrato (PATCH /api/contratos/{id}/estado) */}
      {contratoParaActivar && (
        <Modal title="Activar el contrato" onClose={() => setContratoParaActivar(null)} width={460}>
          <p style={{ fontSize: 13, color: 'var(--text-primary)', margin: '0 0 10px', lineHeight: 1.6 }}>
            El contrato <strong>{contratoParaActivar.numeroContrato}</strong> pasa de borrador a activo.
          </p>
          {/* Lo que se afirma aquí es lo que el motor hace de verdad: las cuatro
              reglas de calendario parten de LectorDeContratos.vigentes(), que
              solo devuelve los ACTIVO. Los umbrales son los de
              sicot.automatizacion.dias-de-aviso-previo, configurables. */}
          <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', margin: '0 0 10px', lineHeight: 1.6 }}>
            Desde ese momento SICOT vigila su plazo: los avisos de vencimiento próximo (por defecto 30, 15 y 7 días
            antes del fin de la vigencia), el de contrato vencido y el de cronograma atrasado solo miran los contratos
            activos. Mientras siga en borrador, SICOT no emite ninguno.
          </p>
          <p style={{ fontSize: 12.5, color: 'var(--text-muted)', margin: '0 0 4px', lineHeight: 1.6 }}>
            Si no lo activa usted, SICOT lo activa solo cuando el supervisor cierra el paso 2.1, con el Acta de Inicio
            firmada y la evidencia de que la devolvió ya cargadas: es cuando el contrato arranca. Actívelo aquí si el
            contrato ya venía en ejecución. Volver a borrador no es posible.
          </p>

          {errorActivar && (
            <div style={{ marginTop: 12 }}>
              <Aviso tono="error">{errorActivar}</Aviso>
            </div>
          )}

          <div style={{ display: 'flex', gap: 10, marginTop: 20, flexWrap: 'wrap' }}>
            <button
              className="btn-ghost"
              onClick={() => setContratoParaActivar(null)}
              style={{ flex: 1, padding: '10px 0', fontSize: 13, minWidth: 110 }}
            >
              Cancelar
            </button>
            <button
              className="btn-green"
              onClick={activarContrato}
              disabled={busyActivar}
              style={{
                flex: 2,
                padding: '10px 0',
                fontSize: 13,
                minWidth: 170,
                opacity: busyActivar ? 0.6 : 1,
                cursor: busyActivar ? 'default' : 'pointer',
              }}
            >
              {busyActivar ? 'Activando…' : 'Activar el contrato'}
            </button>
          </div>
        </Modal>
      )}
    </AppShell>
  )
}

/**
 * Qué pasó con la invitación, dicho sin adornos.
 *
 * <p>Lo importante no es celebrar: es que Gestión sepa si el supervisor ya
 * puede entrar o si todavía falta algo. Cuando el correo no sale —el servidor
 * no está configurado, o lo rechazó—, la clave recién creada solo existe en
 * esta respuesta: o se muestra aquí y alguien la entrega, o la cuenta queda
 * creada y nadie puede usarla.
 */
function ResultadoDeLaInvitacion({
  invitacion,
  correo,
  onCerrar,
}: {
  invitacion: InvitacionDeSupervisorResponse
  correo: string
  onCerrar: () => void
}) {
  const salioElCorreo = invitacion.credencialesEnviadas
  const clave = invitacion.claveParaEntregar
  return (
    <div>
      {/* Verde solo si el correo salió de verdad. Cuando no salió no es un
          fallo —la cuenta existe y el contrato quedó asignado— pero tampoco es
          un «listo»: queda algo por hacer, y se pinta con el azul de
          «atención» que ya usa el resto de la aplicación. La paleta no tiene
          ámbar y no se inventa uno por una pantalla. */}
      <div
        role="status"
        style={{
          padding: '10px 12px',
          border: `1px solid var(${salioElCorreo ? '--chip-green' : '--chip-blue'})`,
          background: `var(${salioElCorreo ? '--chip-green-bg' : '--chip-blue-bg'})`,
          borderRadius: 8,
          fontSize: 12.5,
          color: 'var(--text-primary)',
          lineHeight: 1.6,
        }}
      >
        {invitacion.detalle}
      </div>

      <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', margin: '12px 0 0', lineHeight: 1.6 }}>
        El contrato <strong>{invitacion.contrato.numeroContrato}</strong> queda a cargo de{' '}
        <strong>{invitacion.contrato.supervisorNombre}</strong>.
      </p>

      {clave && (
        <div
          style={{
            marginTop: 14,
            padding: 12,
            border: '1px solid var(--border)',
            borderRadius: 8,
            background: 'var(--bg-elevated, transparent)',
          }}
        >
          <p style={{ fontSize: 12, color: 'var(--text-primary)', margin: '0 0 10px', lineHeight: 1.6 }}>
            <strong>Entréguele usted estos datos.</strong> La clave no se vuelve a mostrar: si cierra esta ventana sin
            copiarla, habrá que restablecerla desde Administración.
          </p>
          <div style={{ display: 'grid', gap: 8 }}>
            {/* El correo que guardó el servidor, no el que se tecleó: la
                cuenta se crea con el correo en minúsculas, y entregar otra
                forma de escribirlo invita a un intento de entrada fallido. */}
            <DatoDeAcceso etiqueta="Usuario" valor={invitacion.contrato.supervisorEmail ?? correo} />
            <DatoDeAcceso etiqueta="Clave" valor={clave} />
          </div>
        </div>
      )}

      <div style={{ display: 'flex', marginTop: 20 }}>
        <button className="btn-green" onClick={onCerrar} style={{ flex: 1, padding: '10px 0', fontSize: 13 }}>
          {clave ? 'Ya la copié, cerrar' : 'Listo'}
        </button>
      </div>
    </div>
  )
}

function DatoDeAcceso({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
      <span style={{ fontSize: 11, color: 'var(--text-muted)', minWidth: 52 }}>{etiqueta}</span>
      <code
        style={{
          flex: 1,
          minWidth: 160,
          padding: '6px 10px',
          border: '1px solid var(--border)',
          borderRadius: 6,
          fontFamily: 'var(--font-mono)',
          fontSize: 13,
          color: 'var(--text-primary)',
          wordBreak: 'break-all',
        }}
      >
        {valor}
      </code>
      <BotonCopiar texto={valor} etiqueta={`Copiar ${etiqueta.toLowerCase()}`} />
    </div>
  )
}
