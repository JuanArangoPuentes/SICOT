package co.sena.sicot.ia;

import co.sena.sicot.dto.ia.ExtraccionContratoResponse;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Saca del texto de un contrato los campos que tienen forma regular, sin pasar
 * por el modelo de IA.
 *
 * <h2>Por qué existe</h2>
 * Es la misma lección que ADR-008 dejó escrita al retirar el modelo del motor de
 * automatizaciones —no pedirle al modelo que sostenga hechos que el código ya
 * puede calcular— aplicada ahora a la extracción de contratos.
 *
 * <p>La medición del 14 de septiembre de 2026 la justifica con números. Sobre un
 * contrato de suministro del SENA con los once campos conocidos de antemano:
 *
 * <table border="1">
 *   <caption>Aciertos y tiempo por tamaño de modelo</caption>
 *   <tr><th>Modelo</th><th>Tiempo</th><th>Aciertos</th></tr>
 *   <tr><td>qwen2.5:1.5b</td><td>48,5 s</td><td>2 de 11</td></tr>
 *   <tr><td>qwen2.5:3b</td><td>105,7 s</td><td>8 de 11</td></tr>
 *   <tr><td>qwen2.5:7b</td><td>136,7 s</td><td>10 de 11</td></tr>
 * </table>
 *
 * <p>Lo revelador no es la columna de aciertos sino <b>cuáles</b> fallaban. El
 * modelo de 3B no consiguió sacar el valor del contrato —una cifra que está
 * escrita entre paréntesis con su signo de pesos— y el de 7B devolvió el nombre
 * del representante legal con la cédula pegada detrás. Son campos con formato
 * fijo: pedirle a un modelo de lenguaje que los copie es gastar dos minutos de
 * CPU en algo que una expresión regular resuelve en menos de un milisegundo y
 * sin equivocarse.
 *
 * <h2>El objeto y el tipo, solo cuando el documento los rotula</h2>
 * Hasta el 24-09-2026 esos dos se dejaban siempre al modelo, por ser prosa y
 * clasificación. Pero cuando el documento los rotula («OBJETO …», «TIPO DE
 * CONTRATO …», «• Objeto: …», «cuyo objeto es: …») no hay nada que resumir ni
 * clasificar: hay que copiarlos. El modelo reescribía el objeto (cambió
 * «CONTRATAR» por «CONTRAER» en un acta real) y forzaba el tipo a una de sus
 * opciones. Si el documento no los rotula, siguen siendo del modelo.
 *
 * <h2>Dos formas de escribir los mismos datos</h2>
 * El contrato los redacta en prosa; el acta de inicio (GCCON-F-018) y la
 * notificación al supervisor los ponen en una tabla de etiqueta y valor. Hay
 * una familia de patrones para cada forma, y la de prosa corre primero — ver el
 * comentario que separa las dos, más abajo. Importa porque Gestión no carga el
 * contrato: carga el acta y la notificación.
 *
 * <h2>Cuando un patrón no aparece, devuelve null</h2>
 * Nunca adivina. Un campo que no está en el documento vuelve vacío y lo rellena
 * después el modelo o la persona, igual que hasta ahora. Esta clase solo puede
 * mejorar el resultado, nunca empeorarlo.
 */
@Component
public class ExtraccionDeterminista {

    /**
     * Número de proceso de SECOP II. El prefijo es estable en toda la
     * contratación estatal colombiana, que es lo que lo hace fiable aquí.
     *
     * <p>La continuación de la segunda línea existe por la tabla del formato de
     * designación GCCON-F-032: la celda es estrecha y parte el número en dos
     * renglones («CO1.PCCNTR.1005» y debajo «7820»). Sin esto el patrón casaba
     * con el primer pedazo y devolvía un número truncado —un contrato que no
     * existe— en vez de no devolver nada, que es el peor de los dos errores.
     */
    private static final Pattern NUMERO_CONTRATO =
            Pattern.compile("\\bCO1\\.PCCNTR\\.([A-Z0-9]+)(?:[ \\t]*\\n[ \\t]*([0-9]{1,8})(?![0-9A-Z]))?");

    /**
     * Comienzo del enlace del proceso en SECOP II, que trae el acto de
     * designación en su fila «Link». Solo caracteres de URL: el texto que lo
     * rodea en un PDF no debe colarse en algo que el panel ofrece para abrir.
     */
    private static final Pattern ENLACE_SECOP =
            Pattern.compile("https://community\\.secop\\.gov\\.co/[\\w\\-./?=&%#:+~]+");

    /** El renglón siguiente, por si PDFBox partió la URL al ancho de la celda. */
    private static final Pattern CONTINUACION_DE_URL =
            Pattern.compile("[ \\t]*\\n[ \\t]*([\\w\\-./?=&%#:+~]+)");

    /** Un trozo que empieza como parámetro de consulta («noticeUID=…»). */
    private static final Pattern PARAMETRO_DE_URL = Pattern.compile("&?[A-Za-z0-9_]+=.*");

    /**
     * Encabezado de la tabla del GCCON-F-032: «CONTRATO NRO. CONTRATISTA
     * OBJETO». Debajo vienen, en ese orden y sin rótulos por fila, el número
     * (a veces partido en dos renglones), el contratista y el objeto en varios
     * renglones, hasta la fila «Link».
     */
    private static final Pattern TABLA_DESIGNACION = Pattern.compile(
            "CONTRATO[ \\t]+NRO\\.?[ \\t]+CONTRATISTA[ \\t]+OBJETO[ \\t]*\\n",
            Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);

    /** El acto de designación se reconoce por su título, no por su nombre de archivo. */
    private static final Pattern ES_DESIGNACION = Pattern.compile(
            "DESIGNACI[OÓ]N[ \\t]+DE[ \\t]+SUPERVISOR", Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);

    /**
     * Las personas del encabezado «PARA» de la designación: «Alex Fernando
     * Zapata Rios (Supervisor)» y debajo «Yeison Dariel Zapata Monsalve (Apoyo
     * a la supervisión)». El rol entre paréntesis es lo que las distingue, así
     * que se exige completo: el cuerpo del formato dice «supervisor(a)» y eso no
     * debe confundirse con un nombre.
     */
    private static final Pattern SUPERVISOR_EN_DESIGNACION = Pattern.compile(
            "^[ \\t]*(?:PARA[ \\t]+)?(\\p{L}[\\p{L} ]{4,80}?)[ \\t]*\\([ \\t]*Supervisora?[ \\t]*\\)",
            Pattern.MULTILINE | Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);

    private static final Pattern APOYO_EN_DESIGNACION = Pattern.compile(
            "^[ \\t]*(?:PARA[ \\t]+)?(\\p{L}[\\p{L} ]{4,80}?)[ \\t]*\\([ \\t]*Apoyo[ \\t]+a[ \\t]+la[ \\t]+supervisi[oó]n[ \\t]*\\)",
            Pattern.MULTILINE | Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);

    /** La notificación que recuerda sus obligaciones al supervisor, anterior al GCCON-F-032. */
    private static final Pattern ES_NOTIFICACION = Pattern.compile(
            "obligaciones[ \\t]+como[ \\t]+supervisor", Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);

