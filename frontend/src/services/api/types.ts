// Tipos de la API del backend SICOT — espejo de los DTO de co.sena.sicot.dto.
// Fuente de verdad: el backend (Spring Boot, puerto 8080).

export type Rol = 'ADMINISTRADOR' | 'GESTION' | 'SUPERVISOR'
export type EstadoContrato = 'BORRADOR' | 'ACTIVO' | 'SUSPENDIDO' | 'FINALIZADO' | 'CANCELADO'
export type EstadoEtapa = 'PENDIENTE' | 'EN_CURSO' | 'COMPLETADA'
export type EstadoSubetapa = 'PENDIENTE' | 'EN_CURSO' | 'COMPLETADA'
export type TipoDocumento = 'PDF' | 'DOCX' | 'XLSX' | 'IMAGEN' | 'OTRO'
export type EstadoDocumento = 'PENDIENTE' | 'APROBADO' | 'RECHAZADO'
export type PrioridadAlerta = 'ALTA' | 'MEDIA' | 'BAJA'
export type TipoAlerta =
  | 'VENCIMIENTO'
  | 'DOCUMENTO'
  | 'FACTURA'
  | 'FIRMA'
  | 'IA'
  | 'SECOP'
  | 'RECORDATORIO'
  | 'SOLICITUD'
  | 'RECHAZADO'
  | 'CRONOGRAMA'

// ─── Auth ────────────────────────────────────────────────────────────────────

export interface LoginRequest {
  email: string
  password: string
}

export interface AuthResponse {
  token: string
  usuarioId: number
  nombre: string
  email: string
  rol: Rol
  /** La contraseña la puso otra persona: el servidor no responde nada más hasta que se cambie. */
  contrasenaTemporal?: boolean
}

// ─── Usuarios ────────────────────────────────────────────────────────────────

export interface CrearUsuarioRequest {
  nombre: string
  email: string
  password: string
  telefono: string
  rol: Rol
}

export interface ActualizarUsuarioRequest {
  nombre: string
  email: string
  /** Opcional: si viene, reemplaza la contraseña actual (8 a 100 caracteres). */
  password?: string
  telefono: string
  rol: Rol
}

export interface CambiarEstadoUsuarioRequest {
  activo: boolean
}

export interface EnviarCredencialesRequest {
  password: string
}

export interface EnviarCredencialesResponse {
  enviado: boolean
  error: string | null
}

export interface UsuarioResponse {
  id: number
  nombre: string
  email: string
  telefono: string | null
  rol: Rol
  activo: boolean
  fechaCreacion: string
}

// ─── Firmas electrónicas ─────────────────────────────────────────────────────

export interface CrearFirmaRequest {
  usuarioId: number
}

export interface CambiarEstadoFirmaRequest {
  activa: boolean
}

export interface MiFirmaResponse {
  tieneFirmaActiva: boolean
  firmaId: string | null
}

export interface FirmaResponse {
  id: number
  usuarioId: number
  usuarioNombre: string
  usuarioEmail: string
  firmaId: string
  activa: boolean
  asignadoPorId: number | null
  asignadoPorNombre: string | null
  fechaAsignacion: string
}

// ─── Contratos ───────────────────────────────────────────────────────────────

export interface CrearContratoRequest {
  numeroContrato: string
  objeto: string
  valor: number
  fechaInicio: string | null
  fechaFin: string | null
  supervisorId: number | null
  // Identificación real (Acta de Inicio / Informe de Supervisión SENA) — opcionales
  tipoContrato?: string | null
  contratista?: string | null
  contratistaNit?: string | null
  representanteLegal?: string | null
  lugarEjecucion?: string | null
  numeroRegistroPresupuestal?: string | null
  fechaRegistroPresupuestal?: string | null
  centroCosto?: string | null
  /**
   * El plazo PACTADO, tal como lo escribe el acta («Tres (03) meses»): no es la
   * diferencia entre las fechas. Y la fecha en que la entidad aprobó las
   * garantías. Los dos los piden el Informe GCCON-F-031, el Acta GIL-F-010 y la
   * certificación, que antes los pedían a mano en cada documento.
   */
  plazo?: string | null
  fechaAprobacionGarantias?: string | null
  // Del acto de designación (GCCON-F-032) y del acta de inicio — opcionales
  enlaceSecop?: string | null
  apoyoSupervision?: string | null
  fechaDesignacion?: string | null
  correoContratista?: string | null
  /** Del registro de proveedores del SECOP II: el acta no lo trae. */
  telefonoContratista?: string | null
}

