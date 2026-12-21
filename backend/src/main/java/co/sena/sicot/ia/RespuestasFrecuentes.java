package co.sena.sicot.ia;

import co.sena.sicot.dto.documento.DocumentoResponse;
import co.sena.sicot.dto.etapa.EtapaResponse;
import co.sena.sicot.dto.etapa.SubetapaResponse;
import co.sena.sicot.dto.ia.ChatResponse;
import co.sena.sicot.entity.enums.EstadoEtapa;
import co.sena.sicot.entity.enums.EstadoSubetapa;
import co.sena.sicot.entity.enums.TipoDocumento;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.LocalDate;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.function.Supplier;
import java.util.stream.Collectors;

/**
 * Las preguntas comunes que ningún otro atajo contestaba y que llegaban al
 * modelo: saludos y «gracias», «¿quién eres?», «¿qué día es hoy?», «¿qué
 * porcentaje llevo?», «¿qué documentos tengo?», «¿cuántos pasos tiene el
 * proceso?», «¿cómo registro las fechas de entrega?» y «¿qué es el CDP?».
 *
 * <h2>Por qué existe (ADR-023)</h2>
 * Medido el 21-12-2026 con 86 preguntas de supervisor contra los atajos de
 * entonces: 42 llegaban al modelo y 35 de ellas tenían respuesta en los datos
 * de SICOT. Un «gracias» costaba lo mismo que una pregunta abierta: minutos de
 * CPU en un portátil sin tarjeta gráfica.
 *
 * <h2>Cómo decide (la confianza)</h2>
 * Cada tema tiene palabras obligatorias (al menos una de cada grupo) y un
 * vocabulario: las palabras que su respuesta explica. La confianza es la parte
 * de las palabras con contenido de la pregunta que ese vocabulario explica; por
 * debajo de {@link #UMBRAL}, la pregunta sigue al modelo. Así «¿qué porcentaje
 * llevo?» (todo explicado) se contesta aquí, y «¿qué porcentaje llevo si el
 * contratista entregó 50 sillas?» (casi nada explicado, y con «si») no.
 *
 * <p>Antes de puntuar, cualquier señal de un caso concreto —una condición, un
 * problema, una cifra— manda la pregunta al modelo ({@link #UN_CASO}): eso pide
 * criterio, no una tabla. Ante la duda, al modelo.
 *
 * <p>Los saludos, el «gracias» y la despedida van aparte: solo se contestan si
 * el mensaje entero es eso. «Hola, ¿en qué paso voy?» lo contesta la guía, que
 * busca su frase dentro del mensaje.
 */
@Component
public class RespuestasFrecuentes {

    /** Por debajo de esto, la pregunta tiene algo que esta tabla no explica y va al modelo. */
    static final double UMBRAL = 0.75;

    /** Lo que contestó, para la métrica de rutas. */
    public enum Tema {
        SALUDO, AGRADECIMIENTO, DESPEDIDA, IDENTIDAD, FECHA_Y_HORA, AVANCE, DOCUMENTOS, PROCESO,
        FECHAS_DE_ENTREGA, QUE_HACER, GLOSARIO;

        /** Los cuatro primeros no son preguntas sobre el contrato. */
        public boolean esConversacion() {
            return ordinal() <= IDENTIDAD.ordinal();
        }
    }

    /** Una respuesta frecuente, con el tema que la dio y la confianza con que se eligió. */
    public record Frecuente(Tema tema, double confianza, ChatResponse respuesta) {
    }

    private static final Locale ES_CO = Locale.forLanguageTag("es-CO");

    // ─────────────────────────────────────────────────────────────────────
    // Conversación: el mensaje entero, nada más
    // ─────────────────────────────────────────────────────────────────────