    /**
     * El destinatario de esa notificación, en tres renglones: «Señor / ALEX
     * FERNANDO ZAPATA RIOS / Supervisor». El nombre se exige en mayúsculas y el
     * cargo solo en su renglón: cualquier carta empieza por «Señor».
     */
    private static final Pattern DESTINATARIO_SUPERVISOR = Pattern.compile(
            "^[ \\t]*(?i:se[ñn]ora?)(?:\\([ao]\\))?[ \\t]*:?[ \\t]*\\n\\s*(\\p{Lu}[\\p{Lu} ]{5,80}?)[ \\t]*\\n\\s*"
                    + "(?i:supervisora?)(?:\\(a\\))?[ \\t]*$",
            Pattern.MULTILINE);

    /** Fila «SUPERVISOR DESIGNADO …» del Acta de Inicio GCCON-F-018 V.06. */
    private static final Pattern SUPERVISOR_ETIQUETA = Pattern.compile(
            "^[ \\t]*SUPERVISOR[ \\t]+DESIGNADO[ \\t]*:?[ \\t]*(\\S[^\\n]*)$",
            Pattern.MULTILINE | Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);

    /**
     * «Itagüí, 9 de octubre de 2026»: ciudad, coma y fecha al comienzo de una
     * línea. Solo se usa en la designación; el acta escribe «En Itagüí, el 14 de
     * octubre…», con un «el» que este patrón no admite a propósito.
     */
    private static final Pattern CIUDAD_Y_FECHA = Pattern.compile(
            "^[ \\t]*\\p{L}[\\p{L} .\\-]{2,40},[ \\t]+(\\d{1,2}[ \\t]+de[ \\t]+\\p{L}+[ \\t]+de[ \\t]+\\d{4})",
            Pattern.MULTILINE | Pattern.UNICODE_CASE);

    private static final Pattern CORREO = Pattern.compile("[\\w.+\\-]+@[\\w\\-]+(?:\\.[\\w\\-]+)+");

    /**
     * Dónde empieza a buscarse el correo del contratista: tras el rótulo del
     * contratista, su NIT o su representante legal, también a mitad de línea
     * (el .docx junta la fila de firmas en una sola). Antes se tomaba el primer
     * correo del documento que no fuera del SENA, aunque estuviera en otra
     * parte del acta.
     *
     * <p>Corrección del 18-10-2026 a lo que decía aquí: en el acta real
     * CO1.PCCNTR.7986334 el correo «seguridadsocialcres@gmail.com» va justo
     * debajo de «Representante Legal», en el bloque de firma del contratista,
     * igual que el del Lote 4. Por posición es el del contratista, y se
     * propone; si no lo es, solo Gestión puede saberlo, y por eso el formulario
     * lo pide confirmar.
     */
    private static final Pattern ANCLA_DEL_CONTRATISTA = Pattern.compile(
            "\\b(?:REPRESENTANTE\\s+LEGAL|CONTRATISTA|NIT\\.?\\s)",
            Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);

    /**
     * Cuánto texto después del ancla se mira. En el acta del Lote 4 el correo
     * está dos renglones debajo del NIT; pasado ese bloque ya es otra cosa.
     */
    private static final int ALCANCE_DEL_ANCLA = 200;

    /** «[Incluya el nombre del contratista]»: un hueco del formato, no un dato. */
    private static final Pattern MARCADOR_DE_PLANTILLA = Pattern.compile("\\[.*\\]", Pattern.DOTALL);

    /**
     * Por debajo de esto se asume que la celda partió el número: los
     * consecutivos de SECOP II rondan los ocho dígitos y ninguno real es tan
     * corto. Solo entonces se pega la línea siguiente, para no tragarse por
     * descuido un número de página que vaya debajo de un número completo.
     */
    private static final int DIGITOS_MINIMOS_CONTRATO = 7;

    /**
     * NIT del contratista.
     *
     * <p>Se ancla en «sociedad … identificada con NIT» y no se coge el primer
     * NIT del documento a propósito: en estos contratos aparece antes el del
     * propio SENA (899.999.034-1), así que el primero que se cruce es
     * sistemáticamente el equivocado.
     */
    private static final Pattern CONTRATISTA_Y_NIT = Pattern.compile(
            "sociedad\\s+(.{5,90}?),?\\s+identificad[ao]\\s+con\\s+NIT\\s+([\\d.\\-]+)",
            Pattern.CASE_INSENSITIVE | Pattern.DOTALL);

    private static final Pattern REPRESENTANTE = Pattern.compile(
            "representad[ao]\\s+legalmente\\s+por\\s+([\\p{Lu}ÁÉÍÓÚÑ\\s]{6,60}?)\\s*,",
            Pattern.CASE_INSENSITIVE);

    /**
     * Valor del contrato. Se busca la cifra en dígitos, no el importe en letras:
     * la forma canónica en estos documentos es «… PESOS ($184.750.000) M/CTE».
     */
    private static final Pattern VALOR = Pattern.compile("\\$\\s?([\\d.]{5,20})");

    /**
     * El valor cuando va en una fila de tabla y sin símbolo de peso, que es como
     * lo escribe el Acta de Inicio GCCON-F-018: «VALOR 45.900.300». Exigir el
     * «$» dejaba el campo vacío en toda acta real, aunque la cifra estuviera
     * ahí a la vista.
     */
    private static final Pattern VALOR_ETIQUETA = Pattern.compile(
            "^[ \\t]*VALOR(?:[ \\t]+(?:TOTAL|INICIAL|ACTUAL))?(?:[ \\t]+DEL[ \\t]+CONTRATO)?[ \\t]*:?[ \\t]*\\$?[ \\t]*"
                    + "(\\d[\\d.,]{4,19})",
            Pattern.MULTILINE | Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);

    /** El rótulo y la cifra con «$» en el mismo renglón, con el importe en letras por medio. */
    private static final Pattern VALOR_EN_SU_FILA = Pattern.compile(
            "^[^\\p{L}\\n]{0,6}VALOR\\b[^\\n$]{0,200}\\$[ \\t]?([\\d.,]{5,20})",
            Pattern.MULTILINE | Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);

    private static final Pattern VIGENCIA = Pattern.compile(
            "desde\\s+el\\s+(.{5,45}?)\\s+hasta\\s+el\\s+(.{5,45}?)[,.]",
            Pattern.CASE_INSENSITIVE | Pattern.DOTALL);

    /**
     * Registro presupuestal. El «No.» va como opcional a propósito: el contrato
     * escribe «Registro Presupuestal No. RP-2026-00471», pero el acta de inicio
     * escribe «Número y fecha del registro presupuestal 56725 del 17 de junio
     * de 2025», sin numeral. Exigirlo dejaba el campo vacío en toda acta.
     *
     * <p>Al soltar el numeral el patrón puede engancharse con una palabra
     * cualquiera («registro presupuestal del contrato» → «del»), así que quien
     * lo usa exige además que lo capturado traiga algún dígito.
     */
    private static final Pattern REGISTRO_PRESUPUESTAL = Pattern.compile(
            "registro\\s+presupuestal\\s*:?\\s*(?:(?:n[o°]|nro|n[uú]mero)\\.?\\s*)?([A-Z0-9\\-]+)",
            Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);

