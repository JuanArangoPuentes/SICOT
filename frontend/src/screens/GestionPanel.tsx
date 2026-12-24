// Panel de Gestión y Contratación — carga de fichas de contrato, tabla de
// contratos y flujo de asignación al supervisor.
// Extraído 1:1 desde el App.tsx original de Figma Make — sin cambios visuales.

import { useEffect, useRef, useState } from 'react'
import AppShell, { type NavGroup } from '@/components/AppShell'
import { Chip, Modal, type ChipType } from '@/components/ui'
import {
  IconCheckCircle,
  IconClipboardList,
  IconContract,
  IconFileText,
  IconLoader,
  IconPlay,
  IconUpload,
} from '@/components/icons'
import type { UploadState } from '@/types/domain'
import type {
  AuthResponse,
  ContratoResponse,
  EstadoContrato,
  ExtraccionContratoResponse,
  InvitacionDeSupervisorResponse,
} from '@/services/api/types'
import {
  getContratos,
  crearContrato,
  actualizarContrato,
  asignarSupervisor,
  cambiarEstadoContrato,
  invitarSupervisor,
} from '@/services/contratoService'
import { BotonCopiar } from '@/components/supervisor/enlacesExternos'
import { getUsuarios } from '@/services/usuarioService'
import { extraerDatosContrato, subirDocumento } from '@/services/documentoService'
import { useAlVolverALaVentana } from '@/hooks/useAlVolverALaVentana'
import { motivoDelServidor } from '@/services/api/errores'
import { formatCOP, formatFecha } from '@/services/format'
import {
  displayAIso,
  fechaDisplayValida,
  mismaPersona,
  motivoDeFechaMalEscrita,
  parseValor,
  parseVigencia,
} from '@/components/gestion/lecturaDeLaFicha'

// Tipos de contrato seleccionables. Se persisten en el campo `tipoContrato`
// del contrato; son una etiqueta descriptiva, no cambian el flujo.
// «Compraventa» se añadió el 24-09-2026: un acta que decía COMPRAVENTA
// quedaba registrada como «Suministro de Bienes» por no tener dónde caer. La
// misma lista vive en ExtraccionContratoService.TIPOS del backend.
const CONTRACT_TYPES = ['Suministro de Bienes', 'Compraventa', 'Servicios', 'Obras', 'Arrendamiento'] as const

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

// Las 6 etapas reales del procedimiento GCCON-P-010, espejo de
// `GcconP010Plantilla` en el backend.
//
// Antes aquí había una "SECUENCIA RECOMENDADA" distinta por tipo de contrato
// (4 etapas inventadas: Inspección Técnica, Verificación de Canon, etc.). Era
// ficticia: `ContratoService.crear` llama siempre a
// `GcconP010Plantilla.crearEtapas`, que ni siquiera lee `tipoContrato`. Todos
// los contratos reciben exactamente estas 6 etapas, sin excepción.
const ETAPAS_GCCON_P010 = [
  'Inicio — Designación de la supervisión (GCCON-F-032)',
  'Inicio — Acta de Inicio y arranque (GCCON-F-018)',
  'Inspección — Monitoreo y Ejecución',
  'Recepción — Acta de Recibo a Satisfacción',
  'Certificación — Cumplimiento y Trámite de Pago',
  'Cierre — Informe Final y Archivo',
]

// Supervisores disponibles para asignación — se cargan desde /api/usuarios
// (solo visible para ADMINISTRADOR; el rol GESTION recibe 403 y crea sin asignar)
interface SupervisorOption {
  id: number
  nombre: string
}

// Solo el que respaldan los documentos reales del Centro (el GCCON-F-030 del
// CO1.PCCNTR.8426076 lo escribe «36-02-00-005-920510 CENTRO TECNOLOGICO DEL
// MOBILIARIO»). Los «920511 — CTMA Ebanistería» y «920512 — CTMA Tapicería»
// venían del prototipo de Figma y no aparecen en ningún documento: se quitaron
// el 18-10-2026 hasta que el Centro los confirme. Ningún valor va por defecto.
const CENTROS_COSTO = ['920510 — Centro Tecnológico del Mobiliario']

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

// Etiquetas de los campos que el backend pudo completar desde el SECOP.
const CAMPO_SECOP: Record<string, string> = {
  objeto: 'objeto',
  proveedor: 'contratista',
  nit: 'NIT',
  representanteLegal: 'representante legal',
  valor: 'valor',
  vigenciaFin: 'fecha de terminación',
  tipoContrato: 'tipo de contrato',
  enlaceSecop: 'enlace del proceso',
  supervisorDesignado: 'supervisor',
  correoContratista: 'correo del contratista',
  telefonoContratista: 'teléfono del contratista',
}

// Formulario de corrección de los datos generales. Todos los campos son texto
// porque vienen de <input>; se convierten al enviar.
//
// Lleva TODOS los campos que acepta el PUT, aunque alguno no se vaya a tocar:
// `ContratoService.actualizar` asigna el contrato completo con lo que llegue,
// así que un campo que no se mande se guardaría como null y la corrección de la
// vigencia borraría, por ejemplo, el NIT del contratista.
interface FormularioDeContrato {
  numeroContrato: string
  objeto: string
  valor: string
  fechaInicio: string
  fechaFin: string
  tipoContrato: string
  contratista: string
  contratistaNit: string
  representanteLegal: string
  lugarEjecucion: string
  numeroRegistroPresupuestal: string
  fechaRegistroPresupuestal: string
  centroCosto: string
  plazo: string
  fechaAprobacionGarantias: string
  enlaceSecop: string
  apoyoSupervision: string
  fechaDesignacion: string
  correoContratista: string
  telefonoContratista: string
}

const formularioDe = (c: ContratoResponse): FormularioDeContrato => ({
  numeroContrato: c.numeroContrato,
  objeto: c.objeto,
  valor: String(c.valor ?? ''),
  fechaInicio: c.fechaInicio ?? '',
  fechaFin: c.fechaFin ?? '',
  tipoContrato: c.tipoContrato ?? '',
  contratista: c.contratista ?? '',
  contratistaNit: c.contratistaNit ?? '',
  representanteLegal: c.representanteLegal ?? '',
  lugarEjecucion: c.lugarEjecucion ?? '',
  numeroRegistroPresupuestal: c.numeroRegistroPresupuestal ?? '',
  fechaRegistroPresupuestal: c.fechaRegistroPresupuestal ?? '',
  centroCosto: c.centroCosto ?? '',
  plazo: c.plazo ?? '',
  fechaAprobacionGarantias: c.fechaAprobacionGarantias ?? '',
  enlaceSecop: c.enlaceSecop ?? '',
  apoyoSupervision: c.apoyoSupervision ?? '',
  fechaDesignacion: c.fechaDesignacion ?? '',
  correoContratista: c.correoContratista ?? '',
  telefonoContratista: c.telefonoContratista ?? '',
})

