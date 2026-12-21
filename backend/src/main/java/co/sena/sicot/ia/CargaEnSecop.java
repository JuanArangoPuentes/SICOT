package co.sena.sicot.ia;

import co.sena.sicot.dto.ia.ChatResponse;
import co.sena.sicot.entity.Contrato;

import java.util.List;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

/**
 * Responde sin modelo «¿cómo subo el informe al SECOP?», «¿dónde cargo el acta
 * de recibo en el SECOP II?» o «sube el documento al SECOP».
 *
 * <h2>De dónde salen los pasos</h2>
 * Del procedimiento que documentó el supervisor Alex Zapata el 01-12-2026, con
 * capturas de pantalla, para cargar un documento en el SECOP II
 * (docs/producto/CARGAR_EN_SECOP.md): entrar con su usuario y contraseña,
 * «Contratos», buscar el número del contrato, «Detalle», «Ejecución del
 * contrato», «Cargar nuevo», «Buscar documento» y «Anexar». Lo único que SICOT
 * pone de su parte es el número del contrato, que el paso 3 pide escribir y
 * SICOT ya tiene.
 *
 * <h2>Por qué existe</h2>
 * Hasta el 02-12-2026 estas preguntas caían en otro atajo, que contestaba al
 * instante otra cosa (CopilotoChatServiceTest lo fija):
 * <ul>
 *   <li>«¿Cómo subo el Informe de Supervisión al SECOP?» y «¿dónde anexo el
 *       informe final en el SECOP II?» → {@link FichaDelInsumo}: «las
 *       cantidades, las especificaciones y los valores se verifican en el
 *       SECOP II», el sub-paso 2.3.</li>
 *   <li>«sube el acta de recibo al SECOP» → {@link OrdenDelSupervisor}: cargar
 *       el Acta de Inicio firmada en el 2.1.</li>
 *   <li>«carga el documento en el SECOP» → «en SICOT se cargan el Acta de
 *       Inicio firmada y las fotos».</li>
 * </ul>
 * Por eso va antes que los demás atajos, y la orden de cargar deja pasar lo
 * que nombra el SECOP.
 *
 * <h2>Qué sigue yendo al modelo</h2>
 * Un caso con problema —«¿qué hago si el SECOP no me deja anexar?»— no está en
 * los pasos de Alex: va al modelo, que tiene los mismos pasos en el prompt
 * ({@link #EN_UNA_LINEA}) y la regla de no inventar lo que no está ahí.
 *
 * <p>Los pasos los repite el panel en
 * {@code frontend/src/components/supervisor/CargaEnSecop.tsx}: si cambian aquí,
 * cambian allá, o el chat y la pantalla de Documentos dirán dos cosas.
 */
final class CargaEnSecop {

    /** La página de ingreso al SECOP II, la que enlaza Colombia Compra en «Ingrese al SECOP II». */
    static final String INGRESO = "https://community.secop.gov.co/STS/Users/Login/Index?SkinName=CCE";

    /**
     * Lo que sigue a la firma de un documento formal, para la guía de su
     * sub-paso. Es la frase de {@code guiaSubPaso.ts} para el mismo sub-paso.
     */
    static final String DESPUES_DE_FIRMAR = "Ya firmado, descárguelo en Documentos y cárguelo en el SECOP II, en "
            + "«Ejecución del contrato»: los pasos están en Documentos.";

    /**
     * Cómo se llega al contrato dentro del SECOP II, para los textos que antes
     * decían «con el enlace del proceso» (21-12-2026): ese enlace abría el
     * aviso público del proceso de selección, de meses antes, y no el contrato.
     */
    static final String PARA_ABRIR_EL_CONTRATO = "entre al SECOP II con su usuario, haga clic en «Contratos», "
            + "busque el número del contrato y haga clic en «Detalle»";

    /** Los pasos para el prompt del modelo, en una línea. */
    static final String EN_UNA_LINEA = "entrar al SECOP II con su usuario y contraseña → «Contratos» → buscar el "
            + "número del contrato → «Detalle» → «Ejecución del contrato» → «Cargar nuevo» → «Buscar documento» → "
            + "«Anexar»";

    /**
     * Un verbo de subir un archivo, en las formas que se escriben de verdad. Es
     * una lista y no una raíz a propósito: «sub» atraparía «subetapa» y
     * «public» atraparía «información pública» y «está publicado», que
     * preguntan otra cosa. «Monto» no está: es el valor del contrato.
     */
    private static final Pattern SUBIR = Pattern.compile("(?<= )("
            + "sub(e|o|a|es|ir|imos|irlo|irla|irlos|irlas|elo|ela|alo|ala)"
            + "|carg(o|a|as|ar|ue|amos|arlo|arla|arlos|arlas|alo|ala|uelo|uela)"
            + "|anex(o|a|e|ar|amos|arlo|arla|arlos|arlas|alo|ala|elo|ela)"
            + "|adjunt(o|a|e|ar|amos|arlo|arla|arlos|arlas|alo|ala|elo|ela)"
            + "|public(ar|arlo|arla|arlos|arlas)|publiqu(e|elo|ela|emos)"
            + "|mont(ar|arlo|arla|amos)"
            + ")(?= )");