    /**
     * La fecha que el acta escribe en la misma fila que el número: «Número y
     * fecha del registro presupuestal 123726 del 14/10/2026». La pide el
     * Informe Final (GCCON-F-030) y hasta el 31-12-2026 se perdía sin avisar.
     */
    private static final Pattern FECHA_REGISTRO_PRESUPUESTAL = Pattern.compile(
            "registro\\s+presupuestal\\s*:?\\s*(?:(?:n[o°]|nro|n[uú]mero)\\.?\\s*)?[A-Z0-9\\-]*\\d[A-Z0-9\\-]*"
                    + "[ \\t]*,?[ \\t]+(?:del?|de[ \\t]+fecha)[ \\t]+([^\\n]{5,45})",
            Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);

    /**
     * Fila «LUGAR DE EJECUCIÓN …» de la tabla: el resto de la línea.
     *
     * <p>Se toma la línea entera y no «hasta el primer punto»: una dirección
     * real trae puntos de abreviatura («CALLE 63 NO. 58 B 03, BARRIO
     * CALATRAVA- ITAGÜÍ, ANTIOQUIA.») y cortar en el primero dejaba «CALLE 63
     * NO». El punto final se quita después, en {@link #lugar}.
     */
    private static final Pattern LUGAR = Pattern.compile(
            "^[ \\t]*LUGAR[ \\t]+DE[ \\t]+EJECUCI[OÓ]N[ \\t]*:?[ \\t]*(\\S[^\\n]{8,300})$",
            // Anclada al comienzo de la línea: la fila rotulada de la tabla. Una
            // mención en prosa («verificó las condiciones del lugar de
            // ejecución del contrato») no es el lugar (revisión del 24-09-2026).
            Pattern.MULTILINE | Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);

    /**
     * Cláusula «CUARTA. LUGAR DE EJECUCIÓN: Las obligaciones se ejecutarán en…»,
     * hasta el punto que cierra la frase (un punto seguido de dígitos es una
     * abreviatura, «NO. 58», y no corta). Exige los dos puntos: es lo que la
     * separa de una mención en prosa.
     */
    private static final Pattern LUGAR_CLAUSULA = Pattern.compile(
            "LUGAR\\s+DE\\s+EJECUCI[OÓ]N[ \\t]*:\\s*(.{10,200}?)\\.(?!\\s*\\d)",
            Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE | Pattern.DOTALL);

    /** «• Lugar de ejecución: …» en una línea, sin punto final. */
    private static final Pattern LUGAR_EN_LINEA = Pattern.compile(
            "^[^\\n:]{0,4}?Lugar[ \\t]+de[ \\t]+ejecuci[oó]n[ \\t]*:[ \\t]*(\\S[^\\n]*)$",
            Pattern.MULTILINE | Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);

    /**
     * «El lugar de ejecución son las instalaciones de …». Exige el verbo: sin
     * él, cualquier mención en prosa («verificó las condiciones del lugar de
     * ejecución del contrato») se tomaba por el lugar y ganaba a la fila
     * rotulada que venía después (revisión del 24-09-2026).
     */
    private static final Pattern LUGAR_EN_PROSA = Pattern.compile(
            "lugar\\s+de\\s+ejecuci[oó]n\\s+(?:del\\s+contrato\\s+)?(?:es|son|ser[aá]n?)\\s+(.{10,200}?)\\.(?!\\s*\\d)",
            Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE | Pattern.DOTALL);

    /** «02 de febrero de 2026» → 2026-02-02. */
    // «1° de agosto», «1º de agosto», «primero de agosto» y «primero (1°) de
    // agosto» son como los contratos escriben el primer día del mes: hasta el
    // 28-12-2026 ninguno se reconocía y la vigencia salía sin fecha de inicio.
    private static final Pattern FECHA_EN_LETRAS = Pattern.compile(
            "(\\d{1,2}|primero)\\s*[°º]?(?:\\s*\\(\\s*\\d{1,2}\\s*[°º]?\\s*\\))?\\s+de\\s+(\\p{L}+)\\s+(?:del?\\s+)?(\\d{4})",
            Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);

    /**
     * «11/08/2025» → 2025-08-11. Día primero, que es como se escribe la fecha
     * en Colombia; la notificación al supervisor usa esta forma y no la de
     * letras.
     */
    private static final Pattern FECHA_NUMERICA = Pattern.compile(
            "(\\d{1,2})[/\\-](\\d{1,2})[/\\-](\\d{4})");

    // ── Segunda familia: el documento como formulario, no como prosa ────────
    //
    // Los patrones de arriba leen el CONTRATO, que redacta sus datos en prosa
    // («la sociedad X, identificada con NIT Y, representada legalmente por Z»).
    // Pero Gestión no carga el contrato: carga el acta de inicio (GCCON-F-018)
    // y la notificación al supervisor, y esos dos ponen exactamente los mismos
    // datos en una tabla de etiqueta y valor:
    //
    //     CONTRATISTA           EVENTOS SUPERNOVA S.A.S.
    //     CC o NIT              900.478.852-5
    //     REPRESENTANTE LEGAL   CARLOS MARIO REINA MEJÍA
    //
    // Sin estos patrones, de un acta real solo salían el número de contrato y
    // el valor; proveedor, NIT, representante y fechas volvían vacíos aunque
    // estuvieran escritos en el documento. Y el modelo no podía taparlo: el
    // prompt le dice expresamente que esos campos «ya se extrajeron por otro
    // medio», así que nadie los llenaba.
    //
    // Van como respaldo, no como reemplazo: primero corre la prosa, y solo si
    // no encontró nada se mira la etiqueta. Importa por el NIT — el patrón en
    // prosa está escrito para saltarse el NIT del propio SENA, y ese cuidado se
    // perdería si la etiqueta ganara.

    /**
     * Fila «CONTRATISTA …» de la tabla del acta.
     *
     * <p>Distingue mayúsculas a propósito. La misma acta cierra con «Elaboró:
     * … Contratista Abogada Apoyo Bienes y Servicios», que es el cargo de quien
     * redactó el documento, no el proveedor. Sin distinguir mayúsculas, el
     * proveedor de media contratación del SENA sería «Abogada Apoyo Bienes y
     * Servicios».
     */
    private static final Pattern CONTRATISTA_ETIQUETA = Pattern.compile(
            "^[ \\t]*CONTRATISTA[ \\t]+(\\S[^\\n]*)$", Pattern.MULTILINE);

    /** Fila «CC o NIT …», y también el «NIT. 900.478.852-5» del pie de firma. */
    private static final Pattern NIT_ETIQUETA = Pattern.compile(
            "^[ \\t]*(?:CC\\s+o\\s+)?NIT[.:]?[ \\t]*([\\d][\\d.\\-]{6,20})[ \\t]*$",
            Pattern.MULTILINE | Pattern.CASE_INSENSITIVE);

    /**
     * Fila «REPRESENTANTE LEGAL …» de la tabla.
     *
     * <p>También distingue mayúsculas, y por un motivo más fino que el de
     * arriba: el cuerpo del acta dice «en calidad de representante legal de
     * EVENTOS SUPERNOVA S.A.S.», donde lo que sigue es la <b>empresa</b>. Leer
     * esa frase daría como representante legal el nombre del proveedor. La fila
     * en mayúsculas de la tabla es la que trae a la persona.
     */
    private static final Pattern REPRESENTANTE_ETIQUETA = Pattern.compile(
            "^[ \\t]*REPRESENTANTE[ \\t]+LEGAL[ \\t]+(\\S[^\\n]*)$", Pattern.MULTILINE);