/**
 * Lo que va en el PUT para un campo que se manda solo si cambió: sin cambios,
 * undefined (no viaja, y el backend conserva lo que hay); borrado, cadena
 * vacía (el backend lo borra); si no, el valor nuevo.
 */
function cambio(nuevo: string, antes: string | null | undefined): string | undefined {
  const limpio = nuevo.trim()
  return limpio === (antes ?? '').trim() ? undefined : limpio
}

// El valor guardado puede no estar en la lista de opciones: lo escribió otro
// contrato, otra versión de la lista o la extracción con IA. Se añade como
// opción en vez de descartarlo, porque un <select> que no contiene su propio
// valor lo pierde al guardar sin que nadie lo note.
// Campos de texto de la corrección, en el orden en que los busca quien compara
// el registro contra el documento en papel.
const CAMPOS_DE_TEXTO: { label: string; campo: keyof FormularioDeContrato; mono: boolean }[] = [
  { label: 'Número de contrato', campo: 'numeroContrato', mono: true },
  { label: 'Objeto', campo: 'objeto', mono: false },
  { label: 'Contratista', campo: 'contratista', mono: false },
  { label: 'NIT o CC del contratista', campo: 'contratistaNit', mono: true },
  { label: 'Representante legal', campo: 'representanteLegal', mono: false },
  { label: 'Valor', campo: 'valor', mono: true },
  { label: 'Lugar de ejecución', campo: 'lugarEjecucion', mono: false },
  { label: 'Número de registro presupuestal', campo: 'numeroRegistroPresupuestal', mono: true },
  { label: 'Plazo de ejecución', campo: 'plazo', mono: false },
  { label: 'Enlace del proceso en SECOP II', campo: 'enlaceSecop', mono: true },
  { label: 'Apoyo a la supervisión', campo: 'apoyoSupervision', mono: false },
  { label: 'Correo del contratista', campo: 'correoContratista', mono: true },
  { label: 'Teléfono del contratista', campo: 'telefonoContratista', mono: true },
]

// Fechas con <input type="date"> y no con el campo de texto «dd/mm/aaaa –
// dd/mm/aaaa» de la creación: ese formato libre existe porque la extracción con
// IA devuelve texto, y aquí no hay nada que interpretar.
const CAMPOS_DE_FECHA: { label: string; campo: keyof FormularioDeContrato }[] = [
  { label: 'Inicio de la vigencia', campo: 'fechaInicio' },
  { label: 'Fin de la vigencia', campo: 'fechaFin' },
  { label: 'Fecha del registro presupuestal', campo: 'fechaRegistroPresupuestal' },
  { label: 'Fecha de aprobación de las garantías', campo: 'fechaAprobacionGarantias' },
  { label: 'Fecha de la designación', campo: 'fechaDesignacion' },
]

const opcionesCon = (opciones: readonly string[], valor: string): string[] =>
  valor && !opciones.includes(valor) ? [valor, ...opciones] : [...opciones]

