// Panel principal del Supervisor.
//
// Estructura: armazón con barra lateral izquierda (AppShell) y cinco vistas —
// Bandeja de entrada (aterrizaje al iniciar sesión), Contrato (recorrido de
// etapas + ficha completa + copiloto + gráficas), Alertas, Documentos y
// Registros.
//
// Toda la información proviene del backend: etapas y subetapas reales del
// contrato asignado, alertas no leídas, documentos realmente generados y la
// firma electrónica de la cuenta. Los estados de carga, de error y de "sin
// contrato" son pantallas distintas a propósito: afirmar "no tiene nada
// pendiente" cuando en realidad falló una consulta sería el peor error de
// esta pantalla.

import { useState, useRef, useEffect, lazy, Suspense } from 'react'

// Las gráficas se cargan bajo demanda, y con ellas Recharts.
//
// POR QUÉ. El troceado por rol de App.tsx separó los tres paneles para que
// nadie descargara los otros dos, y el razonamiento era bueno — pero dejó fuera
// justo a quien se citaba como beneficiario. Medido el 20-11-2026: `index`
// 349 kB + `SupervisorPanel` 488 kB = 837 kB para el supervisor, MÁS que los
// 755 kB del paquete único de antes. Gestión y Administración sí ganaron
// (387 y 386 kB); el supervisor, que trabaja desde un teléfono en bodega y es
// el usuario cuya red peor está, pagaba más que antes.
//
// Casi todo ese peso es Recharts, y vive en una sola pestaña del panel. Sacarlo
// a su propio trozo le quita al supervisor unos 300 kB de la primera carga sin
// cambiar nada de lo que ve: las gráficas llegan cuando abre esa pestaña.
const ContratoGraficas = lazy(() => import('@/components/supervisor/ContratoGraficas'))

// Referencia estable: pasar `[]` en línea crearía un array nuevo en cada render
// y el hook volvería a fijar el estado sin parar.
const SIN_ALERTAS: never[] = []
const SIN_DOCUMENTOS: never[] = []
import { usePrefs } from '@/prefs'
import AppShell, { type NavGroup } from '@/components/AppShell'
import Registros, { type EstadoDeRegistros, type Registro } from '@/components/Registros'
import Bandeja, { type ItemBandeja } from '@/components/supervisor/Bandeja'
import ContratoInfo from '@/components/supervisor/ContratoInfo'
import VistaDocumentos from '@/components/supervisor/VistaDocumentos'
import VistaAlertas from '@/components/supervisor/VistaAlertas'
import { destinoDeAlerta, type DestinoDeAlerta } from '@/components/supervisor/destinoDeAlerta'
import { datosQueYaSabeElContrato } from '@/components/supervisor/datosQueYaSabeElContrato'
import PanelCopiloto, { type RevisionPaso } from '@/components/supervisor/PanelCopiloto'
import {
  CargandoContratoState,
  EmptyContractState,
  ErrorContratoState,
} from '@/components/supervisor/EstadosSinContrato'
import { Modal, SectionHeader, StageJourney, StatCard, type LiveAlert, type Stage } from '@/components/ui'
import {
  AvatarIcon,
  IconBell,
  IconCheck,
  IconClock,
  IconContract,
  IconFileText,
  IconHistory,
  IconInbox,
  IconPlay,
} from '@/components/icons'
import {
  ACTA_FIRMADA_Y_ENVIO,
  AI_GENERATED_DOCS,
  CIERRE_DEL_CONTRATO,
  CIERRE_DEL_PASO,
  HERRAMIENTA_POR_PASO,
  SUBETAPA_DE_LAS_FOTOS,
  SUBETAPAS_CON_EVIDENCIA_FOTOGRAFICA,
  FORMAL_DOCS,
} from '@/data/contractFlow'
import CuerpoPlegable from '@/components/supervisor/CuerpoPlegable'
import FilaDeSubPaso, { idDeLaFila } from '@/components/supervisor/FilaDeSubPaso'
import EvidenciaFotografica from '@/components/supervisor/EvidenciaFotografica'
import ActaFirmadaYEnvio from '@/components/supervisor/ActaFirmadaYEnvio'
import VerificacionSecop from '@/components/supervisor/VerificacionSecop'
import { TITULO_CARGA_EN_SECOP } from '@/components/supervisor/CargaEnSecop'
import BorradorDeCorreo from '@/components/supervisor/BorradorDeCorreo'
import SolicitudDePedido from '@/components/supervisor/SolicitudDePedido'
import AcuerdoDeEntregas from '@/components/supervisor/AcuerdoDeEntregas'
import ContactosSstAmbiental from '@/components/supervisor/ContactosSstAmbiental'
import ContactoDelContratista from '@/components/supervisor/ContactoDelContratista'
import DatosDelDocumento, {
  guardarTablasDelContrato,
  leerTablasDelContrato,
  soloLoDelDocumento,
  tablasDelContrato,
} from '@/components/supervisor/DatosDelDocumento'
import RevisarAntesDeFirmar from '@/components/supervisor/RevisarAntesDeFirmar'
import {
  borrarBorradorDelDocumento,
  guardarBorradorDelDocumento,
  leerBorradorDelDocumento,
  type BorradorDelDocumento,
} from '@/components/supervisor/borradorDelDocumento'
import {
  informeSiguiente,
  numeroDeInforme,
  propuestaDeInforme,
  TIPO_INFORME,
  yaEstaFirmado,
} from '@/components/supervisor/informesDeSupervision'
import type { Step, SubStep, Tab, ChatMsg } from '@/types/domain'
import type {
  AccionCopiloto,
  AuthResponse,
  AlertaResponse,
  ContratoResponse,
  DatosDeDocumentosResponse,
  DocumentoResponse,
  CronogramaResponse,
  PlantillaDocumento,
  TablasDelDocumento,
  TipoAlerta,
} from '@/services/api/types'
import { getEtapasContrato, cambiarEstadoSubetapa } from '@/services/etapaService'
import { guiaDelSubPaso } from '@/data/guiaSubPaso'
import { getAlertasContrato, marcarAlertaLeida } from '@/services/alertaService'
import { getContrato } from '@/services/contratoService'
import { alEnviarCambios } from '@/services/colaDeCambios'
import { getCronograma } from '@/services/cronogramaService'
import { useNovedadesDelContrato } from '@/hooks/useNovedadesDelContrato'
import { useRecursoDelContrato } from '@/hooks/useRecursoDelContrato'
import {
  getDocumentosContrato,
  generarDocumento,
  firmarDocumento,
  getDatosRecordados,
  getPlantillasDocumento,
  precalentarCopiloto,
  preguntarCopilotoEnVivo,
  descargarDocumento,
} from '@/services/documentoService'
import { getMiFirma } from '@/services/firmaService'
import {
  esperarPrimerPlano,
  idDeSolicitud,
  mantenerPantallaEncendida,
  repetirSiSeCorta,
  vigilarSegundoPlano,
} from '@/services/segundoPlano'
import { intencionEnLaRevision } from '@/services/revisionDelPaso'
import { ApiError } from '@/services/api/client'
import { motivoDelFalloDeDescarga } from '@/services/falloDeDescarga'
import { campoQueFalla, motivoDelServidor } from '@/services/api/errores'
import { StepCircle, ProgressBar } from '@/components/supervisor/IndicadoresDeAvance'
import {
  RENOVAR_COPILOTO_MS,
  mensajeDelCopiloto,
  porQueNoRespondio,
  sugerenciasDelPaso,
} from '@/components/supervisor/conversacionDelCopiloto'
import { itemsDeLaBandeja } from '@/components/supervisor/itemsDeLaBandeja'
import {
  DETALLE_PASO,
  TITULO_VISTA,
  ESTADO_EN_PALABRAS,
  bienvenidaDelContrato,
  claveDePaso,
  etiquetasDeBarra,
  fraseDeLoQueSigue,
  loQueSigue,
  pasoDeClave,
} from '@/components/supervisor/recorridoDelContrato'
import { mapEtapas } from '@/services/mappers'
import { diasEnPalabras, diasHasta, formatFecha, vigenciaEnPalabras } from '@/services/format'

/** Lo que el supervisor dio en el formulario de datos: los datos sueltos y las filas de las tablas. */
type DatosParaGenerar = { campos: Record<string, string>; tablas: TablasDelDocumento }
type PreguntaAlCopiloto = { contratoId: number; texto: string; idSolicitud: string; espera: AbortController }

/**
 * Por debajo de este ancho el Copiloto no cabe al lado del contrato y es una
 * capa encima, que al entrar está cerrada: el supervisor abre el contrato para
 * trabajar en él. El mismo 980 está en index.css (`.split-aside`).
 */
const COPILOTO_EN_CAPA = '(max-width: 980px)'
const copilotoTapaElContrato = () => window.matchMedia?.(COPILOTO_EN_CAPA).matches ?? false

/** El 3.4: el sub-paso donde se hacen los Informes de Supervisión. */
const SUB_PASO_DEL_INFORME = FORMAL_DOCS.find((d) => d.tipo === TIPO_INFORME)?.subStepId