    /**
     * «Fecha de inicio 17 de junio de 2025» (acta) y «• Fecha de inicio:
     * 11/08/2025» (notificación). El prefijo suelto al comienzo deja pasar la
     * viñeta de la notificación.
     */
    private static final Pattern FECHA_INICIO_ETIQUETA = Pattern.compile(
            "^[^\\n]*?Fecha\\s+de\\s+inicio[ \\t]*:?[ \\t]*(.{5,60}?)[ \\t]*$",
            Pattern.MULTILINE | Pattern.CASE_INSENSITIVE);

    /** La pareja de {@link #FECHA_INICIO_ETIQUETA} al otro extremo del plazo. */
    private static final Pattern FECHA_FIN_ETIQUETA = Pattern.compile(
            "^[^\\n]*?Fecha\\s+de\\s+(?:terminaci[oó]n|finalizaci[oó]n)[ \\t]*:?[ \\t]*(.{5,60}?)[ \\t]*$",
            Pattern.MULTILINE | Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);

    /**
     * Fila «Plazo de ejecución   Tres (03) meses» del acta (GCCON-F-018) y
     * «• Plazo: 4 meses» de la notificación.
     *
     * <h3>Por qué no se deduce de las fechas</h3>
     * El plazo PACTADO es un dato del contrato, no la diferencia entre la fecha
     * de inicio y la de terminación: un plazo «hasta el 31 de diciembre de
     * 2026 o hasta agotar recursos» no es ningún número de meses, y una
     * suspensión mueve la fecha final sin cambiar el plazo. Se lee tal como lo
     * escribe el documento.
     *
     * <h3>El prefijo corto y el adelanto de la unidad</h3>
     * A diferencia de las otras etiquetas, aquí el valor es texto libre, así
     * que no hay un {@code aIso} que descarte lo que no sea una fecha. Sin
     * guardas, la constancia del acta —«y que el plazo de ejecución vencerá en
     * la fecha de terminación señalada»— se leía como el plazo. Van dos:
     * <ul>
     *   <li>el prefijo admite hasta seis caracteres sin dos puntos, lo justo
     *       para una viñeta o un guion, no para una frase entera;</li>
     *   <li>el adelanto exige que en el valor aparezca una unidad de tiempo
     *       (día, mes, año, semana, semestre, trimestre).</li>
     * </ul>
     *
     * <p>El precio de la segunda guarda es que un plazo escrito solo como
     * fecha límite («hasta el 31 de diciembre de 2026») no se lee. Queda vacío
     * en el formulario, que es editable, en vez de llenarse con una frase de
     * la constancia que nadie pidió.
     */
    private static final Pattern PLAZO_ETIQUETA = Pattern.compile(
            "^[^\\n:]{0,6}?Plazo(?:\\s+de\\s+ejecuci[oó]n)?(?:\\s+del\\s+contrato)?[ \\t]*:?[ \\t]*"
                    + "((?=[^\\n]{0,90}?\\b(?:d[ií]as?|mes(?:es)?|a[nñ]os?|semanas?|semestre|trimestre)\\b)"
                    + "\\S[^\\n]{2,90})$",
            Pattern.MULTILINE | Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);

    /**
     * Corta la coleta del plazo: «Tres (03) meses contados a partir de la
     * suscripción del acta de inicio» → «Tres (03) meses». Lo que sigue a la
     * unidad es el hito desde el que corre, que los formatos no piden en la
     * casilla del plazo.
     */
    private static final Pattern COLETA_DEL_PLAZO = Pattern.compile(
            "\\s*(?:,|;|\\bcontad[ao]s?\\b|\\ba\\s+partir\\b|\\bdesde\\s+la\\b).*$",
            Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE | Pattern.DOTALL);

    /**
     * Fila «Fecha de aprobación de las garantías   12/01/2027». La pide el
     * Informe de Supervisión (GCCON-F-031) en cada informe, y hasta ahora se
     * escribía a mano aunque viniera en el acta que SICOT ya lee.
     */
    private static final Pattern FECHA_GARANTIAS_ETIQUETA = Pattern.compile(
            "^[^\\n]*?Fecha\\s+de\\s+(?:la\\s+)?aprobaci[oó]n\\s+(?:de\\s+(?:las?\\s+)?)?"
                    + "garant[ií]as?[ \\t]*:?[ \\t]*(.{5,60}?)[ \\t]*$",
            Pattern.MULTILINE | Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);

    /**
     * «…las garantías fueron aprobadas el 12 de enero de 2027». Respaldo en
     * prosa de {@link #FECHA_GARANTIAS_ETIQUETA}, para el acta que lo cuenta
     * en la constancia en vez de ponerlo en el cuadro. Cuando lo que sigue no
     * es una fecha —«aprobadas en la fecha señalada en el cuadro anterior»—,
     * {@link #aIso} lo descarta y el campo queda vacío.
     */
    private static final Pattern GARANTIAS_APROBADAS = Pattern.compile(
            "garant[ií]as?\\b[^.\\n]{0,60}?aprobad[ao]s?\\s+(?:por\\s+la\\s+entidad\\s+)?"
                    + "(?:el|en)\\s+(?:el\\s+)?(?:d[ií]a\\s+)?(.{5,45}?)[,.]",
            Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);


    // ── Tercera familia: «Etiqueta: valor» en línea, y la prosa más común ───
    //
    // La prueba integral del 24-09-2026 cargó actas y notificaciones escritas
    // de otras dos formas que las anteriores no leían: la notificación con
    // viñetas («• Contratista: X, NIT Y», «• Representante legal: Z») y el acta
    // redactada en prosa («el señor X, representante legal de Y, con NIT Z»).
    // Contratista, NIT, representante y registro presupuestal volvían vacíos
    // aunque estaban escritos. Van después de las dos familias anteriores y,
    // como ellas, solo llenan lo que siga vacío.

    /**
     * «• Contratista: TAPICERÍAS … S.A.S., NIT 900.112.233-4». Exige los dos
     * puntos: sin ellos, «Contratista Abogada Apoyo…» (el cargo de quien
     * elaboró el acta) pasaría por proveedor.
     */
    //
    // Los patrones de fila leen «el resto de la línea» con un único
    // «[^\n]*» codicioso y recortan después en código. La forma anterior,
    // «(.+?)[ \t]*$», retrocede de forma cuadrática ante una racha larga de
    // espacios o tabuladores: «Contratista: A» + 40 000 espacios + «B» tardaba
    // 101 s (revisión del 24-09-2026), con un hilo de Tomcat ocupado.
    // «[ \t]» y no «\s» después de los dos puntos: «\s» cruzaba el salto de
    // línea y un rótulo vacío tomaba como valor el rótulo siguiente.
    private static final Pattern CONTRATISTA_EN_LINEA = Pattern.compile(
            "^[^\\n:]{0,4}?Contratista[ \\t]*:[ \\t]*(\\S[^\\n]*)$",
            Pattern.MULTILINE | Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);

    /** El NIT al final de la línea del contratista. Se aplica a una línea ya recortada. */
    private static final Pattern NIT_AL_FINAL = Pattern.compile(
            "^(.*?)[,;]?[ \\t]*(?:con[ \\t]+)?NIT\\.?[ \\t]*:?[ \\t]*(\\d[\\d.\\-]{6,20}\\d)[ \\t]*$",
            Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);

    private static final Pattern REPRESENTANTE_EN_LINEA = Pattern.compile(
            "^[^\\n:]{0,4}?Representante[ \\t]+legal[ \\t]*:[ \\t]*(\\S[^\\n]*)$",
            Pattern.MULTILINE | Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);