// AAAA-MM-DD (lo que devuelve la IA) -> DD/MM/AAAA (lo que espera el campo de vigencia)
const isoADisplay = (iso: string | null | undefined): string => {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return ''
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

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
  const [uploadState, setUploadState] = useState<UploadState>('idle')
  const [showModal, setShowModal] = useState(false)
  const [lastProcessedContract, setLastProcessedContract] = useState<{ id: string; supervisor: string } | null>(null)
  // La invitación que se abre sola al cargar un contrato cuya designación nombra
  // a alguien sin cuenta. Si un adjunto falló, la ventana de carga se queda
  // abierta con el aviso y la invitación espera a que Gestión la cierre: antes
  // se perdía, y con ella el nombre de la designación.
  const [invitacionPendiente, setInvitacionPendiente] = useState<{ contrato: ContratoResponse; nombre: string } | null>(
    null,
  )
  const [extraccion, setExtraccion] = useState<ExtraccionContratoResponse | null>(null)
  const [errorExtraccion, setErrorExtraccion] = useState('')
  const [archivosSeleccionados, setArchivosSeleccionados] = useState<File[]>([])
  const fileInputRef = useRef<HTMLInputElement>(null)
  // Sin valor por defecto: un tipo o un centro que nadie eligió se guardaba
  // como si fuera un dato real del contrato.
  const [tipo, setTipo] = useState('')
  const [centro, setCentro] = useState('')
  const [supervisor, setSupervisor] = useState('')
  const [adjuntosSubidos, setAdjuntosSubidos] = useState(0)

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
  const [busyCrear, setBusyCrear] = useState(false)
  const [errorCrear, setErrorCrear] = useState('')

  // Corrección de los datos generales y activación del contrato
  const [contratoEnEdicion, setContratoEnEdicion] = useState<ContratoResponse | null>(null)
  const [edicion, setEdicion] = useState<FormularioDeContrato | null>(null)
  const [busyEditar, setBusyEditar] = useState(false)
  const [errorEditar, setErrorEditar] = useState('')
  const [contratoParaActivar, setContratoParaActivar] = useState<ContratoResponse | null>(null)
  const [busyActivar, setBusyActivar] = useState(false)
  const [errorActivar, setErrorActivar] = useState('')

  // Campos de la ficha (datos que se persisten en el backend)
  const [idContrato, setIdContrato] = useState('')
  const [objeto, setObjeto] = useState('')
  const [proveedor, setProveedor] = useState('')
  const [valor, setValor] = useState('')
  const [vigencia, setVigencia] = useState('')
  const [nit, setNit] = useState('')
  const [representanteLegal, setRepresentanteLegal] = useState('')
  const [lugarEjecucion, setLugarEjecucion] = useState('')
  const [registroPresupuestal, setRegistroPresupuestal] = useState('')
  // El plazo PACTADO como lo escribe el acta («Tres (03) meses») y la fecha en
  // que se aprobaron las garantías. Los dos los pide el Informe GCCON-F-031 en
  // CADA informe; guardarlos aquí los quita de ese formulario.
  const [plazo, setPlazo] = useState('')
  const [fechaAprobacionGarantias, setFechaAprobacionGarantias] = useState('')
  // Del acto de designación (GCCON-F-032) y del acta de inicio
  const [enlaceSecop, setEnlaceSecop] = useState('')
  const [apoyoSupervision, setApoyoSupervision] = useState('')
  const [fechaDesignacion, setFechaDesignacion] = useState('')
  const [correoContratista, setCorreoContratista] = useState('')
  // Ningún documento del contrato lo trae: la extracción lo completa con el
  // registro de proveedores del SECOP II (paso 5 de la hoja de Alex).
  const [telefonoContratista, setTelefonoContratista] = useState('')
  const [completadoDesdeSecop, setCompletadoDesdeSecop] = useState<string[]>([])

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

  // Todo lo que la ficha anterior dejó escrito. Se limpia al abrir la carga y al
  // elegir los archivos: si la extracción fallaba, el formulario manual
  // aparecía con el correo del contratista, el enlace del SECOP y el apoyo del
  // contrato anterior, y se guardaban en el nuevo.
  const limpiarFicha = () => {
    setIdContrato('')
    setObjeto('')
    setProveedor('')
    setValor('')
    setVigencia('')
    setNit('')
    setRepresentanteLegal('')
    setLugarEjecucion('')
    setRegistroPresupuestal('')
    // El plazo y la fecha de las garantías se añadieron el 09-12-2026 y no
    // entraron en esta lista: el contrato siguiente los heredaba del anterior
    // si su ficha no los traía o se llenaba a mano.
    setPlazo('')
    setFechaAprobacionGarantias('')
    setEnlaceSecop('')
    setApoyoSupervision('')
    setFechaDesignacion('')
    setCorreoContratista('')
    setTelefonoContratista('')
    setCompletadoDesdeSecop([])
    setSupervisor('')
    setTipo('')
    setCentro('')
    setErrorCrear('')
  }

  const openUpload = () => {
    setShowModal(true)
    setUploadState('idle')
    setAdjuntosSubidos(0)
    setExtraccion(null)
    setErrorExtraccion('')
    setArchivosSeleccionados([])
    limpiarFicha()
  }

  const handleFileSelect = () => fileInputRef.current?.click()

  const handleFilesChosen = async (archivos: File[]) => {
    if (archivos.length === 0) return
    // El servidor admite 20 MB por petición, y todos los archivos van juntos.
    const total = archivos.reduce((suma, a) => suma + a.size, 0)
    if (total > 20 * 1024 * 1024) {
      setErrorExtraccion(
        `Entre todos los archivos suman ${(total / 1024 / 1024).toFixed(1)} MB y el límite es 20 MB por carga. ` +
          'Cargue menos archivos o los de menor tamaño (la designación y el acta bastan).',
      )
      return
    }
    limpiarFicha()
    setArchivosSeleccionados(archivos)
    setErrorExtraccion('')
    // Un solo estado de espera: la subida y el análisis van en la misma
    // petición y no hay forma de medir cuánto lleva subido. Antes había un
    // «Subiendo… N%» que React nunca llegaba a pintar y cuya barra se ponía
    // en 100 % sin medir nada.
    setUploadState('analyzing')
    try {
      const resultado = await extraerDatosContrato(archivos)
      setExtraccion(resultado)
      setIdContrato(resultado.idContrato ?? '')
      setObjeto(resultado.objeto ?? '')
      setProveedor(resultado.proveedor ?? '')
      setNit(resultado.nit ?? '')
      setRepresentanteLegal(resultado.representanteLegal ?? '')
      setValor(resultado.valor ?? '')
      const inicio = isoADisplay(resultado.vigenciaInicio)
      const fin = isoADisplay(resultado.vigenciaFin)
      setVigencia(inicio || fin ? `${inicio} – ${fin}`.trim() : '')
      setLugarEjecucion(resultado.lugarEjecucion ?? '')
      setRegistroPresupuestal(resultado.registroPresupuestal ?? '')
      setPlazo(resultado.plazo ?? '')
      setFechaAprobacionGarantias(isoADisplay(resultado.fechaAprobacionGarantias))
      setEnlaceSecop(resultado.enlaceSecop ?? '')
      setApoyoSupervision(resultado.apoyoSupervision ?? '')
      setFechaDesignacion(isoADisplay(resultado.fechaDesignacion))
      setCorreoContratista(resultado.correoContratista ?? '')
      setTelefonoContratista(resultado.telefonoContratista ?? '')
      setCompletadoDesdeSecop(resultado.completadoDesdeSecop ?? [])
      // La designación nombra al supervisor: si es un usuario de SICOT, queda
      // preseleccionado. Si no lo es, no se adivina: Gestión elige.
      const designado = resultado.supervisorDesignado
      const coincide = designado ? supervisores.find((s) => mismaPersona(s.nombre, designado)) : undefined
      if (coincide) setSupervisor(String(coincide.id))
      // Antes se comparaba con Object.keys(CONTRACT_TYPES), que en un arreglo
      // son los índices ('0', '1'…): el tipo extraído nunca se aplicaba y el
      // formulario se quedaba siempre en «Suministro de Bienes».
      if (resultado.tipoContrato && (CONTRACT_TYPES as readonly string[]).includes(resultado.tipoContrato)) {
        setTipo(resultado.tipoContrato)
      }
      setUploadState('detect')
    } catch (e) {
      setErrorExtraccion(motivoDelServidor(e, 'No se pudo analizar el documento. Diligencie los datos a mano.'))
      setUploadState('review')
    }
  }

  const handleAsignar = async () => {
    if (busyCrear) return
    const num = idContrato.trim()
    const obj = objeto.trim()
    const val = parseValor(valor)
    if (!num) {
      setErrorCrear('El ID del contrato es obligatorio.')
      return
    }
    if (!obj) {
      setErrorCrear('El objeto del contrato es obligatorio.')
      return
    }
    if (val == null) {
      setErrorCrear('El valor debe ser un número mayor que cero.')
      return
    }
    // Una vigencia o una fecha escritas en otro formato se descartaban sin aviso.
    const vigLeida = parseVigencia(vigencia)
    if (vigencia.trim() && !vigLeida.inicio && !vigLeida.fin) {
      setErrorCrear('Escriba la vigencia como dd/mm/aaaa – dd/mm/aaaa.')
      return
    }
    // La vigencia acepta un solo lado, pero una fecha que no existe en
    // cualquiera de los dos no se puede guardar.
    const fechaQueNoExiste = (vigencia.match(/\d{2}\/\d{2}\/\d{4}/g) ?? []).find((f) => !fechaDisplayValida(f))
    if (fechaQueNoExiste) {
      setErrorCrear(`El ${fechaQueNoExiste} no existe en el calendario: revise la vigencia.`)
      return
    }
    // La fecha de las garantías mal escrita se descartaba sin aviso, y el
    // Informe de Supervisión la volvía a pedir a mano cada mes (22-12-2026).
    const motivoDeFecha =
      motivoDeFechaMalEscrita(fechaDesignacion, 'la fecha de la designación') ??
      motivoDeFechaMalEscrita(fechaAprobacionGarantias, 'la fecha de aprobación de las garantías')
    if (motivoDeFecha) {
      setErrorCrear(motivoDeFecha)
      return
    }
    setBusyCrear(true)
    setErrorCrear('')
    try {
      const vig = parseVigencia(vigencia)
      const creado = await crearContrato({
        numeroContrato: num,
        objeto: obj,
        valor: val,
        fechaInicio: vig.inicio,
        fechaFin: vig.fin,
        supervisorId: supervisor ? Number(supervisor) : null,
        tipoContrato: tipo || null,
        contratista: proveedor.trim() || null,
        contratistaNit: nit.trim() || null,
        representanteLegal: representanteLegal.trim() || null,
        lugarEjecucion: lugarEjecucion.trim() || null,
        numeroRegistroPresupuestal: registroPresupuestal.trim() || null,
        centroCosto: centro || null,
        plazo: plazo.trim() || null,
        fechaAprobacionGarantias: /^\d{2}\/\d{2}\/\d{4}$/.test(fechaAprobacionGarantias.trim())
          ? displayAIso(fechaAprobacionGarantias.trim())
          : null,
        enlaceSecop: enlaceSecop.trim() || null,
        apoyoSupervision: apoyoSupervision.trim() || null,
        fechaDesignacion: /^\d{2}\/\d{2}\/\d{4}$/.test(fechaDesignacion.trim())
          ? displayAIso(fechaDesignacion.trim())
          : null,
        correoContratista: correoContratista.trim() || null,
        telefonoContratista: telefonoContratista.trim() || null,
      })
      // Se cuentan los adjuntos que realmente quedaron guardados. Antes se
      // tragaban todos los fallos y luego se informaba "N documentos adjuntos"
      // usando el número de archivos SELECCIONADOS: si todas las cargas
      // fallaban, se le decía al usuario que estaban adjuntos igual. El
      // contrato ya está creado, así que un fallo aquí no es motivo para
      // abortar — pero sí para decirlo.
      let subidos = 0
      if (archivosSeleccionados.length > 0) {
        const resultados = await Promise.all(
          archivosSeleccionados.map((archivo) =>
            subirDocumento(creado.id, archivo)
              .then(() => true)
              .catch(() => false),
          ),
        )
        subidos = resultados.filter(Boolean).length
        setAdjuntosSubidos(subidos)
      } else {
        setAdjuntosSubidos(0)
      }
      setUploadState('done')
      const sup = supervisores.find((s) => String(s.id) === supervisor)
      setLastProcessedContract({ id: creado.numeroContrato, supervisor: sup?.nombre ?? '— Sin asignar —' })
      await recargarTrasUnCambio()
      // La designación nombra a alguien que todavía no tiene cuenta: el paso
      // siguiente es invitarlo, así que se abre la invitación con su nombre en
      // vez de dejar a Gestión buscando «Asignar supervisor» en la tabla. Si
      // eligió a otro de la lista, o a nadie habiendo cuenta, no se insiste.
      const designado = extraccion?.supervisorDesignado?.trim()
      const designadoSinCuenta =
        !supervisor &&
        designado &&
        supervisoresConsultados &&
        !supervisores.some((s) => mismaPersona(s.nombre, designado))
          ? designado
          : null
      // Si algún adjunto no se cargó, la ventana se queda abierta con el aviso:
      // antes se cerraba sola a los 1,2 s, antes de poder leerlo.
      const fallaronAdjuntos = subidos < archivosSeleccionados.length
      if (!fallaronAdjuntos) {
        if (designadoSinCuenta) {
          setShowModal(false)
          abrirAsignacion(creado, designadoSinCuenta)
        } else {
          setTimeout(() => {
            setShowModal(false)
          }, 1200)
        }
      } else if (designadoSinCuenta) {
        setInvitacionPendiente({ contrato: creado, nombre: designadoSinCuenta })
      }
    } catch (e) {
      setErrorCrear(motivoDelServidor(e, 'No se pudo crear el contrato.'))
      setUploadState('review')
    } finally {
      setBusyCrear(false)
    }
  }

  const abrirEdicion = (c: ContratoResponse) => {
    setContratoEnEdicion(c)
    setEdicion(formularioDe(c))
    setErrorEditar('')
  }

  const cerrarEdicion = () => {
    setContratoEnEdicion(null)
    setEdicion(null)
    setErrorEditar('')
  }

  const guardarEdicion = async () => {
    if (!contratoEnEdicion || !edicion || busyEditar) return
    const num = edicion.numeroContrato.trim()
    const obj = edicion.objeto.trim()
    const val = parseValor(edicion.valor)
    if (!num) {
      setErrorEditar('El número del contrato es obligatorio.')
      return
    }
    if (!obj) {
      setErrorEditar('El objeto del contrato es obligatorio.')
      return
    }
    if (val == null) {
      setErrorEditar('El valor debe ser un número mayor que cero.')
      return
    }
    setBusyEditar(true)
    setErrorEditar('')
    try {
      // Las fechas van tal cual: el <input type="date"> ya entrega AAAA-MM-DD,
      // que es lo que espera el backend. La coherencia entre inicio y fin la
      // valida él y su mensaje es el que se muestra aquí.
      await actualizarContrato(contratoEnEdicion.id, {
        numeroContrato: num,
        objeto: obj,
        valor: val,
        fechaInicio: edicion.fechaInicio || null,
        fechaFin: edicion.fechaFin || null,
        tipoContrato: edicion.tipoContrato.trim() || null,
        contratista: edicion.contratista.trim() || null,
        contratistaNit: edicion.contratistaNit.trim() || null,
        representanteLegal: edicion.representanteLegal.trim() || null,
        lugarEjecucion: edicion.lugarEjecucion.trim() || null,
        numeroRegistroPresupuestal: edicion.numeroRegistroPresupuestal.trim() || null,
        fechaRegistroPresupuestal: edicion.fechaRegistroPresupuestal || null,
        centroCosto: edicion.centroCosto.trim() || null,
        plazo: edicion.plazo.trim() || null,
        fechaAprobacionGarantias: edicion.fechaAprobacionGarantias || null,
        enlaceSecop: edicion.enlaceSecop.trim() || null,
        apoyoSupervision: edicion.apoyoSupervision.trim() || null,
        fechaDesignacion: edicion.fechaDesignacion || null,
        // Correo y teléfono, solo si Gestión los cambió. Los llena también el
        // supervisor (desde el registro de proveedores del SECOP II), y el
        // formulario sale de la lista cargada al abrir la pantalla: reenviarlos
        // sin tocar borraría lo que él trajo después. Sin el campo, el backend
        // conserva el que había; vacío, lo borra.
        correoContratista: cambio(edicion.correoContratista, contratoEnEdicion.correoContratista),
        telefonoContratista: cambio(edicion.telefonoContratista, contratoEnEdicion.telefonoContratista),
      })
      await recargarTrasUnCambio()
      cerrarEdicion()
    } catch (e) {
      setErrorEditar(motivoDelServidor(e, 'No se pudo guardar el contrato.'))
    } finally {
      setBusyEditar(false)
    }
  }

  /**
   * @param nombreDeLaDesignacion el supervisor que nombra la designación cuando
   *   todavía no tiene cuenta en SICOT: el diálogo abre en «invitar por correo»
   *   con su nombre escrito, y Gestión solo añade el correo y el teléfono.
   */
  const abrirAsignacion = (c: ContratoResponse, nombreDeLaDesignacion?: string) => {
    setContratoParaAsignar(c)
    setSupervisorElegido(c.supervisorId ? String(c.supervisorId) : '')
    setErrorAsignar('')
    // Con la lista vacía —un SICOT recién instalado— elegir de ella no lleva a
    // ninguna parte: se abre directo en el correo.
    setFormaDeAsignar(supervisores.length > 0 && !nombreDeLaDesignacion ? 'DE_LA_LISTA' : 'POR_CORREO')
    setInvitado({ nombre: nombreDeLaDesignacion ?? '', email: '', telefono: '' })
    setInvitacion(null)
  }

  // El contrato quedó creado pero no todos sus adjuntos: la ventana se queda
  // abierta con el aviso hasta que Gestión la cierre (ver crear).
  const adjuntosFallaron = uploadState === 'done' && adjuntosSubidos < archivosSeleccionados.length

  // Cerrar la ventana de carga. Si quedó pendiente la invitación del
  // supervisor designado sin cuenta, se abre ahora: no se abrió antes para no
  // tapar el aviso de los adjuntos que fallaron.
  const cerrarCarga = () => {
    setShowModal(false)
    if (invitacionPendiente) {
      abrirAsignacion(invitacionPendiente.contrato, invitacionPendiente.nombre)
      setInvitacionPendiente(null)
    }
  }

  // El aviso «Ficha procesada» guarda una copia del supervisor del contrato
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
          title: 'Cargar una ficha de contrato en PDF',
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
        if (id === 'cargar') openUpload()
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
            onClick={openUpload}
            style={{ padding: '8px 15px', fontSize: 12.5 }}
          >
            + Cargar nueva ficha
          </button>
        </>
      }
    >
      <div style={{ flex: 1, overflowY: 'auto', padding: '20px 24px', minWidth: 0 }}>
        {/* Ficha procesada card — solo se muestra tras cargar y procesar una ficha real */}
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
                FICHA PROCESADA
              </div>
              {/* No se dice "el Copiloto asignó automáticamente": la asignación la
                  hace una persona en el formulario. La IA solo propuso datos a
                  partir del documento cargado, y siempre pasan por confirmación. */}
              <div style={{ fontSize: 13, color: 'var(--text-primary)' }}>
                Contrato <strong>{lastProcessedContract.id}</strong> creado · Supervisor:{' '}
                {lastProcessedContract.supervisor}.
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
                Cargue una ficha de contrato en PDF y el Copiloto propondrá los datos para que usted los revise.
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

      {/* Upload modal */}
      {showModal && (
        <Modal
          title="Cargar nueva ficha de contrato"
          onClose={cerrarCarga}
          width={480}
          // La revisión tiene diecinueve campos: un toque fuera borraba todo lo
          // corregido a mano. Se sigue cerrando con «×» y con Escape.
          cerrarAlTocarFuera={false}
          // Se esconde la «×» solo mientras la ventana se va a cerrar sola. Si
          // un adjunto falló se queda abierta para leer el aviso, y sin «×» ni
          // botón la única salida era Escape o tocar fuera, que nadie adivina
          // (revisión del 23-12-2026).
          hideClose={uploadState === 'done' && !adjuntosFallaron}
        >
          {uploadState === 'idle' && (
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.docx"
                multiple
                style={{ display: 'none' }}
                onChange={(e) => {
                  const f = Array.from(e.target.files ?? [])
                  e.target.value = ''
                  handleFilesChosen(f)
                }}
              />
              {/* Un <button>, por la regla de la ADR-021: abre el selector de
                  archivos, y como <div> no había forma de cargar un documento
                  sin ratón. Los estilos propios del botón se anulan aquí para
                  que siga viéndose como la zona de arrastre que era. */}
              <button
                type="button"
                onClick={handleFileSelect}
                style={{
                  display: 'block',
                  width: '100%',
                  background: 'none',
                  font: 'inherit',
                  color: 'inherit',
                  border: '2px dashed var(--border)',
                  borderRadius: 10,
                  padding: '40px 20px',
                  textAlign: 'center',
                  cursor: 'pointer',
                  transition: 'border-color 0.15s',
                }}
                onMouseEnter={(e) => (e.currentTarget.style.borderColor = 'var(--accent-dim)')}
                onMouseLeave={(e) => (e.currentTarget.style.borderColor = 'var(--border)')}
              >
                <IconFileText size={34} style={{ color: 'var(--text-muted)', margin: '0 auto 12px' }} />
                {/* <span> y no <p>: dentro de un botón, un párrafo deja el HTML
                    inválido. `display: block` le da el mismo comportamiento. */}
                <span style={{ display: 'block', color: 'var(--text-secondary)', fontSize: 14 }}>
                  Haga clic para seleccionar uno o varios documentos
                  <br />
                  <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    PDF o Word (.docx) — hasta 6 archivos y 20 MB entre todos
                  </span>
                </span>
              </button>
              {/* Hasta el 22-12-2026 el aviso de los 20 MB se guardaba y solo se
                  pintaba en la revisión, a la que nunca se llega: elegir un
                  expediente pesado no hacía nada, sin ninguna explicación. */}
              {errorExtraccion && (
                <p
                  role="alert"
                  style={{
                    marginTop: 12,
                    padding: '10px 14px',
                    border: '1px solid var(--chip-red)',
                    background: 'var(--chip-red-bg)',
                    borderRadius: 8,
                    fontSize: 13,
                    color: 'var(--text-primary)',
                  }}
                >
                  {errorExtraccion}
                </p>
              )}
              <p style={{ color: 'var(--text-muted)', fontSize: 11, marginTop: 12, textAlign: 'center' }}>
                SICOT lee los documentos que cargue y combina lo que encuentre en todos para proponer los datos del
                contrato — usted los revisa, corrige y confirma antes de crear el contrato. Los archivos quedan adjuntos
                al contrato de todas formas, se analicen o no.
              </p>
              <p style={{ color: 'var(--accent)', fontSize: 11, marginTop: 8, textAlign: 'center', fontWeight: 600 }}>
                Recomendado: cargue el acto de designación (GCCON-F-032) y, si ya lo tiene, el Acta de Inicio firmada:
                de ahí salen el enlace del SECOP, el apoyo, la fecha de inicio, el registro presupuestal y el correo del
                contratista. El Manual de Supervisión y los formatos en blanco no aportan datos.
              </p>
              <p style={{ color: 'var(--text-muted)', fontSize: 11, marginTop: 8, textAlign: 'center' }}>
                Si el documento rotula sus datos (como el Acta de Inicio GCCON-F-018), la lectura es inmediata; si no,
                el Copiloto IA completa el objeto y el tipo, y puede tardar unos minutos. Un PDF escaneado (una imagen)
                todavía no se puede leer: diligencie esos datos a mano.
              </p>
            </div>
          )}

          {uploadState === 'analyzing' && (
            <div style={{ textAlign: 'center', padding: '32px 0' }}>
              <IconLoader size={30} style={{ color: 'var(--accent)', margin: '0 auto 16px' }} />
              <p style={{ color: 'var(--accent)', fontSize: 14, fontWeight: 600 }}>
                Analizando {archivosSeleccionados.length} documento{archivosSeleccionados.length === 1 ? '' : 's'}...
              </p>
              <p style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                El Copiloto IA está extrayendo los datos del contrato — esto corre en un modelo local (sin costo por
                consumo) y puede tardar varios minutos en esta máquina. No cierre esta ventana.
              </p>
              <div style={{ marginTop: 10, fontSize: 11, color: 'var(--text-muted)' }}>
                {archivosSeleccionados.map((f) => (
                  <div key={f.name}>{f.name}</div>
                ))}
              </div>
            </div>
          )}

          {uploadState === 'detect' && (
            <div>
              <div className="card" style={{ padding: 0, overflow: 'hidden', borderColor: 'var(--accent-line)' }}>
                <div
                  style={{
                    padding: '10px 14px',
                    borderBottom: '1px solid var(--border)',
                    fontSize: 11,
                    fontWeight: 700,
                    letterSpacing: '0.1em',
                    color: 'var(--accent)',
                  }}
                >
                  ◆ ANÁLISIS DEL COPILOTO IA — DATOS PROPUESTOS
                </div>
                <div style={{ padding: '14px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                    <IconCheckCircle size={16} style={{ color: 'var(--accent)' }} />
                    <strong style={{ fontSize: 14 }}>{tipo}</strong>
                  </div>
                  <div
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      letterSpacing: '0.1em',
                      color: 'var(--text-muted)',
                      marginBottom: 6,
                    }}
                  >
                    CARACTERÍSTICAS DETECTADAS
                  </div>
                  {[
                    ['Contrato', extraccion?.idContrato],
                    ['Proveedor', extraccion?.proveedor],
                    ['NIT', extraccion?.nit],
                    ['Monto', extraccion?.valor],
                    ['Lugar de ejecución', extraccion?.lugarEjecucion],
                  ].map(([k, v]) => (
                    <div
                      key={k}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: 12.5,
                        padding: '3px 0',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      <span>{k}</span>
                      <span style={{ color: 'var(--text-primary)', fontFamily: 'var(--font-mono)', fontSize: 12 }}>
                        {v || '— no detectado —'}
                      </span>
                    </div>
                  ))}
                  <p style={{ fontSize: 11.5, color: 'var(--text-muted)', margin: '10px 0 0', lineHeight: 1.5 }}>
                    {completadoDesdeSecop.length === 0
                      ? 'Estos datos vienen del documento cargado, no de un catálogo — revise y corrija lo que haga falta en el siguiente paso.'
                      : `Estos datos vienen del documento cargado y, los que el documento no traía (${completadoDesdeSecop
                          .map((c) => CAMPO_SECOP[c] ?? c)
                          .join(
                            ', ',
                          )}), de los datos abiertos del SECOP II — revise y corrija lo que haga falta en el siguiente paso.`}
                  </p>
                  <div
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      letterSpacing: '0.1em',
                      color: 'var(--text-muted)',
                      margin: '14px 0 6px',
                    }}
                  >
                    ETAPAS DEL PROCESO (GCCON-P-010)
                  </div>
                  {ETAPAS_GCCON_P010.map((e, i) => (
                    <div
                      key={e}
                      style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12.5, padding: '3px 0' }}
                    >
                      <span
                        style={{
                          width: 18,
                          height: 18,
                          borderRadius: '50%',
                          background: 'var(--accent-soft)',
                          color: 'var(--accent)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: 10,
                          fontWeight: 700,
                        }}
                      >
                        {i + 1}
                      </span>
                      {e}
                    </div>
                  ))}
                </div>
              </div>
              <button
                className="btn-green"
                onClick={() => setUploadState('review')}
                style={{ width: '100%', padding: '10px 0', fontSize: 13, marginTop: 16 }}
              >
                Continuar a confirmación →
              </button>
            </div>
          )}

          {uploadState === 'review' && (
            <div>
              {errorExtraccion ? (
                <div
                  style={{
                    marginBottom: 16,
                    padding: '10px 14px',
                    border: '1px solid var(--chip-red)',
                    background: 'var(--chip-red-bg)',
                    borderRadius: 8,
                    fontSize: 13,
                    color: 'var(--text-primary)',
                  }}
                >
                  El Copiloto IA no pudo analizar los documentos: {errorExtraccion} Diligencie los datos manualmente.
                </div>
              ) : (
                <div
                  style={{
                    marginBottom: 16,
                    padding: '10px 14px',
                    background: 'var(--accent-soft)',
                    border: '1px solid var(--accent-line)',
                    borderRadius: 8,
                    fontSize: 13,
                    color: 'var(--accent)',
                  }}
                >
                  ✓ Documento analizado. Revise, corrija y confirme los datos extraídos.
                  {completadoDesdeSecop.length > 0 && (
                    <div style={{ color: 'var(--text-secondary)', marginTop: 4, fontSize: 12 }}>
                      El documento no traía {completadoDesdeSecop.map((c) => CAMPO_SECOP[c] ?? c).join(', ')}: se
                      tomaron de los datos abiertos del SECOP II para el mismo número de contrato.
                    </div>
                  )}
                </div>
              )}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {[
                  { label: 'ID Contrato', value: idContrato, onChange: setIdContrato, mono: true },
                  { label: 'Objeto', value: objeto, onChange: setObjeto, mono: false },
                  { label: 'Proveedor / Contratista', value: proveedor, onChange: setProveedor, mono: false },
                  { label: 'NIT o CC del contratista', value: nit, onChange: setNit, mono: true },
                  {
                    label: 'Representante legal',
                    value: representanteLegal,
                    onChange: setRepresentanteLegal,
                    mono: false,
                  },
                  { label: 'Valor', value: valor, onChange: setValor, mono: true },
                  { label: 'Vigencia (dd/mm/aaaa – dd/mm/aaaa)', value: vigencia, onChange: setVigencia, mono: false },
                  { label: 'Lugar de ejecución', value: lugarEjecucion, onChange: setLugarEjecucion, mono: false },
                  {
                    label: 'Número de registro presupuestal',
                    value: registroPresupuestal,
                    onChange: setRegistroPresupuestal,
                    mono: true,
                  },
                  { label: 'Plazo de ejecución', value: plazo, onChange: setPlazo, mono: false },
                  {
                    label: 'Fecha de aprobación de las garantías (dd/mm/aaaa)',
                    value: fechaAprobacionGarantias,
                    onChange: setFechaAprobacionGarantias,
                    mono: true,
                  },
                  {
                    label: 'Correo del contratista',
                    value: correoContratista,
                    onChange: setCorreoContratista,
                    mono: false,
                  },
                  {
                    label: 'Teléfono del contratista',
                    value: telefonoContratista,
                    onChange: setTelefonoContratista,
                    mono: true,
                  },
                  {
                    label: 'Apoyo a la supervisión',
                    value: apoyoSupervision,
                    onChange: setApoyoSupervision,
                    mono: false,
                  },
                  {
                    label: 'Fecha de la designación (dd/mm/aaaa)',
                    value: fechaDesignacion,
                    onChange: setFechaDesignacion,
                    mono: true,
                  },
                  { label: 'Enlace del proceso en SECOP II', value: enlaceSecop, onChange: setEnlaceSecop, mono: true },
                ].map((f) => (
                  <label key={f.label} style={{ display: 'block' }}>
                    <span style={{ display: 'block', fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>
                      {f.label}
                    </span>
                    <input
                      type="text"
                      value={f.value}
                      onChange={(e) => f.onChange(e.target.value)}
                      style={{
                        width: '100%',
                        padding: '8px 12px',
                        fontFamily: f.mono ? 'var(--font-mono)' : 'inherit',
                        fontSize: 13,
                      }}
                    />
                  </label>
                ))}
                <div>
                  <label style={{ display: 'block' }}>
                    <span style={{ display: 'block', fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>
                      Tipo de contrato
                    </span>
                    <select value={tipo} onChange={(e) => setTipo(e.target.value)}>
                      <option value="">— Sin especificar —</option>
                      {CONTRACT_TYPES.map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </select>
                  </label>
                  <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 5 }}>
                    Todos los contratos siguen las mismas 6 etapas; la 1 y la 2 son las del proceso real del supervisor.
                  </div>
                </div>
                <label style={{ display: 'block' }}>
                  <span style={{ display: 'block', fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>
                    Centro de costo
                  </span>
                  <select value={centro} onChange={(e) => setCentro(e.target.value)}>
                    <option value="">— Sin especificar —</option>
                    {CENTROS_COSTO.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </label>
                <div>
                  <label style={{ display: 'block' }}>
                    <span style={{ display: 'block', fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>
                      Supervisor asignado
                    </span>
                    <select value={supervisor} onChange={(e) => setSupervisor(e.target.value)}>
                      <option value="">
                        {supervisores.length === 0 ? '— Sin asignar —' : '— Elija el supervisor —'}
                      </option>
                      {supervisores.map((s) => (
                        <option key={s.id} value={String(s.id)}>
                          {s.nombre}
                        </option>
                      ))}
                    </select>
                  </label>
                  {extraccion?.supervisorDesignado && (
                    <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 5 }}>
                      La designación nombra a: <strong>{extraccion.supervisorDesignado}</strong>
                      {supervisoresConsultados &&
                        !supervisores.some((s) => mismaPersona(s.nombre, extraccion.supervisorDesignado ?? '')) &&
                        ' — no coincide con ningún supervisor activo de SICOT. Si ya tiene cuenta, elíjalo de la lista; si no, déjelo sin elegir: al cargar el contrato se abre la invitación por correo con su nombre, y le llegan sus datos de acceso.'}
                    </div>
                  )}
                </div>
              </div>

              {errorCrear && (
                <div
                  style={{
                    marginTop: 12,
                    padding: '8px 12px',
                    border: '1px solid var(--chip-red)',
                    background: 'var(--chip-red-bg)',
                    borderRadius: 8,
                    fontSize: 12.5,
                    color: 'var(--text-primary)',
                  }}
                >
                  {errorCrear}
                </div>
              )}

              <div style={{ display: 'flex', gap: 10, marginTop: 20, flexWrap: 'wrap' }}>
                <button
                  className="btn-ghost"
                  onClick={openUpload}
                  style={{ flex: 1, padding: '10px 0', fontSize: 13, minWidth: 110 }}
                >
                  ✗ Rechazar
                </button>
                {/* El botón "Revisión IA" se retiró: no llamaba a ninguna IA — solo
                      desplegaba una lista fija de documentos por tipo de contrato. La
                      detección de inconsistencias sigue sin implementarse. */}
                <button
                  className="btn-green"
                  onClick={handleAsignar}
                  disabled={busyCrear}
                  style={{
                    flex: 2,
                    padding: '10px 0',
                    fontSize: 13,
                    minWidth: 170,
                    opacity: busyCrear ? 0.6 : 1,
                    cursor: busyCrear ? 'default' : 'pointer',
                  }}
                >
                  {busyCrear ? 'Guardando…' : '✓ Confirmar y cargar'}
                </button>
              </div>
            </div>
          )}

          {uploadState === 'done' && (
            <div style={{ textAlign: 'center', padding: '24px 0' }}>
              <IconCheckCircle size={44} style={{ color: 'var(--accent)', margin: '0 auto 12px' }} />
              <p style={{ color: 'var(--accent)', fontSize: 15, fontWeight: 600, margin: 0 }}>Contrato creado.</p>
              {/* No se dice "ha sido notificado": SICOT no envía ningún aviso al
                    crear o asignar un contrato — solo escribe un registro de
                    auditoría. Prometer una notificación inexistente haría que el
                    supervisor no se enterara y nadie lo supiera. */}
              <p style={{ color: 'var(--text-muted)', fontSize: 13, marginTop: 8 }}>
                {tipo} · {centro.split(' — ')[0]} · Supervisor: {lastProcessedContract?.supervisor ?? '—'}
              </p>
              {archivosSeleccionados.length > 0 && (
                <p
                  style={{
                    color: adjuntosSubidos < archivosSeleccionados.length ? 'var(--chip-red)' : 'var(--text-muted)',
                    fontSize: 12,
                    marginTop: 6,
                  }}
                >
                  {adjuntosSubidos === archivosSeleccionados.length
                    ? `${adjuntosSubidos} documento${adjuntosSubidos === 1 ? '' : 's'} adjunto${adjuntosSubidos === 1 ? '' : 's'} al contrato.`
                    : `Se adjuntaron ${adjuntosSubidos} de ${archivosSeleccionados.length} documentos. El contrato quedó creado; los demás no se pudieron cargar (revise su tamaño y su tipo).`}
                </p>
              )}
              {adjuntosFallaron && (
                <button type="button" className="btn-green" style={{ marginTop: 16 }} onClick={cerrarCarga}>
                  {invitacionPendiente ? `Invitar a ${invitacionPendiente.nombre}` : 'Cerrar'}
                </button>
              )}
            </div>
          )}
        </Modal>
      )}

      {/* Corrección de los datos generales (PUT /api/contratos/{id}) */}
      {contratoEnEdicion && edicion && (
        // Sin cerrar al tocar fuera: son veinte campos, y un toque en el telón
        // —fácil de dar sin querer en un portátil táctil o en un teléfono—
        // descartaba la corrección entera sin aviso (revisión del 24-12-2026).
        <Modal
          title={`Corregir ${contratoEnEdicion.numeroContrato}`}
          onClose={cerrarEdicion}
          width={520}
          cerrarAlTocarFuera={false}
        >
          {/* Se dice que lo vacío queda vacío porque estos campos alimentan los
              documentos del supervisor: un campo en blanco sale como pendiente
              en el documento, no lo rellena nadie. */}
          <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: '0 0 14px', lineHeight: 1.5 }}>
            Se guarda exactamente lo que escriba aquí. Lo que deje vacío queda vacío en el contrato y aparecerá como
            pendiente en los documentos que se generen con él. El supervisor asignado no se cambia desde esta ventana.
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {CAMPOS_DE_TEXTO.map((f) => (
              <label key={f.campo} style={{ display: 'block' }}>
                <span style={{ display: 'block', fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>
                  {f.label}
                </span>
                <input
                  type="text"
                  value={edicion[f.campo]}
                  onChange={(e) => setEdicion({ ...edicion, [f.campo]: e.target.value })}
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    fontFamily: f.mono ? 'var(--font-mono)' : 'inherit',
                    fontSize: 13,
                  }}
                />
              </label>
            ))}
            {CAMPOS_DE_FECHA.map((f) => (
              <label key={f.campo} style={{ display: 'block' }}>
                <span style={{ display: 'block', fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>
                  {f.label}
                </span>
                <input
                  type="date"
                  value={edicion[f.campo]}
                  onChange={(e) => setEdicion({ ...edicion, [f.campo]: e.target.value })}
                  style={{ width: '100%', padding: '8px 12px', fontFamily: 'var(--font-mono)', fontSize: 13 }}
                />
              </label>
            ))}
            <label style={{ display: 'block' }}>
              <span style={{ display: 'block', fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>
                Tipo de contrato
              </span>
              <select
                value={edicion.tipoContrato}
                onChange={(e) => setEdicion({ ...edicion, tipoContrato: e.target.value })}
              >
                <option value="">— Sin especificar —</option>
                {opcionesCon(CONTRACT_TYPES, edicion.tipoContrato).map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            <label style={{ display: 'block' }}>
              <span style={{ display: 'block', fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>
                Centro de costo
              </span>
              <select
                value={edicion.centroCosto}
                onChange={(e) => setEdicion({ ...edicion, centroCosto: e.target.value })}
              >
                <option value="">— Sin especificar —</option>
                {opcionesCon(CENTROS_COSTO, edicion.centroCosto).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {errorEditar && (
            <div
              style={{
                marginTop: 12,
                padding: '8px 12px',
                border: '1px solid var(--chip-red)',
                background: 'var(--chip-red-bg)',
                borderRadius: 8,
                fontSize: 12.5,
                color: 'var(--text-primary)',
              }}
            >
              {errorEditar}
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

      {/* Activación del contrato (PATCH /api/contratos/{id}/estado) */}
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
                <div
                  role="alert"
                  style={{
                    marginTop: 12,
                    padding: '8px 12px',
                    border: '1px solid var(--chip-red)',
                    background: 'var(--chip-red-bg)',
                    borderRadius: 8,
                    fontSize: 12.5,
                    color: 'var(--text-primary)',
                  }}
                >
                  {errorAsignar}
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
            <div
              style={{
                marginTop: 12,
                padding: '8px 12px',
                border: '1px solid var(--chip-red)',
                background: 'var(--chip-red-bg)',
                borderRadius: 8,
                fontSize: 12.5,
                color: 'var(--text-primary)',
              }}
            >
              {errorActivar}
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