/**
 * Cuerpo de `PUT /api/contratos/{id}` — la corrección de los datos generales.
 *
 * Es un reemplazo completo, no un parche: el backend asigna todos estos campos
 * con lo que llegue, así que un campo omitido se guarda como null. Quien lo use
 * tiene que mandar siempre el contrato entero, no solo lo que cambió.
 *
 * No lleva `supervisorId`: el supervisor se cambia con
 * `PATCH /api/contratos/{id}/supervisor`, que es lo único que avisa al
 * supervisor nuevo.
 */
export interface ActualizarContratoRequest {
  numeroContrato: string
  objeto: string
  valor: number
  fechaInicio: string | null
  fechaFin: string | null
  tipoContrato?: string | null
  contratista?: string | null
  contratistaNit?: string | null
  representanteLegal?: string | null
  lugarEjecucion?: string | null
  numeroRegistroPresupuestal?: string | null
  fechaRegistroPresupuestal?: string | null
  centroCosto?: string | null
  /**
   * El plazo PACTADO, tal como lo escribe el acta («Tres (03) meses»): no es la
   * diferencia entre las fechas. Y la fecha en que la entidad aprobó las
   * garantías. Los dos los piden el Informe GCCON-F-031, el Acta GIL-F-010 y la
   * certificación, que antes los pedían a mano en cada documento.
   */
  plazo?: string | null
  fechaAprobacionGarantias?: string | null
  // De la designación (GCCON-F-032) y del acta. El PUT reemplaza el contrato
  // entero: si no viajan, se guardan vacíos.
  enlaceSecop?: string | null
  apoyoSupervision?: string | null
  fechaDesignacion?: string | null
  /**
   * Correo y teléfono son la excepción a «se guarda vacío»: sin el campo, el
   * backend conserva el que había, porque también los llena el supervisor
   * desde el registro de proveedores del SECOP II. Una cadena vacía los borra.
   */
  correoContratista?: string | null
  telefonoContratista?: string | null
}

export interface CambiarEstadoContratoRequest {
  estado: EstadoContrato
}

export interface ContratoResponse {
  id: number
  numeroContrato: string
  objeto: string
  valor: number
  fechaInicio: string
  fechaFin: string
  estado: EstadoContrato
  supervisorId: number | null
  supervisorNombre: string | null
  supervisorEmail: string | null
  tipoContrato: string | null
  contratista: string | null
  contratistaNit: string | null
  representanteLegal: string | null
  lugarEjecucion: string | null
  numeroRegistroPresupuestal: string | null
  fechaRegistroPresupuestal: string | null
  centroCosto: string | null
  plazo: string | null
  fechaAprobacionGarantias: string | null
  enlaceSecop: string | null
  apoyoSupervision: string | null
  fechaDesignacion: string | null
  correoContratista: string | null
  /** Teléfono del contratista: el paso 5 de la hoja de Alex lo pide junto al correo. */
  telefonoContratista?: string | null
  fechaCreacion: string
}

/**
 * Poner un supervisor en un contrato escribiendo su correo, aunque todavía no
 * tenga cuenta en SICOT. El teléfono se pide porque el usuario lo lleva como
 * dato obligatorio; por ahí no se le manda nada.
 */
export interface InvitarSupervisorRequest {
  nombre: string
  email: string
  telefono: string
}

export interface InvitacionDeSupervisorResponse {
  contrato: ContratoResponse
  /** La cuenta nació con esta asignación. Falso si el supervisor ya estaba en SICOT. */
  cuentaCreada: boolean
  /** El correo con el usuario y la clave salió de verdad. */
  credencialesEnviadas: boolean
  /**
   * La clave recién generada, solo cuando se creó la cuenta y el correo NO
   * pudo salir. Es la única vez que viaja: si la pantalla no la muestra, la
   * cuenta queda creada y nadie sabe con qué entrar.
   */
  claveParaEntregar: string | null
  detalle: string
}

// ─── Etapas / Subetapas ──────────────────────────────────────────────────────

export interface ActualizarEstadoSubetapaRequest {
  estado: EstadoSubetapa
}

/** Qué es un sub-paso, para qué sirve y dónde se consigue lo que pide. */
export interface ExplicacionSubetapa {
  queEs: string
  paraQue: string
  /** null si el sub-paso no pide nada de fuera de SICOT. */
  deDondeSale: string | null
}