    /**
     * «representante legal de MANTENIMIENTOS … LTDA, con NIT 800.765.432-1».
     * El nombre no admite comas: con «.{5,90}?» el nombre se estiraba hasta
     * «… LTDA, suscribe con el SERVICIO NACIONAL DE APRENDIZAJE SENA» y se
     * quedaba con el NIT del SENA.
     */
    private static final Pattern REPRESENTANTE_DE_Y_NIT = Pattern.compile(
            "representante\\s+legal\\s+de\\s+([^,\\n]{3,90}?)[ \\t]*,?\\s+(?:identificad[ao]\\s+)?con\\s+NIT\\.?\\s*(\\d[\\d.\\-]{6,20}\\d)",
            Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);

    /** «el señor HERNÁN DARÍO CASTAÑO VÉLEZ, representante legal de …». */
    private static final Pattern SENOR_REPRESENTANTE = Pattern.compile(
            "se[ñn]ora?\\s+(\\p{Lu}[\\p{Lu}\\s]{5,60}?),\\s+(?:en\\s+calidad\\s+de\\s+)?representante\\s+legal",
            Pattern.DOTALL);

    // ── El objeto y el tipo, cuando el documento los rotula ─────────────────
    //
    // El objeto se dejaba entero al modelo por ser «prosa que hay que
    // resumir». Pero no hay que resumirlo: el acta lo trae escrito, y el
    // formulario tiene que guardarlo tal cual. El 24-09-2026 el modelo
    // devolvió el objeto del acta real 7986334 con «CONTRATAR» cambiado por
    // «CONTRAER». Cuando el documento lo rotula, se copia; el modelo queda
    // para cuando no lo rotula.

    /** Rótulo «OBJETO» de la tabla. El valor se lee en código (ver {@link #valorRotulado}). */
    private static final Pattern OBJETO_ETIQUETA = Pattern.compile(
            "^[ \\t]*OBJETO(?:[ \\t]+DEL[ \\t]+CONTRATO)?[ \\t]*:?[ \\t]*([^\\n]*)$", Pattern.MULTILINE);

    /** «• Objeto: …» de la notificación. */
    private static final Pattern OBJETO_EN_LINEA = Pattern.compile(
            "^[^\\n:]{0,4}?Objeto[ \\t]*:[ \\t]*([^\\n]*)$",
            Pattern.MULTILINE | Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);

    /**
     * Una línea que ya no es parte del valor: otra viñeta, otro rótulo o una
     * despedida. Las palabras van con «\b»: sin él, «CANTIDADES MÍNIMAS…»,
     * continuación legítima de un objeto, se tomaba por el rótulo «CANTIDAD».
     */
    private static final Pattern FIN_DE_VALOR = Pattern.compile(
            // Una viñeta es cualquier símbolo al comienzo de la línea que no sea
            // letra, número, comilla ni paréntesis: cada procesador de texto usa
            // la suya («•», «-», el U+F0B7 de la fuente Symbol de Word, o un «?»
            // cuando la fuente del PDF no tenía el glifo).
            "^[ \\t]*(?:[^\\p{L}\\p{N}\\s(\"«'¿¡]|(?:VALOR|PLAZO|LUGAR|CONTRATISTA|TIPO|FECHA|CC|NIT|REPRESENTANTE|"
                    + "SUPERVISOR|CANTIDAD|DEPENDENCIA|ATENTAMENTE|CORDIALMENTE|N[ÚU]MERO|REGISTRO|PLAN|OBJETO)\\b)",
            Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);

    /** Tope del objeto: el más largo visto en un acta real ronda los 250 caracteres. */
    private static final int MAX_OBJETO = 700;

    /** «… del contrato cuyo objeto es: …» / «cuyo objeto lo constituye …». */
    private static final Pattern OBJETO_EN_PROSA = Pattern.compile(
            "cuyo\\s+objeto\\s+(?:es|lo\\s+constituye|consiste\\s+en)\\s*:?\\s*(.{10,800}?)(?:\\.(?=[ \\t]*\\R)|\\.\\s+(?=\\p{Lu})|,\\s+celebrado|\\z)",
            Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE | Pattern.DOTALL);

    /**
     * «TIPOLOGÍA» va junto a «TIPO DE CONTRATO» porque el Acta de Inicio
     * GCCON-F-018 rotula esa fila «TIPOLOGÍA Suministro», y la lista de chequeo
     * del supervisor la llama «TIPOLOGÍA CONTRACTUAL». Es el mismo dato con tres
     * nombres según el documento.
     */
    private static final Pattern TIPO_ETIQUETA = Pattern.compile(
            "^[^\\n:]{0,4}?(?:TIPO[ \\t]+DE[ \\t]+CONTRATO|TIPOLOG[IÍ]A(?:[ \\t]+CONTRACTUAL)?)"
                    + "[ \\t]*:?[ \\t]*(\\S[^\\n]*)$",
            Pattern.MULTILINE | Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);

    /**
     * El tipo en el título del documento («ACTA DE INICIO DEL CONTRATO DE
     * PRESTACIÓN DE SERVICIOS…»). Anclado al comienzo de la línea: suelto,
     * «INTERVENTORÍA TÉCNICA AL CONTRATO DE OBRA No. 45» daba «Obras».
     */
    private static final Pattern TIPO_EN_TITULO = Pattern.compile(
            "^[ \\t]*(?:ACTA[ \\t]+DE[ \\t]+INICIO[ \\t]+DEL[ \\t]+)?CONTRATO[ \\t]+DE[ \\t]+"
                    + "(PRESTACI[OÓ]N[ \\t]+DE[ \\t]+SERVICIOS|SUMINISTRO|COMPRAVENTA|OBRA|ARRENDAMIENTO)\\b",
            Pattern.MULTILINE | Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);

    /**
     * El NIT del propio SENA, que aparece en los contratos y nunca es el del
     * contratista. Se compara como prefijo: escrito con su dígito de
     * verificación («899.999.034-1») son diez dígitos, y la comparación exacta
     * lo dejaba pasar como NIT del contratista.
     */
    private static final String NIT_SENA = "899999034";

    /**
     * Tope del texto que se examina. Los documentos con datos del contrato
     * rondan los 2 000 a 4 000 caracteres; un manual entero no aporta nada y
     * solo multiplica el costo de cada patrón.
     */
    static final int MAX_TEXTO = 20_000;

    private static final Map<String, String> MESES = Map.ofEntries(
            Map.entry("enero", "01"), Map.entry("febrero", "02"), Map.entry("marzo", "03"),
            Map.entry("abril", "04"), Map.entry("mayo", "05"), Map.entry("junio", "06"),
            Map.entry("julio", "07"), Map.entry("agosto", "08"),
            Map.entry("septiembre", "09"), Map.entry("setiembre", "09"),
            Map.entry("octubre", "10"), Map.entry("noviembre", "11"),
            Map.entry("diciembre", "12"));

