package co.sena.sicot.ia;

import co.sena.sicot.ia.FormatoInstitucional.Encabezado;
import co.sena.sicot.ia.FormatoInstitucional.EstiloPie;
import co.sena.sicot.ia.FormatoInstitucional.Familia;
import co.sena.sicot.ia.FormatoInstitucional.Imagen;
import co.sena.sicot.ia.FormatoInstitucional.Logo;
import co.sena.sicot.ia.FormatoInstitucional.Pagina;

import java.util.List;
import java.util.Map;

/**
 * Catálogo de los documentos formales que SICOT arma para el supervisor —
 * solo los confirmados contra documentación real (ver memoria de proyecto
 * project_sicot_gccon_p010_grounded). Correcciones aplicadas respecto del guion
 * original del frontend (contractFlow.ts):
 *  - GCCON-F-030 es el Informe Final de Supervisión, no el Acta de Liquidación.
 *  - El Oficio de Pago (GRF-F-089 / "SCM") lo firma el Ordenador del gasto,
 *    no el supervisor — no se incluye aquí.
 *  - "ESUCON" no es un código de formato oficial confirmado; se modela como
 *    "Certificación de cumplimiento" sin código, pendiente de definir.
 *
 * <p>Cada entrada dice además cómo se presenta el formato real
 * ({@link FormatoInstitucional}) y qué datos del documento no están en el
 * contrato ({@link #campos}): SICOT no registra facturas, pólizas ni cédulas,
 * y el formato los pide. Las medidas salen de los formatos de la carpeta
 * «Documentos/SICOT» del PC de desarrollo, medidas el 28-09-2026.
 *
 * @param campos             datos que el documento pide y el contrato no tiene.
 *                           El supervisor puede darlos al generar; los que falten
 *                           salen como «[dato pendiente…]».
 * @param llevaObservaciones si el formato tiene un apartado donde van las notas
 *                           del supervisor. El Acta de Inicio y el certificado no
 *                           lo tienen: ahí las notas no se piden al modelo.
 * @param tablas             tablas del formato que se diligencian fila por fila
 *                           (obligaciones, amparos, órdenes de pago). Las filas
 *                           que el supervisor no dé salen como «[dato pendiente…]».
 */