    private static final Set<String> SALUDO = Set.of("hola", "holi", "hey", "buenos", "buenas", "buen", "dia",
            "dias", "tardes", "noches", "saludos", "tal");
    private static final Set<String> GRACIAS = Set.of("gracias", "gracia", "muchas", "muchisimas", "mil",
            "perfecto", "perfecta", "excelente", "listo", "lista", "ok", "okay", "okey", "vale", "entendido",
            "entiendo", "acuerdo", "bien", "bueno", "genial", "super", "dale", "claro", "buenisimo", "chevere",
            "bacano", "eso", "era", "todo", "ya", "muy", "de");
    private static final Set<String> DESPEDIDA = Set.of("adios", "chao", "chau", "hasta", "luego", "pronto",
            "manana", "nos", "vemos", "bye");
    /** Lo que puede acompañar a un saludo o a un «gracias» sin cambiarlo. */
    private static final Set<String> ACOMPANA = Set.of("copiloto", "sicot", "senor", "senora", "y", "e", "a", "por",
            "favor", "le", "te", "usted", "ti", "que", "como", "esta", "estas", "la", "el");

    /** Los que deciden el tema cuando el mensaje mezcla («gracias, hasta luego» es despedida). */
    private static final Set<String> NUCLEO_DESPEDIDA = Set.of("adios", "chao", "chau", "luego", "vemos", "bye");
    private static final Set<String> NUCLEO_GRACIAS = Set.of("gracias", "gracia", "perfecto", "perfecta",
            "excelente", "listo", "lista", "ok", "okay", "okey", "vale", "entendido", "entiendo", "acuerdo", "bien",
            "bueno", "genial", "super", "dale", "claro", "buenisimo", "chevere", "bacano");
    private static final Set<String> NUCLEO_SALUDO = Set.of("hola", "holi", "hey", "buenos", "buenas", "buen",
            "saludos", "tal");

    private static final Set<String> PREGUNTAS_DE_IDENTIDAD = PreguntaNormalizada.normalizarTodas(
            "quién eres", "qué eres", "quién es usted", "qué es usted", "eres una IA", "eres IA", "es una IA",
            "eres una inteligencia artificial", "eres inteligencia artificial", "eres un robot", "eres un bot",
            "eres humano", "eres una persona", "eres real", "con quién hablo", "con quién estoy hablando",
            "cómo funcionas", "cómo funciona el copiloto", "cómo funciona esto", "qué es el copiloto",
            "eres chatgpt");

    static final String HOLA = "Hola. ¿En qué le ayudo con este contrato? Puede preguntarme, por ejemplo, en qué "
            + "paso va, qué le falta o cuánto vale el contrato.";
    static final String DE_NADA = "Con gusto. Si necesita algo más de este contrato, aquí estoy.";
    static final String HASTA_LUEGO = "Hasta luego. Cuando vuelva, el contrato sigue donde lo dejó.";
    static final String QUIEN_SOY = """
            Soy el Copiloto de SICOT, el asistente de este contrato dentro de la aplicación.

            Las preguntas comunes —en qué paso va, qué le falta, los datos del contrato, qué es cada documento, \
            cómo se hace algo en SICOT— las respondo al instante con los datos de SICOT, sin inteligencia \
            artificial. Las que piden criterio sobre un caso concreto las respondo con el modelo de IA local, y \
            esas tardan más.

            No firmo, no genero documentos ni cambio nada: eso lo hace usted con los botones de cada sub-paso.""";

    // ─────────────────────────────────────────────────────────────────────
    // Preguntas: por confianza
    // ─────────────────────────────────────────────────────────────────────

    /**
     * Palabras que no cuentan para la confianza: no dicen de qué trata la
     * pregunta («¿cuál es el…?», «por favor», «de este contrato»).
     */
    private static final Set<String> SIN_CONTENIDO = Set.of(
            "que", "cual", "cuales", "cuanto", "cuanta", "cuantos", "cuantas", "como", "donde", "cuando", "quien",
            "el", "la", "los", "las", "lo", "un", "una", "unos", "unas", "de", "del", "al", "a", "en", "y", "e", "o",
            "es", "son", "me", "mi", "mis", "le", "se", "su", "sus", "nos", "por", "para", "con", "este", "esta",
            "estos", "estas", "ese", "esa", "hay", "favor", "copiloto", "sicot", "contrato", "hola", "oye",
            "usted", "yo", "ya", "ahora", "entonces", "puede", "puedes", "podria", "podrias", "dime", "digame",
            "dame", "deme", "quiero", "saber", "necesito", "ver", "mostrar", "muestrame");