export interface SubetapaResponse {
  id: number
  codigo: string
  nombre: string
  descripcion: string
  estado: EstadoSubetapa
  responsable: string
  /** Lo que hay que cargar antes de cerrar el paso; hoy solo 'ACTA_FIRMADA_Y_ENVIO'. */
  documentosRequeridos?: string | null
  /** null en los sub-pasos de contratos anteriores al proceso actual. */
  explicacion?: ExplicacionSubetapa | null
}

export interface EtapaResponse {
  id: number
  numero: number
  nombre: string
  estado: EstadoEtapa
  porcentaje: number
  subEtapas: SubetapaResponse[]
}

// ─── Documentos ──────────────────────────────────────────────────────────────

export interface DocumentoResponse {
  id: number
  contratoId: number
  subetapaId: number | null
  /** Entrada del catálogo institucional que el documento representa. null si no es la instancia de un formato oficial. */
  formatoId: number | null
  /** Código del formato institucional (GCCON-F-031, GCCON-F-018…). null si no tiene formato asociado. */
  formatoCodigo: string | null
  /** Nombre del formato institucional. null si no tiene formato asociado. */
  formatoNombre: string | null
  nombre: string
  tipo: TipoDocumento
  estado: EstadoDocumento
  tamanioBytes: number | null
  generadoPorIa: boolean
  firmaId: string | null
  fechaFirma: string | null
  /** Huella SHA-256 registrada al firmar. null si el documento no está firmado. */
  firmaHashSha256: string | null
  /** Quién firmó. null si no está firmado. */
  firmadoPorNombre: string | null
  subidoPorNombre: string | null
  fechaSubida: string
  /** Cuándo se tomó la foto, según su EXIF. null si no es una foto o no trae el dato. */
  capturaFecha: string | null
  /** Dónde se tomó la foto, según su GPS. Las dos o ninguna; null si no trae el dato. */
  capturaLatitud: number | null
  capturaLongitud: number | null
  /**
   * Número del Informe de Supervisión con dos cifras («01»), el único documento
   * del que un contrato lleva varios. null en los demás; uno firmado sin número
   * es de antes del 31-12-2026 y cuenta como el 01.
   */
  numeroInforme?: string | null
  /** Último día (AAAA-MM-DD) del periodo que cubre el informe, si se dio. */
  periodoHasta?: string | null
}

/**
 * Estado de integridad de un documento firmado — el backend recalcula el
 * SHA-256 del contenido y lo compara con la huella registrada al firmar.
 *
 * NO_VERIFICABLE no significa "está bien": son documentos firmados antes de que
 * el sistema registrara la huella, y su integridad no se puede confirmar ni
 * descartar. Debe mostrarse distinto de INTEGRO.
 */
export type EstadoIntegridad = 'INTEGRO' | 'ALTERADO' | 'SIN_FIRMA' | 'NO_VERIFICABLE'

/**
 * Firma criptográfica de SICOT sobre el documento (V31). CLAVE_NO_RECONOCIDA:
 * la firma corresponde, pero con una clave que el servidor no reconoce como de
 * SICOT. INVALIDA ya viene con el documento en ALTERADO.
 */
export type EstadoFirmaCriptografica = 'VALIDA' | 'INVALIDA' | 'CLAVE_NO_RECONOCIDA' | 'SIN_FIRMA'

/** Sello de tiempo RFC 3161 de una autoridad externa sobre esa firma (V31). */
export type EstadoSelloDeTiempo = 'VALIDO' | 'INVALIDO' | 'SIN_SELLO'

export interface VerificacionIntegridadResponse {
  documentoId: number
  nombre: string
  estado: EstadoIntegridad
  hashRegistrado: string | null
  hashActual: string | null
  firmaId: string | null
  fechaFirma: string | null
  firmadoPorNombre: string | null
  mensaje: string
  // Opcionales: un servidor anterior a V31 no los envía, y la app de
  // escritorio y el APK pueden hablar con uno.
  firmaCriptografica?: EstadoFirmaCriptografica
  firmaAlgoritmo?: string | null
  firma?: string | null
  clavePublica?: string | null
  huellaClave?: string | null
  selloDeTiempo?: EstadoSelloDeTiempo
  selloFecha?: string | null
  selloAutoridad?: string | null
  selloToken?: string | null
}

// ─── IA (Ollama local) ────────────────────────────────────────────────────────