public record PlantillaDocumentoIA(String clave, String codigo, String nombre, FormatoInstitucional formato,
                                   List<CampoDelDocumento> campos, boolean llevaObservaciones,
                                   List<TablaDelDocumento> tablas) {

    public PlantillaDocumentoIA(String clave, String codigo, String nombre, FormatoInstitucional formato,
                                List<CampoDelDocumento> campos, boolean llevaObservaciones) {
        this(clave, codigo, nombre, formato, campos, llevaObservaciones, List.of());
    }

    /**
     * Un dato del documento que no sale del contrato.
     *
     * @param ejemplo cómo lo escribe el formato real, para quien lo diligencia.
     * @param largo   si es un párrafo y no un dato de una línea: el formulario
     *                le da un área de texto y admite hasta {@link #MAX_LARGO}
     *                caracteres en vez de 600.
     * @param casilla si se responde marcándolo o no: marcado viaja como «SI» y
     *                sin marcar no viaja.
     */
    public record CampoDelDocumento(String clave, String etiqueta, String ejemplo, boolean opcional, boolean largo,
                                    boolean casilla) {
        public CampoDelDocumento(String clave, String etiqueta, String ejemplo) {
            this(clave, etiqueta, ejemplo, false);
        }

        public CampoDelDocumento(String clave, String etiqueta, String ejemplo, boolean opcional) {
            this(clave, etiqueta, ejemplo, opcional, false);
        }

        public CampoDelDocumento(String clave, String etiqueta, String ejemplo, boolean opcional, boolean largo) {
            this(clave, etiqueta, ejemplo, opcional, largo, false);
        }

        /**
         * Un dato que, si falta, no deja nada pendiente: se deduce (el plazo,
         * de las fechas) o solo aplica a veces (el correo del contratista, el
         * valor actual cuando hubo adiciones). El formulario no lo cuenta
         * entre los que quedarán pendientes.
         */
        static CampoDelDocumento opcional(String clave, String etiqueta, String ejemplo) {
            return new CampoDelDocumento(clave, etiqueta, ejemplo, true);
        }

        /** Algo que el supervisor hizo o no hizo. */
        static CampoDelDocumento casilla(String clave, String etiqueta) {
            return new CampoDelDocumento(clave, etiqueta, "SI", false, false, true);
        }
    }

    /** Largo máximo de un campo de párrafo; los de una línea admiten 600. */
    public static final int MAX_LARGO = 2000;

    /**
     * Una tabla del formato que se llena fila por fila.
     *
     * <p>Existe porque en el Informe Final real (CO1.PCCNTR.8426076) las
     * obligaciones ocupan diez páginas —catorce generales y dieciséis
     * específicas, cada una con su cumplimiento y su evidencia—, y SICOT solo
     * tenía una fila con «[dato pendiente]»: el documento no se podía
     * presentar tal como salía, por más datos que diera el supervisor
     * (revisión del 30-09-2026). Las obligaciones son del contrato y SICOT no
     * las registra; las escribe el supervisor, tal como están en el contrato.
     *
     * @param ayuda            qué va en la tabla, para quien la diligencia.
     * @param filasSugeridas   filas con que se abre la tabla cuando no hay nada
     *                         recordado del contrato. Solo llevan las columnas
     *                         {@code delContrato}: lo hecho en el periodo es del
     *                         supervisor.
     * @param avisoDeSugeridas de dónde salen esas filas, para que las compare
     *                         con su contrato; {@code null} si no hay.
     * @param opcional         si, sin filas, el apartado no sale en el documento
     *                         y no deja nada pendiente.
     */
    public record TablaDelDocumento(String clave, String etiqueta, String ayuda, List<ColumnaDeTabla> columnas,
                                    List<List<String>> filasSugeridas, String avisoDeSugeridas, boolean opcional) {
        public TablaDelDocumento(String clave, String etiqueta, String ayuda, List<ColumnaDeTabla> columnas) {
            this(clave, etiqueta, ayuda, columnas, List.of(), null, false);
        }
    }

    /**
     * @param delContrato si lo que se escribe en esta columna es del contrato y
     *                    se ofrece ya escrito en el siguiente documento (el
     *                    texto de la obligación), o de este documento (lo que
     *                    se hizo en el periodo, su evidencia), que no se
     *                    arrastra al siguiente: arrastrarlo es firmar el
     *                    periodo pasado como si fuera este.
     * @param admiteFotos si en la celda pueden ir fotos cargadas en el
     *                    contrato, citadas con la marca {@code [[foto:id]]}.
     */
    public record ColumnaDeTabla(String etiqueta, String ejemplo, boolean delContrato, boolean admiteFotos) {
        public ColumnaDeTabla(String etiqueta, String ejemplo, boolean delContrato) {
            this(etiqueta, ejemplo, delContrato, false);
        }
    }

    /**
     * Datos que son de UN documento —la factura del periodo, sus valores, la
     * declaración de multas— y no del contrato. El formulario no los ofrece ya
     * escritos para el siguiente documento: el «NO» de multas del informe de
     * un periodo aparecía puesto en el Informe Final y certificaba sin
     * multas el contrato entero (revisión del 28-09-2026).
     */
    private static final java.util.Set<String> POR_DOCUMENTO = java.util.Set.of(
            "informeNumero", "periodoDesde", "periodoHasta", "numeroFactura", "fechaFactura", "valorFactura",
            "valorFacturado", "valorEjecutado", "periodoSeguridadSocial", "numeroPlanilla", "fechaPlanilla",
            "multas", "actaNumero", "cantidadDevolutivos", "cantidadConsumo", "saldoPorEjecutar", "valorAObligar",
            "valorTotalPagado", "valorTotalEjecutado", "cumplimientoObjeto", "mantenimiento",
            "fechaCertificadoPagos", "terminacionAnticipada", "valorFinal", "fechaTerminacionFinal", "valorActual",
            "fechaTerminacionActual", "prorroga", "adicion", "pagosSeguridadSocial", "antecedentes", "notaDeEntrada");

    /**
     * Un dato opcional que pasa a ser necesario según otro: el valor actual
     * solo hace falta si hubo una adición, la fecha actual si hubo una
     * prórroga. Con la adición declarada y el valor vacío, el documento sale
     * con el valor pendiente, y el formulario tiene que contarlo.
     */
    private static final Map<String, String> DEPENDE_DE = Map.of(
            "valorActual", "adicion", "fechaTerminacionActual", "prorroga");

    /**
     * Si un contrato lleva varios documentos de este formato, cada uno con su
     * número: solo el Informe de Supervisión, que es periódico.
     */
    public boolean llevaNumero() {
        return "INFORME_SUPERVISION".equals(clave);
    }

    /** Si SICOT lo sabe escribir en Word: todos menos la GIL-F-010, que es una hoja de cálculo. */
    public boolean seEscribeEnWord() {
        return formato.encabezado() != Encabezado.HOJA_DE_CALCULO;
    }

    public static boolean esPorDocumento(String clave) {
        return POR_DOCUMENTO.contains(clave);
    }

    /**
     * Datos personales o bancarios: cédulas, cuentas, correos. Se piden para
     * escribir el documento y no se guardan en ningún sitio, ni en el servidor
     * ni en el equipo.
     */
    private static final java.util.Set<String> PERSONALES = java.util.Set.of(
            "cedulaSupervisor", "cedulaRepresentante", "expedicionCedulaRepresentante", "correoContratista",
            "tipoCuenta", "banco", "numeroCuenta", "titularCuenta");

    public static boolean esPersonal(String clave) {
        return PERSONALES.contains(clave);
    }

    /** La clave del dato que vuelve necesario a este, o {@code null}. */
    public static String dependeDe(String clave) {
        return DEPENDE_DE.get(clave);
    }

    /**
     * El nombre con que empieza todo Informe de Supervisión en el expediente,
     * lleve o no su número detrás. No choca con «Informe Final de Supervisión».
     */
    public static final String INFORME_DE_SUPERVISION = "Informe de Supervisión";

    private static final String GESTION_CONTRACTUAL = "GESTIÓN CONTRACTUAL";

    /** Carta con los márgenes de Word de los GCCON (2,5 cm a los lados, 3 cm arriba). */
    private static Pagina paginaGccon(float finCuerpo) {
        return new Pagina(70.9f, 70.9f, 85.05f, finCuerpo);
    }

    /** El logo del encabezado de GCCON-F-030 y GCCON-F-031: 46,65 × 44,20 pt, centrado. */
    private static final Logo LOGO_GCCON = new Logo(Imagen.VERDE, Float.NaN, 35.45f, 46.65f, 44.20f, true);

    private static final CampoDelDocumento FECHA_SUSCRIPCION =
            new CampoDelDocumento("fechaSuscripcion", "Fecha de suscripción del contrato", "14/10/2025");
    private static final CampoDelDocumento CEDULA_SUPERVISOR =
            new CampoDelDocumento("cedulaSupervisor", "Cédula del supervisor", "98.587.121");
    private static final CampoDelDocumento CEDULA_REPRESENTANTE =
            new CampoDelDocumento("cedulaRepresentante", "Cédula del representante legal", "98.587.121");
    private static final CampoDelDocumento FECHA_GARANTIAS =
            new CampoDelDocumento("fechaAprobacionGarantias", "Fecha de aprobación de las garantías", "17/06/2025");
    /**
     * El plazo pactado. Sin él, SICOT lo deduce de las fechas solo si es un
     * número exacto de meses; si no, escribe las fechas de inicio y fin.
     */
    private static final CampoDelDocumento PLAZO =
            CampoDelDocumento.opcional("plazo", "Plazo pactado del contrato", "Dos (02) meses");
    /**
     * Si hubo multas o sanciones. Es una certificación del supervisor: sin
     * ella, el documento no afirma que no las hubo.
     */
    private static final CampoDelDocumento MULTAS = new CampoDelDocumento("multas",
            "Multas o sanciones durante la ejecución (NO, o cuáles)", "NO");
    private static final CampoDelDocumento FORMA_DE_PAGO = new CampoDelDocumento("formaDePago", "Forma de pago",
            "El valor del contrato será cancelado mediante único pago según lo facturado…");
    /**
     * Prórrogas y adiciones: SICOT solo registra el valor y la fecha
     * iniciales. Con una declarada, el valor o la fecha actual los da el
     * supervisor o quedan pendientes. Los piden el Informe de Supervisión y el
     * Acta de Recibo, que hasta la auditoría del 02-10-2026 imprimía los
     * iniciales aunque el contrato tuviera adiciones o prórrogas.
     */
    private static final CampoDelDocumento PRORROGA =
            new CampoDelDocumento("prorroga", "Prórrogas del contrato", "N/A");
    private static final CampoDelDocumento ADICION =
            new CampoDelDocumento("adicion", "Adiciones al contrato", "N/A");
    private static final CampoDelDocumento VALOR_ACTUAL = CampoDelDocumento.opcional("valorActual",
            "Valor actual del contrato (si hubo adiciones)", "$25.000.000,00");
    private static final CampoDelDocumento FECHA_TERMINACION_ACTUAL = CampoDelDocumento.opcional(
            "fechaTerminacionActual", "Fecha de terminación actual (si hubo prórrogas)", "20/12/2025");

    // Las tablas comparten clave entre formatos cuando son lo mismo: las
    // obligaciones específicas del Informe de Supervisión son las del Informe
    // Final, y la póliza es una sola. Así lo escrito en un documento se ofrece
    // en el otro. Los ejemplos salen del Informe Final real del Centro.

    private static final ColumnaDeTabla EVIDENCIA = new ColumnaDeTabla("Producto o evidencia",
            "Acta de recibo del 15/09/2026 publicada en SECOP II", false, true);

    /**
     * Las obligaciones generales de un contrato real de bienes del Centro
     * (CO1.PCCNTR.10057820), que son las mismas de todos los de la vigencia.
     * Copiarlas del contrato una por una era lo más largo de hacer un informe,
     * y son texto fijo. Se copian tal cual, salvo dos erratas evidentes
     * («suscrición», «en los plazos establezca»).
     */
    private static final List<String> GENERALES_DE_2026 = List.of(
            "Ejecutar el objeto del contrato bajo las condiciones de calidad, oportunidad y obligaciones definidas en"
                    + " el proceso de contratación.",
            "Cumplir con las especificaciones técnicas del objeto presentadas en la oferta.",
            "Entregar, dentro de los tres (3) días hábiles siguientes a la suscripción del negocio jurídico, la(s)"
                    + " garantía(s) exigida en los estudios previos en los términos establecidos.",
            "Mantener, durante toda la vigencia del contrato, los precios incluidos en su oferta.",
            "Obrar con lealtad y buena fe en las distintas etapas contractuales, evitando dilaciones.",
            "Cuando se encuentre obligado, EL CONTRATISTA deberá presentar la facturación electrónica, previamente"
                    + " validada por la DIAN, como requisito para el pago de los bienes y/o servicios contratados,"
                    + " conforme con las disposiciones legales vigentes. Las facturas o cuentas de cobro"
                    + " correspondientes deberán ser presentadas según la periodicidad establecida.",
            "Responder en los plazos que establezca la entidad, los requerimientos de aclaración o de información que"
                    + " le sean formulados.",
            "Cumplir cabalmente con sus obligaciones frente al Sistema de Seguridad Social Integral y parafiscales"
                    + " (Cajas de Compensación Familiar, SENA e ICBF). En el evento de no estar obligada al pago de"
                    + " aportes parafiscales o contratación de aprendices, el contratista aportará certificación"
                    + " suscrita por el Representante legal o la persona natural. El cumplimiento de esta obligación"
                    + " es requisito indispensable para efectuar cualquier pago.",
            "Controlar la ejecución del contrato, a fin de evitar la sobre ejecución de este.",
            "Guardar la confidencialidad de toda la información que le sea entregada y que se encuentre bajo su"
                    + " custodia o que por cualquier otra circunstancia deba conocer o manipular. El desconocimiento"
                    + " de esta obligación acarreará consecuencias de índole civil, penal y/o disciplinariamente por"
                    + " los perjuicios de su divulgación y/o utilización indebida que por sí o por un tercero se cause"
                    + " a la entidad.",
            "Informar, por escrito y dentro de los 3 días hábiles siguientes a su materialización, cualquier"
                    + " eventualidad de fuerza mayor o caso fortuito que afecte la normal y correcta ejecución del"
                    + " contrato.",
            "Dar a conocer al SENA cualquier reclamación, petición, orden o similar de terceros que indirecta o"
                    + " directamente pueda tener algún efecto sobre la ejecución del contrato o sobre sus"
                    + " obligaciones.",
            "No acceder a peticiones o amenazas de quienes actuando por fuera de la ley pretendan obligarlo a hacer u"
                    + " omitir algún acto o hecho. El contratista deberá informar de tal evento al SENA, dentro de los"
                    + " 3 días hábiles siguientes a su ocurrencia, y a las autoridades competentes para que se adopten"
                    + " las medidas necesarias.",
            "Restituir al SENA, al finalizar el contrato, los elementos que haya colocado a su disposición para el"
                    + " desarrollo del objeto contractual, en caso que se hayan suministrado.",
            "El contratista deberá garantizar, durante la ejecución del contrato, el respeto por los principios de"
                    + " igualdad y no discriminación, así como propender, cuando resulte viable y acorde con el objeto"
                    + " contractual, por la inclusión de personas con discapacidad en el desarrollo de las actividades"
                    + " contratadas, en cumplimiento de lo dispuesto en el Decreto 287 de 2026.",
            "Las demás que se estimen de acuerdo con la naturaleza de la contratación.");

    /**
     * Obligaciones generales del contratista (las mismas de todo contrato de
     * bienes y servicios) en el Informe de Supervisión periódico: a
     * diferencia del Informe Final, aquí se relata lo hecho en el periodo, no
     * si se cumplió o no.
     */
    private static final TablaDelDocumento OBLIGACIONES_GENERALES = new TablaDelDocumento("obligacionesGenerales",
            "Obligaciones generales del contratista",
            "Una fila por obligación general del contrato, con lo hecho en el periodo y su evidencia. Si en el"
                    + " periodo no hizo falta, use «No se requirió en el periodo».",
            List.of(new ColumnaDeTabla("Obligación",
                            "Ejecutar el objeto del contrato bajo las condiciones de calidad, oportunidad y"
                                    + " obligaciones definidas en el proceso de contratación.", true),
                    new ColumnaDeTabla("Actividades realizadas",
                            "El proveedor cumplió con la entrega del material solicitado, se revisó cada uno de los"
                                    + " ítems y se almacenó debidamente en su lugar respectivo.", false),
                    EVIDENCIA),
            GENERALES_DE_2026.stream().map(List::of).toList(),
            "Texto usual de los contratos de 2026; compárelo con el suyo.", false);

    /** Obligaciones específicas del contrato: las del Informe de Supervisión y las del Informe Final. */
    private static final TablaDelDocumento OBLIGACIONES_ESPECIFICAS = new TablaDelDocumento("obligacionesEspecificas",
            "Obligaciones específicas del contratista",
            "Una fila por obligación específica, copiada del contrato. Las obligaciones se ofrecen ya escritas en el"
                    + " siguiente documento; las actividades y la evidencia son de este.",
            List.of(new ColumnaDeTabla("Obligación", "Proveer los bienes nuevos, libres de defectos…", true),
                    new ColumnaDeTabla("Actividades realizadas",
                            "Se verificó que los bienes entregados no tuvieran defectos ni estuvieran vencidos.", false),
                    EVIDENCIA));

    /**
     * Amparos de la garantía única. Los formatos traen una lista fija de
     * amparos, pero el Informe Final real solo relaciona los que tiene la
     * póliza: el supervisor escribe los suyos.
     */
    private static final TablaDelDocumento AMPAROS = new TablaDelDocumento("amparos",
            "Amparos de la garantía única",
            "Una fila por amparo de la póliza, con su vigencia y su valor.",
            List.of(new ColumnaDeTabla("Amparo", "Cumplimiento - Cumplimiento del contrato", true),
                    new ColumnaDeTabla("Vigencia desde", "14/10/2025", true),
                    new ColumnaDeTabla("Vigencia hasta", "16/06/2026", true),
                    new ColumnaDeTabla("Valor", "$4.000.000,00", true)));

    private static TablaDelDocumento obligacionesSiga(String clave, String etiqueta, String ejemplo,
                                                      String cumplimiento) {
        return new TablaDelDocumento(clave, etiqueta,
                "Una fila por obligación, como está en el contrato (anexo GCCON-AN-001), con cómo se cumplió.",
                List.of(new ColumnaDeTabla("Obligación", ejemplo, true),
                        new ColumnaDeTabla("Cumplimiento", cumplimiento, false),
                        new ColumnaDeTabla("Evidencia", "Planillas de seguridad social publicadas en SECOP II", false,
                                true)));
    }

    /**
     * Las obligaciones ambientales en el Informe de Supervisión: un contrato
     * de suministro no suele traerlas y el informe real no lleva el apartado,
     * así que solo sale si se escriben.
     */
    private static TablaDelDocumento soloSiElContratoLasTrae(TablaDelDocumento tabla) {
        return new TablaDelDocumento(tabla.clave(), tabla.etiqueta(),
                "Solo si su contrato trae obligaciones ambientales. Sin filas, este apartado no sale en el informe.",
                tabla.columnas(), tabla.filasSugeridas(), tabla.avisoDeSugeridas(), true);
    }

    public static final Map<String, PlantillaDocumentoIA> CATALOGO = Map.of(
            "ACTA_INICIO", new PlantillaDocumentoIA(
                    "ACTA_INICIO", "GCCON-F-018", "Acta de Inicio",
                    new FormatoInstitucional("GCCON-F-018", "V.04", "GCCON-F-018 V.04",
                            Encabezado.CLASIFICACION_CON_CASILLAS, GESTION_CONTRACTUAL, "FORMATO ACTA DE INICIO",
                            Familia.CALIBRI, 10f,
                            // El .docx ancla el logo al margen izquierdo, no al centro.
                            new Logo(Imagen.VERDE_ACTA_DE_INICIO, 267.15f, 33.75f, 41.65f, 40.75f, true),
                            new Pagina(70.9f, 70.9f, 85.05f, 728.2f),
                            new EstiloPie(Familia.ARIAL, 10f, 32.42f, Familia.ARIAL, 10f, 18.98f)),
                    List.of(PLAZO, CEDULA_SUPERVISOR, CEDULA_REPRESENTANTE,
                            new CampoDelDocumento("expedicionCedulaRepresentante",
                                    "Lugar de expedición de la cédula del representante legal", "Bello-Antioquia"),
                            FECHA_GARANTIAS,
                            CampoDelDocumento.opcional("correoContratista", "Correo del contratista",
                                    "contratista@correo.com")),
                    false),
            "INFORME_SUPERVISION", new PlantillaDocumentoIA(
                    "INFORME_SUPERVISION", "GCCON-F-031", INFORME_DE_SUPERVISION,
                    new FormatoInstitucional("GCCON-F-031", "V05", "GCCON-F-031 V05",
                            Encabezado.CLASIFICACION_EN_CELDAS, GESTION_CONTRACTUAL, "INFORME DE SUPERVISIÓN",
                            Familia.CALIBRI, 11f, LOGO_GCCON, paginaGccon(706.95f),
                            new EstiloPie(Familia.CALIBRI, 11f, 55.5f, Familia.CALIBRI, 11f, 40.1f)),
                    List.of(FECHA_SUSCRIPCION, PLAZO, FORMA_DE_PAGO, PRORROGA, ADICION, VALOR_ACTUAL,
                            FECHA_TERMINACION_ACTUAL,
                            new CampoDelDocumento("informeNumero", "Número del informe de supervisión", "01"),
                            new CampoDelDocumento("periodoDesde", "Inicio del periodo del informe", "01/09/2026"),
                            new CampoDelDocumento("periodoHasta", "Fin del periodo del informe", "30/09/2026"),
                            new CampoDelDocumento("aseguradora", "Aseguradora de la garantía", "SEGUROS MUNDIAL"),
                            new CampoDelDocumento("numeroPoliza", "Número de la póliza", "CVA-100010967"),
                            new CampoDelDocumento("certificadoAnexo", "Certificado o anexo de la póliza",
                                    "Anexo 01 - 360029848"),
                            new CampoDelDocumento("fechaExpedicionPoliza", "Fecha de expedición de la póliza",
                                    "14/10/2025"),
                            FECHA_GARANTIAS,
                            new CampoDelDocumento("numeroFactura", "Número de la factura del periodo", "FE 547"),
                            new CampoDelDocumento("valorFacturado", "Valor facturado en el periodo", "$39.400.634,00"),
                            new CampoDelDocumento("valorEjecutado", "Valor ejecutado acumulado", "$39.400.634,00"),
                            new CampoDelDocumento("periodoSeguridadSocial", "Periodo de seguridad social reportado",
                                    "Septiembre 2026"),
                            new CampoDelDocumento("numeroPlanilla", "Número de la planilla de seguridad social",
                                    "9471802315"),
                            new CampoDelDocumento("fechaPlanilla", "Fecha de pago de la planilla", "10/09/2026"),
                            CampoDelDocumento.opcional("notaDeEntrada",
                                    "Nota de entrada del almacén (número y fecha)", "196130 del 20/11/2026"),
                            MULTAS,
                            CampoDelDocumento.casilla("antecedentes",
                                    "¿Consultó los antecedentes del contratista?")),
                    true,
                    List.of(OBLIGACIONES_GENERALES, OBLIGACIONES_ESPECIFICAS,
                            obligacionesSiga("sigaSst", "Obligaciones de seguridad y salud en el trabajo (SIGA)",
                                    "Relación del personal que ingresa a las instalaciones con su pago de seguridad"
                                            + " social.", "El contratista suministró el pago de la seguridad social."),
                            soloSiElContratoLasTrae(obligacionesSiga("sigaAmbiental",
                                    "Obligaciones ambientales (SIGA)",
                                    "Acreditar un programa de recolección y gestión de residuos de los productos"
                                            + " suministrados.", "El contratista acreditó el programa en la etapa"
                                            + " precontractual.")),
                            AMPAROS)),
            "ACTA_RECIBO", new PlantillaDocumentoIA(
                    "ACTA_RECIBO", "GIL-F-010", "Acta de Recibo a Satisfacción de Bienes",
                    new FormatoInstitucional("GIL-F-010", "08", null,
                            Encabezado.HOJA_DE_CALCULO, "GESTIÓN DE INFRAESTRUCTURA Y LOGÍSTICA",
                            "FORMATO ACTA DE RECIBO A SATISFACCIÓN DE BIENES", Familia.ARIAL, 5.5f,
                            null, new Pagina(50f, 50f, 40f, 760f), null),
                    List.of(new CampoDelDocumento("actaNumero", "Número del acta", "1"),
                            new CampoDelDocumento("codigoCentroCosto", "Código del centro de costo",
                                    "36-02-00-0005-920510"),
                            new CampoDelDocumento("tipoAdquisicion", "Tipo de adquisición",
                                    "CONTRATO, ORDEN DE COMPRA u OTRO"),
                            new CampoDelDocumento("tipoEntrega", "Tipo de entrega", "SUMINISTRO o UNICA ENTREGA"),
                            new CampoDelDocumento("fechaSuscripcion", "Fecha del acto administrativo (suscripción)",
                                    "15/05/2026"),
                            new CampoDelDocumento("rubroPresupuestal", "Rubro presupuestal",
                                    "C-3603-1300-20-20305C-3603025-02"),
                            ADICION, VALOR_ACTUAL, PRORROGA, FECHA_TERMINACION_ACTUAL,
                            new CampoDelDocumento("cantidadDevolutivos", "Cantidad de bienes devolutivos", "0"),
                            new CampoDelDocumento("cantidadConsumo", "Cantidad de bienes de consumo", "26"),
                            CEDULA_SUPERVISOR,
                            new CampoDelDocumento("cargoSupervisor", "Cargo del supervisor", "INSTRUCTOR")),
                    true),
            "CERTIFICACION_CUMPLIMIENTO", new PlantillaDocumentoIA(
                    "CERTIFICACION_CUMPLIMIENTO", "PENDIENTE_DE_DEFINIR", "Certificación de cumplimiento",
                    new FormatoInstitucional(null, null, null,
                            Encabezado.NINGUNO, GESTION_CONTRACTUAL, "CERTIFICACIÓN DE CUMPLIMIENTO DEL SUPERVISOR",
                            Familia.ARIAL, 12f,
                            new Logo(Imagen.NEGRO, 288.25f, 70.55f, 39.6f, 38.65f, false),
                            // El cuerpo del certificado va de 1,5 cm a 3 cm de los bordes.
                            new Pagina(42.5f, 85f, 56.7f, 735.3f), null),
                    List.of(FECHA_SUSCRIPCION,
                            new CampoDelDocumento("numeroFactura", "Número de la factura", "FE 547"),
                            new CampoDelDocumento("fechaFactura", "Fecha de la factura", "03/11/2025"),
                            new CampoDelDocumento("valorFactura", "Valor de la factura", "$39.400.634,00"),
                            new CampoDelDocumento("tipoCuenta", "Tipo de cuenta bancaria", "AHORROS"),
                            new CampoDelDocumento("banco", "Banco", "BANCOLOMBIA"),
                            new CampoDelDocumento("numeroCuenta", "Número de la cuenta", "331-000072-59"),
                            new CampoDelDocumento("titularCuenta", "Titular de la cuenta",
                                    "EQUISUMINISTROS Y CONSTRUCCIONES S.A.S"),
                            new CampoDelDocumento("saldoPorEjecutar", "Saldo por ejecutar después del pago",
                                    "$59.666.893,00"),
                            new CampoDelDocumento("rubroPresupuestal", "Rubro presupuestal",
                                    "C-3603-1300-20-20305C-3603025-02 ADQUIS. DE BYS - …"),
                            new CampoDelDocumento("fuenteRecurso", "Fuente del recurso (REC)", "NACION"),
                            new CampoDelDocumento("usoPresupuestal", "Nombre de uso presupuestal",
                                    "OTROS MUEBLES NCP"),
                            new CampoDelDocumento("codigoUsoPresupuestal", "Código de uso presupuestal",
                                    "A-02-02-01-003-008-01"),
                            new CampoDelDocumento("valorAObligar", "Valor a obligar", "$21.628.500,00")),
                    false),
            "INFORME_FINAL", new PlantillaDocumentoIA(
                    "INFORME_FINAL", "GCCON-F-030", "Informe Final de Supervisión",
                    new FormatoInstitucional("GCCON-F-030", "V05", "GCCON-F-030 V05",
                            Encabezado.PROCESO_Y_CLASIFICACION, GESTION_CONTRACTUAL, "INFORME FINAL DE SUPERVISIÓN",
                            Familia.CALIBRI, 11f, LOGO_GCCON, paginaGccon(712f),
                            new EstiloPie(Familia.CALIBRI, 11f, 54.4f, Familia.CALIBRI, 10f, 39.9f)),
                    List.of(FECHA_SUSCRIPCION, PLAZO, CEDULA_REPRESENTANTE, FORMA_DE_PAGO,
                            new CampoDelDocumento("numeroCdp", "Número del certificado de disponibilidad presupuestal",
                                    "11125"),
                            new CampoDelDocumento("fechaCdp", "Fecha del certificado de disponibilidad presupuestal",
                                    "07/02/2025"),
                            new CampoDelDocumento("valorFinal", "Valor final del negocio jurídico", "$20.000.000,00"),
                            new CampoDelDocumento("fechaTerminacionFinal", "Fecha de terminación final", "20/12/2025"),
                            new CampoDelDocumento("terminacionAnticipada", "Fecha de terminación anticipada",
                                    "No aplica"),
                            new CampoDelDocumento("valorTotalPagado", "Valor total pagado", "$19.989.620,00"),
                            new CampoDelDocumento("valorTotalEjecutado", "Valor total ejecutado", "$19.989.620,00"),
                            new CampoDelDocumento("apoyoSupervision", "Apoyo a la supervisión",
                                    "Yeison Dariel Zapata Monsalve"),
                            new CampoDelDocumento("fechaDesignacion", "Fecha de designación de la supervisión",
                                    "16/10/2025"),
                            new CampoDelDocumento("aseguradora", "Aseguradora de la garantía", "SEGUROS MUNDIAL"),
                            new CampoDelDocumento("numeroPoliza", "Número de la póliza", "CVA-100010967"),
                            new CampoDelDocumento("certificadoAnexo", "Certificado o anexo de la póliza",
                                    "Anexo 01 - 360029848"),
                            new CampoDelDocumento("fechaExpedicionPoliza", "Fecha de expedición de la póliza",
                                    "14/10/2025"),
                            FECHA_GARANTIAS,
                            new CampoDelDocumento("fechaCertificadoPagos", "Fecha del certificado de desembolsos",
                                    "16/03/2026"),
                            new CampoDelDocumento("cumplimientoObjeto",
                                    "¿El contratista cumplió el objeto a satisfacción? (SI / NO / PARCIALMENTE)", "SI"),
                            MULTAS,
                            // El 2.5 es una certificación propia: antes se deducía
                            // del cumplimiento del objeto y certificaba pagos que
                            // nadie había declarado (auditoría del 02-10-2026).
                            new CampoDelDocumento("pagosSeguridadSocial",
                                    "¿El contratista cumplió con los pagos de seguridad social durante la ejecución?"
                                            + " (SI / NO, o la certificación)", "SI"),
                            new CampoDelDocumento("mantenimiento",
                                    "¿Los bienes requieren revisiones o mantenimientos periódicos? (SI / NO)", "NO")),
                    true,
                    List.of(new TablaDelDocumento("obligacionesGenerales", "Obligaciones del contrato",
                                    "Una fila por obligación general del contrato, copiada del contrato, con si se"
                                            + " cumplió y su evidencia.",
                                    List.of(new ColumnaDeTabla("Obligación",
                                                    "Ejecutar el objeto del contrato bajo las condiciones de calidad,"
                                                            + " oportunidad y obligaciones definidas en el proceso de"
                                                            + " contratación.", true),
                                            new ColumnaDeTabla("¿Cumplió? (SI CUMPLIO / NO / PARCIALMENTE / NO SE"
                                                    + " REQUIRIÓ EL CUMPLIMIENTO)", "SI CUMPLIO", false),
                                            EVIDENCIA)),
                            OBLIGACIONES_ESPECIFICAS,
                            obligacionesSiga("sigaSst", "Obligaciones de seguridad y salud en el trabajo (SIGA)",
                                    "Relación del personal que ingresa a las instalaciones con su pago de seguridad"
                                            + " social.", "El contratista suministró el pago de la seguridad social."),
                            obligacionesSiga("sigaAmbiental", "Obligaciones ambientales (SIGA)",
                                    "Acreditar un programa de recolección y gestión de residuos de los productos"
                                            + " suministrados.", "El contratista acreditó el programa en la etapa"
                                            + " precontractual."),
                            AMPAROS,
                            new TablaDelDocumento("ordenesDePago", "Órdenes de pago",
                                    "Una fila por orden de pago del certificado de desembolsos del SIIF. Deben sumar"
                                            + " el valor total pagado.",
                                    List.of(new ColumnaDeTabla("Número de orden de pago", "70614726", false),
                                            new ColumnaDeTabla("Fecha de pago", "11/03/2026", false),
                                            new ColumnaDeTabla("Valor de pago", "$16.798.000,00", false))))));
}