    /**
     * Lo que delata un caso concreto: una condición, un problema, una cifra.
     * Va al modelo, como en {@link FichaDelInsumo}.
     */
    private static final java.util.regex.Pattern UN_CASO = java.util.regex.Pattern.compile(
            "\\b(si|pero|aunque|porque|problema\\w*|error\\w*|mal|incomplet\\w*|vencid\\w*|venci\\w*|"
                    + "retras\\w*|atras\\w*|rechaz\\w*|distint\\w*|diferente\\w*|equivoc\\w*|perd\\w*|"
                    + "dano\\w*|defect\\w*|deberia|recomiend\\w*|opinas|opina|riesgo\\w*|\\d+)\\b");

    /** Un tema por confianza: grupos obligatorios y vocabulario (con «*» al final, prefijo). */
    private record Regla(Tema tema, List<Set<String>> obligatorias, Set<String> vocabulario) {
    }

    private static final List<Regla> REGLAS = List.of(
            new Regla(Tema.FECHA_Y_HORA,
                    List.of(Set.of("hoy", "hora", "fecha", "dia")),
                    Set.of("hoy", "hora", "fecha", "dia", "estamos", "actual", "exacta")),
            new Regla(Tema.AVANCE,
                    List.of(Set.of("porcentaje", "avance", "avances", "progreso", "llevo", "llevamos", "avanzado",
                            "adelantado", "porciento")),
                    Set.of("porcentaje", "avance", "avances", "progreso", "llevo", "llevamos", "avanzado",
                            "adelantado", "porciento", "va", "voy", "vamos", "total", "general", "completado",
                            "completados", "hecho", "hechos", "sub", "subpasos", "pasos", "proceso", "tengo",
                            "tenemos", "global", "supervision")),
            new Regla(Tema.DOCUMENTOS,
                    List.of(Set.of("documentos", "expediente", "archivos"),
                            Set.of("tengo", "tenemos", "tiene", "hay", "lista", "listado", "estan", "llevo", "van",
                                    "cargados", "generados", "firmados", "subidos", "guardados", "existen", "debo",
                                    "firmar", "pendientes")),
                    Set.of("documentos", "expediente", "archivos", "tengo", "tenemos", "tiene", "lista", "listado",
                            "estan", "llevo", "van", "cargados", "generados", "firmados", "subidos", "guardados",
                            "existen", "todos", "ya", "debo", "firmar", "pendientes", "que")),
            new Regla(Tema.PROCESO,
                    List.of(Set.of("pasos", "etapas", "proceso", "procedimiento"),
                            Set.of("cuantos", "cuantas", "cuales", "todos", "todas", "lista", "listado", "tiene",
                                    "son", "resumen", "proceso", "procedimiento")),
                    Set.of("pasos", "etapas", "proceso", "procedimiento", "tiene", "todos", "todas", "lista",
                            "listado", "resumen", "supervision", "completo", "entero", "sigue", "seguir")),
            new Regla(Tema.QUE_HACER,
                    List.of(Set.of("hago", "hacer", "empiezo", "empezar", "arranco", "toca")),
                    Set.of("hago", "hacer", "empiezo", "empezar", "arranco", "toca", "hoy", "tengo", "debo",
                            "primero", "sigue", "pendiente", "pendientes", "manana")),
            new Regla(Tema.FECHAS_DE_ENTREGA,
                    List.of(Set.of("registr*", "anot*", "agreg*", "pongo", "poner", "acuerd*", "acord*", "pact*",
                            "program*", "ingres*"),
                            Set.of("entrega", "entregas")),
                    Set.of("registr*", "anot*", "agreg*", "pongo", "poner", "acuerd*", "acord*", "pact*",
                            "program*", "ingres*", "entrega", "entregas", "fecha", "fechas", "contratista",
                            "las", "nueva", "nuevas", "otra")));