export interface ExtraccionContratoResponse {
  idContrato: string | null
  objeto: string | null
  proveedor: string | null
  nit: string | null
  representanteLegal: string | null
  valor: string | null
  vigenciaInicio: string | null
  vigenciaFin: string | null
  lugarEjecucion: string | null
  registroPresupuestal: string | null
  tipoContrato: string | null
  enlaceSecop?: string | null
  supervisorDesignado?: string | null
  apoyoSupervision?: string | null
  fechaDesignacion?: string | null
  correoContratista?: string | null
  /** Ningún documento del contrato lo trae: sale del registro de proveedores del SECOP II. */
  telefonoContratista?: string | null
  /** El plazo PACTADO, como lo escribe el acta: «Tres (03) meses». */
  plazo?: string | null
  /** AAAA-MM-DD: cuándo aprobó la entidad las garantías (fila del acta de inicio). */
  fechaAprobacionGarantias?: string | null
  /** AAAA-MM-DD: la que el acta escribe junto al número del registro presupuestal. */
  fechaRegistroPresupuestal?: string | null
  /** Campos que el documento no traía y se tomaron de los datos abiertos del SECOP II. */
  completadoDesdeSecop?: string[]
  // Opcionales: la app de escritorio y el APK pueden hablar con un servidor
  // anterior al 31-12-2026, que no los envía.
  /** Qué es cada archivo, en el orden en que se enviaron. */
  documentos?: DocumentoLeido[]
  /** Lo que el documento y el SECOP II dicen distinto. */
  diferenciasConSecop?: { campo: string; documento: string; secop: string }[]
  consultaSecop?: 'CONSULTADO' | 'NO_PUBLICADO' | 'SIN_CONEXION' | 'SIN_NUMERO'
}

export type TipoDeDocumentoLeido =
  | 'ACTA_INICIO'
  | 'CONTRATO'
  | 'DESIGNACION'
  | 'NOTIFICACION'
  | 'ESTUDIO_PREVIO'
  | 'FACTURA'
  | 'NOTA_ENTRADA'
  | 'INFORME_SUPERVISION'
  | 'INFORME_FINAL'
  | 'ACTA_RECIBO'
  | 'PLANILLA_SEGURIDAD_SOCIAL'
  | 'POLIZA'
  | 'NO_RECONOCIDO'

export interface DocumentoLeido {
  nombre: string
  tipo: TipoDeDocumentoLeido
  /** El código impreso del formato («GCCON-F-018»), si lo trae. */
  codigo: string | null
  version: string | null
  leido: boolean
  /** Por qué no se leyó o no aportó nada, para seguir a «porque». */
  motivo: string | null
  aportaDatos: boolean
}

/** Una entrada del catálogo de formatos institucionales (solo lo que se usa). */
export interface FormatoDocumentalResponse {
  id: number
  codigo: string
}

// ─── Verificación contra el SECOP II (datos abiertos) ────────────────────────

export interface FichaSecop {
  idContrato: string | null
  objeto: string | null
  estado: string | null
  proveedor: string | null
  documentoProveedor: string | null
  representanteLegal: string | null
  valor: number | null
  duracion: string | null
  fechaFirma: string | null
  fechaFin: string | null
  inicioLiquidacion: string | null
  finLiquidacion: string | null
  /** El expediente se archiva bajo este identificador, no bajo el del contrato. */
  procesoDeCompra: string | null
  supervisor: string | null
  ordenadorDelGasto: string | null
  modalidad: string | null
  tipoContrato: string | null
  obligacionAmbiental: boolean | null
  valorFacturado: number | null
  valorPagado: number | null
  valorPendienteDePago: number | null
  enlaceProceso: string | null
}

export interface VerificacionSecopResponse {
  disponible: boolean
  motivo: string | null
  consultadoEn: string
  enlaceProceso: string | null
  ficha: FichaSecop | null
  diferencias: { campo: string; enSicot: string; enSecop: string }[]
  documentos: { nombre: string; tamanoBytes: number | null; fechaCarga: string | null; url: string | null }[]
  /**
   * Por qué no hay índice del expediente, cuando no hay. Los datos abiertos del
   * SECOP no publican los archivos de los contratos nuevos, así que esto llega
   * casi siempre y hay que mostrarlo: una lista vacía en silencio dejaba al
   * supervisor sin saber si el contrato no tiene expediente o si la fuente no
   * lo cubre.
   */
  avisoDocumentos: string | null
  garantias: {
    aseguradora: string | null
    numero: string | null
    tipo: string | null
    valor: number | null
    vigenteHasta: string | null
    estado: string | null
  }[]
  /**
   * El contratista como está inscrito en el registro de proveedores del SECOP
   * II: de ahí sale el teléfono que el acta no trae. Solo datos de la empresa.
   * Ausente en servidores anteriores al 22-10-2026.
   */
  contactoProveedor?: ProveedorSecop | null
}