export default function SupervisorPanel({
  vista,
  onCambiarVista,
  steps,
  setSteps,
  usuario,
  contrato,
  contratos = [],
  onSeleccionarContrato,
  cargandoContrato,
  errorContrato,
  onLogout,
  onOpenSettings,
  onStartTour,
  registros,
  estadoRegistros = 'listo',
  onReintentarRegistros,
  onRefreshRegistros,
  pedidosCopiloto = 0,
  onContratoActualizado,
}: {
  vista: Tab
  onCambiarVista: (t: Tab) => void
  steps: Step[]
  setSteps: (s: Step[]) => void
  usuario: AuthResponse
  contrato: ContratoResponse | null
  /** Todos los contratos del supervisor; con más de uno aparece el selector. */
  contratos?: ContratoResponse[]
  onSeleccionarContrato?: (id: number) => void
  cargandoContrato: boolean
  errorContrato: boolean
  onLogout: () => void
  onOpenSettings: () => void
  onStartTour: () => void
  registros: Registro[]
  /** Si la bitácora se está consultando, no se pudo leer o ya llegó (ver Registros). */
  estadoRegistros?: EstadoDeRegistros
  onReintentarRegistros?: () => void
  onRefreshRegistros: () => Promise<void>
  /** Sube cada vez que el avatar flotante pide abrir el Copiloto. */
  pedidosCopiloto?: number
  /**
   * El contrato cambió desde el panel (hoy, el teléfono del contratista traído
   * del SECOP II en el paso 2.4): quien tiene la lista de contratos la pone al día.
   */
  onContratoActualizado?: (c: ContratoResponse) => void
}) {
  const { prefs } = usePrefs()
  const [dismissed, setDismissed] = useState<Set<string>>(new Set())
  // La vista activa vive en la URL, no en estado local: así el botón atrás
  // funciona, recargar conserva la vista y una vista se puede compartir por
  // enlace. Ver docs/decisiones/ADR-007.
  const tab = vista
  const setTab = onCambiarVista
  // Qué está abierto en el recorrido. Mientras el supervisor no toque nada, lo
  // que le toca: el paso en curso y su primer sub-paso sin cerrar, que se
  // calculan al pintar con el estado del servidor (ver `loQueSigue`). Hasta el
  // 31-12-2026 era siempre el Paso 1, que le llega hecho.
  //
  // `null` es «no ha elegido pasos»; en el sub-paso, `undefined` es «no ha
  // elegido» y `null` es «los cerró todos».
  const [pasosElegidos, setPasosElegidos] = useState<Set<number> | null>(null)
  const [subPasoElegido, setSubPasoElegido] = useState<string | null | undefined>(undefined)
  // A dónde llevar la pantalla después de abrir algo por código. De un solo
  // uso: abrir una fila con su propio botón no mueve nada, porque quien la
  // pulsó ya la está mirando.
  const [destino, setDestino] = useState<{ id: string; bloque: ScrollLogicalPosition } | null>(null)
  // Sube cada vez que el 2.2 guarda contactos o el 2.4 guarda fechas. Los dos
  // están montados a la vez y cada uno usa lo del otro en sus correos (el del
  // 2.4 va a los contactos del 2.2; el del 2.2 lista las fechas del 2.4): con
  // esto cada uno vuelve a pedir lo que guardó el otro, en vez de quedarse con
  // lo que leyó al abrirse.
  const [versionDelArranque, setVersionDelArranque] = useState(0)
  const [tutorialMode, setTutorialMode] = useState(false)
  // El sub-paso cerrado que el supervisor quiere volver a abrir, y el de las
  // fotos que va a cerrar sin haber cargado ninguna: los dos se confirman antes.
  const [porCorregir, setPorCorregir] = useState<{ stepId: number; sub: SubStep } | null>(null)
  const [corrigiendo, setCorrigiendo] = useState(false)
  const [cierreSinFotos, setCierreSinFotos] = useState<{ stepId: number; subStepId: string } | null>(null)
  // Por qué no se pudo cerrar un sub-paso, junto a su botón. Hasta el 31-12-2026
  // se decía solo en el chat: con el Copiloto plegado —y en el teléfono, donde
  // tapa el contrato, casi siempre lo está— el botón parecía no hacer nada.
  const [falloEnFila, setFalloEnFila] = useState<{ subStepId: string; texto: string } | null>(null)
  const [procesandoFirma, setProcesandoFirma] = useState<string | null>(null)
  // Qué se está haciendo con el documento del sub-paso ocupado, para que el
  // botón diga «Generando…» o «Firmando…»: decía «Generando y firmando…»
  // mientras se generaba un borrador que todavía no se iba a firmar.
  const [faseDocumento, setFaseDocumento] = useState<'generando' | 'firmando'>('generando')
  // Revisión del Copiloto antes de cerrar un paso: se activa al accionar el
  // último sub-paso pendiente de la etapa activa. Es consultiva: el supervisor
  // puede confirmar el paso o cancelar en cualquier momento, sin describir
  // nada ni esperar al modelo. listaParaConfirmar pasa a true cuando el
  // Copiloto ya revisó la descripción (o falló al intentarlo).
  const [revisionPaso, setRevisionPaso] = useState<RevisionPaso | null>(null)
  // Datos del documento que el supervisor está por generar y firmar.
  // `revision` es la revisión del Copiloto que llevó hasta aquí (último
  // sub-paso de un paso): si el supervisor cancela el formulario, se devuelve,
  // para no obligarlo a describir el paso otra vez.
  const [datosDocumento, setDatosDocumento] = useState<{
    stepId: number
    subStepId: string
    notas?: string
    plantilla: PlantillaDocumento
    revision?: RevisionPaso
    /** Lo que quedó escrito en este equipo sin firmar, si lo hay. */
    borrador: BorradorDelDocumento | null
    informeSiguiente?: boolean
  } | null>(null)
  // El borrador que el supervisor está revisando antes de firmar: ya está
  // generado (sin firmar) y se firma solo si pulsa «Firmar». Vale para los
  // cinco documentos, lleven o no observaciones redactadas por el Copiloto.
  const [revisionBorrador, setRevisionBorrador] = useState<{
    stepId: number
    subStepId: string
    notas: string
    datos: DatosParaGenerar
    revision?: RevisionPaso
    documentoId: number
    /** La huella del borrador que se le muestra: se firma ese y no otro. */
    huella: string
    documento: string
    nombreArchivo: string
    observaciones: string | null
    redactadasConIa: boolean
    motivoNotasTalCual: string | null
    /** Si el formato se puede descargar en Word. */
    enWord: boolean
    /** El tipo del formato y el sub-paso en el servidor, para pedir ese Word. */
    tipo: string
    subetapaId: number | null
    informeSiguiente?: boolean
  } | null>(null)
  // Lo ya escrito para otro documento de este contrato (su cédula, la fecha de
  // suscripción…), para no pedirlo dos veces. Solo en memoria, a propósito: una
  // cédula no se guarda en el almacenamiento del navegador de un equipo que
  // puede ser compartido.
  const [datosRecordados, setDatosRecordados] = useState<Record<string, string>>({})
  // Se recuerda solo lo que es del contrato. Lo que es de cada documento (el
  // número de informe, el periodo, la factura) no: arrastrarlo al informe
  // siguiente dejaba precargado el del mes pasado, y firmarlo sin notarlo
  // ponía un dato falso en un documento oficial. Lo que el supervisor borró
  // también se olvida, en vez de volver a aparecer.
  const recordarDatos = (plantilla: PlantillaDocumento, valores: Record<string, string>) =>
    setDatosRecordados((prev) => {
      const siguiente = { ...prev }
      for (const campo of plantilla.campos) {
        if (campo.porDocumento) continue
        const valor = valores[campo.clave]?.trim()
        // Vacío y no borrado: así tampoco vuelve lo que recuerda el servidor.
        siguiente[campo.clave] = valor ?? ''
      }
      return siguiente
    })
  // Lo escrito en un formulario que se canceló, por sub-paso, pero SOLO lo que
  // es de ese documento (la factura, el periodo): eso no se recuerda para los
  // demás, pero tampoco debe perderse por un Escape o un Cancelar sin querer.
  // Lo que es del contrato ya está en datosRecordados. Si el borrador lo
  // guardara también, pisaría una corrección hecha después en otro documento:
  // la fecha mal escrita volvía a aparecer (revisión del 29-09-2026).
  const [borradores, setBorradores] = useState<Record<string, Record<string, string>>>({})
  const guardarBorrador = (subStepId: string, plantilla: PlantillaDocumento, valores: Record<string, string>) =>
    setBorradores((prev) => ({ ...prev, [subStepId]: soloLoDelDocumento(plantilla, valores) }))
  // Las tablas (obligaciones, amparos, órdenes de pago) se recuerdan igual que
  // los datos: del contrato, solo las columnas que son del contrato —el texto
  // de cada obligación—, para no volver a copiarlas en cada informe; y por
  // sub-paso, las filas completas de un formulario que se canceló. Ahí sí van
  // completas: la tabla entera queda a la vista en el formulario antes de
  // firmar, a diferencia de un dato suelto que podía pasar inadvertido.
  //
  // A diferencia de la cédula, lo del contrato en las tablas sí se guarda en
  // el equipo: son cláusulas y amparos públicos del contrato en SECOP II, no
  // datos personales, y copiar quince obligaciones en cada informe porque se
  // cerró SICOT era justo lo que la tabla prometía evitar (revisión del
  // 01-10-2026).
  const [tablasRecordadas, setTablasRecordadas] = useState<TablasDelDocumento>({})
  const [borradoresTablas, setBorradoresTablas] = useState<Record<string, TablasDelDocumento>>({})
  const recordarTablas = (plantilla: PlantillaDocumento, tablas: TablasDelDocumento) =>
    setTablasRecordadas((prev) => {
      const siguiente = { ...prev, ...tablasDelContrato(plantilla, tablas) }
      if (contrato) guardarTablasDelContrato(contrato.id, siguiente)
      return siguiente
    })
  const guardarBorradorTablas = (subStepId: string, tablas: TablasDelDocumento) =>
    setBorradoresTablas((prev) => ({ ...prev, [subStepId]: tablas }))
  // Lo del contrato escrito en documentos ya generados, desde cualquier equipo
  // (31-12-2026). Se pide al abrir el primer formulario, no al abrir el
  // contrato, y una vez: lo que se escriba después ya está en lo recordado.
  const [delServidor, setDelServidor] = useState<DatosDeDocumentosResponse | null>(null)
  // Lo recordado es de UN contrato: al cambiar de contrato se olvida, salvo
  // las tablas del contrato guardadas en el equipo, que se cargan de ese.
  useEffect(() => {
    setDatosRecordados({})
    setBorradores({})
    setTablasRecordadas(contrato ? leerTablasDelContrato(contrato.id) : {})
    setBorradoresTablas({})
    setDelServidor(null)
    setRevisionBorrador(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- se recarga al cambiar de contrato, no con cada copia del objeto
  }, [contrato?.id])
  // Con qué abre el formulario de un documento, de lo más general a lo más
  // propio: gana lo último. El contrato primero, porque puede ir retrasado; lo
  // de otros documentos; el borrador de este equipo; y lo escrito en esta misma
  // sesión, que es lo más nuevo. Del borrador, lo que es del contrato va por
  // debajo de lo de la sesión: si se corrigió después en otro documento, la
  // corrección gana (misma regla que `borradores`).
  const conQueAbrirElFormulario = (d: NonNullable<typeof datosDocumento>) => {
    const datos = {
      ...datosQueYaSabeElContrato(contrato),
      ...(d.plantilla.tipo === TIPO_INFORME ? propuestaDeInforme(docsContrato, contrato) : {}),
      ...delServidor?.datos,
    }
    const tablas = { ...tablasRecordadas, ...delServidor?.tablas }
    const sinEl = { datos: { ...datos, ...datosRecordados }, tablas }
    if (!d.borrador)
      return {
        iniciales: { ...sinEl.datos, ...borradores[d.subStepId] },
        tablasIniciales: { ...tablas, ...borradoresTablas[d.subStepId] },
      }
    return {
      iniciales: {
        ...datos,
        ...d.borrador.datos,
        ...datosRecordados,
        ...soloLoDelDocumento(d.plantilla, d.borrador.datos),
        ...borradores[d.subStepId],
      },
      tablasIniciales: { ...tablas, ...d.borrador.tablas, ...borradoresTablas[d.subStepId] },
      recuperado: { borrador: d.borrador, sinEl },
    }
  }
  // Firma electrónica real de la cuenta — si el Administrador no la asignó
  // aún, se muestra honestamente en vez de dejar que el intento de firmar falle.
  const [tieneFirma, setTieneFirma] = useState<boolean | null>(null)
  useEffect(() => {
    getMiFirma()
      .then((r) => setTieneFirma(r.tieneFirmaActiva))
      .catch(() => setTieneFirma(null))
  }, [])
  const [chatMsgs, setChatMsgs] = useState<ChatMsg[]>([])
  // El saludo habla de este contrato, así que espera a sus etapas. Se fija una
  // vez: si cambiara con cada sub-paso, el primer mensaje de la conversación se
  // reescribiría solo. Va aparte del chat porque no es parte de la conversación
  // que se le manda al modelo (ver historialCopiloto.ts).
  const [bienvenida, setBienvenida] = useState<string | null>(null)
  if (bienvenida === null && steps.length > 0) setBienvenida(bienvenidaDelContrato(steps))
  // El chat solo CRECE: nunca se borra ni se reescribe un mensaje ya dicho.
  // Esa invariante estaba escrita veinticuatro veces como
  // `setChatMsgs((prev) => [...prev, …])`, y una sola de esas copias que
  // hiciera otra cosa habría pasado desapercibida. Aquí la impone la función.
  const agregarAlChat = (...nuevos: ChatMsg[]) => setChatMsgs((prev) => [...prev, ...nuevos])
  const [chatInput, setChatInput] = useState('')
  // true mientras se espera la respuesta real del Copiloto IA (Ollama) —
  // puede tardar, así que se deshabilita el envío (no el campo) en vez de dejar
  // que se acumulen preguntas superpuestas.
  const [pensando, setPensando] = useState(false)
  // Lo que el Copiloto lleva escrito de la respuesta en curso (respuesta en
  // vivo). Vacío mientras el modelo todavía lee el contrato.
  const [respuestaEnCurso, setRespuestaEnCurso] = useState('')
  // La revisión del paso que espera al modelo (su idSolicitud), para saber al
  // llegar su respuesta si el supervisor la dejó; y lo mismo como estado, para
  // pintar «sin esperar la revisión» en el botón de confirmar.
  // Una sola definición de «el modelo dejó de trabajar para nosotros». Las dos
  // cosas van siempre juntas —apagar «Pensando…» y borrar la respuesta a medio
  // escribir— y estaban escritas por separado en tres sitios. Dejar una de las
  // dos sin hacer deja la pantalla mintiendo: o un «Pensando…» eterno, o media
  // frase del modelo colgada bajo el chat.
  const dejarDePensar = () => {
    setPensando(false)
    setRespuestaEnCurso('')
  }
  const revisionEnCurso = useRef<string | null>(null)
  // La pregunta que espera respuesta, para poder dejar de esperarla, y la última
  // que se dejó: si se repite tal cual, recoge la respuesta que ya iba en camino.
  const preguntaEnCurso = useRef<PreguntaAlCopiloto | null>(null)
  const preguntaDejada = useRef<PreguntaAlCopiloto | null>(null)
  const [revisando, setRevisando] = useState(false)
  // Mientras SICOT espera a la IA —una pregunta o revisión del Copiloto, o
  // generar o firmar un documento: el sub-paso ocupado sin formulario ni
  // borrador en revisión abiertos—, la pantalla no se apaga sola. Si se
  // apagaba, el teléfono pasaba SICOT a segundo plano y cortaba la petición
  // aunque el supervisor no hubiera salido de la aplicación.
  const esperandoALaIa = pensando || (procesandoFirma !== null && !datosDocumento && !revisionBorrador)
  useEffect(() => {
    if (esperandoALaIa) return mantenerPantallaEncendida()
  }, [esperandoALaIa])
  // El copiloto ocupa una columna alta y ancha a la derecha. Se puede plegar
  // cuando el supervisor quiere leer la ficha o las gráficas a ancho completo;
  // vuelve a abrirse desde el botón de la cabecera. Donde no cabe al lado, tapa
  // el contrato: por eso ahí empieza cerrado, y se cierra si la ventana se
  // estrecha o la tableta se gira con él abierto.
  const [copilotoAbierto, setCopilotoAbierto] = useState(() => !copilotoTapaElContrato())
  useEffect(() => {
    const consulta = window.matchMedia?.(COPILOTO_EN_CAPA)
    const alCambiar = (e: MediaQueryListEvent) => {
      if (e.matches) setCopilotoAbierto(false)
    }
    consulta?.addEventListener?.('change', alCambiar)
    return () => consulta?.removeEventListener?.('change', alCambiar)
  }, [])
  /** Si está tapando el contrato, se aparta: lo que viene pasa en el contrato. */
  const apartarElCopiloto = () => {
    if (copilotoTapaElContrato()) setCopilotoAbierto(false)
  }
  const descargandoDesdeElChat = useRef(false)
  // El avatar flotante lo abre aunque esté plegado: App ya llevó a la vista
  // Contrato, que es donde vive el panel.
  useEffect(() => {
    if (pedidosCopiloto > 0) setCopilotoAbierto(true)
  }, [pedidosCopiloto])
  // Precalentar el Copiloto en cuanto se abre el contrato.
  //
  // No pinta nada ni se espera: solo le pide al backend que vaya cargando el
  // contexto de este contrato en el modelo. La primera pregunta al Copiloto
  // tardaba ~158 s porque el modelo tenía que leerse el prompt entero; la
  // segunda, 0,8 s, porque ese prefijo ya estaba cacheado. Disparándolo aquí,
  // esa espera ocurre mientras el supervisor lee la ficha.
  //
  // Va en su propio efecto, y no dentro del de las etapas, porque no tiene
  // nada que ver con ellas: si mañana cambia cómo se cargan las etapas, esto
  // no debería verse arrastrado.
  //
  // Y se repite mientras el panel está abierto. Ollama descarga el modelo a
  // los 30 minutos sin uso (sicot.ia.keep-alive), y con él la caché: el
  // 20-10-2026 una pregunta hecha 36 minutos después de abrir el contrato
  // tardó 224 s. Cada 10 minutos —y al volver a la pestaña o a la aplicación,
  // que en el teléfono detiene los temporizadores en segundo plano— el backend
  // mira si el contexto sigue en caché: si sigue, solo renueva la carga del
  // modelo, en menos de un segundo y sin usar la CPU; si no, lo precalienta.
  useEffect(() => {
    if (!contrato) return
    const id = contrato.id
    precalentarCopiloto(id)
    const cadaDiezMinutos = window.setInterval(() => precalentarCopiloto(id), RENOVAR_COPILOTO_MS)
    const alVolver = () => {
      if (document.visibilityState === 'visible') precalentarCopiloto(id)
    }
    document.addEventListener('visibilitychange', alVolver)
    return () => {
      window.clearInterval(cadaDiezMinutos)
      document.removeEventListener('visibilitychange', alVolver)
    }
  }, [contrato])

  // Cuando la cola de cambios deja algo aplicado en el servidor, lo que se ve
  // deja de ser la intención guardada y pasa a ser el estado de verdad: se
  // vuelven a pedir las etapas para traer lo que el servidor calculó con ello
  // (el porcentaje de la etapa, el paso siguiente activado).
  const [vueltaDeLaCola, setVueltaDeLaCola] = useState(0)
  // Sube cuando el servidor avisa de que OTRO equipo movió algo en este
  // contrato. Es el mismo mecanismo que la línea de arriba —volver a pedir, no
  // parchear lo que se ve— pero por una causa distinta: allí el cambio es
  // propio y acaba de llegar; aquí no lo hizo este equipo.
  const [novedadDelServidor, setNovedadDelServidor] = useState(0)
  useEffect(
    () =>
      alEnviarCambios(() => {
        setVueltaDeLaCola((n) => n + 1)
        // Los contactos y las fechas de entrega también: si salieron de la
        // copia con la nota «guardados en este equipo», la nota seguiría ahí
        // aunque el servidor ya los tenga.
        setVersionDelArranque((v) => v + 1)
      }),
    [],
  )

  // Cargar etapas/subetapas reales del contrato asignado (autoridad: backend)
  useEffect(() => {
    if (!contrato) return
    let cancelado = false
    getEtapasContrato(contrato.id)
      .then((etapas) => {
        if (!cancelado) setSteps(mapEtapas(etapas))
      })
      .catch((err) => console.error('No se pudieron cargar las etapas del contrato:', err))
    return () => {
      cancelado = true
    }
  }, [contrato, setSteps, vueltaDeLaCola, novedadDelServidor])

  // Alertas reales del contrato (no leídas).
  //
  // `errorAlertas` existe porque un fallo aquí NO puede parecerse a "no hay
  // alertas": la lista vacía se pinta en verde con "Sin pendientes", y decirle
  // eso a un supervisor cuando en realidad no se pudo consultar el servicio es
  // el peor error posible de esta pantalla — le asegura que todo está en orden
  // justo cuando el sistema no lo sabe.
  const {
    datos: alertasCargadas,
    error: errorAlertas,
    recargar: recargarAlertas,
  } = useRecursoDelContrato<AlertaResponse[]>(
    contrato?.id ?? null,
    async (id) => (await getAlertasContrato(id)).filter((a) => !a.leida),
    SIN_ALERTAS,
  )
  // Copia local porque marcar una alerta como leída la retira de la lista sin
  // volver a pedirla al servidor. Se resincroniza cuando el hook trae datos
  // nuevos (otro contrato, o una recarga).
  const [alertasApi, setAlertasApi] = useState<AlertaResponse[]>(SIN_ALERTAS)
  useEffect(() => {
    setAlertasApi(alertasCargadas)
  }, [alertasCargadas])

  // Documentos reales del contrato, con su carga y su error, por la misma razón
  // que las alertas: si fallaba la consulta, la lista quedaba vacía y la vista
  // Documentos decía «Sin generar aún» en los cinco formatos a un supervisor
  // que ya había firmado el Acta de Inicio (auditoría del 02-10-2026).
  const {
    datos: docsContrato,
    cargando: cargandoDocumentos,
    error: errorDocumentos,
    recargar: recargarDocumentos,
  } = useRecursoDelContrato<DocumentoResponse[]>(contrato?.id ?? null, getDocumentosContrato, SIN_DOCUMENTOS)

  // Lo que está abierto ahora mismo, con lo elegido o, si no ha elegido, con lo
  // que le toca.
  const sigue = loQueSigue(steps)
  const pasosAbiertos = pasosElegidos ?? new Set(sigue ? [sigue.paso.id] : [])
  const subPasoAbierto = subPasoElegido === undefined ? (sigue?.sub.id ?? null) : subPasoElegido

  const toggleStep = (id: number) => {
    const n = new Set(pasosAbiertos)
    if (n.has(id)) n.delete(id)
    else n.add(id)
    setPasosElegidos(n)
  }

  /** Abre un sub-paso, y su paso con él, y lleva la pantalla hasta su fila. */
  const abrirSubPaso = (stepId: number, subStepId: string) => {
    setPasosElegidos(new Set([stepId]))
    setSubPasoElegido(subStepId)
    setDestino({ id: idDeLaFila(subStepId), bloque: 'start' })
  }

  const getStats = (step: Step) => {
    const total = step.subSteps.length
    const done = step.subSteps.filter((s) => s.completed).length
    return { total, done, pct: total ? Math.round((done / total) * 100) : 0 }
  }

  // Inicia el modo tutorial en cualquiera de los 6 pasos, desde su primer
  // sub-paso pendiente — generaliza lo que antes solo existía para el Paso 3.
  const handleIniciarPaso = (stepId: number) => {
    const step = steps.find((s) => s.id === stepId)
    const primeraPendiente = step?.subSteps.find((ss) => !ss.completed)
    if (!step || !primeraPendiente) return
    setTab('contrato')
    setTutorialMode(true)
    abrirSubPaso(stepId, primeraPendiente.id)
    apartarElCopiloto()
    // La guía sale de la plantilla del procedimiento, al instante; antes era
    // una pregunta al modelo por sub-paso (ver data/guiaSubPaso.ts).
    agregarAlChat({ role: 'ai', text: guiaDelSubPaso(step, primeraPendiente), origen: 'guia' })
  }

  // Ejecuta de verdad la acción de un sub-paso (generar/firmar si aplica y
  // marcar completado en el backend). Separado de handleActionSubStep para
  // que el botón "Confirmar Paso" (después de la revisión de IA) pueda
  // invocarlo directamente, sin volver a pasar por la compuerta de revisión.
  const ejecutarAccionSubPaso = async (
    stepId: number,
    subStepId: string,
    notas?: string,
    datos?: DatosParaGenerar,
    revision?: RevisionPaso,
    /**
     * firmar: el supervisor ya revisó ese borrador y lo firma tal cual, sin
     * regenerarlo; la huella es la del borrador que se le mostró, y va
     * siempre, para que el servidor no firme otra versión. La contraseña es
     * la reautenticación que escribió en «Revisar antes de firmar». redactarConIa
     * false: «Usar mis notas tal cual», se regenera sin pasar por el Copiloto.
     */
    opciones?: {
      firmar?: { documentoId: number; huella: string; contrasena: string }
      redactarConIa?: boolean
      /**
       * El Informe de Supervisión de otro periodo, con uno ya firmado: se hace
       * y se firma igual, pero no toca el sub-paso, que cerró el primero.
       */
      informeSiguiente?: boolean
    },
  ) => {
    // Lo que pasa con un documento formal (falta la firma, «estoy armando…»,
    // el fallo al generar o firmar) se dice en el chat del Copiloto: si estaba
    // plegado, se abre, o el botón parecía no hacer nada (punto abierto de la
    // prueba manual del APK, 14-10-2026).
    if (AI_GENERATED_DOCS.has(subStepId)) setCopilotoAbierto(true)
    const sub = steps.flatMap((s) => s.subSteps).find((ss) => ss.id === subStepId)
    if (AI_GENERATED_DOCS.has(subStepId)) {
      const doc = FORMAL_DOCS.find((d) => d.subStepId === subStepId)
      if (!doc || !contrato) return
      if (tieneFirma === false) {
        agregarAlChat({
          role: 'ai',
          text: 'Todavía no se ha obtenido su firma electrónica — solicítela al Administrador desde su panel antes de poder firmar documentos.',
        })
        return
      }
      // Si el documento de este sub-paso ya está firmado —se firmó y después
      // falló algo al refrescar, o la conexión se cortó justo después de
      // firmar—, no se intenta generar otro: el servidor lo rechaza siempre y
      // el sub-paso quedaba bloqueado para siempre. Se cierra el sub-paso.
      const yaFirmado =
        !opciones?.informeSiguiente &&
        docsContrato.some(
          (d) =>
            d.generadoPorIa &&
            d.firmaId &&
            sub?.apiId != null &&
            d.subetapaId === sub.apiId &&
            d.nombre.startsWith(doc.name),
        )
      if (!yaFirmado) {
        // Ocupado desde ya: antes se marcaba después de consultar el catálogo,
        // y en ese rato un doble clic generaba y firmaba dos veces.
        setProcesandoFirma(subStepId)
        const firmar = opciones?.firmar
        let plantilla: PlantillaDocumento | undefined
        setFaseDocumento(firmar ? 'firmando' : 'generando')
        // Antes de generar y firmar se preguntan los datos que el formato pide y
        // el contrato no tiene: firmado, el documento ya no se puede corregir.
        // Si el catálogo no responde NO se genera: seguir sin preguntar era
        // firmar con todo pendiente, justo lo que el formulario evita.
        if (!firmar) {
          try {
            plantilla = (await getPlantillasDocumento()).find((p) => p.tipo === doc.tipo)
          } catch {
            setProcesandoFirma(null)
            if (revision) setRevisionPaso(revision)
            agregarAlChat({
              role: 'ai',
              text: `No pude consultar qué datos pide «${doc.name}», así que no lo generé: firmado sin ellos ya no se podría corregir. Inténtelo de nuevo en un momento.`,
            })
            return
          }
          if (
            datos === undefined &&
            plantilla &&
            (plantilla.campos.length > 0 || (plantilla.tablas?.length ?? 0) > 0)
          ) {
            // Sin lo que recuerda el servidor el formulario sirve igual: solo
            // habrá que escribir más.
            if (!delServidor) await getDatosRecordados(contrato.id).then(setDelServidor, () => {})
            // Un borrador con el número de un informe que ya se firmó (en otro
            // equipo) es de un documento terminado: no se ofrece.
            let borrador = leerBorradorDelDocumento(contrato.id, subStepId)
            if (
              borrador &&
              doc.tipo === TIPO_INFORME &&
              yaEstaFirmado(docsContrato, numeroDeInforme(borrador.datos.informeNumero))
            ) {
              borrarBorradorDelDocumento(contrato.id, subStepId)
              borrador = null
            }
            // El sub-paso sigue ocupado mientras el formulario esté abierto.
            setDatosDocumento({
              stepId,
              subStepId,
              notas,
              plantilla,
              revision,
              borrador,
              informeSiguiente: opciones?.informeSiguiente,
            })
            return
          }
        }
        const vigia = vigilarSegundoPlano()
        try {
          if (!firmar) {
            // Redactar las observaciones con el Copiloto tarda minutos en un
            // portátil sin GPU, y el único indicio era el rótulo del botón,
            // que en el teléfono queda fuera de la pantalla. Sin notas, o en
            // un formato sin observaciones, no hay modelo y tarda segundos.
            const redactaElCopiloto = !!notas?.trim() && doc.llevaObservaciones && (opciones?.redactarConIa ?? true)
            if (redactaElCopiloto) {
              agregarAlChat({
                role: 'ai',
                text:
                  `Estoy armando «${doc.name}» y redactando sus observaciones: puede tardar varios minutos. ` +
                  'Mantenga SICOT abierto y en pantalla mientras tanto; en el teléfono, si cambia de aplicación, ' +
                  'recojo el borrador cuando vuelva. No se firmará nada sin que usted lo revise.',
              })
            }
            // Creado fuera de la petición para que el reintento lleve el mismo:
            // así el servidor entrega el borrador que ya hizo, o el que sigue
            // haciendo, en vez de redactarlo otra vez.
            const idSolicitud = idDeSolicitud()
            const generado = await repetirSiSeCorta(
              () =>
                generarDocumento(contrato.id, {
                  tipo: doc.tipo,
                  subetapaId: sub?.apiId ?? null,
                  notas: notas ?? null,
                  datos: datos?.campos ?? {},
                  tablas: datos?.tablas ?? {},
                  redactarConIa: opciones?.redactarConIa ?? true,
                  idSolicitud,
                }),
              {
                alCortarsePorSegundoPlano: () =>
                  agregarAlChat({
                    role: 'ai',
                    text: `Se cortó la conexión porque SICOT pasó a segundo plano. Recojo ahora el borrador de «${doc.name}», que el servidor siguió armando; mantenga SICOT en pantalla hasta que aparezca.`,
                  }),
                alCortarseLaConexion: () =>
                  agregarAlChat({
                    role: 'ai',
                    text: `Se cortó la conexión con el servidor mientras armaba «${doc.name}». Lo recojo en cuanto vuelva a responder.`,
                  }),
              },
            )
            // Nada se firma sin que el supervisor vea el borrador: queda sin
            // firmar y se le muestra, con sus observaciones si las lleva. Antes
            // solo se detenía cuando el Copiloto había redactado; en los demás
            // casos se firmaba directo, sin que nadie abriera el PDF, y sin la
            // huella de lo generado. El sub-paso sigue ocupado hasta que decida.
            setRevisionBorrador({
              stepId,
              subStepId,
              notas: notas ?? '',
              datos: datos ?? { campos: {}, tablas: {} },
              revision,
              documentoId: generado.id,
              huella: generado.huellaDelBorrador,
              documento: generado.numeroInforme ? `${doc.name} Nro. ${generado.numeroInforme}` : doc.name,
              nombreArchivo: generado.nombre,
              observaciones: generado.observaciones,
              redactadasConIa: generado.observacionesRedactadasConIa,
              motivoNotasTalCual: generado.motivoNotasTalCual,
              enWord: plantilla?.enWord ?? false,
              tipo: doc.tipo,
              subetapaId: sub?.apiId ?? null,
              informeSiguiente: opciones?.informeSiguiente,
            })
            return
          }
          await firmarDocumento(contrato.id, firmar.documentoId, firmar.contrasena, firmar.huella)
          borrarBorradorDelDocumento(contrato.id, subStepId)
          setBorradores((prev) => {
            const resto = { ...prev }
            delete resto[subStepId]
            return resto
          })
          setBorradoresTablas((prev) => {
            const resto = { ...prev }
            delete resto[subStepId]
            return resto
          })
          // Lo que lleva, los datos pendientes y por qué las observaciones van
          // tal cual ya se vieron en la revisión: aquí basta con decir dónde
          // quedó.
          agregarAlChat({
            role: 'ai',
            // Lo que sigue a la firma es cargarlo en el SECOP II (proceso de
            // Alex Zapata, 01-12-2026): los pasos están en Documentos, junto
            // al botón para descargarlo.
            text:
              `Firmé «${doc.name}» tal como lo revisó. Lo encuentra en Documentos: descárguelo ahí y cárguelo en ` +
              `el SECOP II, en «Ejecución del contrato»; en Documentos, «${TITULO_CARGA_EN_SECOP}» tiene los pasos.`,
          })
        } catch (e) {
          setProcesandoFirma(null)
          if (revision) setRevisionPaso(revision)
          // La firma NO se reintenta, a diferencia de la generación (que ya se
          // repitió arriba antes de llegar aquí): si la conexión se cortó, el
          // servidor puede haberla registrado igualmente. Lo honesto es decir
          // qué se estaba haciendo y qué comprobar. Hasta el 02-10-2026 todo fallo sin respuesta del
          // servidor se atribuía al «Copiloto IA», también al firmar un
          // borrador ya revisado, donde el Copiloto no interviene.
          const motivo = e instanceof ApiError ? campoQueFalla(e) : null
          const cortadoPorSegundoPlano = motivo === null && vigia.seOculto()
          const porQueSeCorto = cortadoPorSegundoPlano
            ? 'la conexión se cortó porque SICOT pasó a segundo plano, y el teléfono cierra las conexiones de las aplicaciones que no están en pantalla'
            : 'no hubo respuesta del servidor de SICOT'
          const texto = firmar
            ? motivo === null
              ? // La firma pudo registrarse aunque la respuesta se perdiera, y un
                // documento firmado no se vuelve a firmar.
                `No sé si la firma de «${doc.name}» llegó a registrarse: ${porQueSeCorto}. Revise Documentos antes de volver a firmar.`
              : `No pude firmar «${doc.name}»: ${motivo}`
            : motivo === null
              ? // Generar solo arma un borrador, que se reutiliza al repetir: no
                // hay documento repetido que temer, y nada quedó firmado.
                `No pude generar «${doc.name}»: ${porQueSeCorto}. No se firmó nada; vuelva a intentarlo` +
                (cortadoPorSegundoPlano ? ' con SICOT en pantalla mientras se genera.' : ' en un momento.')
              : `No pude generar «${doc.name}»: ${motivo}`
          agregarAlChat({ role: 'ai', text: texto })
          // La lista de documentos se refresca (al volver, si se cortó por
          // segundo plano): si el documento llegó a firmarse, el siguiente
          // intento lo encuentra y cierra el sub-paso en vez de chocar.
          if (cortadoPorSegundoPlano) void esperarPrimerPlano().then(recargarDocumentos)
          else recargarDocumentos()
          return
        } finally {
          vigia.terminar()
        }
      } else {
        agregarAlChat({
          role: 'ai',
          text: `«${doc.name}» ya estaba firmado en este sub-paso; lo marco como completado.`,
        })
      }
      setProcesandoFirma(null)
      // Fuera del try de la firma: si refrescar el registro falla, la firma ya
      // se hizo, y decir «no pude completar la firma» era falso y dejaba el
      // sub-paso sin cerrar.
      void onRefreshRegistros().catch(() => {})
      recargarDocumentos()
      // El sub-paso lo cerró el primer informe: los siguientes no lo reabren
      // ni lo vuelven a cerrar.
      if (opciones?.informeSiguiente) return
    }
    const previo = steps
    const updated = steps.map((s) =>
      s.id !== stepId
        ? s
        : { ...s, subSteps: s.subSteps.map((ss) => (ss.id === subStepId ? { ...ss, completed: true } : ss)) },
    )
    setSteps(updated)
    setFalloEnFila(null)
    // Con qué se decide lo que sigue: lo que devuelva el servidor o, si no se
    // pudo volver a leer, lo que se acaba de hacer aquí.
    let recorrido = updated
    let guardado = false

    // Persistir en el backend: el servidor recalcula porcentaje y estado de la etapa.
    // Si esta era la última subetapa del paso, además activa la primera subetapa
    // del paso siguiente — sin esto ninguna etapa posterior queda "EN_CURSO" y el
    // tutorial se queda sin poder continuar al terminar un paso.
    if (sub?.apiId && contrato) {
      try {
        // `null` es «guardado en este equipo, sin red»: el cambio está en la
        // cola y la lectura de abajo lo trae encima de la copia, rotulado
        // como pendiente de enviar (ADR-015).
        const enviado = await cambiarEstadoSubetapa(contrato.id, { id: sub.apiId, codigo: sub.id }, 'COMPLETADA')
        guardado = true
        const pasoActualizado = updated.find((s) => s.id === stepId)
        const eraUltimaDelPaso = pasoActualizado?.subSteps.every((s) => s.completed)
        if (eraUltimaDelPaso) {
          const siguientePaso = steps.find((s) => s.id === stepId + 1)
          const primeraSubSiguiente = siguientePaso?.subSteps[0]
          // Solo si sigue sin cerrar. Al sub-paso de un paso posterior se llega
          // también desde Documentos («Ir a firmar») o desde el Copiloto, así
          // que puede estar cerrado antes que este. Hasta el 21-12-2026 se
          // mandaba igual EN_CURSO, el servidor lo aceptaba como retroceso y el
          // sub-paso ya cerrado se reabría solo, con un SUBETAPA_REVERTIDA en
          // el registro que nadie había pedido.
          if (primeraSubSiguiente?.apiId && !primeraSubSiguiente.completed) {
            await cambiarEstadoSubetapa(
              contrato.id,
              { id: primeraSubSiguiente.apiId, codigo: primeraSubSiguiente.id },
              'EN_CURSO',
            )
          }
        }
        const releidas = mapEtapas(await getEtapasContrato(contrato.id))
        setSteps(releidas)
        if (releidas.length > 0) recorrido = releidas
        if (enviado === null) {
          agregarAlChat({
            role: 'ai',
            text:
              `Sin conexión con el servidor: el cierre de «${sub.label}» quedó guardado en este equipo y se ` +
              'enviará en cuanto vuelva la red. Si el servidor no lo acepta, se lo diré con el motivo.',
          })
        }
      } catch (e) {
        if (!guardado) {
          // No se guardó de verdad en el servidor — revertir el avance optimista
          // en vez de dejar un porcentaje "completado" que un refresco borraría
          // sin explicación.
          setSteps(previo)
          const mensaje = motivoDelServidor(e, 'No se pudo guardar el avance en el servidor.')
          // El que no se cerró es el que sigue abierto, no el de después.
          abrirSubPaso(stepId, subStepId)
          setFalloEnFila({
            subStepId,
            texto: `No pude registrar "${sub.label}" como completado: ${mensaje}. Vuelva a intentarlo.`,
          })
          return
        }
        // El cierre sí quedó en el servidor; lo que falló fue abrir el paso que
        // sigue o volver a leer las etapas. Decir «no pude registrarlo» era
        // falso, y volver a intentarlo no encontraba nada que hacer.
        console.error('El sub-paso se cerró, pero no se pudieron releer las etapas:', e)
      }
    }
    pasarALoQueSigue(recorrido, stepId)
  }

  // Cerrado un sub-paso, se abre el siguiente que falte: el primero sin cerrar
  // del mismo paso o, si ya no queda ninguno, el del paso que siga.
  //
  // Hasta el 31-12-2026 se avanzaba por la posición —el de debajo, estuviera
  // cerrado o no— y solo con el tutorial en marcha; al llegar al último de la
  // lista se anunciaba «Ha completado el Paso 3» aunque quedaran otros sin
  // cerrar por encima.
  const pasarALoQueSigue = (recorrido: Step[], stepId: number) => {
    const paso = recorrido.find((s) => s.id === stepId)
    const enElMismoPaso = paso?.subSteps.find((ss) => !ss.completed)
    if (paso && enElMismoPaso) {
      abrirSubPaso(stepId, enElMismoPaso.id)
      if (tutorialMode) agregarAlChat({ role: 'ai', text: guiaDelSubPaso(paso, enElMismoPaso), origen: 'guia' })
      return
    }
    setTutorialMode(false)
    const siguiente = loQueSigue(recorrido)
    agregarAlChat({
      role: 'ai',
      text: `${CIERRE_DEL_PASO[stepId] ?? `Paso ${stepId} completo.`} ${
        siguiente ? fraseDeLoQueSigue(siguiente) : CIERRE_DEL_CONTRATO
      }`,
    })
    if (siguiente) abrirSubPaso(siguiente.paso.id, siguiente.sub.id)
    else setSubPasoElegido(null)
  }

  // Punto de entrada del botón de cada sub-paso.
  //
  // Dos casos pasan antes por el Copiloto. El primero, cuando con este
  // sub-paso el paso queda completo: se le pide al supervisor que cuente qué
  // hizo en todo el paso, y la revisión de esa descripción es de apoyo. El
  // segundo, cuando el documento lleva observaciones: salen de lo que él
  // cuente, así que se le preguntan aunque al paso le falte algo por cerrar.
  //
  // «Con este el paso queda completo» se mira en el estado de los demás y no en
  // la posición de este (ver `pasarALoQueSigue`).
  const handleActionSubStep = (stepId: number, subStepId: string, sinFotosAceptado = false) => {
    const step = steps.find((s) => s.id === stepId)
    const sub = step?.subSteps.find((ss) => ss.id === subStepId)
    if (!step || !sub) return
    if (subStepId === SUBETAPA_DE_LAS_FOTOS && !sinFotosAceptado && faltanLasFotos(step)) {
      setCierreSinFotos({ stepId, subStepId })
      return
    }
    const sinCerrar = step.subSteps.filter((ss) => ss.id !== subStepId && !ss.completed)
    const formal = AI_GENERATED_DOCS.has(subStepId) ? FORMAL_DOCS.find((d) => d.subStepId === subStepId) : undefined
    if (sinCerrar.length === 0) {
      setRevisionPaso({ stepId, subStepId, listaParaConfirmar: false, documento: formal?.name })
      // La revisión espera en el chat: con el panel plegado, nada cambiaba en pantalla.
      setCopilotoAbierto(true)
      const resumenSubPasos = step.subSteps.map((ss) => `- ${ss.id} ${ss.label}`).join('\n')
      agregarAlChat({
        role: 'ai',
        text: `Antes de marcar el Paso ${stepId} como completado, cuénteme brevemente qué hizo o verificó en cada uno de estos puntos:\n${resumenSubPasos}\n\nEscriba su respuesta abajo y la reviso con usted. La revisión es de apoyo: si prefiere, confirme el paso sin ella o cancele con los botones de abajo. Si tiene una duda, pregúntela; no la tomo como su descripción.`,
      })
      return
    }
    if (formal?.llevaObservaciones) {
      setRevisionPaso({ stepId, subStepId, listaParaConfirmar: false, documento: formal.name, cierraElPaso: false })
      setCopilotoAbierto(true)
      const faltan = sinCerrar.map((ss) => `- ${ss.id} ${ss.label}`).join('\n')
      agregarAlChat({
        role: 'ai',
        text: `Cuénteme brevemente qué hizo o verificó: va en las observaciones de «${formal.name}». Escríbalo abajo y lo reviso con usted, o continúe sin observaciones con el botón.\n\nEn el Paso ${stepId} todavía están sin cerrar:\n${faltan}\n\nPuede firmar el documento ahora, pero el paso no queda completo hasta cerrarlos.`,
      })
      return
    }
    ejecutarAccionSubPaso(stepId, subStepId)
  }

  // El 3.2 son las fotos. Cerrarlo sin ninguna casi siempre es un olvido, y
  // después no se pueden volver a tomar: se pregunta, no se impide. Las del 3.1
  // también cuentan, que es donde se toman al recibir. Si no se pudo consultar
  // la lista de documentos no se afirma que falten.
  const faltanLasFotos = (step: Step) => {
    if (errorDocumentos || cargandoDocumentos) return false
    const conFotos = new Set(
      step.subSteps.filter((ss) => SUBETAPAS_CON_EVIDENCIA_FOTOGRAFICA.has(ss.id)).map((ss) => ss.apiId),
    )
    return !docsContrato.some((d) => d.tipo === 'IMAGEN' && d.subetapaId !== null && conFotos.has(d.subetapaId))
  }

  /** Lo del Paso 1 lo hicieron Contratación y Gestión: no es del supervisor corregirlo. */
  const sePuedeCorregir = (stepId: number, sub: SubStep) =>
    sub.completed &&
    stepId > 1 &&
    sub.apiId != null &&
    !AI_GENERATED_DOCS.has(sub.id) &&
    contrato?.estado !== 'FINALIZADO' &&
    contrato?.estado !== 'CANCELADO'

  // Volver a abrir un sub-paso cerrado por error. El servidor siempre lo ha
  // admitido y lo deja escrito como corrección en el registro; lo que no había
  // era un botón, y un «Marcar completado» pulsado sin querer no tenía vuelta
  // atrás. Los que terminan en un documento firmado no se reabren: la firma no
  // se deshace.
  const corregirSubPaso = async () => {
    if (!porCorregir || !contrato) return
    const { stepId, sub } = porCorregir
    if (!sub.apiId) return
    setCorrigiendo(true)
    try {
      await cambiarEstadoSubetapa(contrato.id, { id: sub.apiId, codigo: sub.id }, 'EN_CURSO')
      setSteps(mapEtapas(await getEtapasContrato(contrato.id)))
      setPorCorregir(null)
      abrirSubPaso(stepId, sub.id)
      void onRefreshRegistros().catch(() => {})
    } catch (e) {
      setPorCorregir(null)
      setFalloEnFila({
        subStepId: sub.id,
        texto: `No pude abrir otra vez el ${sub.id}: ${motivoDelServidor(e, 'el servidor no respondió')}. Vuelva a intentarlo.`,
      })
    } finally {
      setCorrigiendo(false)
    }
  }

  // Revisión de IA de la descripción del supervisor sobre lo que hizo en el
  // paso — es una revisión de apoyo basada solo en lo que el supervisor
  // describe (SICOT no verifica evidencia externa todavía); la decisión
  // final de confirmar sigue siendo del supervisor.
  //
  // Se manda solo la descripción y el número del paso: las instrucciones de
  // la revisión las arma el servidor. Antes viajaban desde aquí dentro de la
  // «pregunta», y el servidor las metía en el bloque de contenido no
  // confiable, bajo la orden de no seguir las instrucciones que trajera: un
  // modelo pequeño a veces contestaba que no podía seguirlas, y cualquiera
  // podía cambiarlas (auditoría del 02-10-2026). Tampoco va el historial: la
  // revisión es de este paso, no de la conversación.
  const revisarPaso = async (descripcion: string) => {
    if (!contrato || !revisionPaso || pensando) return
    const paso = revisionPaso.stepId
    const idSolicitud = idDeSolicitud()
    const sigueEnCurso = () => revisionEnCurso.current === idSolicitud
    revisionEnCurso.current = idSolicitud
    setRevisando(true)
    setPensando(true)
    // Desde ya, y no al llegar la revisión: si el supervisor confirma sin
    // esperarla, su descripción sigue yendo como notas del documento.
    setRevisionPaso((prev) => (prev ? { ...prev, descripcion } : prev))
    try {
      // Igual que una pregunta suelta: la revisión no cambia nada en el
      // servidor, así que si el teléfono la corta se repite al volver, con el
      // mismo idSolicitud para no pagar otra inferencia. Si mientras tanto el
      // supervisor la dejó (confirmó o canceló), no se repite.
      const respuesta = await repetirSiSeCorta(
        () =>
          sigueEnCurso()
            ? preguntarCopilotoEnVivo(contrato.id, descripcion, undefined, { idSolicitud, revisarPaso: paso }, (t) => {
                if (sigueEnCurso()) setRespuestaEnCurso(t)
              })
            : Promise.reject(new Error('Revisión abandonada')),
        {
          alCortarsePorSegundoPlano: () => {
            if (sigueEnCurso()) avisarQueSeRepite()
          },
          alCortarseLaConexion: () => {
            if (sigueEnCurso()) avisarQueSeReintenta()
          },
        },
      )
      if (sigueEnCurso()) agregarAlChat(mensajeDelCopiloto(respuesta))
    } catch (e) {
      if (!sigueEnCurso()) return
      const mensaje = porQueNoRespondio(e)
      // Unos mensajes traen su punto final y otros no; pegarle siempre uno
      // dejaba «(Ollama).. Puede confirmar».
      const frase = /[.!?]$/.test(mensaje) ? mensaje : `${mensaje}.`
      agregarAlChat({
        role: 'ai',
        text: `No pude revisar su descripción: ${frase} Puede confirmar de todas formas si está seguro, o volver a intentarlo.`,
      })
    } finally {
      // Una revisión que el supervisor dejó ya no manda: «Pensando…» se apagó
      // al dejarla, y puede haber otra pregunta en curso.
      if (sigueEnCurso()) {
        // Lo mismo que cuando el supervisor la deja, y por eso se llama ahí en
        // vez de repetir sus cuatro líneas: dentro de sigueEnCurso() el guard
        // de esa función se cumple siempre.
        dejarLaRevisionEnCurso()
        setRevisionPaso((prev) => (prev ? { ...prev, listaParaConfirmar: true } : prev))
      }
    }
  }

  // El supervisor deja la revisión en curso (confirma o cancela sin
  // esperarla). La inferencia sigue en el servidor, pero su respuesta ya no
  // se pinta: él decidió no esperarla, y una revisión que llega después de
  // cerrar el paso solo confundiría.
  const dejarLaRevisionEnCurso = () => {
    if (!revisionEnCurso.current) return
    revisionEnCurso.current = null
    setRevisando(false)
    dejarDePensar()
  }

  const confirmarRevision = () => {
    const r = revisionPaso
    dejarLaRevisionEnCurso()
    setRevisionPaso(null)
    if (!r) return
    // Sin documento de por medio, lo que sigue pasa en el contrato: el paso que
    // se abre o el motivo por el que no se pudo cerrar. Con documento, los
    // avisos de que se está armando van en el chat.
    if (!r.documento) apartarElCopiloto()
    ejecutarAccionSubPaso(r.stepId, r.subStepId, r.descripcion, undefined, r)
  }

  const cancelarRevision = (pedidoPorEscrito: boolean) => {
    const r = revisionPaso
    dejarLaRevisionEnCurso()
    setRevisionPaso(null)
    if (pedidoPorEscrito && r)
      agregarAlChat({
        role: 'ai',
        text: `De acuerdo, el ${r.subStepId} sigue abierto. Cuando quiera cerrarlo, vuelva a pulsar su botón.`,
      })
  }

  // Si el teléfono cortó la pregunta porque SICOT pasó a segundo plano, el
  // motivo no es Ollama y decirlo sería mentir: en el APK de Android el sistema
  // destruye las conexiones de la aplicación a los pocos segundos de salir de
  // ella, y una pregunta al copiloto sobre CPU dura minutos (ver
  // services/segundoPlano.ts). Se avisa y se repite al volver.
  const avisarQueSeRepite = () =>
    agregarAlChat({
      role: 'ai',
      text: 'La respuesta se cortó porque SICOT pasó a segundo plano: el teléfono cierra las conexiones de las aplicaciones que no están en pantalla. La vuelvo a pedir ahora; mantenga SICOT abierto hasta que responda.',
    })

  // La conexión se cortó por el camino (sin red un momento, o un intermediario
  // que se cansó de esperar) con SICOT en pantalla. El servidor sigue con la
  // respuesta y la guarda para el reintento, que lleva el mismo idSolicitud.
  const avisarQueSeReintenta = () =>
    agregarAlChat({
      role: 'ai',
      text: 'Se cortó la conexión con el servidor antes de que llegara la respuesta. El servidor la sigue preparando; la vuelvo a pedir en unos segundos.',
    })

  // Pregunta real al Copiloto IA (Ollama, vía CopilotoChatService en el
  // backend) — anclada a los datos reales del contrato y al estado real de
  // sus etapas. Ya no hay coincidencia de palabras clave local.
  const preguntarAlCopiloto = async (texto: string) => {
    if (!contrato || pensando) return
    setPensando(true)
    // Uno por pregunta, creado fuera de la petición para que el reintento
    // lleve el mismo: así el servidor reconoce la pregunta y no lanza otra
    // inferencia mientras la del primer intento sigue en la CPU. Lo mismo si es
    // la que acaba de dejar de esperar: recoge la respuesta que ya iba en camino.
    const dejada = preguntaDejada.current
    const idSolicitud =
      dejada?.contratoId === contrato.id && dejada.texto === texto ? dejada.idSolicitud : idDeSolicitud()
    preguntaDejada.current = null
    const espera = new AbortController()
    const senal = espera.signal
    preguntaEnCurso.current = { contratoId: contrato.id, texto, idSolicitud, espera }
    // Dejada de esperar, ya no pinta nada: puede haber otra en curso.
    const siSeEspera = (hacer: () => void) => {
      if (!senal.aborted) hacer()
    }
    try {
      const respuesta = await repetirSiSeCorta(
        () =>
          preguntarCopilotoEnVivo(contrato.id, texto, chatMsgs, { idSolicitud, senal }, (t) =>
            siSeEspera(() => setRespuestaEnCurso(t)),
          ),
        {
          alCortarsePorSegundoPlano: () => siSeEspera(avisarQueSeRepite),
          alCortarseLaConexion: () => siSeEspera(avisarQueSeReintenta),
        },
      )
      siSeEspera(() => agregarAlChat(mensajeDelCopiloto(respuesta)))
    } catch (e) {
      siSeEspera(() => agregarAlChat({ role: 'ai', text: `No pude responder: ${porQueNoRespondio(e)}` }))
    } finally {
      siSeEspera(() => {
        preguntaEnCurso.current = null
        dejarDePensar()
      })
    }
  }

  // Una pregunta abierta sobre un contrato recién abierto tarda minutos en un
  // equipo sin tarjeta gráfica, y hasta el 31-12-2026 no había cómo salirse:
  // el campo, las sugerencias y el botón de iniciar el paso quedaban bloqueados
  // hasta que respondiera o fallara.
  const dejarDeEsperar = () => {
    const pregunta = preguntaEnCurso.current
    if (!pregunta) return
    preguntaEnCurso.current = null
    preguntaDejada.current = pregunta
    pregunta.espera.abort()
    dejarDePensar()
    const alCampo = chatInput.trim() === ''
    if (alCampo) setChatInput(pregunta.texto)
    agregarAlChat({
      role: 'ai',
      origen: 'sistema',
      text: alCampo
        ? 'Listo, no espero más esa respuesta. Su pregunta quedó en el campo de abajo por si quiere volver a enviarla o cambiarla.'
        : 'Listo, no espero más esa respuesta. Puede enviar la que está escribiendo.',
    })
  }

  const sendChat = () => {
    const text = chatInput.trim()
    if (!text || pensando) return
    agregarAlChat({ role: 'user', text })
    setChatInput('')
    // Con una revisión del paso abierta, no todo lo escrito es la descripción:
    // una pregunta va al chat y «cancelar» sale (ver revisionDelPaso.ts).
    const intencion = revisionPaso ? intencionEnLaRevision(text) : 'pregunta'
    if (intencion === 'cancelar') {
      cancelarRevision(true)
    } else if (intencion === 'descripcion' && revisionPaso && !revisionPaso.listaParaConfirmar) {
      revisarPaso(text)
    } else {
      preguntarAlCopiloto(text)
    }
  }

  const quickChat = (q: string) => {
    if (pensando) return
    agregarAlChat({ role: 'user', text: q })
    preguntarAlCopiloto(q)
  }

  // Navigate to a specific sub-step from another view
  const goToSubStep = (subStepId: string, stepId: number) => {
    setTab('contrato')
    abrirSubPaso(stepId, subStepId)
    setTutorialMode(true)
    apartarElCopiloto()
  }

  // El informe del periodo que sigue, desde Documentos o desde su sub-paso. Va
  // en la pestaña del proceso porque es en el chat de ahí donde se dice cómo va
  // y qué falló.
  const siguienteInforme = contrato?.estado === 'ACTIVO' ? informeSiguiente(docsContrato) : null
  const hacerInformeSiguiente = () => {
    const doc = FORMAL_DOCS.find((d) => d.tipo === TIPO_INFORME)
    if (!doc || procesandoFirma) return
    setTab('contrato')
    abrirSubPaso(doc.step, doc.subStepId)
    void ejecutarAccionSubPaso(doc.step, doc.subStepId, undefined, undefined, undefined, { informeSiguiente: true })
  }

  // Llevar la pantalla hasta lo que se acaba de abrir.
  //
  // Sin esto, «Ir a firmar» en Documentos o «Abrir la carga de fotos» del
  // Copiloto dejaban al supervisor ante los seis pasos plegados, teniendo que
  // buscar a mano a dónde lo acababan de llevar (visto en el emulador el
  // 08-10-2026). El sub-paso se pinta DESPUÉS de expandir su paso, así que se
  // busca en el siguiente fotograma y no en el mismo. Y se olvida al llegar:
  // volver de otra pestaña no puede mover la pantalla otra vez.
  useEffect(() => {
    if (!destino || tab !== 'contrato') return
    const fotograma = requestAnimationFrame(() => {
      document.getElementById(destino.id)?.scrollIntoView({ block: destino.bloque })
      setDestino(null)
    })
    return () => cancelAnimationFrame(fotograma)
  }, [destino, tab])

  const irAPaso = (stepId: number) => {
    setTab('contrato')
    setPasosElegidos(new Set([stepId]))
    // Con el paso, lo primero que le falte: abrir el Paso 4 y ver tres filas
    // cerradas obliga a adivinar por cuál seguir.
    const paso = steps.find((s) => s.id === stepId)
    setSubPasoElegido(paso?.subSteps.find((ss) => !ss.completed)?.id ?? null)
    setDestino({ id: claveDePaso(stepId), bloque: 'nearest' })
    apartarElCopiloto()
  }

  // Lo que una respuesta del Copiloto ofrece abrir. Solo se llama cuando el
  // supervisor pulsa el botón de la acción, nunca al llegar la respuesta, y
  // reutiliza la misma navegación que el resto del panel: ninguna acción
  // firma, marca ni genera nada. Abrir el sub-paso de un documento deja al
  // supervisor ante «Firmar documento», con su revisión y su confirmación.
  const ejecutarAccionDelCopiloto = (accion: AccionCopiloto) => {
    // El paso se deduce del sub-paso («2.7» → 2) si el servidor no lo manda.
    const paso = accion.paso ?? (accion.subpaso ? Number(accion.subpaso.split('.')[0]) : null)
    const existeElSubPaso = steps.some((s) => s.id === paso && s.subSteps.some((ss) => ss.id === accion.subpaso))
    switch (accion.tipo) {
      case 'IR_A_PASO':
        if (paso) irAPaso(paso)
        return
      case 'IR_A_SUBPASO':
      case 'ABRIR_DOCUMENTO':
      case 'ABRIR_EVIDENCIA':
        if (paso && accion.subpaso && existeElSubPaso) goToSubStep(accion.subpaso, paso)
        else if (paso) irAPaso(paso)
        return
      case 'MOSTRAR_ALERTAS':
        setTab('alertas')
        return
      case 'MOSTRAR_DOCUMENTOS':
        setTab('documentos')
        return
      case 'DESCARGAR_DOCUMENTO': {
        const doc = docsContrato.find((d) => d.id === accion.documentoId)
        // Si la lista de este equipo todavía no lo tiene, se abre la vista
        // Documentos en vez de bajar a ciegas un archivo que no se puede nombrar.
        if (!contrato || !doc) {
          setTab('documentos')
          return
        }
        // Un segundo toque mientras baja un PDF de varios MB abría otro «Guardar
        // como»: la vista Documentos ya lo evitaba, el botón del chat no.
        if (descargandoDesdeElChat.current) return
        descargandoDesdeElChat.current = true
        descargarDocumento(contrato.id, doc.id, doc.nombre)
          .then((resultado) => {
            if (resultado === 'guardado')
              agregarAlChat({ role: 'ai', text: `«${doc.nombre}» quedó guardado donde usted eligió.` })
          })
          .catch((e) => {
            // El mismo motivo que en la vista Documentos: «intente de nuevo» solo
            // cuando reintentar puede arreglarlo.
            agregarAlChat({ role: 'ai', text: motivoDelFalloDeDescarga(e, `«${doc.nombre}»`) })
          })
          .finally(() => {
            descargandoDesdeElChat.current = false
          })
        return
      }
      case 'IR_A_CONFIGURACION':
        onOpenSettings()
        return
    }
  }

  // El paso que el Copiloto debe guiar ahora mismo — cualquiera de los 6, no solo el 3.
  const activeStep = steps.find((s) => s.status === 'active')

  // ── Alerta de cronograma ──
  // El cálculo NO vive aquí. Vivía: este panel repartía el plazo en seis
  // segmentos iguales y comparaba con la etapa activa, mientras el backend
  // calculaba la brecha entre plazo consumido y avance para decidir si
  // persistir una alerta. Dos algoritmos, dos definiciones de "atraso", y SICOT
  // podía decir "el paso 3 va a tiempo" en la pantalla y "brecha de 39 puntos"
  // en la bandeja del mismo contrato el mismo día.
  //
  // Ahora el cálculo está una sola vez, del lado que FR-002 declara autoridad de
  // las reglas de negocio (service/Cronograma.java), y esta pantalla lo pinta.
  const { datos: cronograma, recargar: recargarCronograma } = useRecursoDelContrato<CronogramaResponse | null>(
    contrato?.id ?? null,
    getCronograma,
    null,
  )

  // Lo que hace que dos equipos sobre el mismo contrato se vean casi al
  // instante. El sondeo solo AVISA; lo que trae el estado nuevo es esto: volver
  // a pedirle al servidor cada lectura de la pantalla, que es la única
  // autoridad sobre el expediente. Se vuelven a pedir las cuatro porque una
  // sola acción del otro equipo las mueve todas a la vez — cerrar un sub-paso
  // cambia las etapas, retira una alerta, puede dejar un documento y recalcula
  // el cronograma.
  useNovedadesDelContrato(contrato?.id ?? null, () => {
    setNovedadDelServidor((n) => n + 1)
    recargarAlertas()
    recargarDocumentos()
    recargarCronograma()
    // Los contactos de SST y las fechas de entrega: los dos sub-pasos del
    // arranque releen por este contador, igual que cuando los guarda el otro.
    setVersionDelArranque((v) => v + 1)
    // La auditoría del contrato, que es justo donde está lo que cambió: sin
    // esto la vista de Registros del otro equipo se quedaba congelada.
    void onRefreshRegistros().catch(() => {})
    // Y la ficha misma. Si Gestión cambió las fechas, el valor o el
    // contratista, la cabecera y el acuerdo de entregas (que valida contra el
    // plazo) seguían con los datos de cuando se abrió la pantalla. Un fallo
    // aquí —por ejemplo, un 404 porque lo reasignaron— no es motivo para
    // tumbar el resto: la lista se pone al día al volver a la ventana.
    if (contrato) {
      getContrato(contrato.id)
        .then((c) => onContratoActualizado?.(c))
        .catch(() => {})
    }
  })

  const alertaCronograma: LiveAlert | null =
    cronograma && cronograma.semaforo !== 'SIN_DATOS'
      ? {
          id: 'cronograma-' + (cronograma.etapaActual ?? 0),
          severity: cronograma.semaforo === 'ROJO' ? 'critica' : cronograma.semaforo === 'AMARILLO' ? 'leve' : 'ok',
          text: cronograma.mensaje,
        }
      : null

  const dismiss = (id: string) => {
    setDismissed((prev) => new Set(prev).add(id))
    if (id.startsWith('api-')) {
      const apiId = Number(id.slice(4))
      marcarAlertaLeida(apiId, contrato?.id ?? null).catch((err) =>
        console.error('No se pudo marcar la alerta como leída:', err),
      )
      setAlertasApi((prev) => prev.filter((a) => a.id !== apiId))
    }
  }

  // El botón de una alerta lleva al sitio relacionado con ella, o no se
  // muestra (ver destinoDeAlerta.ts).
  const destinoDe = (tipo: TipoAlerta) => destinoDeAlerta(tipo, activeStep?.id ?? null)
  const irADestino = (destino: DestinoDeAlerta) => {
    if (destino.vista === 'documentos') setTab('documentos')
    else irAPaso(destino.paso)
  }

  // ── Barra de recorrido: una sección por paso real del contrato ──
  //
  // El color de cada sección sale del estado real: verde si el paso está
  // cerrado, el semáforo del cronograma si es el paso en curso, y gris si
  // todavía no se ha tocado.
  const etiquetasBarra = etiquetasDeBarra(steps.map((s) => s.title))
  const stages: Stage[] = steps.map((s, indice) => {
    const total = s.subSteps.length
    const hechos = s.subSteps.filter((ss) => ss.completed).length
    const pct = total ? Math.round((hechos / total) * 100) : 0
    const enCurso = s.status === 'active'
    const state: Stage['state'] =
      pct === 100
        ? 'ok'
        : enCurso
          ? alertaCronograma?.severity === 'critica'
            ? 'critical'
            : alertaCronograma?.severity === 'leve'
              ? 'warning'
              : 'ok'
          : pct === 0
            ? 'idle'
            : 'warning'
    const detalleBase = DETALLE_PASO[s.id] ?? `${hechos} de ${total} sub-pasos cerrados en este paso.`
    return {
      key: claveDePaso(s.id),
      label: etiquetasBarra[indice],
      fullLabel: s.title,
      pct,
      state,
      detail:
        s.id === 6 && contrato?.fechaFin
          ? `${detalleBase} El contrato termina el ${formatFecha(contrato.fechaFin)}.`
          : detalleBase,
    }
  })
  const etapaActualKey = activeStep ? claveDePaso(activeStep.id) : null

  // Cifras del contrato — todas sobre el estado real de las subetapas y las
  // fechas registradas; alimentan los indicadores de la vista Contrato.
  const todosLosSubPasos = steps.flatMap((s) => s.subSteps)
  const avanceGlobal = todosLosSubPasos.length
    ? Math.round((todosLosSubPasos.filter((ss) => ss.completed).length / todosLosSubPasos.length) * 100)
    : 0
  const etapasCerradas = steps.filter((s) => s.subSteps.length > 0 && s.subSteps.every((ss) => ss.completed)).length
  const subPasosPendientesPasoActivo = activeStep ? activeStep.subSteps.filter((ss) => !ss.completed).length : 0
  // En días de calendario del Centro (ver diasHasta): con la cuenta en UTC, desde
  // las 7 de la noche la tarjeta decía un día menos que la bandeja.
  const diasDeVigencia = diasHasta(contrato?.fechaFin)

  // Las reglas de la bandeja —qué aparece, con qué severidad y en qué orden—
  // viven en components/supervisor/itemsDeLaBandeja.ts, con sus pruebas. Aquí
  // solo se le pasan los datos de este momento y a dónde lleva cada botón,
  // porque navegar sí es del panel.
  const itemsBandeja: ItemBandeja[] = itemsDeLaBandeja(
    {
      alertaCronograma,
      alertasApi,
      descartadas: dismissed,
      tieneFirma,
      pasoEnCurso: activeStep,
      documentos: docsContrato,
      errorDocumentos,
    },
    { irADestino, descartar: dismiss, irAlSubPaso: goToSubStep, recargarDocumentos },
  )

  const pendientesCriticos = itemsBandeja.filter((i) => i.severidad === 'critica').length

  // Mientras se consulta el contrato real todavía no sabemos si hay uno o no
  // — mostrar "sin contrato asignado" en ese instante sería falso.
  if (!contrato && cargandoContrato) {
    return <CargandoContratoState usuario={usuario} onLogout={onLogout} onOpenSettings={onOpenSettings} />
  }

  // La consulta falló: no se puede afirmar que no tenga contrato asignado.
  if (!contrato && errorContrato) {
    return <ErrorContratoState usuario={usuario} onLogout={onLogout} onOpenSettings={onOpenSettings} />
  }

  // Ya se consultó correctamente y no hay contrato asignado: estado vacío real.
  if (!contrato) {
    return (
      <EmptyContractState
        usuario={usuario}
        onLogout={onLogout}
        onOpenSettings={onOpenSettings}
        onStartTour={onStartTour}
      />
    )
  }

  const navGroups: NavGroup[] = [
    {
      label: 'Supervisión',
      items: [
        {
          id: 'bandeja',
          label: 'Bandeja de entrada',
          icon: <IconInbox size={17} />,
          count: itemsBandeja.length,
          countTone: pendientesCriticos > 0 ? 'alert' : 'normal',
        },
        { id: 'contrato', label: 'Contrato', icon: <IconContract size={17} /> },
      ],
    },
    {
      label: 'Seguimiento',
      items: [
        {
          id: 'alertas',
          label: 'Alertas',
          icon: <IconBell size={17} />,
          count: alertasApi.length,
          countTone: 'alert',
        },
        { id: 'documentos', label: 'Documentos', icon: <IconFileText size={17} /> },
        { id: 'registros', label: 'Registros', icon: <IconHistory size={17} /> },
      ],
    },
  ]

  return (
    <AppShell
      roleBadge="Panel Supervisor"
      groups={navGroups}
      activeId={tab}
      onNavigate={(id) => setTab(id as Tab)}
      usuario={usuario}
      onLogout={onLogout}
      onOpenSettings={onOpenSettings}
      title={TITULO_VISTA[tab].titulo}
      subtitle={`${contrato.numeroContrato} · ${TITULO_VISTA[tab].sub}`}
      barra={
        contratos.length > 1 && onSeleccionarContrato ? (
          <>
            <label htmlFor="selector-contrato" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Contrato en supervisión
            </label>
            <select
              id="selector-contrato"
              aria-label="Contrato en supervisión"
              value={contrato.id}
              onChange={(e) => onSeleccionarContrato(Number(e.target.value))}
              style={{ fontSize: 12.5, padding: '5px 8px', width: 'auto', minWidth: 220, maxWidth: 'min(100%, 460px)' }}
            >
              {/* Primero los que están en ejecución: son los que se supervisan;
                  uno sin iniciar o cancelado se puede abrir, pero no es lo que
                  se busca. Con el contratista, que es como se habla de ellos:
                  tres números que solo cambian en la mitad no dicen cuál es. */}
              {[...contratos]
                .sort((a, b) => (a.estado === 'ACTIVO' ? 0 : 1) - (b.estado === 'ACTIVO' ? 0 : 1))
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {[c.numeroContrato, c.contratista, ESTADO_EN_PALABRAS[c.estado]].filter(Boolean).join(' · ')}
                  </option>
                ))}
            </select>
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              {contratos.length} contratos asignados · {contratos.filter((c) => c.estado === 'ACTIVO').length} en
              ejecución
            </span>
          </>
        ) : undefined
      }
      actions={
        <>
          {tab === 'contrato' && (
            <button
              className="btn-ghost"
              onClick={() => setCopilotoAbierto((v) => !v)}
              title={copilotoAbierto ? 'Ocultar el panel del Copiloto' : 'Mostrar el panel del Copiloto'}
              style={{ padding: '7px 13px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <AvatarIcon id={prefs.avatarId} size={13} />
              {copilotoAbierto ? 'Ocultar copiloto' : 'Mostrar copiloto'}
            </button>
          )}
          <button
            className="btn-ghost"
            onClick={onStartTour}
            style={{ padding: '7px 13px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <IconPlay size={10} /> Tutorial
          </button>
        </>
      }
    >
      {/* ── Bandeja de entrada ── */}
      {tab === 'bandeja' && (
        <Bandeja
          nombre={usuario.nombre}
          avatarId={prefs.avatarId}
          contrato={contrato}
          steps={steps}
          // Se pasa calculado, no se recalcula dentro: es la misma cifra que la
          // barra de la vista Contrato. Dos cálculos del "mismo" porcentaje
          // acaban divergiendo, y entonces el supervisor ve dos números para lo
          // que él lee como una sola cosa.
          avanceGlobal={avanceGlobal}
          items={itemsBandeja}
          errorAlertas={errorAlertas}
          onReintentarAlertas={recargarAlertas}
          cronograma={cronograma}
          registros={registros}
          onIrAContrato={() => setTab('contrato')}
          onAbrirCopiloto={() => {
            setCopilotoAbierto(true)
            setTab('contrato')
          }}
          onIrARegistros={() => setTab('registros')}
          onContinuarPaso={handleIniciarPaso}
        />
      )}

      {/* ── Contrato ── */}
      {tab === 'contrato' && (
        <div
          className={`split-panel${copilotoAbierto ? ' con-copiloto' : ''}`}
          style={{ flex: 1, display: 'flex', overflow: 'hidden', minWidth: 0 }}
        >
          <div
            className="columna-del-contrato"
            style={{ flex: 1, overflowY: 'auto', padding: '16px 22px 26px', minWidth: 0 }}
          >
            {/* Recorrido del contrato — ocupa todo el ancho de la columna de
                  contenido, con la etapa actual marcada. */}
            <div data-tour="progreso" style={{ marginBottom: 18 }}>
              <StageJourney
                stages={stages}
                currentKey={etapaActualKey}
                overallPct={avanceGlobal}
                onStageClick={(key) => irAPaso(pasoDeClave(key))}
              />
            </div>

            {/* Etapas y sub-pasos.

                Van aquí, y no al final: es donde el supervisor trabaja. Hasta el
                31-12-2026 estaban debajo de los indicadores y de la ficha, y en
                un portátil había que bajar dos pantallas para llegar a lo que
                tocaba hacer. */}
            <SectionHeader
              eyebrow="Proceso GCCON-P-010"
              title="Etapas y sub-pasos"
              desc="Abra cada sub-paso para ver qué hacer y dónde conseguir lo que pide. SICOT arma los documentos formales con los datos del contrato; usted los revisa y los firma."
            />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 24 }}>
              {steps.length === 0 && (
                <div
                  className="card"
                  style={{ padding: '28px 20px', textAlign: 'center', fontSize: 13, color: 'var(--text-muted)' }}
                >
                  Las etapas de este contrato todavía no se han cargado desde el servidor.
                </div>
              )}
              {steps.map((step) => {
                const stats = getStats(step)
                const isOpen = pasosAbiertos.has(step.id)
                const esElPasoEnCurso = step.id === activeStep?.id
                const idCuerpo = `${claveDePaso(step.id)}-cuerpo`
                return (
                  <div
                    key={step.id}
                    id={claveDePaso(step.id)}
                    className="card"
                    style={{
                      overflow: 'hidden',
                      scrollMarginTop: 12,
                      borderColor: esElPasoEnCurso ? 'var(--accent)' : 'var(--border)',
                    }}
                  >
                    {/* Un <button>, por la regla de la ADR-021. Plegar y
                        desplegar un paso es la navegación principal del panel
                        del supervisor: con un <div onClick> no se alcanzaba
                        con el teclado, y quien no usa ratón no podía abrir
                        ningún paso del proceso. `aria-expanded` dice si está
                        abierto. El aspecto de la fila lo devuelve .step-row en
                        index.css; lo vigila la prueba de extremo a extremo
                        «los seis pasos se pueden abrir y cerrar sin ratón». */}
                    <button
                      type="button"
                      className="step-row"
                      aria-expanded={isOpen}
                      aria-controls={idCuerpo}
                      onClick={() => toggleStep(step.id)}
                    >
                      <StepCircle n={step.id} status={step.status} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div
                          style={{
                            fontSize: 14,
                            fontWeight: 600,
                            color: step.status === 'pending' ? 'var(--text-secondary)' : 'var(--text-primary)',
                            marginBottom: 5,
                          }}
                        >
                          Paso {step.id} — {step.title}
                          {esElPasoEnCurso && (
                            <span
                              style={{
                                marginLeft: 8,
                                fontSize: 11,
                                fontWeight: 700,
                                letterSpacing: '0.06em',
                                color: 'var(--on-accent)',
                                background: 'var(--accent)',
                                padding: '2px 7px',
                                borderRadius: 4,
                              }}
                            >
                              ACTIVO
                            </span>
                          )}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <ProgressBar pct={stats.pct} />
                          <span
                            style={{
                              fontSize: 11.5,
                              color: 'var(--text-muted)',
                              whiteSpace: 'nowrap',
                              fontFamily: 'var(--font-mono)',
                            }}
                          >
                            {stats.done}/{stats.total} — {stats.pct}%
                          </span>
                        </div>
                      </div>
                      <span
                        aria-hidden="true"
                        style={{
                          color: 'var(--text-muted)',
                          fontSize: 12,
                          transform: isOpen ? 'rotate(180deg)' : 'none',
                          transition: 'transform 0.2s',
                        }}
                      >
                        ▼
                      </span>
                    </button>

                    <CuerpoPlegable id={idCuerpo} abierto={isOpen} className="step-cuerpo">
                      {step.subSteps.map((ss) => {
                        const formal = AI_GENERATED_DOCS.has(ss.id)
                          ? FORMAL_DOCS.find((d) => d.subStepId === ss.id)
                          : undefined
                        const procesando = procesandoFirma === ss.id
                        const etiquetaAccion = procesando
                          ? datosDocumento?.subStepId === ss.id
                            ? 'Esperando datos…'
                            : revisionBorrador?.subStepId === ss.id
                              ? 'Revisando el borrador…'
                              : faseDocumento === 'firmando'
                                ? 'Firmando…'
                                : 'Generando…'
                          : formal
                            ? 'Firmar documento'
                            : 'Marcar completado'
                        const abierto = subPasoAbierto === ss.id
                        return (
                          <FilaDeSubPaso
                            key={ss.id}
                            sub={ss}
                            abierto={abierto}
                            esElSiguiente={sigue?.sub.id === ss.id}
                            aviso={
                              sigue && !ss.completed && step.id > sigue.paso.id
                                ? `Su contrato va en el Paso ${sigue.paso.id}. Si ya hizo este sub-paso puede registrarlo; si no, siga primero con el ${sigue.sub.id}.`
                                : undefined
                            }
                            documentoFormal={formal && { nombre: formal.name }}
                            etiquetaAccion={etiquetaAccion}
                            ocupado={procesando}
                            fallo={falloEnFila?.subStepId === ss.id ? falloEnFila.texto : undefined}
                            onAlternar={() => setSubPasoElegido(abierto ? null : ss.id)}
                            onAccion={() => handleActionSubStep(step.id, ss.id)}
                            onCorregir={
                              sePuedeCorregir(step.id, ss)
                                ? () => setPorCorregir({ stepId: step.id, sub: ss })
                                : undefined
                            }
                          >
                            {SUBETAPAS_CON_EVIDENCIA_FOTOGRAFICA.has(ss.id) && (
                              <EvidenciaFotografica
                                contratoId={contrato.id}
                                subetapaApiId={ss.apiId}
                                codigoSubetapa={ss.id}
                                onCargada={() => {
                                  void onRefreshRegistros().catch(() => {})
                                  recargarDocumentos()
                                }}
                              />
                            )}
                            {/* Los pasos del proceso real (etapa 2). Solo en el paso
                                en curso o uno abierto sin cerrar: cerrado, ya no hay
                                nada que hacer en él. */}
                            {!ss.completed && ss.documentosRequeridos === ACTA_FIRMADA_Y_ENVIO && (
                              <ActaFirmadaYEnvio
                                contratoId={contrato.id}
                                subetapaApiId={ss.apiId}
                                documentos={docsContrato}
                                onCargado={() => {
                                  // El documento ya quedó cargado: si refrescar la
                                  // bitácora falla, no es un error de la carga, y sin el
                                  // catch quedaba como rechazo suelto (rechazosSueltos.ts).
                                  void onRefreshRegistros().catch(() => {})
                                  recargarDocumentos()
                                }}
                              />
                            )}
                            {!ss.completed && HERRAMIENTA_POR_PASO[ss.label] === 'VERIFICACION_SECOP' && (
                              <VerificacionSecop contratoId={contrato.id} numeroContrato={contrato.numeroContrato} />
                            )}
                            {/* Paso 2.2: los profesionales de SST y ambiental, y el correo
                                que ya sale dirigido a ellos. A diferencia de las otras
                                herramientas, sigue con el sub-paso cerrado: el correo de
                                las fechas del 2.4 sale dirigido a estos contactos. */}
                            {HERRAMIENTA_POR_PASO[ss.label] === 'CORREO_SST' && (
                              <ContactosSstAmbiental
                                contrato={contrato}
                                version={versionDelArranque}
                                onGuardado={() => {
                                  setVersionDelArranque((v) => v + 1)
                                  // Sin red el guardado va a la cola y el registro no
                                  // se puede refrescar: no es un error de nadie.
                                  void onRefreshRegistros().catch(() => {})
                                }}
                              />
                            )}
                            {/* Paso 2.4, en el orden en que lo hace el supervisor según el
                                paso 5 de la hoja de Alex: cómo contactar al contratista, el
                                correo, el Excel de bienes y cantidades que va adjunto (al de
                                SST no se le manda el pedido) y las fechas que acuerden.
                                Las fechas siguen con el 2.4 cerrado: los recordatorios
                                llegan después y una fecha se puede mover. Van en la misma
                                posición abierto o cerrado, para que cerrar el paso no las
                                desmonte y se pierda una edición a medias. */}
                            {HERRAMIENTA_POR_PASO[ss.label] === 'CORREO_CONTRATISTA' && (
                              <>
                                {!ss.completed && (
                                  <>
                                    <ContactoDelContratista
                                      contrato={contrato}
                                      onActualizado={(c) => {
                                        onContratoActualizado?.(c)
                                        void onRefreshRegistros().catch(() => {})
                                      }}
                                    />
                                    <BorradorDeCorreo tipo="CORREO_CONTRATISTA" contrato={contrato} />
                                    <SolicitudDePedido contrato={contrato} />
                                  </>
                                )}
                                <AcuerdoDeEntregas
                                  contrato={contrato}
                                  version={versionDelArranque}
                                  onGuardado={() => {
                                    setVersionDelArranque((v) => v + 1)
                                    void onRefreshRegistros().catch(() => {})
                                  }}
                                />
                              </>
                            )}
                            {/* El informe es periódico y el sub-paso lo cierra el
                                primero: los siguientes se hacen desde aquí mismo,
                                sin reabrirlo. */}
                            {siguienteInforme && ss.id === SUB_PASO_DEL_INFORME && (
                              <div className="substep-accion">
                                <button
                                  type="button"
                                  className="btn-green"
                                  onClick={hacerInformeSiguiente}
                                  disabled={procesandoFirma !== null}
                                >
                                  {procesando ? etiquetaAccion : siguienteInforme.texto}
                                </button>
                                <span className="substep-nota">
                                  Uno por cada periodo que informe. El que ya firmó no cambia.
                                </span>
                              </div>
                            )}
                          </FilaDeSubPaso>
                        )
                      })}
                    </CuerpoPlegable>
                  </div>
                )
              })}
            </div>

            {/* Indicadores del contrato.

                Llegaron a ser cuatro y la primera era «Avance global», el
                mismo número que la barra de arriba ya muestra en grande. Verlo
                dos veces seguidas no lo refuerza: hace dudar de si son dos
                cifras distintas, así que esa se quitó. Las cuatro que quedan
                —incluido el Cronograma, que antes solo coloreaba un segmento
                de la barra sin tener cifra propia aquí— dicen cada una algo
                que la barra no dice. */}
            <div className="indicadores-del-contrato" style={{ marginBottom: 16 }}>
              <StatCard
                label="Etapas cerradas"
                value={`${etapasCerradas}/${steps.length}`}
                hint="Pasos del GCCON-P-010 completados en su totalidad"
                icon={<IconCheck size={15} />}
              />
              <StatCard
                label="Sub-pasos por cerrar"
                value={String(subPasosPendientesPasoActivo)}
                hint={activeStep ? `En el Paso ${activeStep.id} — ${activeStep.title}` : 'Sin paso en curso'}
                tone={subPasosPendientesPasoActivo > 0 ? 'warn' : 'accent'}
                icon={<IconInbox size={15} />}
              />
              <StatCard
                label="Vigencia"
                value={vigenciaEnPalabras(diasDeVigencia)}
                hint={
                  diasDeVigencia === null
                    ? 'El contrato no tiene fechas registradas'
                    : diasDeVigencia < 0
                      ? `Terminó el ${formatFecha(contrato.fechaFin)}`
                      : `Termina el ${formatFecha(contrato.fechaFin)}`
                }
                tone={diasDeVigencia !== null && diasDeVigencia < 0 ? 'danger' : 'info'}
                icon={<IconClock size={15} />}
              />
              {/* El cronograma lo calcula el backend (FR-002): hasta ahora solo
                  coloreaba un segmento de la barra de arriba y alimentaba la
                  bandeja — en esta vista no tenía una cifra propia. */}
              <StatCard
                label="Cronograma"
                value={
                  !cronograma || cronograma.semaforo === 'SIN_DATOS'
                    ? '—'
                    : cronograma.diasDeAtraso !== null && cronograma.diasDeAtraso > 0
                      ? diasEnPalabras(cronograma.diasDeAtraso)
                      : 'Al día'
                }
                hint={cronograma?.mensaje ?? 'El contrato no tiene fechas suficientes para calcular el cronograma.'}
                tone={
                  cronograma?.semaforo === 'ROJO' ? 'danger' : cronograma?.semaforo === 'AMARILLO' ? 'warn' : 'info'
                }
                icon={<IconClock size={15} />}
              />
            </div>

            {/* Ficha completa del contrato */}
            <div data-tour="contrato" style={{ marginBottom: 22 }}>
              <ContratoInfo contrato={contrato} />
            </div>

            {/* Gráficas del contrato */}
            <SectionHeader
              eyebrow="Indicadores"
              title="Tablero del contrato"
              desc="Cifras calculadas con el estado real del contrato: subetapas cerradas en el servidor, documentos efectivamente generados y las fechas registradas."
            />
            {/* Sin texto de «cargando»: el trozo pesa poco y llega en un
                instante en la red del Centro; un cartel que aparece y
                desaparece molesta más que el hueco. El `fallback` reserva el
                alto para que la página no salte al llegar. */}
            <Suspense fallback={<div style={{ minHeight: 260 }} />}>
              <ContratoGraficas steps={steps} docs={docsContrato} contrato={contrato} />
            </Suspense>
          </div>

          {/* ── Copiloto ── */}
          {/* Copiloto — columna completa, de la cabecera al pie: es una
                conversación de trabajo, no un widget, y necesita alto para que se
                lean las respuestas largas sin desplazarse a cada rato. */}
          {copilotoAbierto && (
            <PanelCopiloto
              prefs={prefs}
              contrato={contrato}
              chatMsgs={bienvenida ? [{ role: 'ai', text: bienvenida }, ...chatMsgs] : chatMsgs}
              pensando={pensando}
              respuestaEnCurso={respuestaEnCurso}
              tutorialMode={tutorialMode}
              revisionPaso={revisionPaso}
              activeStep={activeStep}
              chatInput={chatInput}
              sugerencias={sugerenciasDelPaso(activeStep)}
              onCerrar={() => setCopilotoAbierto(false)}
              onCambiarEntrada={setChatInput}
              onEnviar={sendChat}
              onDejarDeEsperar={dejarDeEsperar}
              onSugerencia={quickChat}
              onIniciarPaso={handleIniciarPaso}
              revisando={revisando}
              onConfirmarRevision={confirmarRevision}
              onCancelarRevision={() => cancelarRevision(false)}
              onAccion={ejecutarAccionDelCopiloto}
            />
          )}
        </div>
      )}

      {/* ── Alertas ── */}
      {tab === 'alertas' && (
        <VistaAlertas
          contrato={contrato}
          alertaCronograma={alertaCronograma}
          alertasApi={alertasApi}
          errorAlertas={errorAlertas}
          onReintentarAlertas={recargarAlertas}
          destinoDe={destinoDe}
          onIrA={irADestino}
        />
      )}
      {/* ── Documentos ── */}
      {tab === 'documentos' && (
        <VistaDocumentos
          contrato={contrato}
          docsContrato={docsContrato}
          cargando={cargandoDocumentos}
          error={errorDocumentos}
          onReintentar={recargarDocumentos}
          tieneFirma={tieneFirma}
          onIrASubPaso={goToSubStep}
          onInformeSiguiente={hacerInformeSiguiente}
        />
      )}

      {/* ── Registros ── */}
      {tab === 'registros' && (
        <Registros extra={registros} estado={estadoRegistros} onReintentar={onReintentarRegistros} />
      )}

      {porCorregir && (
        <Modal title={`Corregir el ${porCorregir.sub.id}`} onClose={() => setPorCorregir(null)} width={460}>
          <p style={{ fontSize: 13.5, lineHeight: 1.6, color: 'var(--text-secondary)' }}>
            Se vuelve a abrir «{porCorregir.sub.label}» para que lo corrija y lo cierre otra vez. No se borra nada de lo
            que ya cargó o registró, y la corrección queda anotada en Registros con su nombre y la fecha.
          </p>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap', marginTop: 18 }}>
            <button className="btn-ghost" onClick={() => setPorCorregir(null)} style={{ padding: '9px 16px' }}>
              Cancelar
            </button>
            <button
              className="btn-green"
              onClick={() => void corregirSubPaso()}
              disabled={corrigiendo}
              style={{ padding: '9px 16px' }}
            >
              {corrigiendo ? 'Abriendo…' : 'Abrir para corregir'}
            </button>
          </div>
        </Modal>
      )}

      {cierreSinFotos && (
        <Modal title="No ha cargado fotos" onClose={() => setCierreSinFotos(null)} width={460}>
          <p style={{ fontSize: 13.5, lineHeight: 1.6, color: 'var(--text-secondary)' }}>
            Las fotos son la prueba de qué se entregó, cuándo y dónde, y van con el Informe de Supervisión. Si las tiene
            en el teléfono, todavía puede elegirlas de la galería.
          </p>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap', marginTop: 18 }}>
            <button
              className="btn-ghost"
              onClick={() => {
                const c = cierreSinFotos
                setCierreSinFotos(null)
                handleActionSubStep(c.stepId, c.subStepId, true)
              }}
              style={{ padding: '9px 16px' }}
            >
              Cerrar sin fotos
            </button>
            <button className="btn-green" onClick={() => setCierreSinFotos(null)} style={{ padding: '9px 16px' }}>
              Cargar fotos
            </button>
          </div>
        </Modal>
      )}

      {datosDocumento && contrato && (
        <DatosDelDocumento
          plantilla={datosDocumento.plantilla}
          {...conQueAbrirElFormulario(datosDocumento)}
          notas={
            datosDocumento.plantilla.llevaObservaciones
              ? (datosDocumento.notas ?? datosDocumento.borrador?.notas ?? '')
              : undefined
          }
          fotos={docsContrato.filter((d) => d.tipo === 'IMAGEN')}
          contratoId={contrato.id}
          onGuardarBorrador={(escrito) =>
            guardarBorradorDelDocumento(contrato.id, datosDocumento.subStepId, datosDocumento.plantilla, escrito)
          }
          onCancelar={(valores, tablas, notas) => {
            const d = datosDocumento
            recordarDatos(d.plantilla, valores)
            guardarBorrador(d.subStepId, d.plantilla, valores)
            recordarTablas(d.plantilla, tablas)
            guardarBorradorTablas(d.subStepId, tablas)
            guardarBorradorDelDocumento(contrato.id, d.subStepId, d.plantilla, { datos: valores, tablas, notas })
            setDatosDocumento(null)
            setProcesandoFirma(null)
            if (d.revision) setRevisionPaso(d.revision)
          }}
          onConfirmar={(datos, tablas, notas) => {
            const d = datosDocumento
            recordarDatos(d.plantilla, datos)
            recordarTablas(d.plantilla, tablas)
            // Se guarda también aquí: si la generación falla, el siguiente
            // intento vuelve a traer la factura y el periodo. Se borra al firmar.
            guardarBorrador(d.subStepId, d.plantilla, datos)
            guardarBorradorTablas(d.subStepId, tablas)
            guardarBorradorDelDocumento(contrato.id, d.subStepId, d.plantilla, { datos, tablas, notas })
            setDatosDocumento(null)
            ejecutarAccionSubPaso(
              d.stepId,
              d.subStepId,
              notas === undefined ? d.notas : notas || undefined,
              { campos: datos, tablas },
              d.revision,
              {
                informeSiguiente: d.informeSiguiente,
              },
            )
          }}
        />
      )}

      {revisionBorrador && contrato && (
        <RevisarAntesDeFirmar
          contratoId={contrato.id}
          documentoId={revisionBorrador.documentoId}
          documento={revisionBorrador.documento}
          nombreArchivo={revisionBorrador.nombreArchivo}
          notas={revisionBorrador.notas}
          observaciones={revisionBorrador.observaciones}
          redactadasConIa={revisionBorrador.redactadasConIa}
          motivoNotasTalCual={revisionBorrador.motivoNotasTalCual}
          pedidoParaWord={
            revisionBorrador.enWord
              ? {
                  tipo: revisionBorrador.tipo,
                  subetapaId: revisionBorrador.subetapaId,
                  // Las del borrador que está leyendo, no sus notas: el Word
                  // tiene que decir lo mismo que el PDF que revisó.
                  notas: revisionBorrador.observaciones,
                  datos: revisionBorrador.datos.campos,
                  tablas: revisionBorrador.datos.tablas,
                }
              : null
          }
          onFirmar={(contrasena) => {
            const r = revisionBorrador
            setRevisionBorrador(null)
            ejecutarAccionSubPaso(r.stepId, r.subStepId, r.notas, r.datos, r.revision, {
              firmar: { documentoId: r.documentoId, huella: r.huella, contrasena },
              informeSiguiente: r.informeSiguiente,
            })
          }}
          onUsarNotas={() => {
            const r = revisionBorrador
            setRevisionBorrador(null)
            ejecutarAccionSubPaso(r.stepId, r.subStepId, r.notas, r.datos, r.revision, {
              redactarConIa: false,
              informeSiguiente: r.informeSiguiente,
            })
          }}
          onCancelar={() => {
            const r = revisionBorrador
            setRevisionBorrador(null)
            setProcesandoFirma(null)
            if (r.revision) setRevisionPaso(r.revision)
            agregarAlChat({
              role: 'ai',
              text: `No firmé «${r.documento}»: quedó como borrador sin firmar en Documentos. Cuando vuelva a firmar el paso, se genera de nuevo.`,
            })
            recargarDocumentos()
          }}
        />
      )}
    </AppShell>
  )
}