    /** «¿Qué es…?», «¿qué significa…?»: lo que va antes del término en el glosario. */
    private static final List<String> PREGUNTA_POR_EL_TERMINO = List.of(
            "que quiere decir", "que significa", "que significan", "que son", "que es", "define", "definicion de",
            "explicame que es", "explicame", "a que se refiere");
    private static final Set<String> ARTICULOS = Set.of("el", "la", "los", "las", "un", "una", "lo");

    private final Clock reloj;
    private final GuiaDelPasoActual guiaDelPasoActual;
    private final Map<String, Glosario.Termino> glosario;

    public RespuestasFrecuentes(Clock reloj, GuiaDelPasoActual guiaDelPasoActual) {
        this.reloj = reloj;
        this.guiaDelPasoActual = guiaDelPasoActual;
        this.glosario = Glosario.cargar();
    }

    /**
     * La conversación pura —saludo, «gracias», despedida, «¿quién eres?»—, que
     * se mira antes que cualquier otro atajo: no hay nada que buscar en el
     * contrato.
     */
    public Optional<Frecuente> conversacion(String pregunta) {
        PreguntaNormalizada p = PreguntaNormalizada.de(pregunta);
        if (p.estaVacia() || p.largo() > 80) {
            return Optional.empty();
        }
        if (p.esExactamenteAlguna(PREGUNTAS_DE_IDENTIDAD) || sinAcompanantes(p).map(PREGUNTAS_DE_IDENTIDAD::contains)
                .orElse(false)) {
            return Optional.of(new Frecuente(Tema.IDENTIDAD, 1.0, ChatResponse.delSistema(QUIEN_SOY)));
        }
        List<String> palabras = palabras(p);
        boolean todoConversacion = palabras.stream().allMatch(w -> SALUDO.contains(w) || GRACIAS.contains(w)
                || DESPEDIDA.contains(w) || ACOMPANA.contains(w));
        if (!todoConversacion) {
            return Optional.empty();
        }
        if (palabras.stream().anyMatch(NUCLEO_DESPEDIDA::contains)) {
            return Optional.of(new Frecuente(Tema.DESPEDIDA, 1.0, ChatResponse.delSistema(HASTA_LUEGO)));
        }
        if (palabras.stream().anyMatch(NUCLEO_GRACIAS::contains)) {
            return Optional.of(new Frecuente(Tema.AGRADECIMIENTO, 1.0, ChatResponse.delSistema(DE_NADA)));
        }
        if (palabras.stream().anyMatch(NUCLEO_SALUDO::contains)) {
            return Optional.of(new Frecuente(Tema.SALUDO, 1.0, ChatResponse.delSistema(HOLA)));
        }
        return Optional.empty();
    }

    /**
     * Las preguntas frecuentes sobre el contrato y el proceso. Se mira después
     * de los demás atajos, que dan respuestas más precisas cuando aplican.
     *
     * @param documentos los documentos del contrato; solo se leen si la
     *                   pregunta es por ellos
     */
    public Optional<Frecuente> responder(String pregunta, List<EtapaResponse> etapas,
                                         Supplier<List<DocumentoResponse>> documentos) {
        PreguntaNormalizada p = PreguntaNormalizada.de(pregunta);
        if (p.estaVacia() || p.largo() > 160) {
            return Optional.empty();
        }
        // El glosario va antes del veto: exige el término exacto, y «SHA-256»
        // trae una cifra que no es ningún caso.
        Optional<Frecuente> termino = delGlosario(p);
        if (termino.isPresent()) {
            return termino;
        }
        if (p.coincide(UN_CASO)) {
            return Optional.empty();
        }
        List<String> todas = palabras(p);
        List<String> contenido = todas.stream().filter(w -> !SIN_CONTENIDO.contains(w)).toList();
        if (contenido.isEmpty()) {
            return Optional.empty();
        }
        Regla mejor = null;
        double confianzaMejor = 0;
        for (Regla regla : REGLAS) {
            // Las obligatorias se buscan en todo el mensaje: «¿cuántos pasos
            // son?» se reconoce por «cuántos», que no cuenta como contenido.
            if (!regla.obligatorias().stream().allMatch(grupo -> todas.stream().anyMatch(w -> esta(w, grupo)))) {
                continue;
            }
            double confianza = confianza(contenido, regla.vocabulario());
            if (confianza > confianzaMejor) {
                mejor = regla;
                confianzaMejor = confianza;
            }
        }
        if (mejor == null || confianzaMejor < UMBRAL) {
            return Optional.empty();
        }
        Tema tema = mejor.tema();
        double confianza = confianzaMejor;
        return componer(tema, etapas, documentos).map(r -> new Frecuente(tema, confianza, r));
    }