    /**
     * Extrae lo que se pueda del texto. Los campos que no aparezcan vuelven a
     * {@code null} y los completa el modelo (objeto y tipo) o la persona.
     */
    public ExtraccionContratoResponse extraer(String texto) {
        if (texto == null || texto.isBlank()) {
            return vacia();
        }
        // PDFBox separa las líneas con el separador del sistema: \r\n en
        // Windows y \n en Linux. Con \r\n, «\R[ \t]*\R» (línea en blanco)
        // casaba en CADA salto —un \R puede tomar el \r y el siguiente el \n—
        // y el objeto de varias líneas se cortaba en la primera, solo en
        // Windows. Se normaliza para que la extracción no dependa de la máquina.
        texto = texto.replace("\r\n", "\n").replace('\r', '\n');
        if (texto.length() > MAX_TEXTO) {
            texto = texto.substring(0, MAX_TEXTO);
        }

        String proveedor = null;
        String nit = null;
        Matcher m = CONTRATISTA_Y_NIT.matcher(texto);
        if (m.find()) {
            proveedor = normalizarEspacios(m.group(1));
            nit = recortarPuntuacionFinal(m.group(2));
        }
        // Respaldo de formulario, solo para lo que la prosa no trajo. La tabla
        // va antes que la prosa del representante: es la fuente más fiable.
        if (proveedor == null) {
            proveedor = normalizarEspacios(primerGrupo(CONTRATISTA_ETIQUETA, texto, 1));
        }
        if (nit == null) {
            nit = recortarPuntuacionFinal(primerGrupo(NIT_ETIQUETA, texto, 1));
        }
        m = CONTRATISTA_EN_LINEA.matcher(texto);
        if (m.find() && (proveedor == null || nit == null)) {
            String linea = recortar(m.group(1), 300);
            Matcher conNit = NIT_AL_FINAL.matcher(linea);
            String nombre = conNit.matches() ? conNit.group(1) : linea;
            if (proveedor == null) proveedor = normalizarEspacios(nombre.replaceAll("[,;\\s]+$", ""));
            if (nit == null && conNit.matches()) nit = recortarPuntuacionFinal(conNit.group(2));
        }
        if (proveedor == null || nit == null) {
            m = REPRESENTANTE_DE_Y_NIT.matcher(texto);
            while (m.find()) {
                if (!esNitDelSena(m.group(2))) {
                    if (proveedor == null) proveedor = normalizarEspacios(m.group(1));
                    if (nit == null) nit = recortarPuntuacionFinal(m.group(2));
                    break;
                }
            }
        }

        String representante = normalizarEspacios(primerGrupo(REPRESENTANTE, texto, 1));
        if (representante == null) {
            representante = normalizarEspacios(primerGrupo(REPRESENTANTE_ETIQUETA, texto, 1));
        }
        if (representante == null) {
            representante = normalizarEspacios(primerGrupo(REPRESENTANTE_EN_LINEA, texto, 1));
        }
        if (representante == null) {
            representante = normalizarEspacios(primerGrupo(SENOR_REPRESENTANTE, texto, 1));
        }

        String inicio = null;
        String fin = null;
        m = VIGENCIA.matcher(texto);
        if (m.find()) {
            inicio = aIso(m.group(1));
            fin = aIso(m.group(2));
        }
        // Las dos fechas se respaldan por separado: un documento puede traer
        // una y no la otra, y media vigencia sigue siendo mejor que ninguna.
        if (inicio == null) {
            inicio = aIso(primerGrupo(FECHA_INICIO_ETIQUETA, texto, 1));
        }
        if (fin == null) {
            fin = aIso(primerGrupo(FECHA_FIN_ETIQUETA, texto, 1));
        }

        boolean esDesignacion = ES_DESIGNACION.matcher(texto).find();
        String supervisor = normalizarEspacios(primerGrupo(SUPERVISOR_EN_DESIGNACION, texto, 1));
        if (supervisor == null) {
            supervisor = normalizarEspacios(primerGrupo(SUPERVISOR_ETIQUETA, texto, 1));
        }
        if (supervisor == null && ES_NOTIFICACION.matcher(texto).find()) {
            supervisor = normalizarEspacios(primerGrupo(DESTINATARIO_SUPERVISOR, texto, 1));
        }

        String objeto = objeto(texto);
        String[] tabla = esDesignacion ? contratistaYObjetoDeLaDesignacion(texto) : null;
        if (tabla != null) {
            if (proveedor == null) proveedor = tabla[0];
            if (objeto == null) objeto = tabla[1];
        }

        return new ExtraccionContratoResponse(
                numeroDeContrato(texto),
                descartarMarcador(objeto),
                descartarMarcador(proveedor),
                nit,
                descartarMarcador(representante),
                valorDelContrato(texto),
                inicio,
                fin,
                descartarMarcador(lugar(texto)),
                conAlgunDigito(primerGrupo(REGISTRO_PRESUPUESTAL, texto, 1)),
                tipo(texto),
                enlaceSecop(texto),
                supervisor,
                normalizarEspacios(primerGrupo(APOYO_EN_DESIGNACION, texto, 1)),
                esDesignacion ? aIso(primerGrupo(CIUDAD_Y_FECHA, texto, 1)) : null,
                correoDelContratista(texto),
                null,
                plazo(texto),
                fechaAprobacionGarantias(texto),
                aIso(primerGrupo(FECHA_REGISTRO_PRESUPUESTAL, texto, 1))
        );
    }

    /**
     * El plazo pactado, sin la coleta del hito desde el que corre.
     * Ver {@link #PLAZO_ETIQUETA} para las guardas.
     */
    static String plazo(String texto) {
        String bruto = normalizarEspacios(primerGrupo(PLAZO_ETIQUETA, texto, 1));
        if (bruto == null) {
            return null;
        }
        String limpio = recortarPuntuacionFinal(COLETA_DEL_PLAZO.matcher(bruto).replaceFirst("").strip());
        limpio = normalizarEspacios(limpio);
        return limpio == null ? null : recortar(limpio, 100);
    }

    /** La fecha en que la entidad aprobó las garantías, de la fila o de la prosa. */
    static String fechaAprobacionGarantias(String texto) {
        String fecha = aIso(primerGrupo(FECHA_GARANTIAS_ETIQUETA, texto, 1));
        return fecha != null ? fecha : aIso(primerGrupo(GARANTIAS_APROBADAS, texto, 1));
    }

    /**
     * El enlace del proceso en SECOP II, reuniendo los renglones en que PDFBox
     * lo parte. En la designación del Lote 4 llega así, cortado justo después
     * del «?»:
     * <pre>
     * https://community.secop.gov.co/Public/Tendering/OpportunityDetail/Index?
     * noticeUID=CO1.NTC.10815297&amp;isFromPublicArea=True&amp;isModal=False
     * </pre>
     * Solo se pega el renglón siguiente cuando la URL quedó claramente a medias
     * (termina en «?», «&amp;», «=» o «/») o cuando el renglón empieza como un
     * parámetro: así no se le pega la primera palabra del párrafo de abajo.
     */
    static String enlaceSecop(String texto) {
        Matcher m = ENLACE_SECOP.matcher(texto);
        if (!m.find()) {
            return null;
        }
        StringBuilder url = new StringBuilder(m.group());
        int desde = m.end();
        Matcher sigue = CONTINUACION_DE_URL.matcher(texto);
        for (int i = 0; i < 3 && desde < texto.length(); i++) {
            sigue.region(desde, texto.length());
            if (!sigue.lookingAt()) {
                break;
            }
            String trozo = sigue.group(1);
            char ultimo = url.charAt(url.length() - 1);
            boolean aMedias = ultimo == '?' || ultimo == '&' || ultimo == '=' || ultimo == '/';
            if (!aMedias && !PARAMETRO_DE_URL.matcher(trozo).matches()) {
                break;
            }
            url.append(trozo);
            desde = sigue.end();
        }
        String limpia = url.toString().replaceAll("[.,;)]+$", "");
        return limpia.length() <= 500 ? limpia : null;
    }