/**
 * Solo teléfono y correo, lo que pide el paso 5. Ni la dirección ni los datos
 * del representante: con un contratista persona natural son su domicilio y sus
 * datos personales. Los dos vienen ya normalizados, o null si el registro no
 * publica uno utilizable.
 */
export interface ProveedorSecop {
  nombre: string | null
  nit: string | null
  telefono: string | null
  correo: string | null
}

export interface GenerarDocumentoRequest {
  tipo: string
  subetapaId: number | null
  /**
   * Lo que el supervisor escribió sobre lo que hizo en el paso. El backend lo
   * usa para el apartado de observaciones del documento; sin notas, ese
   * apartado queda marcado como pendiente en vez de inventarse.
   */
  notas?: string | null
  /**
   * Datos del documento que el contrato no tiene —factura, póliza, cédulas…—,
   * por clave (ver `PlantillaDocumento.campos`). Los que falten salen en el PDF
   * como «[dato pendiente…]», en rojo, en vez de inventarse.
   */
  datos?: Record<string, string>
  /**
   * false: las observaciones van tal como el supervisor las escribió, sin
   * pasar por el Copiloto («Usar mis notas tal cual»). Sin valor, se redactan.
   */
  redactarConIa?: boolean
  /**
   * Filas de las tablas del formato (ver `PlantillaDocumento.tablas`). Una
   * tabla sin filas sale en el PDF como «[dato pendiente…]».
   */
  tablas?: TablasDelDocumento
  /**
   * Uno por documento que se pide, y el mismo en su reintento tras un corte: el
   * servidor entrega el borrador del primer intento en vez de redactar otro.
   */
  idSolicitud?: string
}

/**
 * El documento recién generado y cómo quedaron sus observaciones. El panel
 * muestra la redacción del Copiloto antes de firmar: ninguna comprobación
 * automática ve que cambie el sujeto de una frase, y quien firma sí.
 */
export interface DocumentoGeneradoResponse extends DocumentoResponse {
  /** El texto que quedó en el apartado de observaciones, o null si no hay. */
  observaciones: string | null
  /** Si ese texto lo redactó el Copiloto (false: son las notas tal cual). */
  observacionesRedactadasConIa: boolean
  /** Por qué van las notas tal cual cuando se pidió la redacción, o null. */
  motivoNotasTalCual: string | null
  /**
   * SHA-256 del borrador tal como quedó. Se devuelve al firmar para que se
   * firme exactamente lo que el supervisor leyó.
   */
  huellaDelBorrador: string
}

/** Un turno de la conversación previa que se le manda al Copiloto. */
export interface ChatTurno {
  rol: 'user' | 'ai'
  texto: string
}

/** Pregunta al Copiloto (POST /api/contratos/{id}/copiloto/chat). */
export interface ChatRequest {
  /** Lo que escribió el supervisor; en una revisión del paso, solo su descripción. */
  pregunta: string
  historial?: ChatTurno[]
  /**
   * Uno por pregunta, generado aquí. El reintento automático al volver de
   * segundo plano repite el mismo: el servidor reconoce la pregunta y devuelve
   * la inferencia que sigue en curso o la ya calculada, en vez de lanzar otra.
   */
  idSolicitud?: string
  /**
   * Paso (1..6) que el supervisor quiere cerrar: la petición es la revisión
   * consultiva de ese paso. Las instrucciones de la revisión las arma el
   * servidor; el cliente no las escribe.
   */
  revisarPaso?: number
}

/** Quién escribió la respuesta: SICOT con datos fijos, sin modelo, o el modelo de IA. */
export type FuenteRespuestaCopiloto = 'SISTEMA' | 'MODELO'

export type TipoAccionCopiloto =
  | 'IR_A_PASO'
  | 'IR_A_SUBPASO'
  | 'ABRIR_DOCUMENTO'
  | 'ABRIR_EVIDENCIA'
  | 'MOSTRAR_ALERTAS'
  | 'MOSTRAR_DOCUMENTOS'
  | 'DESCARGAR_DOCUMENTO'
  | 'IR_A_CONFIGURACION'