    /** Qué parte de las palabras con contenido explica el vocabulario del tema. */
    static double confianza(List<String> contenido, Set<String> vocabulario) {
        long explicadas = contenido.stream().filter(w -> esta(w, vocabulario)).count();
        return (double) explicadas / contenido.size();
    }

    private static boolean esta(String palabra, Set<String> vocabulario) {
        if (vocabulario.contains(palabra)) {
            return true;
        }
        for (String v : vocabulario) {
            if (v.endsWith("*") && palabra.startsWith(v.substring(0, v.length() - 1))) {
                return true;
            }
        }
        return false;
    }

    private Optional<ChatResponse> componer(Tema tema, List<EtapaResponse> etapas,
                                            Supplier<List<DocumentoResponse>> documentos) {
        List<EtapaResponse> lasEtapas = etapas == null ? List.of() : etapas;
        return switch (tema) {
            case FECHA_Y_HORA -> Optional.of(ChatResponse.delSistema(fechaYHora()));
            case AVANCE -> lasEtapas.isEmpty() ? Optional.empty() : Optional.of(avance(lasEtapas));
            case DOCUMENTOS -> lasEtapas.isEmpty() ? Optional.empty()
                    : Optional.of(documentos(lasEtapas, documentos.get()));
            case PROCESO -> lasEtapas.isEmpty() ? Optional.empty() : Optional.of(proceso(lasEtapas));
            case FECHAS_DE_ENTREGA -> fechasDeEntrega(lasEtapas);
            // «¿Qué hago hoy?», «¿por dónde empiezo?»: lo que le falta, que es la
            // pregunta de siempre de la guía.
            case QUE_HACER -> lasEtapas.isEmpty() ? Optional.empty()
                    : guiaDelPasoActual.responder("¿qué me falta?", lasEtapas);
            default -> Optional.empty();
        };
    }

    // ─────────────────────────────────────────────────────────────────────
    // Cada respuesta
    // ─────────────────────────────────────────────────────────────────────

    private String fechaYHora() {
        ZonedDateTime ahora = ZonedDateTime.now(reloj);
        return "Son las %s del %s.".formatted(
                ahora.format(DateTimeFormatter.ofPattern("h:mm a", ES_CO)),
                ahora.format(DateTimeFormatter.ofPattern("EEEE d 'de' MMMM 'de' yyyy", ES_CO)));
    }

    private static ChatResponse avance(List<EtapaResponse> etapas) {
        int total = 0;
        int hechos = 0;
        StringBuilder detalle = new StringBuilder();
        for (EtapaResponse e : etapas) {
            List<SubetapaResponse> subs = subs(e);
            long completos = subs.stream().filter(s -> s.estado() == EstadoSubetapa.COMPLETADA).count();
            total += subs.size();
            hechos += (int) completos;
            detalle.append("\n- Paso %d: %s — %d de %d sub-pasos%s".formatted(e.numero(), e.nombre(), completos,
                    subs.size(), e.estado() == EstadoEtapa.EN_CURSO ? " (en curso)" : ""));
        }
        if (total == 0) {
            return ChatResponse.delSistema("Este contrato todavía no tiene sub-pasos registrados en SICOT.");
        }
        int porcentaje = Math.round(100f * hechos / total);
        String texto = "Lleva %d de %d sub-pasos completados: %d %% del proceso.%s".formatted(hechos, total,
                porcentaje, detalle);
        Optional<int[]> enCurso = etapas.stream().filter(e -> e.estado() == EstadoEtapa.EN_CURSO)
                .map(e -> new int[]{e.numero()}).findFirst();
        return ChatResponse.delSistema(texto, enCurso.map(n -> AccionesDelCopiloto.irAPaso(n[0])).orElse(null));
    }