    /**
     * Contratista y objeto de la tabla del acto de designación.
     *
     * <p>Sin esto, la designación no traía objeto legible y la extracción le
     * preguntaba al modelo: con el acto real del Lote 4 tardó 211 segundos en
     * un equipo sin GPU (15-10-2026), para un dato que está impreso en la
     * tabla. Leerlo aquí lo deja en milisegundos y sin modelo.
     *
     * @return {@code [contratista, objeto]}, o {@code null} si el documento no
     *         trae esa tabla o viene vacía
     */
    static String[] contratistaYObjetoDeLaDesignacion(String texto) {
        Matcher m = TABLA_DESIGNACION.matcher(texto);
        if (!m.find()) {
            return null;
        }
        String[] lineas = texto.substring(m.end()).split("\n", -1);
        int i = 0;
        // El número va primero, a veces partido: «CO1.PCCNTR.1005» y debajo «7820».
        while (i < lineas.length && (lineas[i].isBlank() || lineas[i].strip().startsWith("CO1.PCCNTR")
                || lineas[i].strip().matches("\\d{1,8}"))) {
            i++;
        }
        if (i >= lineas.length) {
            return null;
        }
        String contratista = normalizarEspacios(lineas[i]);
        i++;
        StringBuilder objeto = new StringBuilder();
        while (i < lineas.length && objeto.length() < MAX_OBJETO) {
            String linea = lineas[i].strip();
            if (linea.isEmpty() || linea.equalsIgnoreCase("Link") || linea.startsWith("http")) {
                break;
            }
            if (objeto.length() > 0) objeto.append(' ');
            objeto.append(linea);
            i++;
        }
        String elObjeto = normalizarEspacios(objeto.toString());
        if (contratista == null || elObjeto == null || elObjeto.length() < 10) {
            return null;
        }
        return new String[]{contratista, elObjeto.replaceAll("[.\\s]+$", "")};
    }

    /**
     * El correo del contratista: el primero del documento que no sea del SENA.
     * En el acta de inicio es el único que aparece, bajo el bloque de firma del
     * representante legal; los del SENA son de quien elaboró o del supervisor.
     */
    static String correoDelContratista(String texto) {
        Matcher ancla = ANCLA_DEL_CONTRATISTA.matcher(texto);
        while (ancla.find()) {
            int hasta = Math.min(texto.length(), ancla.end() + ALCANCE_DEL_ANCLA);
            Matcher m = CORREO.matcher(texto).region(ancla.end(), hasta);
            while (m.find()) {
                String correo = m.group().toLowerCase(Locale.ROOT).replaceAll("[.]+$", "");
                if (!correo.endsWith("sena.edu.co")) {
                    return correo;
                }
            }
        }
        return null;
    }

    /**
     * Descarta los marcadores de hueco de los formatos del SENA, que vienen
     * entre corchetes: un GCCON-F-031 en blanco rotula el contratista como
     * «[Incluya el nombre del contratista]», y así llegaba al formulario de
     * Gestión como si fuera el nombre de una empresa (sondeo del 16-10-2026
     * sobre los documentos reales). Un formato sin diligenciar tiene que dejar
     * el campo vacío, no inventarlo.
     */
    static String descartarMarcador(String v) {
        return v == null || MARCADOR_DE_PLANTILLA.matcher(v).matches() ? null : v;
    }

    /**
     * El número de contrato, recomponiéndolo si la tabla lo partió en dos
     * renglones. Ver {@link #NUMERO_CONTRATO}.
     */
    static String numeroDeContrato(String texto) {
        Matcher m = NUMERO_CONTRATO.matcher(texto);
        if (!m.find()) {
            return null;
        }
        String consecutivo = m.group(1);
        if (consecutivo.length() < DIGITOS_MINIMOS_CONTRATO && m.group(2) != null) {
            consecutivo += m.group(2);
        }
        return "CO1.PCCNTR." + consecutivo;
    }

    /**
     * El valor en dígitos: primero la fila rotulada («VALOR 45.900.300»,
     * «VALOR DEL CONTRATO DIEZ MILLONES DE PESOS ($10.000.000 COP)», «• Valor: $
     * 39.552.042») y, si no la hay, la primera cifra con signo de pesos, que es
     * como lo escribe la cláusula de un contrato en prosa.
     *
     * <p>Hasta el 31-12-2026 era al revés: la primera cifra con «$» de todo el
     * texto ganaba al rótulo, y podía ser la de una cuota o la de un ítem.
     */
    private static String valorDelContrato(String texto) {
        for (Pattern patron : List.of(VALOR_ETIQUETA, VALOR_EN_SU_FILA, VALOR)) {
            String valor = primerValorReal(patron, texto);
            if (valor != null) {
                return valor;
            }
        }
        return null;
    }

    /**
     * La primera cifra que no sea solo ceros. Un GCCON-F-031 en blanco trae
     * «Valor inicial del contrato $00.000.000»: tomado como valor, llegaba
     * «00000000» al formulario y, como lo leído del documento gana, impedía
     * completar el valor real desde el SECOP (sondeo del 17-10-2026 sobre los
     * formatos reales). Los centavos («20.000.000,00») no se suman a la cifra.
     */
    private static String primerValorReal(Pattern patron, String texto) {
        Matcher m = patron.matcher(texto);
        while (m.find()) {
            // Los centavos van tras coma en Colombia y tras punto en lo que
            // sale del SECOP o de un programa contable («45,900,300.00»).
            String cifra = m.group(1).replaceFirst("[.,]\\d{1,2}$", "");
            String digitos = soloDigitos(cifra);
            if (digitos != null && !digitos.matches("0+")) {
                return digitos;
            }
        }
        return null;
    }

    /**
     * El objeto rotulado en el documento, copiado tal cual (solo se unen las
     * líneas). {@code null} si el documento no lo rotula: entonces lo intenta
     * el modelo.
     */
    private static String objeto(String texto) {
        for (Pattern rotulo : List.of(OBJETO_ETIQUETA, OBJETO_EN_LINEA)) {
            String v = valorRotulado(texto, rotulo);
            if (v != null && v.length() >= 10) {
                return v;
            }
        }
        String v = normalizarEspacios(primerGrupo(OBJETO_EN_PROSA, texto, 1));
        return v != null && v.length() >= 10 ? v.replaceAll("[.\\s]+$", "") : null;
    }