/**
 * La pantalla que el Copiloto ofrece abrir junto a su respuesta. Ninguna
 * acción firma, marca ni genera nada: solo lleva a donde el supervisor decide.
 * La interfaz la pinta como un botón con `etiqueta` y la ejecuta solo cuando
 * él lo pulsa, nunca al llegar la respuesta.
 */
export interface AccionCopiloto {
  tipo: TipoAccionCopiloto
  paso: number | null
  /** Código de la subetapa, «N.M». */
  subpaso: string | null
  /** Clave del catálogo de documentos del backend (ACTA_INICIO…). */
  documentoTipo: string | null
  /** Solo en DESCARGAR_DOCUMENTO, y de un documento que existe. */
  documentoId: number | null
  etiqueta: string
}

export interface ChatResponse {
  respuesta: string
  // Opcionales a propósito: el APK y el instalador de escritorio pueden hablar
  // con un servidor anterior al 02-10-2026, que solo manda `respuesta`.
  fuente?: FuenteRespuestaCopiloto
  accion?: AccionCopiloto | null
}

// ─── Alertas ─────────────────────────────────────────────────────────────────

export interface AlertaResponse {
  id: number
  contratoId: number
  tipo: TipoAlerta
  prioridad: PrioridadAlerta
  mensaje: string
  leida: boolean
  fechaCreacion: string
}

// ─── Registros ───────────────────────────────────────────────────────────────

export type OrigenRegistro = 'USUARIO' | 'SISTEMA' | 'AGENTE'

export interface RegistroResponse {
  id: number
  contratoId: number
  usuarioId: number | null
  usuarioNombre: string | null
  accion: string
  descripcion: string | null
  fecha: string
  // Quién produjo la entrada. Existe porque `usuarioNombre` nulo es ambiguo:
  // puede ser el sistema, o una persona cuya cuenta se borró — `usuario_id`
  // es ON DELETE SET NULL. Sin este campo, el panel atribuía al "Sistema"
  // acciones de personas que ya no están en la organización.
  origen: OrigenRegistro
  /**
   * Qué herramienta automática lo hizo, cuando `origen` es `AGENTE`; null en el
   * resto. El servidor MCP actúa con las credenciales de una cuenta real, así
   * que `usuarioNombre` sigue siendo la cuenta responsable y esto dice de quién
   * fue la mano (V26). Sin este campo, lo que hacía el MCP se leía en el
   * expediente como hecho por la persona.
   */
  agente?: string | null
  /**
   * La hora que declaró el equipo si se hizo sin red y llegó por la cola de
   * cambios (ADR-015, V24); null si se hizo con conexión. `fecha` es cuándo lo
   * recibió el servidor.
   */
  hechoSinConexionEn?: string | null
}

/**
 * Respuesta del sondeo de novedades: lo que pasó en el contrato desde la última
 * vez que este equipo preguntó.
 *
 * `ultimoId` es la marca con la que preguntar la próxima vez, y es un
 * identificador de la auditoría, no una hora: dos equipos de la misma red no
 * tienen por qué estar en hora, y así el reloj de ninguno interviene. Nunca
 * retrocede, así que se guarda tal cual.
 *
 * `novedades` viene casi siempre vacía, que es el caso para el que está hecho.
 * Cuando trae algo no se aplica: se vuelven a pedir las pantallas enteras, que
 * es lo único que el servidor garantiza.
 */
export interface NovedadesResponse {
  ultimoId: number
  novedades: RegistroResponse[]
}

// ─── Cronograma ──────────────────────────────────────────────────────────────

export type SemaforoCronograma = 'SIN_DATOS' | 'VERDE' | 'AMARILLO' | 'ROJO'

/**
 * Estado de cronograma calculado POR EL BACKEND.
 *
 * Antes el panel lo calculaba por su cuenta, con un criterio distinto al de la
 * alerta persistida: SICOT podía decir "va a tiempo" en la pantalla y
 * "atrasado 39 puntos" en la bandeja del mismo contrato. El cálculo vive ahora
 * una sola vez, del lado que FR-002 declara autoridad de las reglas de negocio.
 */
export interface CronogramaResponse {
  semaforo: SemaforoCronograma
  fraccionDePlazo: number | null
  fraccionDeAvance: number | null
  brecha: number | null
  etapaActual: number | null
  cierreEsperado: string | null
  diasDeAtraso: number | null
  mensaje: string
}