    /**
     * Lo que hay en Documentos para este contrato, y cuáles de los cuatro que
     * firma el supervisor faltan. Los documentos los devuelve DocumentoService
     * ya filtrados por permiso: un supervisor solo ve los de su contrato.
     */
    private ChatResponse documentos(List<EtapaResponse> etapas, List<DocumentoResponse> documentos) {
        Map<Long, String> codigoDelSubpaso = new HashMap<>();
        for (EtapaResponse e : etapas) {
            for (SubetapaResponse s : subs(e)) {
                codigoDelSubpaso.put(s.id(), s.codigo());
            }
        }
        List<DocumentoResponse> todos = documentos == null ? List.of() : documentos;
        List<DocumentoResponse> fotos = todos.stream().filter(d -> d.tipo() == TipoDocumento.IMAGEN).toList();
        List<String> lineas = new ArrayList<>();
        Set<String> firmadosOGenerados = new LinkedHashSet<>();
        for (DocumentoResponse d : todos) {
            if (d.tipo() == TipoDocumento.IMAGEN) {
                continue;
            }
            String subpaso = d.subetapaId() == null ? null : codigoDelSubpaso.get(d.subetapaId());
            if (subpaso != null) {
                firmadosOGenerados.add(subpaso + (d.fechaFirma() != null ? ":firmado" : ":generado"));
            }
            String nombre = d.formatoNombre() != null ? d.formatoNombre()
                    + (d.formatoCodigo() != null ? " (" + d.formatoCodigo() + ")" : "") : d.nombre();
            String cuando = d.fechaFirma() != null
                    ? ", firmado el " + FichaDelContrato.fecha(LocalDate.ofInstant(d.fechaFirma(), reloj.getZone()))
                    : d.fechaSubida() != null
                            ? ", del " + FichaDelContrato.fecha(LocalDate.ofInstant(d.fechaSubida(), reloj.getZone()))
                            : "";
            lineas.add("- " + nombre + (subpaso != null ? " (sub-paso " + subpaso + ")" : "") + cuando);
        }
        StringBuilder sb = new StringBuilder();
        if (lineas.isEmpty() && fotos.isEmpty()) {
            sb.append("Este contrato todavía no tiene documentos en SICOT.");
        } else {
            sb.append("En Documentos tiene ");
            List<String> partes = new ArrayList<>();
            if (!lineas.isEmpty()) {
                partes.add(lineas.size() == 1 ? "1 documento" : lineas.size() + " documentos");
            }
            if (!fotos.isEmpty()) {
                partes.add(fotos.size() == 1 ? "1 foto de la entrega" : fotos.size() + " fotos de la entrega");
            }
            sb.append(String.join(" y ", partes)).append('.');
            if (!lineas.isEmpty()) {
                sb.append('\n').append(String.join("\n", lineas));
            }
        }
        List<String> porFirmar = new ArrayList<>();
        for (EtapaResponse e : etapas) {
            for (SubetapaResponse s : subs(e)) {
                Optional<FichaDeDocumentoFormal.Documento> doc = FichaDeDocumentoFormal.delSubpaso(s.codigo());
                if (doc.isPresent() && !firmadosOGenerados.contains(s.codigo() + ":firmado")
                        && s.estado() != EstadoSubetapa.COMPLETADA) {
                    porFirmar.add("%s%s (sub-paso %s)".formatted(doc.get().nombre(),
                            doc.get().codigo() == null ? "" : " (" + doc.get().codigo() + ")", s.codigo()));
                }
            }
        }
        if (!porFirmar.isEmpty()) {
            sb.append("\n\nDe los que firma usted, le faltan: ").append(String.join("; ", porFirmar)).append('.');
        }
        sb.append("\n\nCon el botón de abajo abre Documentos.");
        return ChatResponse.delSistema(sb.toString(), AccionesDelCopiloto.mostrarDocumentos());
    }