    /**
     * Las mismas palabras cuando nombran una cosa y no la acción: «el anexo
     * técnico del SECOP», «el cargo del supervisor en el SECOP».
     */
    private static final Pattern NOMBRES = Pattern.compile(
            "(?<= )((el|un|del|al|su|los|sus) (anexo|anexos|cargo|cargos|adjunto|adjuntos)|anexos? tecnicos?)(?= )");

    /** Un caso con problema: consejo, no los pasos. Va al modelo. */
    private static final Pattern UN_CASO = Pattern.compile(
            "(?<= )(si|no|error\\w*|falla\\w*|fallo|rechaz\\w*|problema\\w*)(?= )");

    /** «SECOP», «SECOP II» y también «secopII» o «secop2», todo junto. */
    static final Pattern SECOP = Pattern.compile("(?<= )secop(ii|2)?(?= )");

    private CargaEnSecop() {
    }

    /** ¿Pregunta cómo se carga algo en el SECOP? */
    static boolean reconoce(String pregunta) {
        PreguntaNormalizada p = PreguntaNormalizada.de(pregunta);
        if (p.estaVacia() || p.largo() > 200 || !p.coincide(SECOP) || p.coincide(UN_CASO)) {
            return false;
        }
        return SUBIR.matcher(p.sin(NOMBRES)).find();
    }

    /**
     * @return los pasos para cargar un documento en el SECOP II, con el número
     *     de este contrato y el botón para abrir Documentos, donde se descarga
     *     el PDF firmado; o vacío si la pregunta no es de cargar en el SECOP
     */
    static Optional<ChatResponse> responder(String pregunta, Contrato contrato) {
        if (!reconoce(pregunta)) {
            return Optional.empty();
        }
        return Optional.of(ChatResponse.delSistema(componer(contrato), AccionesDelCopiloto.mostrarDocumentos()));
    }

    private static final Pattern NUMERO_SECOP = Pattern.compile("(?i)^CO1\\.PCCNTR\\.(\\d+)$");

    /**
     * Lo que se escribe en «Buscar contrato». En la captura del paso 3 Alex
     * escribió solo la parte de números (sin «CO1.PCCNTR.») y el SECOP encontró
     * el contrato. Un número con otra forma va tal cual. Es la misma regla que
     * {@code numeroParaBuscar} en CargaEnSecop.tsx.
     */
    static String numeroParaBuscar(String numeroContrato) {
        String limpio = numeroContrato.strip();
        Matcher m = NUMERO_SECOP.matcher(limpio);
        return m.matches() ? m.group(1) : limpio;
    }

    /**
     * Los ocho pasos de Alex, dichos sobre su captura (dónde está cada botón en
     * la pantalla), con el número del contrato en el tercero. Son los textos de
     * CargaEnSecop.tsx: si uno cambia, el otro también.
     */
    static List<String> pasos(String numeroContrato) {
        String numero;
        if (numeroContrato == null || numeroContrato.isBlank()) {
            numero = "el número del contrato";
        } else if (numeroParaBuscar(numeroContrato).equals(numeroContrato.strip())) {
            numero = "el número del contrato, " + numeroContrato.strip() + ",";
        } else {
            numero = numeroParaBuscar(numeroContrato) + ", la parte de números del contrato "
                    + numeroContrato.strip() + ",";
        }
        return List.of(
                "Abra la página de ingreso del SECOP II: " + INGRESO + ". Arriba a la derecha, en el recuadro "
                        + "«Entrar», escriba su usuario y su contraseña y haga clic en el botón azul «Entrar».",
                "En la barra oscura de arriba, haga clic en «Contratos», el segundo botón.",
                "En la caja «Buscar contrato» escriba " + numero + " y haga clic en el botón azul «Buscar».",
                "En la fila del contrato que aparece debajo, al final a la derecha, haga clic en «Detalle».",
                "Se abre el contrato. En el menú numerado de la izquierda, haga clic en «Ejecución del contrato» (el número 7).",
                "Baje hasta «Documentos de ejecución del contrato» y, debajo de la lista, a la derecha, haga clic "
                        + "en «Cargar nuevo».",
                "Se abre la ventana «Anexar documento». Haga clic en «Buscar documento», arriba a la izquierda, y "
                        + "elija el PDF que descargó de SICOT.",
                "El archivo aparece en la tabla como «Pendiente anexar». Haga clic en «Anexar», a la derecha, junto "
                        + "a «Cerrar».");
    }

    private static String componer(Contrato contrato) {
        List<String> pasos = pasos(contrato == null ? null : contrato.getNumeroContrato());
        String numerados = IntStream.range(0, pasos.size())
                .mapToObj(i -> (i + 1) + ". " + pasos.get(i))
                .collect(Collectors.joining("\n"));
        return "Así se carga un documento en el SECOP II:\n\n" + numerados
                + "\n\nLos documentos que firma en SICOT se descargan en Documentos: ese PDF es el que se anexa. "
                + "SICOT no carga nada en el SECOP; lo hace usted con su usuario.";
    }
}