// ─── Errores (ErrorResponse del backend) ─────────────────────────────────────

export interface ErrorResponse {
  timestamp: string
  status: number
  error: string
  message: string
  path: string
  fieldErrors: Record<string, string> | null
  /** Motivo que el cliente necesita distinguir de otros con el mismo estado. */
  codigo?: string
}

// ─── Seguimiento de supervisores (Administrador) ─────────────────────────────
//
// GET /api/seguimiento/supervisores. El backend lo resuelve en un puñado de
// consultas agrupadas; armarlo aquí con los endpoints por contrato serían seis
// peticiones por contrato abierto cada vez que se abre la pestaña.

export interface DocumentoResumen {
  id: number
  contratoId: number
  /** Código de la subetapa («2.7»), o null si el documento se cargó sin subetapa. */
  subetapaCodigo: string | null
  nombre: string
  estado: EstadoDocumento
  generadoPorIa: boolean
  firmado: boolean
  fechaSubida: string
  fechaFirma: string | null
}

export interface UltimaActividad {
  contratoId: number
  fecha: string
  accion: string
  descripcion: string | null
}

/** Una fecha acordada con el contratista (sub-paso 2.4), no una entrega hecha. */
export interface ProximaEntrega {
  numero: number
  fecha: string
  descripcion: string | null
}

export interface ContratoSeguimiento {
  id: number
  numeroContrato: string
  objeto: string
  contratista: string | null
  estado: EstadoContrato
  valor: number
  fechaInicio: string | null
  fechaFin: string | null
  cronograma: CronogramaResponse | null
  subetapasCompletadas: number
  subetapasTotales: number
  etapaActual: number | null
  etapaActualNombre: string | null
  subetapaEnCurso: SubetapaResponse | null
  etapas: EtapaResponse[]
  documentos: DocumentoResumen[]
  alertasSinLeer: number
  /** Lo último que hizo una persona; los avisos automáticos de SICOT no cuentan. */
  ultimaActividad: UltimaActividad | null
  /** Días calendario desde `ultimaActividad`; null si nadie ha hecho nada en él. */
  diasSinMovimiento: number | null
  entregasAcordadas: number
  /** La primera entrega acordada que no ha pasado; null si no hay o todas pasaron. */
  proximaEntrega: ProximaEntrega | null
  /** Lo pendiente ahora mismo, de lo más urgente a lo menos. */
  queFalta: string[]
}

export interface SupervisorSeguimiento {
  id: number
  nombre: string
  email: string
  activo: boolean
  firmaVigente: boolean
  contratosFinalizados: number
  contratos: ContratoSeguimiento[]
}

/** Las cifras del avance, contadas por el servidor: son las mismas del informe en PDF. */
export interface ResumenDelSeguimiento {
  corte: string
  frase: string
  activos: number
  aTiempo: number
  enRiesgo: number
  atrasados: number
  sinDatos: number
  suspendidos: number
  borradores: number
  sinSupervisor: number
  supervisoresSinFirma: number
  pasosSinDocumento: number
}

export interface SeguimientoResponse {
  supervisores: SupervisorSeguimiento[]
  contratosSinSupervisor: ContratoSeguimiento[]
  resumen: ResumenDelSeguimiento
  /** Los contratos por id, de lo que más atención pide a lo que menos. */
  ordenDeAtencion: number[]
  generadoEn: string
}