    /**
     * El valor de un rótulo: lo que sigue en su línea y, si continúa, las
     * líneas siguientes hasta una línea en blanco, otra viñeta u otro rótulo.
     * Se hace en código y no con una expresión regular: acotar un valor de
     * varias líneas con un «(.+?)» perezoso y una lista de finales era lo que
     * se tragaba el resto del documento cuando ningún final aparecía.
     */
    static String valorRotulado(String texto, Pattern rotulo) {
        Matcher m = rotulo.matcher(texto);
        if (!m.find()) {
            return null;
        }
        StringBuilder valor = new StringBuilder(m.group(1).strip());
        if (valor.length() > 0 && FIN_DE_VALOR.matcher(valor).find()) {
            return null; // el «valor» es otro rótulo: el campo está vacío
        }
        int desde = m.end() + 1;
        while (desde < texto.length() && valor.length() < MAX_OBJETO) {
            int finDeLinea = texto.indexOf('\n', desde);
            String linea = texto.substring(desde, finDeLinea < 0 ? texto.length() : finDeLinea);
            if (linea.isBlank() || FIN_DE_VALOR.matcher(linea).find()) {
                break;
            }
            if (valor.length() > 0) valor.append(' ');
            valor.append(linea.strip());
            if (finDeLinea < 0) break;
            desde = finDeLinea + 1;
        }
        String limpio = normalizarEspacios(valor.toString());
        if (limpio == null) {
            return null;
        }
        limpio = limpio.replaceAll("[.\\s]+$", "");
        return limpio.length() > MAX_OBJETO ? limpio.substring(0, MAX_OBJETO) : limpio;
    }

    /**
     * El lugar: primero la fila rotulada, después «Lugar de ejecución: …» en una
     * línea y por último la prosa con verbo.
     */
    private static String lugar(String texto) {
        String v = normalizarEspacios(primerGrupo(LUGAR, texto, 1));
        if (v == null) v = normalizarEspacios(primerGrupo(LUGAR_CLAUSULA, texto, 1));
        if (v == null) v = normalizarEspacios(primerGrupo(LUGAR_EN_LINEA, texto, 1));
        if (v == null) v = normalizarEspacios(primerGrupo(LUGAR_EN_PROSA, texto, 1));
        return v == null ? null : v.replaceAll("[.\\s]+$", "");
    }

    /**
     * El tipo de contrato cuando el documento lo dice, llevado a las opciones
     * del formulario de Gestión. Sin esto, un acta que decía «COMPRAVENTA»
     * quedaba como «Suministro de Bienes» porque así la clasificaba el modelo.
     */
    static String tipo(String texto) {
        String rotulo = primerGrupo(TIPO_ETIQUETA, texto, 1);
        if (rotulo == null || rotulo.isBlank()) {
            rotulo = primerGrupo(TIPO_EN_TITULO, texto, 1);
        }
        if (rotulo == null) {
            return null;
        }
        return tipoPorPalabras(rotulo);
    }

    /**
     * El tipo a partir de las palabras del objeto, cuando las trae. Gana la
     * palabra que aparece PRIMERO, que es el verbo principal: «prestar el
     * servicio de mantenimiento… con suministro de repuestos» es un servicio,
     * no un suministro. {@code null} si no hay ninguna: entonces lo propone el
     * modelo. Es una propuesta: el formulario la muestra y Gestión la confirma.
     */
    public static String tipoPorObjeto(String objeto) {
        return tipoPorPalabras(objeto);
    }

    private static final Map<String, String> TIPO_POR_PALABRA = Map.ofEntries(
            Map.entry("suministro", "Suministro de Bienes"),
            Map.entry("compraventa", "Compraventa"),
            Map.entry("arrendamiento", "Arrendamiento"),
            Map.entry("obra", "Obras"),
            Map.entry("obras", "Obras"),
            Map.entry("construccion", "Obras"),
            Map.entry("adecuacion", "Obras"),
            Map.entry("servicio", "Servicios"),
            Map.entry("servicios", "Servicios"),
            Map.entry("mantenimiento", "Servicios"),
            Map.entry("prestacion", "Servicios"));

    private static String tipoPorPalabras(String texto) {
        if (texto == null) {
            return null;
        }
        String o = java.text.Normalizer.normalize(texto, java.text.Normalizer.Form.NFD)
                .replaceAll("\\p{M}", "").toLowerCase(Locale.ROOT);
        for (String palabra : o.split("[^a-z]+")) {
            String tipo = TIPO_POR_PALABRA.get(palabra);
            if (tipo != null) {
                return tipo;
            }
        }
        return null;
    }

    private static boolean esNitDelSena(String nit) {
        String d = soloDigitos(nit);
        return d != null && d.startsWith(NIT_SENA);
    }

    private static String recortar(String v, int max) {
        return v.length() > max ? v.substring(0, max) : v;
    }

    /** True si ya no queda nada útil que preguntarle al modelo. */
    public boolean estaCompleta(ExtraccionContratoResponse r) {
        return r.objeto() != null && !r.objeto().isBlank()
                && r.tipoContrato() != null && !r.tipoContrato().isBlank();
    }

    private static ExtraccionContratoResponse vacia() {
        return new ExtraccionContratoResponse(null, null, null, null, null, null,
                null, null, null, null, null);
    }

    private static String primerGrupo(Pattern patron, String texto, int grupo) {
        Matcher m = patron.matcher(texto);
        return m.find() ? m.group(grupo) : null;
    }

    private static String normalizarEspacios(String v) {
        if (v == null) {
            return null;
        }
        String limpio = v.replaceAll("\\s+", " ").trim();
        return limpio.isEmpty() ? null : limpio;
    }

    private static String recortarPuntuacionFinal(String v) {
        return v == null ? null : v.replaceAll("[.,]+$", "");
    }

    /**
     * Quita los puntos de miles y deja el entero plano que espera el resto del
     * sistema. «184.750.000» → «184750000».
     */
    private static String soloDigitos(String v) {
        if (v == null) {
            return null;
        }
        String digitos = v.replaceAll("[^0-9]", "");
        return digitos.isEmpty() ? null : digitos;
    }

    /**
     * Descarta lo capturado si no trae ningún dígito. Solo lo usa el registro
     * presupuestal: al volverse opcional su «No.», el patrón podría quedarse
     * con la palabra que siguiera («del», «que»), y un campo vacío es mejor
     * que un campo con basura que la persona tiene que borrar a mano.
     */
    private static String conAlgunDigito(String v) {
        return v != null && v.matches(".*\\d.*") ? v : null;
    }

    private static String aIso(String fragmento) {
        if (fragmento == null) {
            return null;
        }
        Matcher m = FECHA_EN_LETRAS.matcher(fragmento);
        if (m.find()) {
            String mes = MESES.get(m.group(2).toLowerCase(Locale.ROOT));
            if (mes != null) {
                int dia = m.group(1).equalsIgnoreCase("primero") ? 1 : Integer.parseInt(m.group(1));
                return fechaQueExiste(Integer.parseInt(m.group(3)), Integer.parseInt(mes), dia);
            }
        }
        m = FECHA_NUMERICA.matcher(fragmento);
        if (m.find()) {
            // Una fecha con mes 13 no es una fecha en otro formato: es basura
            // que se coló en la línea. Se descarta en vez de normalizarla.
            return fechaQueExiste(Integer.parseInt(m.group(3)), Integer.parseInt(m.group(2)),
                    Integer.parseInt(m.group(1)));
        }
        return null;
    }

    /**
     * La fecha en ISO, o {@code null} si no existe. Hasta el 28-12-2026 solo
     * se miraba que el día fuera de 1 a 31: «31 de febrero» o «31/04/2025»
     * salían como «2025-02-31», una fecha que Gestión veía en el formulario y
     * que el resto del sistema no puede leer. Un hueco se ve y se llena; una
     * fecha imposible parece un dato.
     */
    private static String fechaQueExiste(int anio, int mes, int dia) {
        try {
            return java.time.LocalDate.of(anio, mes, dia).toString();
        } catch (java.time.DateTimeException e) {
            return null;
        }
    }
}