    private static ChatResponse proceso(List<EtapaResponse> etapas) {
        int total = etapas.stream().mapToInt(e -> subs(e).size()).sum();
        String pasos = etapas.stream()
                .map(e -> "- Paso %d: %s (%s)".formatted(e.numero(), e.nombre(), estadoDelPaso(e.estado())))
                .collect(Collectors.joining("\n"));
        return ChatResponse.delSistema(("El proceso de supervisión en SICOT tiene %d pasos y %d sub-pasos. En este "
                + "contrato:\n%s\n\nPregúnteme por cualquiera («¿qué es el 3.2?», «explíqueme el paso 4») y se lo "
                + "explico.").formatted(etapas.size(), total, pasos));
    }

    /** Cómo se registran las fechas de entrega: la explicación del sub-paso donde se registran. */
    private Optional<ChatResponse> fechasDeEntrega(List<EtapaResponse> etapas) {
        for (EtapaResponse e : etapas) {
            for (SubetapaResponse s : subs(e)) {
                if ("Contacto con el contratista y acuerdo de entregas".equals(
                        s.nombre() == null ? null : s.nombre().strip())) {
                    return guiaDelPasoActual.responder("el sub-paso " + s.codigo(), etapas);
                }
            }
        }
        // Un contrato de antes del 15-10-2026 no tiene ese sub-paso.
        return Optional.empty();
    }

    private Optional<Frecuente> delGlosario(PreguntaNormalizada p) {
        String texto = p.toString();
        for (String prefijo : PREGUNTA_POR_EL_TERMINO) {
            if (texto.startsWith(prefijo + " ")) {
                String resto = texto.substring(prefijo.length() + 1);
                List<String> palabras = new ArrayList<>(Arrays.asList(resto.split(" ")));
                while (!palabras.isEmpty() && ARTICULOS.contains(palabras.get(0))) {
                    palabras.remove(0);
                }
                String clave = String.join(" ", palabras);
                Glosario.Termino t = glosario.get(clave);
                if (t == null && clave.endsWith("s")) {
                    t = glosario.get(clave.substring(0, clave.length() - 1));
                }
                if (t != null) {
                    return Optional.of(new Frecuente(Tema.GLOSARIO, 1.0,
                            ChatResponse.delSistema(t.nombre() + ": " + t.definicion())));
                }
                return Optional.empty();
            }
        }
        return Optional.empty();
    }

    // ─────────────────────────────────────────────────────────────────────

    private static List<SubetapaResponse> subs(EtapaResponse e) {
        return e.subEtapas() == null ? List.of() : e.subEtapas();
    }

    private static String estadoDelPaso(EstadoEtapa estado) {
        return estado == EstadoEtapa.COMPLETADA ? "completado"
                : estado == EstadoEtapa.EN_CURSO ? "en curso" : "pendiente";
    }

    private static List<String> palabras(PreguntaNormalizada p) {
        String texto = p.toString();
        return texto.isBlank() ? List.of() : Arrays.stream(texto.split(" ")).filter(Objects::nonNull).toList();
    }

    /** El mensaje sin lo que acompaña («copiloto, ¿quién eres?» → «quien eres»). */
    private static Optional<String> sinAcompanantes(PreguntaNormalizada p) {
        List<String> palabras = new ArrayList<>(palabras(p));
        while (!palabras.isEmpty() && (palabras.get(0).equals("copiloto") || palabras.get(0).equals("oye")
                || palabras.get(0).equals("hola") || palabras.get(0).equals("y"))) {
            palabras.remove(0);
        }
        return palabras.isEmpty() ? Optional.empty() : Optional.of(String.join(" ", palabras));
    }
}