/** Un documento formal que SICOT arma y los datos que pide que el contrato no tiene (GET /api/ia/plantillas). */
export interface PlantillaDocumento {
  tipo: string
  codigo: string
  nombre: string
  /** Si el formato tiene un apartado donde van las notas del supervisor. */
  llevaObservaciones: boolean
  /**
   * `opcional`: si falta no deja nada pendiente (se deduce de otros datos o no
   * siempre aplica). `dependeDe`: el opcional pasa a obligatorio cuando ese
   * otro dato dice que sí (con una adición, el valor actualizado). `porDocumento`:
   * cambia en cada documento (número de informe, factura…), así que no se
   * recuerda para el siguiente. `largo`: es un párrafo (el cumplimiento del
   * SIGA), no un dato de una línea. `casilla`: se marca o no («¿Consultó los
   * antecedentes?») y viaja como «SI». `personal`: cédula, cuenta o correo, que
   * no se guarda ni en el servidor ni en el equipo.
   */
  campos: Array<{
    clave: string
    etiqueta: string
    ejemplo: string
    opcional: boolean
    dependeDe: string | null
    porDocumento: boolean
    largo?: boolean
    casilla?: boolean
    personal?: boolean
  }>
  /**
   * Tablas del formato que se llenan fila por fila (obligaciones, amparos,
   * órdenes de pago). En cada columna, `delContrato` dice si lo escrito es del
   * contrato (el texto de la obligación) y se ofrece en el siguiente documento,
   * o de este (lo hecho en el periodo) y no se arrastra. Opcional para tolerar
   * un backend anterior al 30-09-2026, que no las enviaba.
   */
  tablas?: Array<{
    clave: string
    etiqueta: string
    ayuda: string
    /** `admiteFotos`: la celda de evidencia, donde caben fotos del contrato (ver fotosDeLaCelda.ts). */
    columnas: Array<{ etiqueta: string; ejemplo: string; delContrato: boolean; admiteFotos?: boolean }>
    /** Filas para empezar cuando no hay nada escrito de antes (las obligaciones generales de siempre). */
    filasSugeridas?: string[][]
    /** Qué decir junto a las sugeridas: que se comparen con el contrato propio. */
    avisoDeSugeridas?: string | null
    /** Sin filas, el apartado no sale en el documento: que esté vacía no deja nada pendiente. */
    opcional?: boolean
  }>
  /** Si el borrador se puede descargar en Word (POST …/documentos/borrador-word). */
  enWord?: boolean
}

/** Lo que ya se escribió del contrato al hacer documentos anteriores (GET …/documentos/datos-recordados). */
export interface DatosDeDocumentosResponse {
  datos: Record<string, string>
  tablas: TablasDelDocumento
}

/** Filas de las tablas de un documento, por clave de tabla; cada fila, sus celdas en el orden de las columnas. */
export type TablasDelDocumento = Record<string, string[][]>

// ─────────── Solicitud de pedido al contratista (paso 2.4) ───────────

/** Una fila del pedido, como la verá el contratista en el Excel adjunto. */
export interface ItemDeSolicitud {
  numero: number
  descripcion: string
  /** 0 significa «estaba en la oferta y no se pide», como en el formato real. */
  cantidad: number
  valorUnitario: number
  /** Cantidad × valor unitario, calculado por el backend. */
  valorTotal: number
}

/**
 * Los bienes que el supervisor le pide al contratista, con el control de
 * presupuesto del formato real (ASIGNADO · COMPROMETIDO · QUEDA).
 */
export interface SolicitudDePedidoResponse {
  items: ItemDeSolicitud[]
  /** El valor del contrato: el tope de lo que se puede pedir. */
  presupuestoAsignado: number
  comprometido: number
  /** Asignado − comprometido; negativo si el pedido se pasa del contrato. */
  queda: number
  excedeElContrato: boolean
}

// ─────────── Arranque del contrato: pasos 2.2 y 2.4 ───────────

/** Una fecha de entrega acordada con el contratista; el número lo asigna SICOT por fecha. */
export interface EntregaAcordada {
  numero: number
  /** AAAA-MM-DD */
  fecha: string
  descripcion: string
}

/**
 * Las fechas de entrega acordadas (paso 5 de la hoja de Alex: «se establecen
 * fechas de entrega … respetando los tiempos de inicio y fin del contrato»).
 */
export interface AcuerdoDeEntregasResponse {
  entregas: EntregaAcordada[]
  /** Los límites del plazo: la pantalla no ofrece días fuera de ellos. */
  inicioDelContrato: string | null
  finDelContrato: string | null
}

export type RolDeContacto = 'SST' | 'AMBIENTAL'

/** Un profesional de SST o ambiental al que se le avisa del contrato (paso 2.2). */
export interface ContactoDelContrato {
  rol: RolDeContacto
  nombre: string | null
  correo: string
}

export interface ContactosDelContratoResponse {
  /** Primero los de SST. */
  contactos: ContactoDelContrato[]
}

/** Un correo que SICOT encontró en el estudio previo cargado: es una propuesta, no se guarda sola. */
export interface ContactoEncontrado {
  correo: string
  /** La mención de SST o ambiental más cercana antes del correo; null si no hay. */
  rolSugerido: RolDeContacto | null
  /** El fragmento del documento donde aparece, para reconocer de quién es. */
  contexto: string
}

export interface LecturaDeContactosResponse {
  encontrados: ContactoEncontrado[]
  /** Por qué no hay propuestas (documento escaneado, sin correos), o null. */
  aviso: string | null
}
