package co.sena.sicot.ia;

import java.math.BigDecimal;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Comprueba y corrige lo que el modelo redacta a partir de las notas del
 * supervisor, antes de que entre en un documento que se va a firmar.
 *
 * <p>Todas las defensas son deterministas porque no se puede confiar en que el
 * modelo obedezca la instrucción de no inventar (la prueba del 24-09-2026 lo
 * mostró desobedeciéndola en los cinco documentos). Cada excepción que acepta
 * una redacción fiel es exacta, no por piezas: una excepción por piezas dejaba
 * pasar cifras cambiadas (revisión del 29-09-2026).
 * <ol>
 *   <li><b>Nombres casi iguales se corrigen.</b> «Marta Lucía Osipina Gómez»
 *       frente a «MARTA LUCÍA OSPINA GÓMEZ» es el mismo nombre con una letra
 *       cambiada: se sustituye por el nombre exacto. Un nombre alterado en un
 *       acta es peor que no nombrarlo.</li>
 *   <li><b>Una redacción con cifras que no estaban se descarta.</b> Si el texto
 *       trae un número —en cifras o en letras— que no aparece en las notas ni
 *       en los datos del contrato, el modelo lo inventó; entonces se usan las
 *       notas tal como las escribió el supervisor.</li>
 *   <li><b>Una redacción que pierde una cifra, cambia una palabra, dice lo
 *       contrario, agrega afirmaciones de cumplimiento o mezcla otra escritura
 *       también se descarta</b> (desde el 29-09-2026, cuando «5 camas» salió
 *       como «las cunas»), y también la que cambia lo que cuenta una cifra,
 *       agrega o pierde un nombre, cambia un reemplazo por una reparación o
 *       pierde el «bien» o el «mal» de las notas (desde el 02-10-2026).</li>
 * </ol>
 */
public final class FidelidadDeRedaccion {

    private static final Pattern PALABRA = Pattern.compile("[\\p{L}]+");
    private static final Pattern MILES = Pattern.compile("\\d{1,3}(?:\\.\\d{3})+(?:,\\d+)?");

    private FidelidadDeRedaccion() {
    }

    /**
     * Sustituye cada aparición aproximada de un nombre conocido por su forma
     * exacta.
     *
     * <p>Aproximada quiere decir: la misma cantidad de palabras, las mismas
     * iniciales en cada palabra y, sin tildes ni mayúsculas, una distancia de
     * edición de 1 cada 8 letras como máximo. Solo para nombres de tres
     * palabras o más, y nunca sobre un texto que ya es, exactamente, alguno de
     * los nombres conocidos. Con nombres de dos palabras la corrección cambiaba
     * a otras personas («Andrea Ospina» por el supervisor «Andrés Ospina») o
     * palabras comunes («una mesa» por «Ana Mesa»), y con dos nombres parecidos
     * la segunda pasada «corregía» el que ya estaba bien (revisión del
     * 24-09-2026). Un nombre de dos palabras mal escrito es un riesgo menor que
     * atribuirle a alguien lo que hizo otra persona.
     */
    public static String corregirNombres(String texto, List<String> nombres) {
        Set<String> exactos = new HashSet<>();
        for (String n : nombres) {
            if (n != null && !n.isBlank()) {
                exactos.add(normalizar(String.join(" ", n.trim().split("\\s+"))));
            }
        }
        String resultado = texto;
        for (String nombre : nombres) {
            if (nombre == null || nombre.isBlank()) {
                continue;
            }
            String[] partesNombre = nombre.trim().split("\\s+");
            if (partesNombre.length < 3) {
                continue;
            }
            String objetivo = normalizar(String.join(" ", partesNombre));
            String[] palabrasObjetivo = objetivo.split(" ");
            int tolerancia = Math.max(1, objetivo.length() / 8);

            List<int[]> palabras = new ArrayList<>();
            Matcher m = PALABRA.matcher(resultado);
            while (m.find()) {
                palabras.add(new int[]{m.start(), m.end()});
            }
            StringBuilder sb = new StringBuilder();
            int cursor = 0;
            int i = 0;
            while (i + partesNombre.length <= palabras.size()) {
                int ini = palabras.get(i)[0];
                int fin = palabras.get(i + partesNombre.length - 1)[1];
                String[] ventana = new String[partesNombre.length];
                for (int k = 0; k < partesNombre.length; k++) {
                    int[] w = palabras.get(i + k);
                    ventana[k] = normalizar(resultado.substring(w[0], w[1]));
                }
                String ventanaNorm = String.join(" ", ventana);
                if (!exactos.contains(ventanaNorm) && mismasIniciales(ventana, palabrasObjetivo)) {
                    int d = distancia(ventanaNorm, objetivo);
                    if (d > 0 && d <= tolerancia) {
                        sb.append(resultado, cursor, ini).append(nombre.trim());
                        cursor = fin;
                        i += partesNombre.length;
                        continue;
                    }
                }
                i++;
            }
            sb.append(resultado.substring(cursor));
            resultado = sb.toString();
        }
        return resultado;
    }

    /**
     * Quita el año que la redacción le agrega a una fecha que las notas
     * escriben sin año: «antes del 20 de octubre» redactado «antes del 20 de
     * octubre de 2026» queda como lo escribió el supervisor.
     *
     * <p>En un registro formal el modelo completa el año casi siempre, con
     * cualquier temperatura, y la comprobación lo descartaba como «agregaba
     * cifras» (auditoría del 02-10-2026, en vivo con qwen2.5:7b). Aceptar el
     * año supuesto no es una opción: al cambiar de año sería un dato
     * inventado, y el diálogo de revisión no resalta números. Así el
     * documento no lleva nada que el supervisor no dio, y la comprobación de
     * fechas sigue exigiendo que una fecha sin año se quede sin año. Si las
     * notas también escriben ese mismo día con año, ese año es suyo y no se
     * toca.
     */
    public static String quitarAniosAgregados(String redactado, String notas) {
        if (redactado == null || notas == null) {
            return redactado;
        }
        List<Fecha> deNotas = fechas(normalizarCifras(notas));
        String r = redactado;
        for (Fecha f : deNotas) {
            if (f.anio() != null || f.mes() < 1 || f.mes() > 12
                    || deNotas.stream().anyMatch(o -> o.anio() != null && o.dia() == f.dia() && o.mes() == f.mes())) {
                continue;
            }
            String d = "0?" + f.dia();
            String diaLargo = f.dia() == 1 ? "(?:0?1|primero)" : d;
            r = Pattern.compile("(?<![\\d/.,-])(" + d + "[/-]0?" + f.mes() + ")[/-]\\d{4}(?![\\d/-])")
                    .matcher(r).replaceAll("$1");
            r = Pattern.compile("(?<![\\p{L}\\d])(" + diaLargo + "\\s+de\\s+" + MESES[f.mes()]
                            + ")\\s+(?:de|del)\\s+\\d{4}(?!\\d)", Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE)
                    .matcher(r).replaceAll("$1");
        }
        return r;
    }

    /**
     * Un preámbulo dirigido al usuario en la primera línea, hasta sus dos
     * puntos: «Aquí tiene el texto:», «A continuación, la redacción:»,
     * «Observaciones:».
     */
    private static final Pattern PREAMBULO = Pattern.compile("^(?:aqu[ií]\\s+(?:tiene|tienes|est[aá]|va|le|te"
            + "|presento|el|la|los|las)|a\\s+continuaci[oó]n|claro|por\\s+supuesto|texto|redacci[oó]n"
            + "|observaciones)[^:\\n]{0,80}:\\s*", Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);

    /** Todo el texto entre comillas, sin otras comillas dentro, con su punto final adentro o afuera. */
    private static final Pattern ENTRE_COMILLAS = Pattern.compile("^[\"“«]([^\"“”«»]+)[\"”»](\\.?)$");

    /**
     * Quita lo que envuelve la redacción sin ser parte de ella: el markdown
     * (negritas, títulos, viñetas), un preámbulo para el usuario y las
     * comillas que encierran todo el texto. El prompt lo prohíbe, pero un
     * modelo pequeño responde a veces «Aquí tiene el texto: "Se recibieron 20
     * carpas."», y eso no trae cifras ni palabras parecidas: pasaba todas las
     * comprobaciones y el apartado de observaciones de un acta empezaba con
     * un mensaje para el usuario (auditoría del 02-10-2026). Lo que dice la
     * redacción no cambia.
     */
    public static String quitarEnvoltorio(String redactado) {
        if (redactado == null) {
            return null;
        }
        String t = redactado.replace("**", "").replace("__", "")
                .replaceAll("(?m)^[ \\t]*#{1,6}[ \\t]*", "")
                .replaceAll("(?m)^[ \\t]*[-*•][ \\t]+", "")
                .strip();
        t = PREAMBULO.matcher(t).replaceFirst("").strip();
        Matcher comillas = ENTRE_COMILLAS.matcher(t);
        if (comillas.matches()) {
            String dentro = comillas.group(1).strip();
            t = !comillas.group(2).isEmpty() && !dentro.endsWith(".") ? dentro + "." : dentro;
        }
        return t;
    }

    private static boolean mismasIniciales(String[] a, String[] b) {
        if (a.length != b.length) {
            return false;
        }
        for (int k = 0; k < a.length; k++) {
            if (a[k].isEmpty() || b[k].isEmpty() || a[k].charAt(0) != b[k].charAt(0)) {
                return false;
            }
        }
        return true;
    }

    /**
     * Por qué la redacción no es fiel a las notas, o {@code null} si lo es: la
     * cadena completa de comprobaciones, en el orden en que se informan. La
     * usan el servicio y las pruebas, para que las dos no puedan divergir.
     */
    public static String motivoDeInfidelidad(String corregido, String recortadas, List<String> datos) {
        return corregido.isBlank() ? "venía vacía"
                : enOtraEscritura(corregido, recortadas)
                        ? "mezclaba texto en otro idioma"
                : !sinCifrasInventadas(corregido, recortadas, datos)
                        ? "agregaba cifras que no estaban en sus notas"
                : !sinFechasNiHorasCambiadas(corregido, recortadas)
                        ? "cambiaba o perdía fechas u horas de sus notas"
                : !conservaLasCifras(corregido, recortadas, datos)
                        ? "perdía cifras de sus notas"
                : !sinCosasCambiadas(corregido, recortadas, datos)
                        ? "cambiaba lo que cuentan las cifras de sus notas"
                : !sinPalabrasCambiadas(corregido, recortadas, datos)
                        ? "cambiaba palabras de sus notas por otras parecidas"
                : !sinReparacionPorReemplazo(corregido, recortadas)
                        ? "cambiaba un reemplazo por una reparación, o al revés"
                : !sinValoracionPerdida(corregido, recortadas)
                        ? "perdía lo que sus notas califican de bien o de mal"
                : !sinSentidoInvertido(corregido, recortadas)
                        ? "decía lo contrario de sus notas"
                : !sinPendientesDadosPorHechos(corregido, recortadas)
                        ? "daba por hecho lo que sus notas dejan pendiente"
                : !sinHechosDadosPorPendientes(corregido, recortadas)
                        ? "dejaba pendiente lo que sus notas dan por hecho"
                : !sinAfirmacionesAgregadas(corregido, recortadas)
                        ? "afirmaba sobre plazos, cumplimiento o calidad algo que sus notas no dicen"
                : !sinNombresAgregados(corregido, recortadas, datos)
                        ? "agregaba nombres que no estaban en sus notas"
                : !sinNombresPerdidos(corregido, recortadas, datos)
                        ? "perdía nombres de sus notas"
                : null;
    }

    // ── Nombres agregados ───────────────────────────────────────────────────

    /** Una palabra con mayúscula inicial, de tres letras o más: «Carlos», «Pérez», «SENA». */
    private static final Pattern CON_MAYUSCULA = Pattern.compile("(?<![\\p{L}\\d])\\p{Lu}\\p{L}{2,}");

    /**
     * Lo que la redacción puede escribir con mayúscula aunque las notas no lo
     * digan: la entidad y el centro, los documentos del proceso y los papeles
     * del contrato, que un registro formal suele escribir con mayúscula. Los
     * meses y los días se suman aparte (las fechas se comprueban en
     * {@link #sinFechasNiHorasCambiadas}).
     */
    private static final Set<String> NOMBRES_DE_LA_CASA = Set.of("sena", "servicio", "nacional", "aprendizaje",
            "centro", "tecnologico", "mobiliario", "regional", "antioquia", "itagui", "colombia", "sicot",
            "copiloto", "acta", "inicio", "informe", "supervision", "recibo", "satisfaccion", "bienes",
            "certificacion", "cumplimiento", "final", "supervisor", "supervisora", "contratista", "contrato",
            "contratante", "entidad");

    /**
     * ¿Trae la redacción un nombre propio que ni las notas ni el contrato
     * dan? Ninguna otra comprobación lo veía: «el almacenista firmó el
     * recibido» redactado «el almacenista Carlos Pérez firmó el recibido» no
     * cambia cifras ni palabras parecidas, y el Acta de Recibo salía con una
     * persona inventada (auditoría del 02-10-2026; el modelo ya había
     * desobedecido la instrucción de no agregar nombres el 24-09-2026). Cuenta
     * toda palabra con mayúscula que no empieza una frase y que, sin tildes ni
     * mayúsculas, no está en las notas, en los datos del contrato ni entre
     * {@link #NOMBRES_DE_LA_CASA}: «juan ospina» escrito en minúscula en las
     * notas y «Juan Ospina» en la redacción es el mismo nombre.
     */
    public static boolean sinNombresAgregados(String redactado, String notas, List<String> datosConocidos) {
        if (redactado == null) {
            return true;
        }
        Set<String> conocidas = new HashSet<>(fichas(notas));
        for (String dato : datosConocidos) {
            conocidas.addAll(fichas(dato));
        }
        conocidas.addAll(NOMBRES_DE_LA_CASA);
        conocidas.addAll(java.util.Arrays.asList(MESES).subList(1, MESES.length));
        conocidas.addAll(DIAS_DE_LA_SEMANA);
        Matcher m = CON_MAYUSCULA.matcher(redactado);
        while (m.find()) {
            String w = normalizar(m.group());
            if (empiezaUnaFrase(redactado, m.start()) || conocidas.contains(w)
                    || conocidas.stream().anyMatch(c -> mismaPalabra(c, w))) {
                continue;
            }
            return false;
        }
        return true;
    }

    /**
     * Un nombre propio en las notas: palabras seguidas con mayúscula inicial y
     * el resto en minúscula («Jorge Restrepo»). Las siglas y las notas escritas
     * todo en mayúsculas no cuentan: ahí no se distingue un nombre.
     */
    private static final Pattern NOMBRE_EN_LAS_NOTAS = Pattern.compile(
            "(?<![\\p{L}\\d])\\p{Lu}\\p{Ll}{2,}(?:[ \\t]+\\p{Lu}\\p{Ll}{2,})*(?![\\p{L}\\d])");

    /**
     * ¿Conserva la redacción a las personas y entidades que las notas
     * nombran? En la medición del 02-10-2026, «recibí con el almacenista Jorge
     * Restrepo 25 computadores…» salió tres de cuatro veces «Se recibieron 25
     * computadores…»: la forma impersonal se comía al almacenista, ninguna
     * comprobación lo veía (no hay cifras ni palabras parecidas en juego) y el
     * Acta de Recibo perdía quién recibió. Un nombre es una racha de palabras
     * con mayúscula que sigue a una minúscula o a una coma, donde en español
     * solo va mayúscula si es un nombre; al principio de una frase, de un
     * renglón o tras una viñeta la primera palabra no cuenta. Basta con que la
     * redacción conserve una de sus palabras («el señor Restrepo»). No se
     * exigen los datos del contrato, que el prompt pide no repetir, ni
     * {@link #NOMBRES_DE_LA_CASA}, los meses o los días.
     */
    public static boolean sinNombresPerdidos(String redactado, String notas, List<String> datosConocidos) {
        if (redactado == null || notas == null) {
            return true;
        }
        Set<String> sinExigir = new HashSet<>(NOMBRES_DE_LA_CASA);
        for (String dato : datosConocidos) {
            sinExigir.addAll(fichas(dato));
        }
        sinExigir.addAll(java.util.Arrays.asList(MESES).subList(1, MESES.length));
        sinExigir.addAll(DIAS_DE_LA_SEMANA);
        List<String> deLaRedaccion = fichas(redactado);
        Matcher m = NOMBRE_EN_LAS_NOTAS.matcher(notas);
        while (m.find()) {
            List<String> palabras = fichas(m.group());
            if (!sigueAMinusculaOComa(notas, m.start())) {
                palabras = palabras.subList(1, palabras.size());
            }
            List<String> exigidas = palabras.stream().filter(p -> !sinExigir.contains(p)).toList();
            if (!exigidas.isEmpty() && exigidas.stream()
                    .noneMatch(p -> deLaRedaccion.stream().anyMatch(w -> mismaPalabra(w, p)))) {
                return false;
            }
        }
        return true;
    }

    /** ¿Va la posición detrás de una palabra en minúscula o de una coma, con solo espacios en medio? */
    private static boolean sigueAMinusculaOComa(String texto, int i) {
        int j = i - 1;
        while (j >= 0 && (texto.charAt(j) == ' ' || texto.charAt(j) == '\t')) {
            j--;
        }
        return j >= 0 && (texto.charAt(j) == ',' || Character.isLowerCase(texto.charAt(j)));
    }

    /** ¿Va la posición al principio del texto, de un renglón o de una frase (comillas y signos de apertura aparte)? */
    private static boolean empiezaUnaFrase(String texto, int i) {
        int j = i - 1;
        while (j >= 0 && " \t\"'«“¿¡(".indexOf(texto.charAt(j)) >= 0) {
            j--;
        }
        return j < 0 || ".!?:;…\n".indexOf(texto.charAt(j)) >= 0;
    }

    // ── Cifras, fechas y horas ──────────────────────────────────────────────

    /**
     * ¿Cada número del texto redactado está en las notas o en los datos del
     * contrato? En cifras se comparan por su valor, así que «120.450.000» y
     * «120450000» son el mismo número pero «2,5» y «25» no. En letras también
     * se comparan por valor: «treinta pupitres» por «30 pupitres» es la misma
     * cifra. El modelo convirtió el valor del contrato en letras equivocadas el
     * 24-09-2026, y un número inventado en letras pasaba por no tener dígitos.
     *
     * <p>Las piezas de una fecha, de una hora o de un dato del contrato no
     * autorizan una cantidad: el «2» de «02/10/2026», el «8» de «8 am» o el
     * dígito de verificación del NIT dejaban pasar «dos de ellas», «los 8
     * computadores» o «7 computadores» inventados (revisión del 29-09-2026).
     * Una fecha o una hora de las notas se reconoce entera en la redacción, y
     * un dato del contrato cuenta solo como identificador completo.
     */
    public static boolean sinCifrasInventadas(String redactado, String notas, List<String> datosConocidos) {
        String textoNotas = normalizarCifras(notas == null ? "" : notas);
        String textoRedactado = normalizarCifras(redactado == null ? "" : redactado);
        StringBuilder notasSinReferencias = new StringBuilder(textoNotas);
        StringBuilder redaccionSinReferencias = new StringBuilder(textoRedactado);
        taparFechasYHoras(textoNotas, notasSinReferencias, textoRedactado, redaccionSinReferencias);
        taparDatosDelContrato(notasSinReferencias, datosConocidos);
        taparDatosDelContrato(redaccionSinReferencias, datosConocidos);
        Set<String> conocidas = new HashSet<>(valoresEnOrden(notasSinReferencias.toString()));
        conocidas.addAll(subPasos(textoNotas));
        conocidas.addAll(identificadores(datosConocidos));
        Set<String> contadasConArticulo = contadasConArticulo(notasSinReferencias.toString());
        for (String[] valorYCosa : valoresConCosa(redaccionSinReferencias.toString(), false)) {
            String valor = valorYCosa[0];
            if (conocidas.contains(valor)) {
                continue;
            }
            // «se hizo una visita» → «se realizó 1 visita»: el artículo de las
            // notas no cuenta como cifra, pero el «1» de la redacción sí, y se
            // descartaba una redacción fiel (sonda del 28-12-2026).
            if (valor.equals("1") && valorYCosa[1] != null
                    && contadasConArticulo.contains(raiz(valorYCosa[1]))) {
                continue;
            }
            return false;
        }
        return true;
    }

    /** Lo que las notas cuentan con un artículo: «una visita», «un computador». */
    private static Set<String> contadasConArticulo(String textoNotas) {
        Set<String> r = new HashSet<>();
        List<String> fs = fichas(textoNotas);
        for (int i = 0; i + 1 < fs.size(); i++) {
            String f = fs.get(i);
            if ((f.equals("un") || f.equals("una") || f.equals("uno")) && fs.get(i + 1).length() >= 4) {
                r.add(raiz(fs.get(i + 1)));
            }
        }
        return r;
    }

    /**
     * Un número de sub-paso del procedimiento («3.1», «4.2») al principio de
     * una frase. La revisión del paso le pide al supervisor contar qué hizo
     * «en cada uno de estos puntos», así que sus notas suelen empezar cada
     * frase con uno, y la redacción formal los quita con razón. Solo ahí: un
     * «2.5 toneladas» en medio de la frase es un decimal, no un sub-paso, y
     * perderlo se tiene que notar (revisión del 29-09-2026).
     */
    private static final Pattern SUB_PASO = Pattern.compile("(?:^|(?<=[\\n;.]))\\s*([1-6]\\.[1-9])(?=\\s+\\p{L})");

    /** Candidato a número de un punto de lista: «1. revisé…», «2) …». */
    private static final Pattern ENUMERADOR = Pattern.compile("(?<![\\p{L}\\d.,:])(\\d{1,2})[.)](?=\\s)");

    /**
     * Un ordinal abreviado, con la palabra que lo sigue: «1ra entrega», «2do
     * piso», «4.º nivel». El sufijo va pegado y el número no puede ser la cola
     * de otro: «71204 va» no es un «4.º».
     */
    private static final Pattern ORDINAL = Pattern.compile(
            "(?<![\\d.,])((\\d{1,2})(?:ro|ra|do|da|er|to|ta|vo|va|no|na|mo|ma|\\.?[°ºª]))(?![\\p{L}\\d])"
                    + "(?:\\s+(\\p{L}+))?",
            Pattern.CASE_INSENSITIVE);

    private static final String[] MESES = {"", "enero", "febrero", "marzo", "abril", "mayo", "junio", "julio",
            "agosto", "septiembre", "octubre", "noviembre", "diciembre"};

    private static final Set<String> DIAS_DE_LA_SEMANA = Set.of("lunes", "martes", "miercoles", "jueves", "viernes",
            "sabado", "domingo");

    /** Una fecha en cifras, con año o sin él: «15/09/2026», «29-09-2026», «15/09». */
    private static final Pattern FECHA = Pattern.compile(
            "(?<![\\d/.,-])(\\d{1,2})[/-](\\d{1,2})(?:[/-](\\d{4}))?(?![\\d/-])");

    /** Una fecha en letras: «15 de septiembre», «1 de octubre de 2026», «primero de mayo». */
    private static final Pattern FECHA_LARGA = Pattern.compile("(?<![\\p{L}\\d])(\\d{1,2}|primero)\\s+de\\s+("
            + String.join("|", java.util.Arrays.copyOfRange(MESES, 1, MESES.length))
            + ")(?:\\s+(?:de|del)\\s+(\\d{4}))?(?!\\d)");

    /** Una hora con minutos o con «a. m.»/«p. m.»: «10:30», «10:30 am», «8 a. m.», «2 pm». */
    private static final Pattern HORA = Pattern.compile("(?<![\\d:/.,])(\\d{1,2})(?::(\\d{2})"
            + "(?:\\s*([ap])\\.?\\s?m\\.?(?![a-z]))?|\\s*([ap])\\.?\\s?m\\.?(?![a-z]))");

    private record Fecha(int dia, int mes, String anio) {
    }

    private record Hora(int hora, int minutos, char meridiano) {
    }

    /** Las fechas de un texto normalizado, en el orden en que aparecen. */
    private static List<Fecha> fechas(String texto) {
        java.util.TreeMap<Integer, Fecha> porPosicion = new java.util.TreeMap<>();
        Matcher corta = FECHA.matcher(texto);
        while (corta.find()) {
            porPosicion.put(corta.start(), new Fecha(Integer.parseInt(corta.group(1)),
                    Integer.parseInt(corta.group(2)), corta.group(3)));
        }
        Matcher larga = FECHA_LARGA.matcher(texto);
        while (larga.find()) {
            int dia = larga.group(1).equals("primero") ? 1 : Integer.parseInt(larga.group(1));
            int mes = java.util.Arrays.asList(MESES).indexOf(larga.group(2));
            porPosicion.put(larga.start(), new Fecha(dia, mes, larga.group(3)));
        }
        return new ArrayList<>(porPosicion.values());
    }

    /** Dónde está la fecha en el texto normalizado, en cifras o en letras, entera; {@code null} si no está. */
    private static int[] dondeEsta(String texto, Fecha f) {
        String d = "0?" + f.dia();
        String anio = f.anio() == null ? "(?![/-]?\\d)" : "[/-]" + f.anio() + "(?!\\d)";
        Matcher corta = Pattern.compile("(?<![\\d/.,-])" + d + "[/-]0?" + f.mes() + anio).matcher(texto);
        if (corta.find()) {
            return new int[]{corta.start(), corta.end()};
        }
        if (f.mes() < 1 || f.mes() > 12) {
            return null;
        }
        String diaLargo = f.dia() == 1 ? "(?:0?1|primero)" : d;
        String anioLargo = f.anio() == null ? "(?!\\s+(?:de|del)\\s+\\d)" : "\\s+(?:de|del)\\s+" + f.anio() + "(?!\\d)";
        Matcher larga = Pattern.compile("(?<![\\p{L}\\d])" + diaLargo + "\\s+de\\s+" + MESES[f.mes()] + anioLargo)
                .matcher(texto);
        return larga.find() ? new int[]{larga.start(), larga.end()} : null;
    }

    private static List<Hora> horas(String texto) {
        List<Hora> r = new ArrayList<>();
        Matcher m = HORA.matcher(texto);
        while (m.find()) {
            r.add(horaDe(m));
        }
        return r;
    }

    private static Hora horaDe(Matcher m) {
        int minutos = m.group(2) == null ? -1 : Integer.parseInt(m.group(2));
        String meridiano = m.group(3) != null ? m.group(3) : m.group(4);
        return new Hora(Integer.parseInt(m.group(1)), minutos, meridiano == null ? 0 : meridiano.charAt(0));
    }

    /**
     * Dónde está la hora en la redacción: la misma hora y minutos, y el mismo
     * meridiano si los dos lo dicen. «2 pm» y «14:00» son la misma hora.
     */
    private static int[] dondeEsta(String texto, Hora h) {
        Matcher m = HORA.matcher(texto);
        while (m.find()) {
            Hora otra = horaDe(m);
            boolean mismosMinutos = otra.minutos() == h.minutos() || (h.minutos() <= 0 && otra.minutos() <= 0);
            boolean mismoMeridiano = otra.meridiano() == h.meridiano() || otra.meridiano() == 0 || h.meridiano() == 0;
            boolean mismaHora = otra.hora() == h.hora() || en24(otra) == en24(h);
            if (mismaHora && mismosMinutos && mismoMeridiano) {
                return new int[]{m.start(), m.end()};
            }
        }
        return null;
    }

    private static int en24(Hora h) {
        if (h.meridiano() == 'p' && h.hora() < 12) {
            return h.hora() + 12;
        }
        if (h.meridiano() == 'a' && h.hora() == 12) {
            return 0;
        }
        return h.hora();
    }

    /**
     * Tapa en las notas todas sus fechas y horas, y en la redacción las MISMAS
     * fechas y horas de las notas (no otras: una fecha inventada tiene que
     * seguir viéndose como cifras que no estaban).
     */
    private static void taparFechasYHoras(String textoNotas, StringBuilder notas, String textoRedactado,
                                          StringBuilder redaccion) {
        for (Pattern p : List.of(FECHA, FECHA_LARGA, HORA)) {
            Matcher m = p.matcher(textoNotas);
            while (m.find()) {
                tapar(notas, m.start(), m.end());
            }
        }
        for (Fecha f : fechas(textoNotas)) {
            int[] donde = dondeEsta(textoRedactado, f);
            if (donde != null) {
                tapar(redaccion, donde[0], donde[1]);
            }
        }
        for (Hora h : horas(textoNotas)) {
            int[] donde = dondeEsta(textoRedactado, h);
            if (donde != null) {
                tapar(redaccion, donde[0], donde[1]);
            }
        }
    }

    /**
     * Los datos del contrato que la redacción puede omitir o repetir son
     * identificadores completos (número del contrato, NIT, valor), de cinco
     * cifras o más. Los fragmentos de un código —el «1» de «CO1», el dígito de
     * verificación del NIT— no: eximirlos dejaba perder «7 computadores» sin
     * que se notara (revisión del 29-09-2026).
     */
    private static final int DIGITOS_DE_UN_IDENTIFICADOR = 5;

    private static Set<String> identificadores(List<String> datosConocidos) {
        Set<String> r = new HashSet<>();
        for (String dato : datosConocidos) {
            if (dato == null) {
                continue;
            }
            for (String v : valoresEnOrden(normalizar(dato))) {
                if (v.replace(".", "").length() >= DIGITOS_DE_UN_IDENTIFICADOR) {
                    r.add(v);
                }
            }
        }
        return r;
    }

    /** Tapa cada dato del contrato escrito entero («71204-2026», «900123456-7»): sus números no son cantidades. */
    private static void taparDatosDelContrato(StringBuilder texto, List<String> datosConocidos) {
        String t = texto.toString();
        for (String dato : datosConocidos) {
            if (dato == null || dato.strip().length() < DIGITOS_DE_UN_IDENTIFICADOR || !dato.matches(".*\\d.*")) {
                continue;
            }
            String buscado = normalizar(dato.strip());
            for (int k = t.indexOf(buscado); k >= 0; k = t.indexOf(buscado, k + 1)) {
                tapar(texto, k, k + buscado.length());
            }
        }
    }

    private static Set<String> subPasos(String textoNotas) {
        Set<String> r = new HashSet<>();
        Matcher m = SUB_PASO.matcher(textoNotas);
        while (m.find()) {
            r.add(valorCanonico(m.group(1)));
        }
        return r;
    }

    /**
     * ¿Cada cantidad de las notas sigue en la redacción? El 29-09-2026 el
     * supervisor escribió «la entrega de 5 camas» y el modelo redactó «la
     * recepción de las cunas»: sin la cantidad, el acta ya no dice lo que el
     * supervisor verificó. Una cantidad que se pierde es tan grave como una que
     * se inventa.
     *
     * <p>Una cantidad se da por conservada si la redacción trae el mismo valor,
     * en cifras o en letras («treinta y uno» por «31»; «treinta» no), tantas
     * veces como en las notas («5 sillas y 5 mesas» necesita los dos cincos) y
     * en el mismo orden relativo («12 mesas y 5 sillas» no es «5 mesas y 12
     * sillas»). No se exige lo que la redacción quita con razón, y cada
     * excepción es exacta, porque una excepción por piezas dejaba pasar
     * cantidades cambiadas:
     * <ul>
     *   <li>los números de sub-paso al principio de una frase, y los de una
     *       lista solo si van 1, 2, 3… y la lista empieza al principio de las
     *       notas o de un renglón («mesas recibidas: 12.» es una cantidad);</li>
     *   <li>los identificadores del contrato, que el prompt pide no repetir;</li>
     *   <li>las fechas y las horas, que se comprueban enteras en
     *       {@link #sinFechasNiHorasCambiadas};</li>
     *   <li>un ordinal en letras junto a la misma palabra («segundo piso» por
     *       «2do piso»).</li>
     * </ul>
     */
    public static boolean conservaLasCifras(String redactado, String notas, List<String> datosConocidos) {
        if (notas == null || notas.isBlank()) {
            return true;
        }
        String textoNotas = normalizarCifras(notas);
        String textoRedactado = redactado == null ? "" : normalizarCifras(redactado);
        List<String> fichasRedaccion = fichas(redactado);
        if (!ordinalesConservados(textoNotas, textoRedactado, fichasRedaccion)) {
            return false;
        }
        // Calificadores que limitan lo recibido: perderlos cambia la cantidad
        // («entregó la mitad de los bienes» no es «entregó los bienes»).
        Set<String> palabrasRedaccion = palabrasLargas(redactado);
        for (String v : palabrasLargas(notas)) {
            for (String raiz : List.of("mitad", "parcial")) {
                if (v.startsWith(raiz) && palabrasRedaccion.stream().noneMatch(w -> w.startsWith(raiz))) {
                    return false;
                }
            }
        }
        StringBuilder[] sinReferencias = sinReferencias(textoNotas, textoRedactado, datosConocidos);
        StringBuilder notasSinReferencias = sinReferencias[0];
        StringBuilder redaccionSinReferencias = sinReferencias[1];
        Set<String> identificadores = identificadores(datosConocidos);
        List<String[]> conCosa = valoresConCosa(notasSinReferencias.toString(), false).stream()
                .filter(v -> !identificadores.contains(v[0])).toList();
        List<String> deNotas = conCosa.stream().map(v -> v[0]).toList();
        // «2 hornos, 1 nevera» redactado «dos hornos, una nevera»: el artículo
        // vale por el 1 solo delante de la misma cosa que las notas cuentan
        // con 1. En general no cuenta, porque casi siempre es un artículo
        // (medición con qwen2.5:7b del 01-10-2026).
        Set<String> contadasConUno = new HashSet<>();
        conCosa.stream().filter(v -> v[0].equals("1") && v[1] != null).forEach(v -> contadasConUno.add(v[1]));
        if (!contadasConUno.isEmpty()) {
            Matcher articulo = Pattern.compile("(?<![\\p{L}\\d])(un[ao]?)\\s+(\\p{L}+)")
                    .matcher(redaccionSinReferencias.toString());
            while (articulo.find()) {
                String cosa = articulo.group(2);
                if (contadasConUno.stream().anyMatch(c -> mismaPalabra(c, cosa))) {
                    redaccionSinReferencias.replace(articulo.start(1), articulo.end(1),
                            "1" + " ".repeat(articulo.group(1).length() - 1));
                }
            }
        }
        // «5 funcionaron y 1 no calentó» redactado «cinco funcionaron y uno no
        // calentó»: «uno» suelto, o «una» antes de una pausa o de un «no», no
        // acompaña a nada y es el número, no un artículo. Vale por un 1 de las
        // notas; para inventar sigue sin contar (medición del 02-10-2026).
        if (deNotas.contains("1")) {
            Matcher suelto = UNO_SUELTO.matcher(redaccionSinReferencias.toString());
            while (suelto.find()) {
                redaccionSinReferencias.replace(suelto.start(), suelto.end(),
                        "1" + " ".repeat(suelto.group().length() - 1));
            }
        }
        List<String> deRedaccion = new ArrayList<>(valoresEnOrden(redaccionSinReferencias.toString()));
        // «las dos corresponden a lo entregado» → «ambas corresponden…»: para
        // conservar un «dos» de las notas, «ambas» vale. Para inventar no
        // cuenta: «5 camas y 12 mesas, ambas en buen estado» no agrega un 2.
        fichas(redactado).stream().filter(f -> f.equals("ambos") || f.equals("ambas")).forEach(f -> deRedaccion.add("2"));
        java.util.Map<String, Long> cuantasEnRedaccion = deRedaccion.stream()
                .collect(java.util.stream.Collectors.groupingBy(v -> v, java.util.stream.Collectors.counting()));
        // Una cifra repetida se exige tantas veces como cosas distintas
        // acompaña: «5 sillas y 5 mesas» necesita los dos cincos, pero «2
        // sillas con rayones, se pidió el cambio de esas 2» es una sola cosa.
        java.util.Map<String, Set<String>> cosasPorValor = new java.util.HashMap<>();
        for (String[] v : conCosa) {
            Set<String> cosas = cosasPorValor.computeIfAbsent(v[0], k -> new HashSet<>());
            if (v[1] != null && cosas.stream().noneMatch(c -> mismaPalabra(c, v[1]))) {
                cosas.add(v[1]);
            }
        }
        for (var e : cosasPorValor.entrySet()) {
            long necesarias = Math.max(1, e.getValue().size());
            if (cuantasEnRedaccion.getOrDefault(e.getKey(), 0L) < necesarias) {
                return false;
            }
        }
        // «faltan 5 de las 20 mesas» redactado «de las 20 mesas faltan 5»: el
        // partitivo vuelto dice lo mismo con el total delante, y el orden de
        // las cifras se mira como si estuviera derecho. Con la parte y el
        // total cambiados («de las 5 mesas faltan 20») ya no es lo mismo
        // (sonda del 31-12-2026).
        List<String[]> partitivos = partitivos(notasSinReferencias.toString(), false);
        for (String[] vuelto : partitivos(redaccionSinReferencias.toString(), true)) {
            for (String[] derecho : partitivos) {
                if (vuelto[0].equals(derecho[1]) && vuelto[1].equals(derecho[0])) {
                    return false;
                }
                if (vuelto[0].equals(derecho[0]) && vuelto[1].equals(derecho[1])) {
                    enderezar(deRedaccion, derecho[0], derecho[1]);
                }
            }
        }
        List<String> ordenNotas = deNotas.stream().distinct().toList();
        List<String> ordenRedaccion = deRedaccion.stream().distinct().filter(ordenNotas::contains).toList();
        return ordenNotas.equals(ordenRedaccion);
    }

    /** El fin de una frase: un punto que no está entre dos cifras, o «;», «!», «?», un salto de renglón. */
    private static final Pattern FIN_DE_FRASE = Pattern.compile("(?<!\\d)\\.|\\.(?!\\d)|[;!?\\n]");

    /** Las palabras que pueden ir entre el total y la parte de un partitivo vuelto: la cosa y el verbo. */
    private static final int PALABRAS_ENTRE_TOTAL_Y_PARTE = 4;

    /**
     * Los partitivos de un texto normalizado, cada uno como {parte, total}:
     * derechos («5 de las 20», «cinco de los veinte») o, con {@code vueltos},
     * con el total delante y la parte al final de la misma frase («de las 20
     * mesas faltan 5»), con a lo sumo {@value #PALABRAS_ENTRE_TOTAL_Y_PARTE}
     * palabras sin cifras en medio.
     */
    private static List<String[]> partitivos(String texto, boolean vueltos) {
        List<String[]> r = new ArrayList<>();
        for (String frase : FIN_DE_FRASE.split(texto)) {
            List<String[]> f = fichasConValores(frase);
            for (int k = 0; k + 2 < f.size(); k++) {
                if (!vueltos && f.get(k)[0] != null && esDeArticulo(f, k + 1) && k + 3 < f.size()
                        && f.get(k + 3)[0] != null) {
                    r.add(new String[]{f.get(k)[0], f.get(k + 3)[0]});
                }
                if (vueltos && esDeArticulo(f, k) && f.get(k + 2)[0] != null) {
                    for (int j = k + 3; j < f.size() && j <= k + 3 + PALABRAS_ENTRE_TOTAL_Y_PARTE; j++) {
                        if (f.get(j)[0] != null) {
                            if (j > k + 3) {
                                r.add(new String[]{f.get(j)[0], f.get(k + 2)[0]});
                            }
                            break;
                        }
                    }
                }
            }
        }
        return r;
    }

    /** ¿Van en {@code k} y {@code k + 1} un «de» y un «los» o «las»? */
    private static boolean esDeArticulo(List<String[]> f, int k) {
        return k + 1 < f.size() && "de".equals(f.get(k)[1])
                && ("los".equals(f.get(k + 1)[1]) || "las".equals(f.get(k + 1)[1]));
    }

    /**
     * Las fichas de una frase normalizada en orden, cada una {valor, null}
     * si es una cifra o un número en letras («veinte», «treinta y cinco»), o
     * {null, palabra} si no.
     */
    private static List<String[]> fichasConValores(String frase) {
        List<String> fs = new ArrayList<>();
        Matcher m = FICHA_CON_NUMEROS.matcher(frase);
        while (m.find()) {
            fs.add(m.group());
        }
        List<String[]> r = new ArrayList<>();
        int i = 0;
        while (i < fs.size()) {
            String f = fs.get(i);
            if (!Character.isDigit(f.charAt(0)) && !esPalabraNumerica(f)) {
                r.add(new String[]{null, f});
                i++;
                continue;
            }
            StringBuilder numero = new StringBuilder(f);
            i++;
            if (!Character.isDigit(f.charAt(0))) {
                List<String> secuencia = new ArrayList<>(List.of(f));
                while (i < fs.size() && (esPalabraNumerica(fs.get(i)) || uneDecenaYUnidad(fs, i, secuencia))) {
                    if (!fs.get(i).equals("y")) {
                        secuencia.add(fs.get(i));
                    }
                    numero.append(' ').append(fs.get(i));
                    i++;
                }
            }
            for (String v : valoresEnOrden(numero.toString())) {
                r.add(new String[]{v, null});
            }
        }
        return r;
    }

    /** Pone la parte delante del total donde la lista los trae juntos al revés. */
    private static void enderezar(List<String> valores, String parte, String total) {
        for (int k = 0; k + 1 < valores.size(); k++) {
            if (valores.get(k).equals(total) && valores.get(k + 1).equals(parte)) {
                valores.set(k, parte);
                valores.set(k + 1, total);
                return;
            }
        }
    }

    /**
     * Las notas y la redacción ya normalizadas, con tapado lo que no es una
     * cantidad: las fechas y horas de las notas, los datos del contrato, los
     * ordinales, y en las notas los números de sub-paso y de lista.
     */
    private static StringBuilder[] sinReferencias(String textoNotas, String textoRedactado,
                                                  List<String> datosConocidos) {
        StringBuilder notas = new StringBuilder(textoNotas);
        StringBuilder redaccion = new StringBuilder(textoRedactado);
        taparFechasYHoras(textoNotas, notas, textoRedactado, redaccion);
        taparDatosDelContrato(notas, datosConocidos);
        taparDatosDelContrato(redaccion, datosConocidos);
        taparOrdinales(notas);
        taparOrdinales(redaccion);
        Matcher sub = SUB_PASO.matcher(notas.toString());
        while (sub.find()) {
            tapar(notas, sub.start(1), sub.end(1));
        }
        for (int[] e : enumeradores(notas.toString())) {
            tapar(notas, e[0], e[1]);
        }
        return new StringBuilder[]{notas, redaccion};
    }

    /**
     * ¿Cuenta cada cantidad de la redacción lo mismo que en las notas? Que
     * estén los mismos valores en el mismo orden ({@link #conservaLasCifras})
     * no basta (auditoría del 02-10-2026): «llegaron 12
     * mesas y 5 sillas» redactado «llegaron 12 sillas y 5 mesas», «5 camas»
     * redactado «5 literas» o «2.5 toneladas de cemento» redactado «2.5
     * kilogramos» pasaban, y el acta certificaba otro reparto, otra cosa u
     * otra unidad. Solo se mira la cosa pegada al número, para no tomar por
     * cosa un verbo cualquiera, y se descarta en dos casos:
     * <ul>
     *   <li>un intercambio: las notas cuentan A con un valor y B con otro, y
     *       la redacción cuenta los dos al revés;</li>
     *   <li>otra cosa u otra unidad: lo que las notas cuentan (en plural) ya
     *       no aparece en la redacción, y el mismo valor va junto a un plural
     *       que las notas no dicen. Con un verbo («5 funcionaron» → «cinco
     *       operaron») no, porque no termina en «s»; con 1 tampoco, porque
     *       casi siempre es un artículo.</li>
     * </ul>
     */
    public static boolean sinCosasCambiadas(String redactado, String notas, List<String> datosConocidos) {
        if (notas == null || notas.isBlank() || redactado == null) {
            return true;
        }
        String textoNotas = normalizarCifras(notas);
        String textoRedactado = normalizarCifras(redactado);
        StringBuilder[] sinReferencias = sinReferencias(textoNotas, textoRedactado, datosConocidos);
        // Las palabras, con las unidades ya escritas igual en los dos: «120 m2»
        // y «120 m²» son «120 metros cuadrados» (medición del 02-10-2026).
        List<String> fichasNotas = fichas(textoNotas);
        List<String> fichasRedaccion = fichas(textoRedactado);
        List<String[]> enNotas = valoresConCosa(sinReferencias[0].toString(), true).stream()
                .filter(v -> v[1] != null).toList();
        List<String[]> enRedaccion = valoresConCosa(sinReferencias[1].toString(), true).stream()
                .filter(v -> v[1] != null).toList();
        for (String[] a : enNotas) {
            for (String[] b : enNotas) {
                if (a[0].equals(b[0]) || mismaPalabra(a[1], b[1])
                        || cuenta(enNotas, a[0], b[1]) || cuenta(enNotas, b[0], a[1])) {
                    continue;
                }
                if (cuenta(enRedaccion, a[0], b[1]) && cuenta(enRedaccion, b[0], a[1])) {
                    return false;
                }
            }
        }
        for (String[] a : enNotas) {
            if (a[0].equals("1") || !a[1].endsWith("s")
                    || fichasRedaccion.stream().anyMatch(w -> mismaPalabra(a[1], w))) {
                continue;
            }
            for (String[] b : enRedaccion) {
                if (b[0].equals(a[0]) && b[1].endsWith("s")
                        && fichasNotas.stream().noneMatch(v -> mismaPalabra(v, b[1]))) {
                    return false;
                }
            }
        }
        return true;
    }

    /** ¿Cuentan esos pares el valor con esa cosa (o con otra forma de la misma palabra)? */
    private static boolean cuenta(List<String[]> pares, String valor, String cosa) {
        return pares.stream().anyMatch(p -> p[0].equals(valor) && mismaPalabra(p[1], cosa));
    }

    /** «uno» como palabra suelta, o «una» seguida de una pausa o de «no»: el número, no el artículo. */
    private static final Pattern UNO_SUELTO =
            Pattern.compile("(?<![\\p{L}\\d])(?:uno|una(?=\\s*[.,;:]|\\s+no(?![\\p{L}])|\\s*$))(?![\\p{L}\\d])");

    private static void taparOrdinales(StringBuilder texto) {
        Matcher m = ORDINAL.matcher(texto.toString());
        while (m.find()) {
            tapar(texto, m.start(1), m.end(1));
        }
    }

    /**
     * Los ordinales de las notas siguen en la redacción, en el mismo orden, y
     * la redacción no cambia el de una cosa que las notas nombran: «la primera
     * entrega» no puede salir como «la segunda entrega». En letras también:
     * antes solo se miraban los que las notas escribían en cifras («2do»).
     */
    private static boolean ordinalesConservados(String textoNotas, String textoRedactado,
                                                List<String> fichasRedaccion) {
        Matcher ordinal = ORDINAL.matcher(textoNotas);
        while (ordinal.find()) {
            int n = Integer.parseInt(ordinal.group(2));
            String siguiente = ordinal.group(3);
            if (!ordinalEnLaRedaccion(fichasRedaccion, textoRedactado, n, ordinal.group(1), siguiente)) {
                return false;
            }
        }
        List<int[]> enNotas = ordinalesConPalabra(fichas(textoNotas));
        List<int[]> enRedaccion = ordinalesConPalabra(fichasRedaccion);
        List<String> fichasNotas = fichas(textoNotas);
        List<String> palabrasNotas = fichasNotas.stream().filter(p -> p.length() >= 4).toList();
        for (int[] o : enRedaccion) {
            String cosa = o[1] >= 0 ? fichasRedaccion.get(o[1]) : null;
            if (cosa == null || palabrasNotas.stream().noneMatch(v -> mismaPalabra(v, cosa))) {
                continue;
            }
            // «falta la segunda» sin decir de qué: la redacción puede completar
            // «la segunda entrega» si las notas ya tienen ese ordinal.
            boolean mismoEnNotas = enNotas.stream().anyMatch(on -> on[0] == o[0]
                    && (on[1] < 0 || mismaPalabra(fichasNotas.get(on[1]), cosa)));
            boolean otroEnNotas = enNotas.stream().anyMatch(on -> on[0] != o[0] && on[1] >= 0
                    && mismaPalabra(fichasNotas.get(on[1]), cosa));
            boolean sinOrdinalEnNotas = enNotas.stream().noneMatch(on -> on[1] >= 0
                    && mismaPalabra(fichasNotas.get(on[1]), cosa));
            if (!mismoEnNotas && (otroEnNotas || sinOrdinalEnNotas && o[0] > 1)) {
                return false;
            }
        }
        List<Integer> ordenNotas = enNotas.stream().map(o -> o[0]).toList();
        if (ordenNotas.size() >= 2) {
            List<Integer> ordenRedaccion = enRedaccion.stream().map(o -> o[0]).filter(ordenNotas::contains).toList();
            List<Integer> esperados = ordenNotas.stream().filter(ordenRedaccion::contains).toList();
            return ordenRedaccion.equals(esperados);
        }
        return true;
    }

    /**
     * Los ordinales de una lista de fichas —«2do», «segunda»— con la posición
     * de la palabra de cuatro letras o más que los sigue (o -1): {valor, posición}.
     */
    private static List<int[]> ordinalesConPalabra(List<String> fs) {
        List<int[]> r = new ArrayList<>();
        Pattern enCifras = Pattern.compile("(\\d{1,2})(?:ro|ra|do|da|er|to|ta|vo|va|no|na|mo|ma|[°ºª])");
        for (int i = 0; i < fs.size(); i++) {
            int valor = -1;
            Matcher d = enCifras.matcher(fs.get(i));
            if (d.matches()) {
                valor = Integer.parseInt(d.group(1));
            } else if (i + 1 < fs.size() && fs.get(i).matches("\\d{1,2}")
                    && fs.get(i + 1).matches("ro|ra|do|da|er|to|ta|vo|va|no|na|mo|ma")) {
                valor = Integer.parseInt(fs.get(i));
                i++;
            } else {
                for (int n = 1; n < ORDINALES.length; n++) {
                    if (Pattern.compile(ORDINALES[n]).matcher(fs.get(i)).matches()) {
                        valor = n;
                        break;
                    }
                }
            }
            if (valor < 0) {
                continue;
            }
            int palabra = -1;
            for (int j = i + 1; j < Math.min(fs.size(), i + 3); j++) {
                if (fs.get(j).length() >= 4) {
                    palabra = j;
                    break;
                }
            }
            r.add(new int[]{valor, palabra});
        }
        return r;
    }

    private static final String[] ORDINALES = {"", "primer(?:o|a|os|as)?", "segund(?:o|a|os|as)",
            "tercer(?:o|a|os|as)?", "cuart(?:o|a|os|as)", "quint(?:o|a|os|as)", "sext(?:o|a|os|as)",
            "septim(?:o|a|os|as)", "octav(?:o|a|os|as)", "noven(?:o|a|os|as)", "decim(?:o|a|os|as)"};

    /** El ordinal igual que en las notas, o en letras junto a la misma palabra («segundo piso»). */
    private static boolean ordinalEnLaRedaccion(List<String> fichasRedaccion, String textoRedactado, int n,
                                                String escrito, String siguiente) {
        if (Pattern.compile("(?<![\\p{L}\\d])" + Pattern.quote(escrito) + "(?![\\p{L}\\d])")
                .matcher(textoRedactado).find()) {
            return true;
        }
        if (n < 1 || n > 10) {
            return false;
        }
        Pattern enLetras = Pattern.compile(ORDINALES[n]);
        for (int i = 0; i < fichasRedaccion.size(); i++) {
            if (enLetras.matcher(fichasRedaccion.get(i)).matches()) {
                if (siguiente == null) {
                    return true;
                }
                if (i + 1 < fichasRedaccion.size() && mismaPalabra(siguiente, fichasRedaccion.get(i + 1))) {
                    return true;
                }
                // «los primeros y segundos pisos»: la cosa va después de una
                // enumeración de ordinales.
                for (int j = i + 1; j < Math.min(fichasRedaccion.size(), i + 5); j++) {
                    String despues = fichasRedaccion.get(j);
                    if (mismaPalabra(siguiente, despues)) {
                        return true;
                    }
                    if (!despues.equals("y") && !despues.equals("e") && !esOrdinalEnLetras(despues)) {
                        break;
                    }
                }
                // «los pisos primero y segundo»: la cosa va antes, en una
                // enumeración de ordinales (medición del 01-10-2026, donde
                // «el 1er piso y el 2do piso» redactado así se descartaba).
                for (int j = i - 1; j >= Math.max(0, i - 4); j--) {
                    String antes = fichasRedaccion.get(j);
                    if (mismaPalabra(siguiente, antes)) {
                        return true;
                    }
                    if (!antes.equals("y") && !antes.equals("e") && !esOrdinalEnLetras(antes)) {
                        break;
                    }
                }
            }
        }
        return false;
    }

    private static boolean esOrdinalEnLetras(String ficha) {
        for (int n = 1; n < ORDINALES.length; n++) {
            if (ficha.matches(ORDINALES[n])) {
                return true;
            }
        }
        return false;
    }

    /**
     * ¿Siguen las fechas y horas de las notas, enteras y en el mismo orden, y
     * no cambió un mes, un día de la semana o un «a. m.»? Cada una se busca
     * entera y seguida —«15 de septiembre de 2026», no el día, el mes y el año
     * repartidos por el texto— y con dos o más se exige el mismo orden que en
     * las notas: «la visita el 15/09 y la entrega el 30/09» redactado con las
     * fechas cambiadas de papel tiene las dos, pero dice otra cosa. Los meses,
     * los días de la semana y el «a. m.»/«p. m.» son palabras: ninguna otra
     * comprobación veía «agosto» por «septiembre» o «lunes» por «martes»
     * (revisión del 29-09-2026).
     */
    public static boolean sinFechasNiHorasCambiadas(String redactado, String notas) {
        if (notas == null || notas.isBlank()) {
            return true;
        }
        String textoNotas = normalizarCifras(notas);
        String textoRedactado = redactado == null ? "" : normalizarCifras(redactado);
        int anterior = -1;
        for (Fecha f : fechas(textoNotas)) {
            int[] donde = dondeEsta(textoRedactado, f);
            if (donde == null || donde[0] < anterior) {
                return false;
            }
            anterior = donde[0];
        }
        anterior = -1;
        for (Hora h : horas(textoNotas)) {
            int[] donde = dondeEsta(textoRedactado, h);
            if (donde == null || donde[0] < anterior) {
                return false;
            }
            anterior = donde[0];
        }
        Set<String> mesesNotas = new HashSet<>();
        Set<String> mesesRedaccion = new HashSet<>();
        for (Fecha f : fechas(textoNotas)) {
            if (f.mes() >= 1 && f.mes() <= 12) {
                mesesNotas.add(MESES[f.mes()]);
            }
        }
        List<String> fichasNotas = fichas(notas);
        List<String> fichasRedaccion = fichas(redactado);
        Set<String> mesesConNombre = new HashSet<>(java.util.Arrays.asList(MESES).subList(1, MESES.length));
        fichasNotas.stream().filter(mesesConNombre::contains).forEach(mesesNotas::add);
        fichasRedaccion.stream().filter(mesesConNombre::contains).forEach(mesesRedaccion::add);
        for (Fecha f : fechas(textoRedactado)) {
            if (f.mes() >= 1 && f.mes() <= 12) {
                mesesRedaccion.add(MESES[f.mes()]);
            }
        }
        if (!mesesNotas.containsAll(mesesRedaccion) || !mesesRedaccion.containsAll(mesesNotas)) {
            return false;
        }
        Set<String> diasNotas = new HashSet<>(fichasNotas);
        diasNotas.retainAll(DIAS_DE_LA_SEMANA);
        Set<String> diasRedaccion = new HashSet<>(fichasRedaccion);
        diasRedaccion.retainAll(DIAS_DE_LA_SEMANA);
        return diasNotas.equals(diasRedaccion);
    }

    /**
     * Los números de una lista numerada: solo si son 1, 2, 3… seguidos y la
     * lista empieza al principio de las notas o de un renglón.
     */
    private static List<int[]> enumeradores(String notas) {
        List<int[]> candidatos = new ArrayList<>();
        List<Integer> valores = new ArrayList<>();
        Matcher m = ENUMERADOR.matcher(notas);
        while (m.find()) {
            candidatos.add(new int[]{m.start(1), m.end(1)});
            valores.add(Integer.parseInt(m.group(1)));
        }
        if (candidatos.size() < 2) {
            return List.of();
        }
        for (int i = 0; i < valores.size(); i++) {
            if (valores.get(i) != i + 1) {
                return List.of();
            }
        }
        String antes = notas.substring(0, candidatos.getFirst()[0]);
        int salto = Math.max(antes.lastIndexOf('\n'), antes.lastIndexOf(';'));
        if (!antes.substring(salto + 1).isBlank()) {
            return List.of();
        }
        return candidatos;
    }

    private static void tapar(StringBuilder texto, int desde, int hasta) {
        for (int i = desde; i < Math.min(hasta, texto.length()); i++) {
            texto.setCharAt(i, ' ');
        }
    }

    /** Números del texto normalizado, en cifras o en letras, en el orden en que aparecen. */
    private static final Pattern FICHA_CON_NUMEROS = Pattern.compile(
            "[a-z]+|\\d{1,3}(?:\\.\\d{3})+(?:,\\d+)?|\\d+(?:[.,]\\d+)?");

    /**
     * Los valores de los números de un texto ya normalizado, en orden: «30» y
     * «treinta» valen 30, «treinta y uno» 31, «dos mil veintiseis» 2026,
     * «cuatro millones quinientos mil» 4500000, «un par» 2 y «una docena» 12.
     * Una secuencia que es solo «un», «una» o «uno» es un artículo, no un número.
     */
    static List<String> valoresEnOrden(String textoNormalizado) {
        List<String> r = new ArrayList<>();
        List<String> fs = new ArrayList<>();
        Matcher m = FICHA_CON_NUMEROS.matcher(textoNormalizado == null ? "" : textoNormalizado);
        while (m.find()) {
            fs.add(m.group());
        }
        int i = 0;
        while (i < fs.size()) {
            String f = fs.get(i);
            if (Character.isDigit(f.charAt(0))) {
                r.add(valorCanonico(f));
                i++;
                continue;
            }
            if (!esPalabraNumerica(f)) {
                i++;
                continue;
            }
            List<String> secuencia = new ArrayList<>();
            while (i < fs.size() && (esPalabraNumerica(fs.get(i)) || uneDecenaYUnidad(fs, i, secuencia))) {
                if (!fs.get(i).equals("y")) {
                    secuencia.add(fs.get(i));
                }
                i++;
            }
            boolean soloArticulos = secuencia.stream().allMatch(p -> p.equals("un") || p.equals("una")
                    || p.equals("uno"));
            if (!soloArticulos) {
                r.add(String.valueOf(valorDe(secuencia)));
            }
        }
        return r;
    }

    /**
     * Como {@link #valoresEnOrden}, pero con la palabra de cuatro letras o más
     * que sigue a cada número (la cosa que cuenta), o {@code null}.
     *
     * @param pegada si la cosa tiene que ir pegada al número, sin más que
     *               espacios y palabras de enlace en medio: en «60%; revisé»
     *               o «en total 7. funcionan» el número no cuenta «revisé» ni
     *               «funcionan»
     */
    private static List<String[]> valoresConCosa(String textoNormalizado, boolean pegada) {
        List<String[]> r = new ArrayList<>();
        List<String> fs = new ArrayList<>();
        List<int[]> posiciones = new ArrayList<>();
        String texto = textoNormalizado == null ? "" : textoNormalizado;
        Matcher m = FICHA_CON_NUMEROS.matcher(texto);
        while (m.find()) {
            fs.add(m.group());
            posiciones.add(new int[]{m.start(), m.end()});
        }
        int i = 0;
        while (i < fs.size()) {
            String f = fs.get(i);
            String valor = null;
            if (Character.isDigit(f.charAt(0))) {
                valor = valorCanonico(f);
                i++;
            } else if (esPalabraNumerica(f)) {
                List<String> secuencia = new ArrayList<>();
                while (i < fs.size() && (esPalabraNumerica(fs.get(i)) || uneDecenaYUnidad(fs, i, secuencia))) {
                    if (!fs.get(i).equals("y")) {
                        secuencia.add(fs.get(i));
                    }
                    i++;
                }
                boolean soloArticulos = secuencia.stream().allMatch(p -> p.equals("un") || p.equals("una")
                        || p.equals("uno"));
                if (!soloArticulos) {
                    valor = String.valueOf(valorDe(secuencia));
                }
            } else {
                i++;
            }
            if (valor == null) {
                continue;
            }
            String cosa = null;
            int finAnterior = posiciones.get(i - 1)[1];
            for (int j = i; j < Math.min(fs.size(), i + 3); j++) {
                if (pegada && !texto.substring(finAnterior, posiciones.get(j)[0]).isBlank()) {
                    break;
                }
                finAnterior = posiciones.get(j)[1];
                String g = fs.get(j);
                if (DE_ENLACE.contains(g) || Character.isDigit(g.charAt(0))) {
                    continue;
                }
                if (g.length() >= 4) {
                    cosa = g;
                }
                break;
            }
            r.add(new String[]{valor, cosa});
        }
        return r;
    }

    // ── Números escritos en letras ──────────────────────────────────────────

    private static final java.util.Map<String, Long> VALOR_DE_LA_PALABRA = valoresDeLasPalabras();

    private static java.util.Map<String, Long> valoresDeLasPalabras() {
        java.util.Map<String, Long> v = new java.util.HashMap<>();
        String[] unidades = {"", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez",
                "once", "doce", "trece", "catorce", "quince", "dieciseis", "diecisiete", "dieciocho", "diecinueve",
                "veinte", "veintiuno", "veintidos", "veintitres", "veinticuatro", "veinticinco", "veintiseis",
                "veintisiete", "veintiocho", "veintinueve"};
        for (int i = 1; i < unidades.length; i++) {
            v.put(unidades[i], (long) i);
        }
        v.put("un", 1L);
        v.put("una", 1L);
        // «el saldo a liberar es 0» redactado «es cero» perdía el 0 (medición
        // con qwen2.5:7b del 01-10-2026).
        v.put("cero", 0L);
        v.put("veintiun", 21L);
        v.put("veintiuna", 21L);
        String[] decenas = {"treinta", "cuarenta", "cincuenta", "sesenta", "setenta", "ochenta", "noventa"};
        for (int i = 0; i < decenas.length; i++) {
            v.put(decenas[i], (long) (30 + 10 * i));
        }
        v.put("cien", 100L);
        v.put("ciento", 100L);
        String[] centenas = {"doscient", "trescient", "cuatrocient", "quinient", "seiscient", "setecient",
                "ochocient", "novecient"};
        long[] valores = {200, 300, 400, 500, 600, 700, 800, 900};
        for (int i = 0; i < centenas.length; i++) {
            v.put(centenas[i] + "os", valores[i]);
            v.put(centenas[i] + "as", valores[i]);
        }
        return v;
    }

    /**
     * Palabras que multiplican lo anterior: «un par» es 2 y «dos docenas» 24.
     * Sin ellas, «un par de ellas con rayones» fijaba una cantidad que las
     * notas no daban («algunas») sin que se notara.
     */
    private static final java.util.Map<String, Long> MULTIPLICADORES = java.util.Map.of("par", 2L, "pares", 2L,
            "docena", 12L, "docenas", 12L, "decena", 10L, "decenas", 10L);

    private static boolean esPalabraNumerica(String p) {
        return VALOR_DE_LA_PALABRA.containsKey(p) || MULTIPLICADORES.containsKey(p) || p.equals("mil")
                || p.equals("millon") || p.equals("millones");
    }

    /** «treinta y cinco»: la «y» solo une una decena con una unidad; «cinco y seis» son dos números. */
    private static boolean uneDecenaYUnidad(List<String> fs, int i, List<String> secuencia) {
        if (!fs.get(i).equals("y") || secuencia.isEmpty() || i + 1 >= fs.size()) {
            return false;
        }
        Long decena = VALOR_DE_LA_PALABRA.get(secuencia.getLast());
        Long unidad = VALOR_DE_LA_PALABRA.get(fs.get(i + 1));
        return decena != null && unidad != null && decena >= 30 && decena <= 90 && decena % 10 == 0
                && unidad >= 1 && unidad <= 9;
    }

    private static long valorDe(List<String> secuencia) {
        long total = 0;
        long grupo = 0;
        for (String p : secuencia) {
            if (p.equals("millon") || p.equals("millones")) {
                total += Math.max(grupo, 1) * 1_000_000L;
                grupo = 0;
            } else if (p.equals("mil")) {
                grupo = Math.max(grupo, 1) * 1000L;
            } else if (MULTIPLICADORES.containsKey(p)) {
                grupo = Math.max(grupo, 1) * MULTIPLICADORES.get(p);
            } else {
                grupo += VALOR_DE_LA_PALABRA.get(p);
            }
        }
        return total + grupo;
    }

    /** El texto sin tildes y en minúsculas, partido en palabras y números. */
    private static List<String> fichas(String texto) {
        List<String> r = new ArrayList<>();
        if (texto == null) {
            return r;
        }
        for (String p : normalizar(texto).split("[^a-z0-9]+")) {
            if (!p.isEmpty()) {
                r.add(p);
            }
        }
        return r;
    }

    // ── Palabras cambiadas ──────────────────────────────────────────────────

    /**
     * Palabras que el modelo introduce al pasar a registro formal y que
     * quedan a una o dos letras de otras de las notas: «en buen estado» por
     * «llegó bien», «para» cerca de «pero», «ha sido» cerca de «sede». No son
     * alteraciones, y contarlas descartaba redacciones fieles.
     */
    private static final Set<String> DEL_REGISTRO_FORMAL = Set.of("buen", "buena", "bien", "para", "pero", "sido",
            "sera", "esta", "este", "esto", "estos", "estas", "todo", "toda", "todos", "todas", "tuvo", "otra",
            "otro", "otros", "otras", "cada", "cual", "como", "cuando", "donde", "desde", "hasta", "sobre", "entre",
            "segun", "ante", "bajo", "mismo", "misma", "dicho", "dicha", "tanto", "tambien", "ademas", "aqui",
            "alli", "siendo", "hace", "hizo", "haber", "habia", "tener", "tiene", "tenia", "mas", "menos",
            "segunda", "segundo", "primera", "primero", "tercera", "tercero");

    /** Terminaciones de flexión: si solo cambia esto, es la redacción conjugando o concordando. */
    private static final Set<String> FLEXIONES = Set.of("", "a", "o", "e", "i", "as", "os", "es", "is", "an", "en",
            "on", "ar", "er", "ir", "ado", "ada", "ados", "adas", "ido", "ida", "idos", "idas", "aba", "aban", "ia",
            "ian", "ron", "ban", "aron", "ieron", "mos", "amos", "emos", "imos", "ando", "iendo", "ste", "aste",
            "iste", "n", "s", "r", "ra", "ro", "io");

    /**
     * ¿Cambió el modelo una palabra de las notas por otra casi igual? Es el
     * otro error del 29-09-2026: «camas» se volvió «cunas». Cuenta como
     * alterada una palabra de la redacción que no está en las notas ni en los
     * datos del contrato, con la misma longitud e inicial que una palabra de
     * las notas que YA NO está en la redacción, y a dos letras o menos de ella.
     *
     * <p>No cuenta, porque es justo el trabajo de la redacción:
     * <ul>
     *   <li>cambiar la flexión: «entregó» por «entrega», «recibo» por «recibí»
     *       (solo si la raíz común tiene al menos tres letras: «cama» y «caja»
     *       comparten dos y sí es un cambio de objeto);</li>
     *   <li>corregir la ortografía: «rebisé» por «revisé», «resibí» por
     *       «recibí» (misma pronunciación);</li>
     *   <li>palabras del registro formal («buen», «para», «sido»).</li>
     * </ul>
     * Si la regla se equivoca, van las notas tal cual, que es lo seguro.
     */
    public static boolean sinPalabrasCambiadas(String redactado, String notas, List<String> datosConocidos) {
        Set<String> deNotas = palabrasLargas(notas);
        Set<String> enRedaccion = palabrasLargas(redactado);
        Set<String> conocidas = new HashSet<>(deNotas);
        for (String dato : datosConocidos) {
            conocidas.addAll(palabrasLargas(dato));
        }
        for (String w : enRedaccion) {
            if (conocidas.contains(w) || DEL_REGISTRO_FORMAL.contains(w)) {
                continue;
            }
            for (String v : deNotas) {
                if (enRedaccion.contains(v) || v.length() != w.length() || v.charAt(0) != w.charAt(0)
                        || distancia(v, w) > 2 || claveFonetica(v).equals(claveFonetica(w))
                        // Sobre la forma fonética: «rebisé» por «revisó» corrige
                        // la ortografía y conjuga a la vez.
                        || esFlexion(claveFonetica(v), claveFonetica(w))) {
                    continue;
                }
                return false;
            }
        }
        return true;
    }

    /**
     * ¿Son la misma palabra con otra terminación? Se prueba desde el prefijo
     * común más largo hacia atrás, hasta tres letras: con el más largo solo,
     * «cumplió» y «cumplido» («o» / «do») o «entregaron» y «entregado» no se
     * reconocían, y una negación en una de las dos pasaba sin verse.
     */
    private static boolean esFlexion(String v, String w) {
        int comun = 0;
        while (comun < Math.min(v.length(), w.length()) && v.charAt(comun) == w.charAt(comun)) {
            comun++;
        }
        for (int k = comun; k >= 3; k--) {
            if (FLEXIONES.contains(v.substring(k)) && FLEXIONES.contains(w.substring(k))) {
                return true;
            }
        }
        return false;
    }

    /** La misma palabra o la misma con otra flexión, sin igualar por sonido. */
    private static boolean mismaPalabra(String a, String b) {
        return a.equals(b) || esFlexion(a, b);
    }

    /** Cómo suena la palabra en español: b=v, s=z=c(e,i), j=g(e,i), y=ll, sin h, mb=nb. */
    static String claveFonetica(String palabra) {
        String p = palabra.replace("h", "").replace("ll", "y").replace("qu", "k")
                .replace("ce", "se").replace("ci", "si").replace("ge", "je").replace("gi", "ji")
                .replace('z', 's').replace('v', 'b').replace("nb", "mb").replace("np", "mp");
        return p.replace('c', 'k');
    }

    // ── Reparar o reemplazar ────────────────────────────────────────────────

    /** Raíces de reemplazar lo recibido: «cambiarlas», «reemplazo», «sustituir», «reponer». */
    private static final List<String> REEMPLAZAR = List.of("cambi", "reemplaz", "sustitu", "repon", "repus");

    /** Raíces de repararlo: «repararlas», «reparación», «reparó», «arreglar» («reparto» no). */
    private static final List<String> REPARAR = List.of("repara", "reparo", "arregl");

    /**
     * ¿Cambia la redacción un reemplazo por una reparación, o al revés? En la
     * medición del 02-10-2026, «2 tenían el tapizado rasgado y el contratista
     * se comprometió a cambiarlas» salió cuatro de cinco veces «se comprometió
     * a repararlas»: el Informe de Supervisión le daba por bueno al
     * contratista un arreglo cuando se había comprometido a reponer, y ninguna
     * comprobación lo veía (otra palabra, de otra longitud, sin cifras). Solo
     * se descarta cuando las notas dicen lo otro y nunca lo de la redacción:
     * «se comprometió a solucionarlo» redactado «a repararlo» no es un cambio.
     */
    public static boolean sinReparacionPorReemplazo(String redactado, String notas) {
        Set<String> deNotas = palabrasLargas(notas);
        Set<String> deLaRedaccion = palabrasLargas(redactado);
        return !(dice(deLaRedaccion, REPARAR) && !dice(deNotas, REPARAR) && dice(deNotas, REEMPLAZAR))
                && !(dice(deLaRedaccion, REEMPLAZAR) && !dice(deNotas, REEMPLAZAR) && dice(deNotas, REPARAR));
    }

    private static boolean dice(Set<String> palabras, List<String> raices) {
        return palabras.stream().anyMatch(w -> raices.stream().anyMatch(w::startsWith));
    }

    // ── Valoración perdida ──────────────────────────────────────────────────

    /**
     * Con qué otras palabras puede decir la redacción el «bien» de las notas.
     * Raíces que no confunden: «bienes», «debido a» o «conforme a» no dicen
     * que algo esté bien.
     */
    private static final List<String> BIEN_CON_OTRA_PALABRA = List.of("buen", "correct", "adecuad", "satisfac",
            "debidament", "perfect", "optim", "excelent", "normal");

    /** Con qué otras palabras puede decir la redacción el «mal» de las notas («malla» no). */
    private static final List<String> MAL = List.of("mal", "mala", "malas", "malo", "malos");
    private static final List<String> MAL_CON_OTRA_PALABRA = List.of("incorrect", "inadecuad", "defectu", "deficien",
            "error", "erron");

    /**
     * ¿Conserva la redacción el «bien» o el «mal» con que las notas califican
     * algo? En la medición del 02-10-2026, «revisé la factura FE-2231 …, está
     * bien liquidada pero no trae el soporte de pago de parafiscales» salió
     * cuatro de cinco veces «no se presentó el soporte de pago … de la factura
     * FE-2231 … liquidada en septiembre»: el Informe de Supervisión perdía que
     * la liquidación se revisó y estaba bien, y ninguna comprobación lo veía
     * (no se pierde ninguna cifra ni cambia ninguna palabra parecida). Basta
     * con decirlo con otra palabra («correctamente liquidada», «en buen
     * estado», «todo bien» → «todo normal»); «si bien» y «más bien» no
     * califican nada.
     */
    public static boolean sinValoracionPerdida(String redactado, String notas) {
        List<String> deNotas = fichas(notas);
        boolean bien = false;
        boolean mal = false;
        for (int i = 0; i < deNotas.size(); i++) {
            String w = deNotas.get(i);
            String antes = i > 0 ? deNotas.get(i - 1) : "";
            String despues = i + 1 < deNotas.size() ? deNotas.get(i + 1) : "";
            bien |= w.equals("bien") && !antes.equals("si") && !antes.equals("mas");
            // «en buen estado», «en buenas condiciones»: el mismo «bien» con
            // otra palabra. Sin esto, «se recibieron en buen estado» redactado
            // «se recibieron con daños» pasaba todas las comprobaciones
            // (revisión del 23-12-2026). Solo delante de estado o condición:
            // «buenos días» no califica nada.
            bien |= BUEN.contains(w) && ESTADO_O_CONDICION.contains(despues);
            mal |= MAL.contains(w);
        }
        List<String> fichasDeLaRedaccion = fichas(redactado);
        Set<String> deLaRedaccion = new HashSet<>(fichasDeLaRedaccion);
        return (!bien || deLaRedaccion.contains("bien") || dice(deLaRedaccion, BIEN_CON_OTRA_PALABRA)
                        || diceQueSinDanos(fichasDeLaRedaccion))
                && (!mal || deLaRedaccion.stream().anyMatch(MAL::contains) || dice(deLaRedaccion, MAL_CON_OTRA_PALABRA));
    }

    private static final Set<String> BUEN = Set.of("buen", "buena", "buenas", "buenos");
    private static final Set<String> ESTADO_O_CONDICION = Set.of("estado", "estados", "condicion", "condiciones");

    /** «sin daños», «sin defectos», «sin novedad»: otra forma de decir que estaba bien. */
    private static final Set<String> SIN_QUE = Set.of("dano", "danos", "defecto", "defectos", "novedad", "novedades",
            "averia", "averias", "rayon", "rayones", "golpe", "golpes");

    private static boolean diceQueSinDanos(List<String> fichas) {
        for (int i = 0; i + 1 < fichas.size(); i++) {
            if (fichas.get(i).equals("sin") && SIN_QUE.contains(fichas.get(i + 1))) {
                return true;
            }
        }
        return false;
    }

    // ── Sentido invertido ───────────────────────────────────────────────────

    /** Prefijos que niegan: «incumplió», «imposible», «desorden», «disconforme». */
    private static final List<String> PREFIJOS_NEGATIVOS = List.of("des", "dis", "in", "im");

    /**
     * Palabras que empiezan como una negación sin serlo, y cuyo resto es una
     * palabra habitual en las notas de un supervisor del SENA: «información» y
     * «formación», «inmueble» y «muebles», «impuesto» y «puesto».
     */
    private static final Set<String> NO_NIEGAN = Set.of("informacion", "informaciones", "informe", "informes",
            "informa", "informar", "informo", "inmueble", "inmuebles", "impuesto", "impuestos", "dispuesto",
            "dispuesta", "dispuestos", "dispuestas", "desplace", "desplazo", "desplazamiento", "desplazamientos",
            "instalado", "instalados", "instalada", "instaladas");


    /**
     * ¿Dice la redacción lo contrario que las notas? «El contratista cumplió»
     * redactado como «incumplió» o como «no cumplió», o al revés: una negación
     * de las notas que la redacción quita. Las otras comprobaciones no lo ven,
     * porque no cambia ninguna cifra ni aparece una palabra parecida
     * (revisión del 29-09-2026).
     */
    public static boolean sinSentidoInvertido(String redactado, String notas) {
        // Se probaron también una negación de alcance amplio y estados opuestos
        // de todo el texto («pendiente» / «entregada»): con 44 redacciones
        // reales descartaban de más paráfrasis fieles («no llegaron los conos»
        // → «los conos no fueron entregados», «no hay energía» → «ausencia de
        // energía»). Desde que el supervisor ve la redacción antes de firmar,
        // se prefieren reglas precisas; lo que no ven, lo ve él.
        if (!sinOpuestosCambiados(redactado, notas)) {
            return false;
        }
        Set<String> deNotas = palabrasLargas(notas);
        Set<String> enRedaccion = palabrasLargas(redactado);
        for (String w : enRedaccion) {
            if (deNotas.contains(w) || NO_NIEGAN.contains(w)) {
                continue;
            }
            for (String prefijo : PREFIJOS_NEGATIVOS) {
                if (w.startsWith(prefijo) && w.length() - prefijo.length() >= 4) {
                    String sinPrefijo = w.substring(prefijo.length());
                    if (deNotas.stream().anyMatch(v -> mismaPalabra(v, sinPrefijo))) {
                        return false;
                    }
                }
            }
        }
        for (String v : deNotas) {
            if (enRedaccion.contains(v) || NO_NIEGAN.contains(v)) {
                continue;
            }
            for (String prefijo : PREFIJOS_NEGATIVOS) {
                if (v.startsWith(prefijo) && v.length() - prefijo.length() >= 4) {
                    String sinPrefijo = v.substring(prefijo.length());
                    if (enRedaccion.stream().anyMatch(w -> mismaPalabra(sinPrefijo, w))) {
                        return false;
                    }
                }
            }
        }
        // Con «no»: la palabra que niega es la que le sigue, con a lo sumo
        // unos pronombres o auxiliares en medio («no cumplió», «no se han
        // entregado»). Para ver una negación AGREGADA no se toma un alcance
        // más largo ni «sin»: «sin novedades» y «no se observaron novedades»
        // dicen lo mismo, y «sin embargo» o «no obstante» no niegan nada; con
        // un alcance de cuatro palabras se descartaban por eso redacciones
        // fieles. Para ver una negación QUITADA sí (polaridadesAmplias): «no
        // había personal» redactado «la falta de personal» o «no se contaba
        // con personal» sigue negándolo, y con el alcance corto se descartaba
        // como «decía lo contrario» (auditoría del 02-10-2026, en vivo).
        if (!sinAntonimosCambiados(redactado, notas)
                || !sinPuntualidadInvertida(redactado, notas)
                || !sinInexistenciaAfirmada(redactado, notas)
                || !sinFaltantesDadosPorPresentes(redactado, notas, false)
                || !sinExistenciaNegada(redactado, notas)
                || !sinNegacionQuitadaEnSuClausula(redactado, notas)) {
            return false;
        }
        java.util.Map<String, int[]> enNotas = polaridades(notas);
        java.util.Map<String, int[]> enNotasConSin = polaridadesConSin(notas);
        java.util.Map<String, int[]> enTexto = polaridades(redactado);
        java.util.Map<String, int[]> enTextoAmplias = polaridadesAmplias(redactado);
        Set<String> preteritos = preteritosConTilde(redactado);
        for (var palabra : enTexto.entrySet()) {
            int afirmadaNotas = 0;
            int negadaNotas = 0;
            for (var v : enNotas.entrySet()) {
                if (mismaPalabra(v.getKey(), palabra.getKey())) {
                    afirmadaNotas += v.getValue()[0];
                    negadaNotas += v.getValue()[1];
                }
            }
            if (afirmadaNotas > 0 && negadaNotas == 0 && palabra.getValue()[1] > 0
                    && !(niegaLaPuntualidad(redactado, palabra.getKey()) && diceSoloQueFueTardio(notas))
                    && !niegaLoQueLasNotasYaNiegan(redactado, palabra.getKey(), notas)
                    && !lasNotasLoNieganConSinOFalta(enNotasConSin, palabra.getKey())
                    && !lasNotasLoDejanPorHacer(notas, palabra.getKey())) {
                return false;
            }
            // Quitar una negación solo cuenta con la misma forma de la palabra:
            // «no ha pagado» → «el pago» es otra cosa, «no ha pagado» → «ya ha
            // pagado» no. Tampoco es otra cosa el mismo verbo conjugado de otra
            // manera: «no ha entregado la factura» → «entregó la factura», «sin
            // tapizar» → «tapizadas». Hasta el 24-12-2026 pasaban como fieles.
            // Por eso cuenta, además de la misma forma, un participio o un
            // pretérito con tilde («entregó», «pagó»), que no se confunden con
            // el sustantivo («el pago», «la entrega»).
            //
            // Con un verbo cuenta también la negación con «sin» («sin tapizar»
            // → «tapizadas») y la que va detrás de «pudo» («no se pudo
            // verificar» → «se verificó»). Con un sustantivo no: «se recibió sin
            // factura» → «la factura no fue entregada» la sigue negando, con
            // otro verbo.
            int[] amplia = enTextoAmplias.getOrDefault(palabra.getKey(), palabra.getValue());
            boolean verbal = esFormaVerbal(palabra.getKey(), preteritos);
            boolean mismaForma = enNotas.containsKey(palabra.getKey()) || verbal;
            int negadaParaQuitar = negadaNotas;
            int afirmadaParaQuitar = afirmadaNotas;
            if (verbal) {
                negadaParaQuitar = 0;
                afirmadaParaQuitar = 0;
                for (var v : enNotasConSin.entrySet()) {
                    if (mismaPalabra(v.getKey(), palabra.getKey())) {
                        afirmadaParaQuitar += v.getValue()[0];
                        negadaParaQuitar += v.getValue()[1];
                    }
                }
            }
            if (mismaForma && negadaParaQuitar > 0 && afirmadaParaQuitar == 0 && amplia[0] > 0 && amplia[1] == 0
                    && !(niegaLaPuntualidad(notas, palabra.getKey()) && diceSoloQueFueTardio(redactado))
                    && !pendienteEnSuClausula(redactado, palabra.getKey())) {
                return false;
            }
        }
        return true;
    }

    /** Participios: «entregado», «tapizadas», «recibido». */
    private static final Pattern PARTICIPIO = Pattern.compile(".{4,}(?:ado|ada|ados|adas|ido|ida|idos|idas)");

    /** Pretérito plural: «entregaron», «recibieron». */
    private static final Pattern PRETERITO_PLURAL = Pattern.compile(".{4,}(?:aron|ieron)");

    private static boolean esFormaVerbal(String palabra, Set<String> preteritosConTilde) {
        return PARTICIPIO.matcher(palabra).matches() || PRETERITO_PLURAL.matcher(palabra).matches()
                || preteritosConTilde.contains(palabra);
    }

    /** Las palabras que en el texto llevan tilde en la «ó» final: «entregó», «pagó», «recibió». */
    private static Set<String> preteritosConTilde(String texto) {
        Set<String> r = new HashSet<>();
        Matcher m = PRETERITO_CON_TILDE.matcher(texto == null ? "" : texto);
        while (m.find()) {
            r.add(normalizar(m.group()));
        }
        return r;
    }

    private static final Pattern PRETERITO_CON_TILDE = Pattern.compile("(?<![\\p{L}])\\p{L}{3,}ó(?![\\p{L}])");

    /**
     * Como {@link #polaridades}, pero «sin» también niega la palabra que le
     * sigue («llegaron sin tapizar», «sin la factura»), y «falta» el verbo en
     * infinitivo que le sigue («falta instalar la maquinaria»). Solo se usa para ver si
     * la redacción QUITÓ una negación de las notas; para ver una AGREGADA no,
     * porque «sin novedades» y «no se observaron novedades» dicen lo mismo.
     * «Sin embargo» no niega nada.
     */
    private static java.util.Map<String, int[]> polaridadesConSin(String texto) {
        java.util.Map<String, int[]> r = new java.util.HashMap<>();
        List<String> fs = fichas(texto);
        contarPolaridades(fs, false, true, r);
        for (int i = 0; i + 1 < fs.size(); i++) {
            String siguiente = fs.get(i + 1);
            // «falta instalar», «faltan firmar»: lo que falta hacer no está
            // hecho. Solo delante de un infinitivo: «faltan 5 mesas» no niega
            // un verbo, y «los faltantes» no niega nada.
            if (FALTA.contains(fs.get(i)) && INFINITIVO.matcher(siguiente).matches()) {
                int[] cuenta = r.get(siguiente);
                if (cuenta != null && cuenta[0] > 0) {
                    cuenta[0]--;
                    cuenta[1]++;
                }
                continue;
            }
            // «Falta la firma del almacenista»: la firma tampoco está hecha, y
            // «el almacenista aún no ha firmado» se descartaba como «decía lo
            // contrario» (sonda del 30-12-2026). Con una cifra delante no:
            // «faltan 5 mesas» lo juzga sinPendientesDadosPorHechos.
            if (FALTA.contains(fs.get(i)) && DE_ENLACE.contains(siguiente)) {
                int j = i + 1;
                while (j < fs.size() && DE_ENLACE.contains(fs.get(j))) {
                    j++;
                }
                int[] cuenta = j < fs.size() ? r.get(fs.get(j)) : null;
                if (cuenta != null && cuenta[0] > 0) {
                    cuenta[0]--;
                    cuenta[1]++;
                }
                continue;
            }
            // «pendiente la firma del acta»: lo pendiente tampoco está hecho,
            // y «el acta aún no ha sido firmada» se descartaba como «decía lo
            // contrario» (sonda del 28-12-2026).
            if (fs.get(i).equals("pendiente") || fs.get(i).equals("pendientes")) {
                int j = i + 1;
                while (j < fs.size() && DE_ENLACE.contains(fs.get(j))) {
                    j++;
                }
                int[] cuenta = j < fs.size() ? r.get(fs.get(j)) : null;
                if (cuenta != null && cuenta[0] > 0) {
                    cuenta[0]--;
                    cuenta[1]++;
                }
                continue;
            }
            if (!fs.get(i).equals("sin") || siguiente.equals("embargo")) {
                continue;
            }
            int j = i + 1;
            while (j < fs.size() && DE_ENLACE.contains(fs.get(j))) {
                j++;
            }
            if (j < fs.size()) {
                int[] cuenta = r.get(fs.get(j));
                if (cuenta != null && cuenta[0] > 0) {
                    cuenta[0]--;
                    cuenta[1]++;
                }
            }
        }
        return r;
    }

    /**
     * «Falta instalar la maquinaria» redactado «la maquinaria aún no ha sido
     * instalada» no agrega una negación: la de las notas va con «falta» (o con
     * «sin»), que {@link #polaridades} no cuenta.
     */
    private static boolean lasNotasLoNieganConSinOFalta(java.util.Map<String, int[]> enNotasConSin, String palabra) {
        return enNotasConSin.entrySet().stream()
                .anyMatch(v -> v.getValue()[1] > 0 && mismaPalabra(v.getKey(), palabra));
    }

    /**
     * «Por entregar el manual» redactado «el manual aún no ha sido entregado»
     * tampoco agrega una negación: lo que está por hacer no está hecho (sonda
     * del 28-12-2026). Solo para no ver una negación agregada; para ver una
     * quitada no cuenta, porque «por» delante de un infinitivo también puede
     * ser una causa («multado por entregar tarde»).
     */
    private static boolean lasNotasLoDejanPorHacer(String notas, String palabra) {
        List<String> fs = fichas(notas);
        for (int i = 0; i + 1 < fs.size(); i++) {
            if (fs.get(i).equals("por") && INFINITIVO.matcher(fs.get(i + 1)).matches()
                    && mismaPalabra(fs.get(i + 1), palabra)) {
                return true;
            }
        }
        return false;
    }

    private static final Set<String> FALTA = Set.of("falta", "faltan", "faltaba", "faltaban", "falto", "faltaron");

    private static final Pattern INFINITIVO = Pattern.compile(".{3,}(?:ar|er|ir)");

    /**
     * Pares de verbos opuestos: lo que las notas dicen con uno y la redacción
     * con el otro, sin que ninguna de las dos use ambos. «Se rechazaron 4
     * sillas» redactado «se aceptaron 4 sillas», o «hay que devolver 2
     * tableros» redactado «se recibieron 2 tableros», no cambian ninguna cifra
     * ni ponen una negación: nada más lo veía (sonda del 24-12-2026).
     */
    private static final List<List<List<String>>> ANTONIMOS = List.of(
            List.of(List.of("rechaz"), List.of("acept", "aprob")),
            List.of(List.of("devolv", "devuelt", "devolucion"), List.of("recib")),
            // «La factura está correcta» redactado «presenta errores» (sonda
            // del 30-12-2026). «Incorrecta» no empieza por «correct».
            List.of(List.of("correct"), List.of("error", "incorrect")));

    private static boolean sinAntonimosCambiados(String redactado, String notas) {
        List<String> fn = fichas(notas);
        List<String> fr = fichas(redactado);
        for (List<List<String>> par : ANTONIMOS) {
            boolean notasA = usaAlguna(fn, par.get(0));
            boolean notasB = usaAlguna(fn, par.get(1));
            boolean textoA = usaAlguna(fr, par.get(0));
            boolean textoB = usaAlguna(fr, par.get(1));
            if ((notasA && !notasB && textoB && !textoA) || (notasB && !notasA && textoA && !textoB)) {
                return false;
            }
        }
        return true;
    }

    // ── A tiempo o fuera de tiempo ──────────────────────────────────────────

    /**
     * «Presentó la factura a tiempo» redactado «presentó la factura fuera de
     * tiempo»: no cambia ninguna cifra ni pone una negación, y en una
     * certificación de cumplimiento es justo lo que decide si hay
     * incumplimiento. Lo dejaba pasar (sonda del 29-12-2026). «Dentro del
     * plazo» / «fuera del plazo» ya lo ven los {@link #OPUESTOS}; esto cubre
     * las otras formas de decirlo. «Tarde» no cuenta: «en la tarde» es una
     * hora, no un retraso.
     */
    private static boolean sinPuntualidadInvertida(String redactado, String notas) {
        int notasPuntual = puntualidad(notas, true);
        int notasTardio = puntualidad(notas, false);
        int textoPuntual = puntualidad(redactado, true);
        int textoTardio = puntualidad(redactado, false);
        return !((notasPuntual > 0 && notasTardio == 0 && textoTardio > 0 && textoPuntual == 0)
                || (notasTardio > 0 && notasPuntual == 0 && textoPuntual > 0 && textoTardio == 0));
    }

    /** Cuántas veces el texto dice que algo fue puntual ({@code puntual}) o tardío. */
    private static int puntualidad(String texto, boolean puntual) {
        List<String> fs = fichas(texto);
        int n = 0;
        for (int i = 0; i < fs.size(); i++) {
            String f = fs.get(i);
            String anterior = i > 0 ? fs.get(i - 1) : "";
            boolean aTiempo = f.equals("tiempo") && anterior.equals("a")
                    && !(i > 1 && fs.get(i - 2).equals("fuera"));
            boolean oportuno = f.startsWith("oportunament");
            boolean fueraDeTiempo = f.equals("tiempo") && anterior.equals("de") && i > 1
                    && fs.get(i - 2).equals("fuera");
            boolean conRetraso = (f.startsWith("retras") || f.startsWith("retard")) && anterior.equals("con");
            // «Llegó tarde» es un retraso; «en la tarde», «a las 3 de la
            // tarde», «esta tarde» o «más tarde» no.
            boolean tarde = f.equals("tarde") && i > 0 && !NO_ES_UN_RETRASO_ANTES_DE_TARDE.contains(anterior);
            boolean tardio = fueraDeTiempo || conRetraso || tarde || f.startsWith("tardi") || f.equals("destiempo")
                    || f.startsWith("extemporane");
            if (aTiempo || oportuno) {
                // «No llegó a tiempo» es tardío.
                boolean negado = tieneUnNegadorAntes(fs, i - (aTiempo ? 1 : 0));
                if (negado != puntual) {
                    n++;
                }
            } else if (tardio && !puntual) {
                n++;
            }
        }
        return n;
    }

    /** Lo que delante de «tarde» la vuelve una hora o un después, no un retraso. */
    private static final Set<String> NO_ES_UN_RETRASO_ANTES_DE_TARDE = Set.of("la", "esta", "cada", "una", "buenas",
            "media", "mas", "toda", "por", "en", "de");

    /**
     * ¿Recae en {@code texto} la negación de {@code palabra} sobre la
     * puntualidad? «No llegó a tiempo el informe», «no entregó a tiempo los
     * escritorios», «no pagó oportunamente»: lo negado es el «a tiempo», no
     * que llegara. Dicho «llegó con retraso» es lo mismo (sonda del
     * 30-12-2026); sin decir el retraso («llegó»), no.
     */
    private static boolean niegaLaPuntualidad(String texto, String palabra) {
        List<String> fs = fichas(texto);
        for (int i = 0; i < fs.size(); i++) {
            if (!mismaPalabra(fs.get(i), palabra)) {
                continue;
            }
            int j = i - 1;
            while (j >= 0 && (PRONOMBRES.contains(fs.get(j)) || AUXILIARES.contains(fs.get(j)))) {
                j--;
            }
            if (j < 0 || !NIEGAN_LA_SIGUIENTE.contains(fs.get(j))) {
                continue;
            }
            for (int k = i + 1; k < Math.min(fs.size(), i + 5); k++) {
                if (fs.get(k).startsWith("oportunament")
                        || (fs.get(k).equals("tiempo") && fs.get(k - 1).equals("a"))) {
                    return true;
                }
            }
        }
        return false;
    }

    /** Si el texto dice que algo fue tardío y nunca que fue puntual. */
    private static boolean diceSoloQueFueTardio(String texto) {
        return puntualidad(texto, false) > 0 && puntualidad(texto, true) == 0;
    }

    /**
     * ¿Sigue la redacción dejando pendiente, en la cláusula donde la nombra, la
     * {@code palabra} que las notas dejan pendiente? «Pendiente el certificado
     * de garantía» redactado «el certificado de garantía está pendiente» no
     * quita ninguna negación: la deja detrás (sonda del 30-12-2026).
     */
    private static boolean pendienteEnSuClausula(String redactado, String palabra) {
        for (String clausula : FIN_DE_CLAUSULA.split(normalizar(redactado == null ? "" : redactado))) {
            List<String> fs = fichas(clausula);
            if (fs.stream().anyMatch(f -> mismaPalabra(f, palabra))
                    && fs.stream().anyMatch(f -> f.startsWith("pendient") || quedaPorHacer(f))) {
                return true;
            }
        }
        return false;
    }

    // ── Lo que no hubo, dado por existente ──────────────────────────────────

    /** Verbos con los que las notas dicen que algo no existió: «no hubo», «no se presentaron». */
    private static final Set<String> DE_EXISTENCIA = Set.of("hubo", "hay", "habia", "habian", "tuvo", "tuvieron",
            "tiene", "tienen", "existe", "existen", "existio", "existieron", "presento", "presentaron", "registro",
            "registraron", "aplico", "aplicaron", "impuso", "impusieron");

    /**
     * «No hubo prórrogas ni adiciones» redactado «el contrato tuvo una
     * prórroga»: la negación de las notas recae sobre «hubo», no sobre
     * «prórrogas», así que {@link #polaridades} no veía que la redacción
     * afirmaba lo que las notas niegan (sonda del 29-12-2026). Aquí se toman
     * las cosas que las notas dicen que no hubo —la primera palabra con
     * contenido tras el verbo y tras cada «ni»— y se descarta la redacción si
     * nombra alguna en una cláusula sin ninguna negación delante.
     */
    private static boolean sinInexistenciaAfirmada(String redactado, String notas) {
        Set<String> queNoHubo = new HashSet<>();
        for (String clausula : FIN_DE_CLAUSULA.split(normalizar(notas == null ? "" : notas))) {
            List<String> fs = fichas(clausula);
            for (int i = 0; i < fs.size(); i++) {
                if (!DE_EXISTENCIA.contains(fs.get(i))) {
                    continue;
                }
                int j = i - 1;
                while (j >= 0 && PRONOMBRES.contains(fs.get(j))) {
                    j--;
                }
                if (j < 0 || !NIEGAN_LA_SIGUIENTE.contains(fs.get(j))) {
                    continue;
                }
                boolean buscando = true;
                for (int k = i + 1; k < fs.size(); k++) {
                    String f = fs.get(k);
                    if (f.equals("ni")) {
                        buscando = true;
                    } else if (buscando && f.length() >= 4 && !DE_ENLACE.contains(f) && !f.matches("\\d+")) {
                        queNoHubo.add(f);
                        buscando = false;
                    }
                }
            }
        }
        // «Hubo novedades; no hubo novedades graves»: lo que las notas también
        // dicen que hubo no es solo algo que no hubo (prueba de mutación del
        // 30-12-2026).
        for (String clausula : FIN_DE_CLAUSULA.split(normalizar(notas == null ? "" : notas))) {
            List<String> fs = fichas(clausula);
            for (int i = 0; i < fs.size(); i++) {
                String f = fs.get(i);
                if (!negadaAntesEnLaClausula(fs, i)) {
                    queNoHubo.removeIf(q -> mismaPalabra(q, f));
                }
            }
        }
        if (queNoHubo.isEmpty()) {
            return true;
        }
        for (String clausula : FIN_DE_CLAUSULA.split(normalizar(redactado))) {
            List<String> fs = fichas(clausula);
            for (int i = 0; i < fs.size(); i++) {
                String f = fs.get(i);
                if (contiene(queNoHubo, f) && !negadaAntesEnLaClausula(fs, i)) {
                    return false;
                }
            }
        }
        return true;
    }

    /**
     * ¿Quita la redacción, en la cláusula que habla de lo mismo, la negación
     * de un verbo de las notas? «No llegó el informe; la factura llegó con
     * retraso» redactado «el informe llegó; la factura llegó con retraso»:
     * como las notas también dicen «llegó» (de la factura), mirar el texto
     * entero no lo veía. Lo encontró la prueba de mutación del 30-12-2026.
     *
     * <p>Se toma de cada cláusula de las notas el verbo negado con «no» y sus
     * palabras de tema («informe»); si una cláusula de la redacción trae el
     * mismo verbo como verbo («llegó», «entregado»), sin negar ni dejar
     * pendiente, y alguna de esas palabras, no es fiel. Lo que niega la
     * puntualidad («no llegó a tiempo») se juzga en
     * {@link #sinPuntualidadInvertida}.
     */
    private static boolean sinNegacionQuitadaEnSuClausula(String redactado, String notas) {
        if (redactado == null || notas == null) {
            return true;
        }
        Set<String> preteritos = preteritosConTilde(redactado);
        List<List<String>> clausulasTexto = new ArrayList<>();
        for (String c : FIN_DE_CLAUSULA.split(normalizar(redactado))) {
            clausulasTexto.add(fichas(c));
        }
        List<List<String>> clausulasNotas = new ArrayList<>();
        for (String c : FIN_DE_CLAUSULA.split(normalizar(notas))) {
            clausulasNotas.add(fichas(c));
        }
        for (List<String> fs : clausulasNotas) {
            if (fs.contains("tiempo") || fs.stream().anyMatch(f -> f.startsWith("oportunament"))) {
                continue;
            }
            for (int i = 0; i < fs.size(); i++) {
                String verbo = fs.get(i);
                if (verbo.length() < 4 || AUXILIARES.contains(verbo) || DEL_REGISTRO_FORMAL.contains(verbo)
                        || !negadaConNo(fs, i)) {
                    continue;
                }
                List<String> temas = fs.stream().filter(f -> f.length() >= 4 && !f.equals(verbo)
                        && !SIN_TEMA.contains(f) && !DEL_REGISTRO_FORMAL.contains(f) && !AUXILIARES.contains(f)
                        && !NEGADORES_DE_LA_CLAUSULA.contains(f)).toList();
                // «Hubo novedades; no hubo novedades graves»: lo que las notas
                // también dicen con el verbo afirmado no es un tema solo negado.
                List<String> soloNegados = temas.stream().filter(t -> clausulasNotas.stream().noneMatch(otra -> {
                    for (int k = 0; k < otra.size(); k++) {
                        if (mismaPalabra(otra.get(k), verbo) && !negadaConNo(otra, k)) {
                            return otra.stream().anyMatch(f -> mismaPalabra(f, t));
                        }
                    }
                    return false;
                })).toList();
                if (soloNegados.isEmpty()) {
                    continue;
                }
                for (List<String> fr : clausulasTexto) {
                    for (int j = 0; j < fr.size(); j++) {
                        String w = fr.get(j);
                        boolean comoVerbo = w.equals(verbo) || esFormaVerbal(w, preteritos);
                        if (comoVerbo && mismaPalabra(w, verbo) && !sigueSinEstar(fr, j)
                                && !negadaEnLaClausula(fr, j)
                                && fr.stream().anyMatch(f -> soloNegados.stream().anyMatch(t -> mismaPalabra(t, f)))) {
                            return false;
                        }
                    }
                }
            }
        }
        return true;
    }

    /** Si la palabra de {@code i} va negada con «no», con a lo sumo tres pronombres o auxiliares en medio. */
    private static boolean negadaConNo(List<String> fs, int i) {
        int j = i - 1;
        int saltos = 0;
        while (j >= 0 && saltos < 3 && (PRONOMBRES.contains(fs.get(j)) || AUXILIARES.contains(fs.get(j)))) {
            j--;
            saltos++;
        }
        return j >= 0 && NIEGAN_LA_SIGUIENTE.contains(fs.get(j));
    }

    // ── Lo que falta o no hay, dado por presente ────────────────────────────

    /** Lo que niega una cosa sin «no»: «ninguna adición», «ausencia de energía», «carencia de personal». */
    private static final Set<String> NINGUN = Set.of("ningun", "ninguna", "ninguno", "ningunos", "ningunas");

    /**
     * Lo que, en la cláusula de la redacción donde va la cosa, sigue diciendo
     * que falta o que se espera: «queda pendiente la firma», «se requiere la
     * firma», «aún no firma».
     */
    private static final List<String> SIGUE_SIN_ESTAR = List.of("pendient", "esper", "requier", "requer", "necesit",
            "solicit");

    /**
     * Una cosa que las notas dicen que falta o que no hay, con la palabra que
     * la sigue para saber de cuál se trata: «la factura de noviembre» no es
     * «la factura de octubre».
     */
    private record Faltante(String cosa, String calificador) {
    }

    /**
     * ¿Da la redacción por presente algo que las notas dicen que falta o que
     * no hay? «Falta la firma del almacenista» redactado «el almacenista
     * firmó» o «se cuenta con la firma del almacenista», «hubo una prórroga y
     * ninguna adición» redactado «hubo una adición», «hay ausencia de
     * señalización» redactado «hay señalización»: nada se niega ni cambia de
     * cifra, y las pasaba como fieles (sonda del 30-12-2026).
     *
     * <p>Con {@code pendientes} mira lo que va con «falta» o «pendiente»; sin
     * él, lo que va con «ningún» o con «ausencia» o «carencia de». Las
     * cláusulas con cifras no: de ellas se ocupa
     * {@link #sinPendientesDadosPorHechos}, y «faltan 5 de las 20 mesas»
     * redactado «se recibieron 15 de las 20 mesas» es fiel. Tampoco cuenta una
     * cosa que las notas nombran también sin negar, ni una redacción que la
     * nombra con otra palabra detrás («la factura de octubre» por «la factura
     * de noviembre»).
     */
    private static boolean sinFaltantesDadosPorPresentes(String redactado, String notas, boolean pendientes) {
        if (redactado == null || notas == null) {
            return true;
        }
        List<Faltante> faltantes = new ArrayList<>();
        List<List<String>> clausulasNotas = new ArrayList<>();
        for (String clausula : FIN_DE_CLAUSULA_CON_CIFRAS.split(normalizar(notas))) {
            clausulasNotas.add(fichas(clausula));
        }
        for (List<String> fs : clausulasNotas) {
            if (fs.stream().anyMatch(f -> f.matches("\\d+"))) {
                continue;
            }
            for (int i = 0; i < fs.size(); i++) {
                String f = fs.get(i);
                boolean fuente = pendientes
                        ? FALTA.contains(f) || f.startsWith("pendient")
                        : NINGUN.contains(f) || ((f.equals("ausencia") || f.equals("carencia"))
                                && i + 1 < fs.size() && (fs.get(i + 1).equals("de") || fs.get(i + 1).equals("del")));
                if (!fuente) {
                    continue;
                }
                int k = siguienteConContenido(fs, i + 1);
                if (k < 0 || esInfinitivo(fs.get(k))) {
                    continue;
                }
                int c = siguienteConContenido(fs, k + 1);
                faltantes.add(new Faltante(fs.get(k), c < 0 ? null : fs.get(c)));
            }
        }
        // Lo que las notas también nombran sin negar no es solo un faltante.
        faltantes.removeIf(fa -> clausulasNotas.stream().anyMatch(fs -> !sigueSinEstar(fs, fs.size())
                && fs.stream().anyMatch(f -> mismaPalabra(f, fa.cosa()))));
        if (faltantes.isEmpty()) {
            return true;
        }
        for (String clausula : FIN_DE_CLAUSULA_CON_CIFRAS.split(normalizar(redactado))) {
            List<String> fs = fichas(clausula);
            for (int i = 0; i < fs.size(); i++) {
                for (Faltante fa : faltantes) {
                    if (!mismaPalabra(fs.get(i), fa.cosa())) {
                        continue;
                    }
                    int c = siguienteConContenido(fs, i + 1);
                    if (fa.calificador() != null && c >= 0 && !mismaPalabra(fs.get(c), fa.calificador())
                            && fs.stream().noneMatch(f -> mismaPalabra(f, fa.calificador()))) {
                        continue;
                    }
                    if (!sigueSinEstar(fs, i)) {
                        return false;
                    }
                }
            }
        }
        return true;
    }

    /** La siguiente palabra con contenido desde {@code desde}: de cuatro letras o más, sin enlaces ni cifras. */
    private static int siguienteConContenido(List<String> fs, int desde) {
        for (int k = desde; k < fs.size(); k++) {
            String f = fs.get(k);
            if (f.length() >= 4 && !DE_ENLACE.contains(f) && !f.matches("\\d+") && !SIN_TEMA.contains(f)
                    && !DEL_REGISTRO_FORMAL.contains(f)) {
                return k;
            }
        }
        return -1;
    }

    /**
     * ¿Dice la cláusula que la cosa de la posición {@code i} sigue faltando?
     * Una negación delante («no hay energía», «la ausencia de energía»), o en
     * cualquier lugar «pendiente», «queda», «aún», «se espera», «se requiere»,
     * «por» con un infinitivo; detrás, «no» o «sin» con un infinitivo («la
     * factura no ha llegado», «sigue sin llegar»).
     */
    private static boolean sigueSinEstar(List<String> fs, int i) {
        if (negadaAntesEnLaClausula(fs, Math.min(i, fs.size()))) {
            return true;
        }
        for (int k = 0; k < fs.size(); k++) {
            String f = fs.get(k);
            String siguiente = k + 1 < fs.size() ? fs.get(k + 1) : "";
            if (quedaPorHacer(f) || f.equals("aun") || f.equals("todavia")
                    || SIGUE_SIN_ESTAR.stream().anyMatch(f::startsWith)
                    || (f.equals("por") && esInfinitivo(siguiente))) {
                return true;
            }
            if (k > i && (NIEGAN_LA_SIGUIENTE.contains(f) || NINGUN.contains(f)
                    || (f.equals("sin") && esInfinitivo(siguiente)))) {
                return true;
            }
        }
        return false;
    }

    /**
     * Al revés: «hubo una prórroga» redactado «el contrato no tuvo prórrogas»
     * o «no hubo prórroga ni adición». La negación se agrega sobre el verbo de
     * existencia, y lo que sigue a «ni» la hacía pasar por algo que las notas
     * ya negaban (sonda del 30-12-2026). Se toma lo que las notas dicen que sí
     * hubo —la primera palabra con contenido tras un «hubo», «hay» o «tuvo»
     * sin negar— y se descarta la redacción si dice que no lo hubo: tras un
     * «no hubo» o un «ni», o con «ningún» o «sin» delante. Una negación
     * cualquiera en la cláusula no basta: «se registró la entrega» redactado
     * «no se registraron novedades en la entrega» es fiel.
     */
    private static boolean sinExistenciaNegada(String redactado, String notas) {
        if (redactado == null || notas == null) {
            return true;
        }
        List<Faltante> queHubo = new ArrayList<>();
        List<List<String>> clausulasNotas = new ArrayList<>();
        for (String clausula : FIN_DE_CLAUSULA.split(normalizar(notas))) {
            clausulasNotas.add(fichas(clausula));
        }
        for (List<String> fs : clausulasNotas) {
            for (int i = 0; i < fs.size(); i++) {
                if (!HUBO.contains(fs.get(i)) || negadaAntesEnLaClausula(fs, i)) {
                    continue;
                }
                int k = siguienteConContenido(fs, i + 1);
                if (k < 0 || esInfinitivo(fs.get(k)) || AUSENCIA.contains(fs.get(k)) || NINGUN.contains(fs.get(k))) {
                    continue;
                }
                int c = siguienteConContenido(fs, k + 1);
                queHubo.add(new Faltante(fs.get(k), c < 0 ? null : fs.get(c)));
            }
        }
        // Lo que las notas también niegan no se juzga aquí.
        queHubo.removeIf(h -> clausulasNotas.stream().anyMatch(fs -> {
            for (int i = 0; i < fs.size(); i++) {
                if (mismaPalabra(fs.get(i), h.cosa()) && negadaAntesEnLaClausula(fs, i)) {
                    return true;
                }
            }
            return false;
        }));
        for (String clausula : FIN_DE_CLAUSULA.split(normalizar(redactado))) {
            List<String> fs = fichas(clausula);
            Set<Integer> negadas = queNoHubo(fs);
            for (int i : negadas) {
                for (Faltante h : queHubo) {
                    if (!mismaPalabra(fs.get(i), h.cosa())) {
                        continue;
                    }
                    int c = siguienteConContenido(fs, i + 1);
                    if (h.calificador() != null && c >= 0 && !mismaPalabra(fs.get(c), h.calificador())
                            && fs.stream().noneMatch(f -> mismaPalabra(f, h.calificador()))) {
                        continue;
                    }
                    return false;
                }
            }
        }
        return true;
    }

    /** Los verbos con que las notas dicen que algo hubo: «hubo una prórroga», «el contrato tuvo una adición». */
    private static final Set<String> HUBO = Set.of("hubo", "hay", "habia", "habian", "tuvo", "tuvieron", "existe",
            "existen", "existio", "existieron");

    /**
     * Las posiciones de lo que la cláusula dice que no hubo: la primera palabra
     * con contenido tras un verbo de existencia negado y tras cada «ni» que lo
     * sigue («no hubo prórroga ni adición»), y la que sigue a «ningún» o a
     * «sin» («ninguna prórroga», «sin prórrogas»).
     */
    private static Set<Integer> queNoHubo(List<String> fs) {
        Set<Integer> r = new HashSet<>();
        for (int i = 0; i < fs.size(); i++) {
            String f = fs.get(i);
            if (NINGUN.contains(f) || (f.equals("sin") && !(i + 1 < fs.size() && fs.get(i + 1).equals("embargo")))) {
                int k = siguienteConContenido(fs, i + 1);
                if (k >= 0) {
                    r.add(k);
                }
                continue;
            }
            if (!DE_EXISTENCIA.contains(f)) {
                continue;
            }
            int j = i - 1;
            while (j >= 0 && PRONOMBRES.contains(fs.get(j))) {
                j--;
            }
            if (j < 0 || !NIEGAN_LA_SIGUIENTE.contains(fs.get(j))) {
                continue;
            }
            int k = siguienteConContenido(fs, i + 1);
            while (k >= 0) {
                r.add(k);
                int ni = fs.subList(k + 1, fs.size()).indexOf("ni");
                k = ni < 0 ? -1 : siguienteConContenido(fs, k + 1 + ni + 1);
            }
        }
        return r;
    }

    /** Si algo antes de {@code i}, en la cláusula, la niega: «no tuvo prórrogas», «sin multas». */
    private static boolean negadaAntesEnLaClausula(List<String> fs, int i) {
        for (int j = 0; j < i; j++) {
            String f = fs.get(j);
            String siguiente = j + 1 < fs.size() ? fs.get(j + 1) : "";
            if ((f.equals("sin") && siguiente.equals("embargo")) || (f.equals("no") && siguiente.equals("obstante"))) {
                continue;
            }
            if (NEGADORES_DE_LA_CLAUSULA.contains(f) || f.startsWith("inexist")) {
                return true;
            }
        }
        return false;
    }

    /** Si usa alguna de las raíces sin negarla: «no fue aprobada» no afirma la aprobación. */
    private static boolean usaAlguna(List<String> fichas, List<String> raices) {
        for (int i = 0; i < fichas.size(); i++) {
            String f = fichas.get(i);
            if (raices.stream().anyMatch(f::startsWith) && !tieneUnNegadorAntes(fichas, i)) {
                return true;
            }
        }
        return false;
    }

    /**
     * ¿Recae la negación que la redacción le pone a {@code palabra} sobre algo
     * que las notas ya niegan con otras palabras? «Se recibieron 30 cajas.
     * Faltan 10 cajas» redactado «se recibieron 30 cajas; no se han recibido
     * 10 cajas» niega «recibido», que las notas afirman, pero sobre las 10
     * cajas que faltan: lo mismo dicho de otra forma (medición del
     * 02-10-2026). Cuenta si, en las cuatro palabras que siguen, dentro de la
     * cláusula, va la misma cantidad con la misma cosa que las notas niegan
     * («10 cajas»), o una palabra que las notas niegan y nunca afirman («los
     * cargadores» de «faltan los cargadores»). «No se recibieron 30 cajas» con
     * esas notas sigue siendo decir lo contrario.
     */
    private static boolean niegaLoQueLasNotasYaNiegan(String redactado, String palabra, String notas) {
        java.util.Map<String, int[]> notasAmplias = polaridadesAmplias(notas);
        Set<String> cantidadesNegadas = new HashSet<>();
        for (String clausula : FIN_DE_CLAUSULA.split(normalizar(notas == null ? "" : notas))) {
            List<String> fs = fichas(clausula);
            for (int i = 1; i < fs.size(); i++) {
                if (fs.get(i - 1).matches("\\d+") && negadaEnLaClausula(fs, i)) {
                    cantidadesNegadas.add(fs.get(i - 1) + " " + fs.get(i));
                }
            }
        }
        for (String clausula : FIN_DE_CLAUSULA.split(normalizar(redactado))) {
            List<String> fs = fichas(clausula);
            for (int i = 0; i < fs.size(); i++) {
                if (!fs.get(i).equals(palabra)) {
                    continue;
                }
                for (int j = i + 1; j < Math.min(fs.size(), i + 5); j++) {
                    String f = fs.get(j);
                    int[] enNotas = notasAmplias.get(f);
                    boolean negadaYNuncaAfirmada = enNotas != null && enNotas[1] > 0 && enNotas[0] == 0;
                    boolean cantidadNegada = j + 1 < fs.size() && cantidadesNegadas.contains(f + " " + fs.get(j + 1));
                    if (negadaYNuncaAfirmada || cantidadNegada) {
                        return true;
                    }
                }
            }
        }
        return false;
    }

    private static final Set<String> NIEGAN_LA_SIGUIENTE = Set.of("no", "nunca", "tampoco");

    private static boolean tieneUnNegadorAntes(List<String> fs, int i) {
        for (int j = Math.max(0, i - 3); j < i; j++) {
            if (NEGADORES.contains(fs.get(j))) {
                return true;
            }
        }
        return false;
    }

    /** Negadores: una valoración que va detrás de uno («no encendían correctamente») no es una afirmación. */
    private static final Set<String> NEGADORES = Set.of("no", "sin", "ningun", "ninguna", "ninguno", "ningunas",
            "ningunos", "nunca", "tampoco", "ni");

    /**
     * Pares de palabras opuestas que califican a la palabra que las sigue:
     * «en mal estado» / «en buen estado», «con rayones» / «sin rayones»,
     * «dentro del plazo» / «fuera del plazo». Un Acta de Recibo a Satisfacción
     * podía decir «las sillas llegaron en buen estado» cuando las notas decían
     * «en mal estado» (revisión del 29-09-2026). Se comparan con la palabra que
     * acompañan, no sueltas: «con» y «sin» aparecen en cualquier frase.
     */
    private static final List<List<Set<String>>> OPUESTOS = List.of(
            List.of(Set.of("mal", "mala", "malas", "malos"), Set.of("buen", "buena", "buenas", "buenos", "bien")),
            List.of(Set.of("con"), Set.of("sin")),
            List.of(Set.of("dentro"), Set.of("fuera")),
            List.of(Set.of("antes"), Set.of("despues")),
            List.of(Set.of("mas"), Set.of("menos")),
            List.of(Set.of("algunas", "algunos", "varias", "varios", "unas", "unos"), Set.of("todas", "todos")));

    /** Palabras que se saltan para llegar a la que el calificador acompaña. */
    private static final Set<String> DE_ENLACE = Set.of("de", "del", "la", "las", "el", "los", "un", "una", "en",
            "al");

    private static boolean sinOpuestosCambiados(String redactado, String notas) {
        List<String> fn = fichas(notas);
        List<String> fr = fichas(redactado);
        for (List<Set<String>> par : OPUESTOS) {
            Set<String> enNotasA = acompanadas(fn, par.get(0));
            Set<String> enNotasB = acompanadas(fn, par.get(1));
            Set<String> enTextoA = acompanadas(fr, par.get(0));
            Set<String> enTextoB = acompanadas(fr, par.get(1));
            for (String cosa : enTextoB) {
                if (contiene(enNotasA, cosa) && !contiene(enNotasB, cosa) && !contiene(enTextoA, cosa)) {
                    return false;
                }
            }
            for (String cosa : enTextoA) {
                if (contiene(enNotasB, cosa) && !contiene(enNotasA, cosa) && !contiene(enTextoB, cosa)) {
                    return false;
                }
            }
        }
        return true;
    }

    /** Las palabras (de cuatro letras o más, o cifras) que acompañan a cada aparición de esos calificadores. */
    private static Set<String> acompanadas(List<String> fs, Set<String> calificadores) {
        Set<String> r = new HashSet<>();
        for (int i = 0; i < fs.size(); i++) {
            if (!calificadores.contains(fs.get(i))) {
                continue;
            }
            if (fs.get(i).equals("sin") && i + 1 < fs.size() && fs.get(i + 1).equals("embargo")) {
                continue;
            }
            for (int j = i + 1; j < Math.min(fs.size(), i + 4); j++) {
                String f = fs.get(j);
                if (DE_ENLACE.contains(f) || f.matches("\\d+")) {
                    continue;
                }
                if (f.length() >= 4) {
                    r.add(f);
                }
                break;
            }
        }
        return r;
    }

    private static boolean contiene(Set<String> palabras, String cosa) {
        return palabras.stream().anyMatch(p -> mismaPalabra(p, cosa));
    }

    private static final Set<String> PRONOMBRES = Set.of("se", "lo", "la", "le", "les", "los", "las", "me", "nos",
            "te", "ya");

    private static final Set<String> AUXILIARES = Set.of("ha", "han", "he", "hemos", "habia", "habian",
            "fue", "fueron", "es", "son", "era", "eran", "esta", "estan", "estaba", "estaban", "sido", "aun",
            "todavia", "sera", "seran");

    /**
     * «No se pudo verificar la PILA»: la negación recae sobre «verificar». Solo
     * se saltan para ver si la redacción QUITÓ esa negación («se verificó la
     * PILA», que hasta el 24-12-2026 pasaba como fiel). Para ver una negación
     * agregada no: «ante la ausencia de personal no se pudo recibir» es fiel a
     * «no había personal para recibir» (en vivo, 02-10-2026).
     */
    private static final Set<String> MODALES = Set.of("pudo", "pudieron", "puede", "pueden", "podia", "podian");

    /**
     * Palabras cortas o del registro formal que sí llevan el sentido de la
     * frase: «no hay saldo» frente a «hay saldo», «no está al día» frente a
     * «está al día», «no todas» frente a «todas».
     */
    private static final Set<String> LLEVAN_EL_SENTIDO = Set.of("hay", "esta", "estan", "todas", "todos", "todo",
            "toda", "fue", "fueron");

    /** Por cada palabra de cuatro letras o más: cuántas veces aparece afirmada y cuántas negada. */
    private static java.util.Map<String, int[]> polaridades(String texto) {
        java.util.Map<String, int[]> r = new java.util.HashMap<>();
        contarPolaridades(fichas(texto), false, r);
        return r;
    }

    /**
     * Palabras que niegan lo que sigue dentro de la misma cláusula, para ver
     * si la redacción conserva una negación de las notas dicha con otras
     * palabras: «la falta de personal», «la ausencia de energía», «sin que
     * haya pagado». Sin un prefijo «falt»: «los faltantes» no niega nada.
     */
    private static final Set<String> NEGADORES_DE_LA_CLAUSULA = Set.of("no", "sin", "ningun", "ninguna", "ninguno",
            "ningunos", "ningunas", "nunca", "tampoco", "ni", "falta", "faltan", "faltaba", "faltaban", "falto",
            "faltaron", "ausencia", "carencia");

    /**
     * Cláusulas: se corta en la puntuación y en «y», «e», «pero», «aunque» y
     * «mientras» sueltas, para que una negación no alcance a otra frase
     * («falta firmar el acta y se entregaron las sillas»). No se corta en
     * «que»: «sin que haya pagado» sigue negando.
     */
    private static final Pattern FIN_DE_CLAUSULA =
            Pattern.compile("[.,;:!?()]|(?<![a-z])(?:y|e|pero|aunque|mientras)(?![a-z])");

    /**
     * Como {@link #polaridades}, pero una palabra también cuenta como negada si
     * alguna de las cuatro anteriores, en su cláusula, la niega con otras
     * palabras ({@link #NEGADORES_DE_LA_CLAUSULA} o «inexist…»). «Sin
     * embargo» y «no obstante» no niegan. Solo se usa para ver si la
     * redacción QUITÓ una negación de las notas.
     */
    private static java.util.Map<String, int[]> polaridadesAmplias(String texto) {
        java.util.Map<String, int[]> r = new java.util.HashMap<>();
        for (String clausula : FIN_DE_CLAUSULA.split(normalizar(texto == null ? "" : texto))) {
            contarPolaridades(fichas(clausula), true, r);
        }
        return r;
    }

    private static boolean negadaEnLaClausula(List<String> fs, int i) {
        for (int j = Math.max(0, i - 4); j < i; j++) {
            String f = fs.get(j);
            String siguiente = j + 1 < fs.size() ? fs.get(j + 1) : "";
            if ((f.equals("sin") && siguiente.equals("embargo")) || (f.equals("no") && siguiente.equals("obstante"))) {
                continue;
            }
            if (NEGADORES_DE_LA_CLAUSULA.contains(f) || f.startsWith("inexist")) {
                return true;
            }
        }
        return false;
    }

    /**
     * «Hay ausencia de energía», «existe carencia de personal», «hay falta de
     * señalización»: el «hay» va negado. «No hay energía» redactado así se
     * descartaba como «decía lo contrario» (sonda del 30-12-2026).
     */
    private static final Set<String> AUSENCIA = Set.of("ausencia", "carencia", "falta");

    private static void contarPolaridades(List<String> fs, boolean amplia, java.util.Map<String, int[]> r) {
        contarPolaridades(fs, amplia, false, r);
    }

    private static void contarPolaridades(List<String> fs, boolean amplia, boolean saltarModales,
            java.util.Map<String, int[]> r) {
        for (int i = 0; i < fs.size(); i++) {
            String p = fs.get(i);
            boolean llevaSentido = LLEVAN_EL_SENTIDO.contains(p);
            if (!llevaSentido && (p.length() < 4 || DEL_REGISTRO_FORMAL.contains(p) || AUXILIARES.contains(p)
                    || (saltarModales && MODALES.contains(p)))) {
                continue;
            }
            // Entre el «no» y la palabra puede haber pronombres y auxiliares:
            // «no ha cumplido», «no se han entregado», «no está al día»,
            // «todavía no ha pagado». Con solo un pronombre, esas negaciones
            // no se veían en ningún sentido (revisión del 29-09-2026).
            int j = i - 1;
            int saltos = 0;
            while (j >= 0 && saltos < 3 && (PRONOMBRES.contains(fs.get(j)) || AUXILIARES.contains(fs.get(j))
                    || (saltarModales && MODALES.contains(fs.get(j))))) {
                j--;
                saltos++;
            }
            boolean negada = (j >= 0 && NIEGAN_LA_SIGUIENTE.contains(fs.get(j))) || (amplia && negadaEnLaClausula(fs, i))
                    || (amplia && DE_EXISTENCIA.contains(p) && i + 1 < fs.size() && AUSENCIA.contains(fs.get(i + 1)));
            r.computeIfAbsent(p, k -> new int[2])[negada ? 1 : 0]++;
        }
    }

    // ── Lo pendiente, dado por hecho ────────────────────────────────────────

    /**
     * Cláusulas para lo pendiente: como {@link #FIN_DE_CLAUSULA}, pero sin cortar
     * en el punto o la coma de una cifra («$2.500.000», «4,5»).
     */
    private static final Pattern FIN_DE_CLAUSULA_CON_CIFRAS =
            Pattern.compile("(?<!\\d)[.,](?!\\d)|[.,](?=\\s)|[;:!?()]|(?<![a-z])(?:y|e|pero|aunque|mientras)(?![a-z])");

    /** Lo que en las notas deja algo por hacer: «faltan 5 mesas», «pago de $2.500.000 pendiente». */
    private static final List<String> DEJAN_PENDIENTE = List.of("falt", "pendient");

    /** Lo que en la redacción lo sigue dejando por hacer, o lo niega. */
    private static final List<String> SIGUE_PENDIENTE = List.of("falt", "pendient", "resta", "queda", "adeud",
            "debe");
    /**
     * ¿Lo sigue dejando por hacer? «queda», «quedan», «falta», «resta», pero no
     * «quedaron» ni «quedó»: «quedaron entregadas las 5 mesas» las da por hechas,
     * y «queda» como raíz la contaba como pendiente (sonda del 28-12-2026).
     */
    private static boolean quedaPorHacer(String f) {
        return !f.equals("quedaron") && !f.equals("quedado") && !f.equals("quedada") && !f.equals("quedadas")
                && !f.equals("quedados") && SIGUE_PENDIENTE.stream().anyMatch(f::startsWith);
    }

    private static final Set<String> SIGUE_PENDIENTE_PALABRAS = Set.of("no", "sin", "aun", "todavia", "ni",
            "ningun", "ninguna", "ninguno", "nunca");

    /**
     * ¿Da la redacción por hecho algo que las notas dejan pendiente? «Entregaron
     * 20 sillas, faltan 5 mesas» redactado «se recibieron 20 sillas y 5 mesas»,
     * o «pago de $2.500.000 pendiente» redactado «pago de $2.500.000
     * realizado»: las cifras son las mismas y nada se niega, así que ninguna
     * otra comprobación lo veía (sonda del 24-12-2026).
     *
     * <p>Se mira por cláusulas: de las cifras que en las notas van en una
     * cláusula con «falta» o «pendiente», alguna tiene que aparecer en la
     * redacción en una cláusula que la siga dejando pendiente o la niegue («quedan pendientes 5
     * mesas», «las 5 mesas no han llegado», «resta pagar $2.500.000»). Si la
     * redacción no repite la cifra, aquí no se juzga: de eso se ocupa
     * {@link #conservaLasCifras}.
     */
    public static boolean sinPendientesDadosPorHechos(String redactado, String notas) {
        List<List<String>> clausulasNotas = clausulasConCifras(notas);
        List<List<String>> clausulasTexto = clausulasConCifras(redactado);
        List<String> textoNorm = clausulasTexto.stream().map(c -> c.get(0)).toList();
        for (List<String> clausula : clausulasNotas) {
            List<String> fs = fichas(clausula.get(0));
            if (!dejaPendienteConCifras(fs)) {
                continue;
            }
            // Basta con que UNA de sus cifras siga pendiente: «de las 12 sillas
            // faltan 2» → «de las 12 sillas, faltan 2» deja el 12 en otra
            // cláusula, y es fiel.
            boolean algunaAparece = false;
            boolean algunaSiguePendiente = false;
            for (String cifra : clausula.subList(1, clausula.size())) {
                for (int i = 0; i < clausulasTexto.size(); i++) {
                    List<String> otra = clausulasTexto.get(i);
                    if (!otra.subList(1, otra.size()).contains(cifra)) {
                        continue;
                    }
                    algunaAparece = true;
                    List<String> fr = fichas(textoNorm.get(i));
                    boolean pasado = fr.stream().anyMatch(f -> PRETERITO_PLURAL.matcher(f).matches()
                            || HECHO_PALABRAS.contains(f));
                    if (fr.stream().anyMatch(f -> SIGUE_PENDIENTE_PALABRAS.contains(f)
                            || (quedaPorHacer(f) && !(pasado && f.startsWith("faltante"))))) {
                        algunaSiguePendiente = true;
                    }
                }
            }
            if (algunaAparece && !algunaSiguePendiente) {
                return false;
            }
        }
        return sinPendientesSinCifrasDadosPorHechos(redactado, notas)
                && sinFaltantesDadosPorPresentes(redactado, notas, true);
    }

    /**
     * Lo contrario de {@link #sinPendientesDadosPorHechos}: ¿deja la redacción
     * pendiente una cifra que las notas dan por hecha? «Llegaron 15 sillas»
     * redactado «faltan 15 sillas», o «se entregaron 15 de las 20 sillas»
     * redactado «de las 20 sillas faltan 15 por entregar»: las cifras son las
     * mismas y nada se niega, y las pasaba como fieles (sonda del
     * 31-12-2026).
     *
     * <p>Una cifra está hecha en las notas si va en una cláusula en pretérito
     * plural, con «ya», «fue», «quedaron» o con un verbo de cumplir en singular
     * o en participio (ver {@link #cumplido}), sin nada que la deje pendiente
     * ni la niegue, y en ninguna otra cláusula pendiente. Una cifra detrás de
     * «de los» o «de las» no es lo que falta sino de qué: el total de un
     * partitivo («llegaron 15 de las 20 sillas» redactado «de las 20 sillas
     * faltan 5») o el complemento de otra cosa («falta la factura de las 20
     * sillas»).
     */
    public static boolean sinHechosDadosPorPendientes(String redactado, String notas) {
        Set<String> hechas = new HashSet<>();
        Set<String> pendientes = new HashSet<>();
        Set<String> conTilde = preteritosConTilde(notas);
        for (List<String> clausula : clausulasConCifras(notas)) {
            List<String> fs = fichas(clausula.get(0));
            List<String> cifras = clausula.subList(1, clausula.size());
            boolean dejaPendiente = dejaPendienteConCifras(fs)
                    || quedoPorHacer(fs)
                    || fs.stream().anyMatch(f -> SIGUE_PENDIENTE_PALABRAS.contains(f) || quedaPorHacer(f));
            boolean hecha = cumplido(fs, conTilde) || fs.stream().anyMatch(f -> PRETERITO_PLURAL.matcher(f).matches()
                    || HECHO_PALABRAS.contains(f));
            if (dejaPendiente) {
                pendientes.addAll(cifras);
            } else if (hecha) {
                hechas.addAll(cifras);
            }
        }
        hechas.removeAll(pendientes);
        if (hechas.isEmpty()) {
            return true;
        }
        for (List<String> clausula : clausulasConCifras(redactado)) {
            if (!dejaPendienteConCifras(fichas(clausula.get(0)))) {
                continue;
            }
            List<String[]> f = fichasConValores(clausula.get(0));
            for (int j = 0; j < f.size(); j++) {
                String cifra = f.get(j)[0];
                if (cifra != null && hechas.contains(cifra) && !(j >= 2 && esDeArticulo(f, j - 2))
                        && !nombraUnComplemento(f, j)) {
                    return false;
                }
            }
        }
        return true;
    }

    /**
     * ¿Es la cifra {@code j} el número de una cosa de la que algo depende?
     * «Falta el informe de la visita 2», «el soporte del pago 3»: ahí el 2 no
     * cuenta lo que falta, dice de qué visita es el informe.
     */
    private static boolean nombraUnComplemento(List<String[]> f, int j) {
        return j >= 2 && f.get(j - 1)[1] != null
                && ("del".equals(f.get(j - 2)[1])
                        || (j >= 3 && "la".equals(f.get(j - 2)[1]) && "de".equals(f.get(j - 3)[1])));
    }

    /** «Quedó por entregar 1 mesa», «quedaron por instalar 3 equipos»: en pasado, y sigue pendiente. */
    private static boolean quedoPorHacer(List<String> fs) {
        for (int i = 0; i + 2 < fs.size(); i++) {
            if ((fs.get(i).equals("quedo") || fs.get(i).equals("quedaron")) && fs.get(i + 1).equals("por")
                    && esInfinitivo(fs.get(i + 2))) {
                return true;
            }
        }
        return false;
    }

    /** Raíces de los verbos con que se cumple una entrega, un trabajo o un pago. */
    private static final List<String> CUMPLIR = List.of("entreg", "recib", "lleg", "instal", "suministr", "pag",
            "gir", "desembols", "consign", "realiz", "ejecut", "efectu", "termin", "finaliz", "complet", "arm",
            "mont", "pint", "repar");

    /**
     * El singular escrito sin tilde, como se teclea en el teléfono. Solo los que
     * no son también otra palabra: «pago», «termino», «suministro» y «giro» son
     * sustantivos, y «falta el pago de 3 facturas» no dice que se pagaron.
     */
    private static final Set<String> CUMPLIDO_SIN_TILDE = Set.of("entrego", "recibio", "llego", "instalo", "realizo",
            "ejecuto", "efectuo", "finalizo");

    /** Lo que pone un participio en el futuro: «serán entregadas», «para ser instalados». */
    private static final Set<String> TODAVIA_POR_SER = Set.of("ser", "sera", "seran", "sea", "sean", "estara",
            "estaran");

    /**
     * ¿Dice la cláusula que algo se cumplió, en singular o en participio? «El
     * contratista entregó 15 sillas», «se pagó la factura por $2.500.000», «15
     * sillas recibidas»: es como más se escriben las notas, y redactadas «faltan
     * 15 sillas» o «está pendiente el pago» pasaban como fieles, porque solo se
     * miraba el pretérito plural (sonda del 31-12-2026).
     *
     * <p>Solo cuentan los verbos de cumplir. «Contrató 15 sillas, no han
     * llegado» redactado «faltan las 15 sillas» es fiel: contratar, pedir o
     * acordar una cantidad no es haberla recibido.
     */
    private static boolean cumplido(List<String> fs, Set<String> preteritosConTilde) {
        boolean porSer = fs.stream().anyMatch(TODAVIA_POR_SER::contains);
        return fs.stream().anyMatch(f -> CUMPLIDO_SIN_TILDE.contains(f)
                || (CUMPLIR.stream().anyMatch(f::startsWith)
                        && (preteritosConTilde.contains(f) || (!porSer && esParticipio(f)))));
    }

    /**
     * ¿Deja la cláusula algo pendiente? «Faltan 5 mesas», «pago pendiente»,
     * y también «quedan por entregar 4 tableros» o «restan pendientes 2»,
     * que redactado «se entregaron los 4 tableros» pasaba como fiel (sonda del
     * 30-12-2026). «Las 12 sillas faltantes llegaron» ya no las deja
     * pendientes: lo dice en pasado.
     */
    private static boolean dejaPendienteConCifras(List<String> fs) {
        boolean pasado = fs.stream().anyMatch(f -> PRETERITO_PLURAL.matcher(f).matches() || HECHO_PALABRAS.contains(f));
        for (int i = 0; i < fs.size(); i++) {
            String f = fs.get(i);
            if (f.startsWith("faltante") && pasado) {
                continue;
            }
            if (DEJAN_PENDIENTE.stream().anyMatch(f::startsWith)) {
                return true;
            }
            if (QUEDA_O_RESTA.contains(f) && i + 1 < fs.size()
                    && (fs.get(i + 1).equals("por") || fs.get(i + 1).startsWith("pendient"))) {
                return true;
            }
        }
        return false;
    }

    private static final Set<String> QUEDA_O_RESTA = Set.of("queda", "quedan", "resta", "restan", "falta", "faltan");

    /** Lo que en las notas deja por hacer algo sin cifra: «en proceso la pintura», «en curso». */
    private static final Set<String> EN_PROCESO = Set.of("proceso", "curso", "tramite");

    /** Raíces de «ya se hizo»: «se realizó», «quedó terminada», «finalizaron». */
    private static final List<String> HECHO = List.of("realiz", "termin", "finaliz", "conclu", "complet", "ejecut",
            "efectu", "list");

    /** Palabras que por sí solas dan algo por hecho: «ya», «fue entregado», «quedó instalada». */
    private static final Set<String> HECHO_PALABRAS = Set.of("ya", "fue", "fueron", "quedo", "quedaron", "hizo",
            "hicieron");

    /** Sustantivos con forma de participio: «en buen estado» no dice que algo se hizo. */
    private static final Set<String> PARECEN_PARTICIPIO = Set.of("estado", "estados", "lado", "lados", "cuidado",
            "partida", "partidas", "medida", "medidas", "entrada", "entradas", "salida", "salidas", "llegada",
            "llegadas", "vida", "comida", "unidad", "pasado", "pasada", "sentido", "contenido", "periodo",
            "pedido", "pedidos", "sonido", "apartado", "mercado", "resultado", "resultados", "grado", "dado");

    /** Palabras de cuatro letras o más que no dicen de qué trata una cláusula. */
    private static final Set<String> SIN_TEMA = Set.of("falta", "faltan", "faltaba", "faltaban", "pendiente",
            "pendientes", "proceso", "curso", "tramite", "queda", "quedan", "todavia", "entonces", "luego", "contratista",
            "supervisor", "supervision", "contrato", "realizar", "hacer");

    /**
     * Como {@link #sinPendientesDadosPorHechos}, para lo pendiente sin cifra:
     * «pendiente la instalación de las luces» redactado «se realizó la
     * instalación de las luces», o «falta la firma del acta» redactado «el acta
     * quedó firmada». Sin cifras que seguir, la comprobación de arriba no las
     * veía, y ninguna palabra cambia ni se niega (sonda del 28-12-2026).
     *
     * <p>Una cláusula de las notas deja algo pendiente si lleva «falta»,
     * «pendiente», «en proceso» o «por» seguido de un infinitivo («por
     * entregar»). Sus palabras de tema (de cuatro letras o más) se buscan en la
     * redacción: si alguna cláusula que trata lo mismo lo sigue dejando
     * pendiente o lo niega, es fiel. Si ninguna lo hace y alguna lo da por
     * hecho («se realizó», «ya», «fue entregado», «quedó firmada», o un
     * participio del mismo verbo de las notas), no lo es. Lo que no da nada
     * por hecho («se instalarán la próxima semana») no se juzga aquí.
     */
    static boolean sinPendientesSinCifrasDadosPorHechos(String redactado, String notas) {
        if (redactado == null || notas == null) {
            return true;
        }
        List<List<String>> clausulasTexto = new ArrayList<>();
        for (String c : FIN_DE_CLAUSULA.split(normalizar(redactado))) {
            clausulasTexto.add(fichas(c));
        }
        for (String c : FIN_DE_CLAUSULA.split(normalizar(notas))) {
            List<String> fs = fichas(c);
            if (!dejaPendiente(fs) || !valoresEnOrden(c).isEmpty()) {
                // Con cifras ya la juzga sinPendientesDadosPorHechos.
                continue;
            }
            List<String> temas = fs.stream().filter(f -> f.length() >= 4 && !SIN_TEMA.contains(f)
                    && !DEL_REGISTRO_FORMAL.contains(f) && !esInfinitivo(f)).map(FidelidadDeRedaccion::raiz).toList();
            List<String> verbos = fs.stream().filter(FidelidadDeRedaccion::esInfinitivo)
                    .map(FidelidadDeRedaccion::raiz).toList();
            if (temas.isEmpty()) {
                continue;
            }
            boolean algunaLaTrata = false;
            boolean algunaSiguePendiente = false;
            boolean algunaLaDaPorHecha = false;
            for (List<String> fr : clausulasTexto) {
                if (fr.stream().noneMatch(f -> f.length() >= 4 && temas.contains(raiz(f)))) {
                    continue;
                }
                algunaLaTrata = true;
                if (sigueSinHacerse(fr)) {
                    algunaSiguePendiente = true;
                } else if (laDaPorHecha(fr, temas, verbos)) {
                    algunaLaDaPorHecha = true;
                }
            }
            if (algunaLaTrata && algunaLaDaPorHecha && !algunaSiguePendiente) {
                return false;
            }
        }
        return true;
    }

    private static boolean dejaPendiente(List<String> fs) {
        for (int i = 0; i < fs.size(); i++) {
            String f = fs.get(i);
            if (DEJAN_PENDIENTE.stream().anyMatch(f::startsWith) || EN_PROCESO.contains(f)
                    || (f.equals("por") && i + 1 < fs.size() && esInfinitivo(fs.get(i + 1)))) {
                return true;
            }
        }
        return false;
    }

    /** Lo sigue dejando por hacer, o lo niega: «queda pendiente», «aún sin firmar», «está por entregarse». */
    private static boolean sigueSinHacerse(List<String> fr) {
        for (int i = 0; i < fr.size(); i++) {
            String f = fr.get(i);
            if (SIGUE_PENDIENTE_PALABRAS.contains(f) || EN_PROCESO.contains(f) || quedaPorHacer(f)
                    || (f.equals("por") && i + 1 < fr.size() && esInfinitivo(fr.get(i + 1)))) {
                return true;
            }
        }
        return false;
    }

    private static boolean laDaPorHecha(List<String> fr, List<String> temas, List<String> verbos) {
        for (String f : fr) {
            if (HECHO_PALABRAS.contains(f)) {
                return true;
            }
            // «realizó», «terminada», «finalizaron»; no «realizará» ni «realizar»
            if (HECHO.stream().anyMatch(f::startsWith) && !esInfinitivo(f) && !f.endsWith("ra")
                    && !f.endsWith("ran") && (f.endsWith("o") || f.endsWith("aron") || f.endsWith("ieron")
                    || esParticipio(f))) {
                return true;
            }
            // «instalada» por «falta instalar»: un participio del mismo verbo o tema
            if (esParticipio(f) && (verbos.contains(raiz(f)) || temas.contains(raiz(f)))) {
                return true;
            }
        }
        return false;
    }

    private static boolean esInfinitivo(String f) {
        return f.length() >= 4 && (f.endsWith("ar") || f.endsWith("er") || f.endsWith("ir") || f.endsWith("arse")
                || f.endsWith("erse") || f.endsWith("irse"));
    }

    private static boolean esParticipio(String f) {
        return f.length() >= 5 && !PARECEN_PARTICIPIO.contains(f) && f.matches(".+(?:ad|id)(?:o|a|os|as)");
    }

    /** Las cinco primeras letras: «instalación», «instalar» e «instalada» comparten «insta». */
    private static String raiz(String f) {
        return f.length() <= 5 ? f : f.substring(0, 5);
    }

    /** Cada cláusula, con su texto normalizado primero y después los valores de sus cifras. */
    private static List<List<String>> clausulasConCifras(String texto) {
        List<List<String>> r = new ArrayList<>();
        for (String c : FIN_DE_CLAUSULA_CON_CIFRAS.split(normalizarCifras(texto == null ? "" : texto))) {
            List<String> fila = new ArrayList<>();
            fila.add(c);
            // Sin fechas ni horas: «el 15/03/2026 falta la factura» deja
            // pendiente la factura, no el día. Las fechas tienen su propia
            // comprobación (sinFechasNiHorasCambiadas).
            String sinFechas = HORA.matcher(FECHA_LARGA.matcher(FECHA.matcher(c).replaceAll(" ")).replaceAll(" "))
                    .replaceAll(" ");
            fila.addAll(valoresEnOrden(sinFechas));
            r.add(fila);
        }
        return r;
    }

    // ── Afirmaciones agregadas ──────────────────────────────────────────────

    /**
     * Raíces de afirmaciones que comprometen al supervisor: plazos,
     * cumplimiento, calidad, conformidad, sanciones. En la prueba en vivo del
     * 29-09-2026, «entregó la 2da parte de los bienes» salió como «entregando
     * la segunda parte de los bienes en el término establecido»: el Informe
     * Final afirmaba que la entrega fue a tiempo sin que el supervisor lo
     * dijera. No tiene cifras ni palabras parecidas, así que nada lo veía.
     */
    private static final List<List<String>> AFIRMACIONES = List.of(
            // plazos
            List.of("termino", "plazo", "tiempo", "oportun", "puntual", "cronograma", "previst", "programad"),
            // «reprogramar» va aparte: «se reprograma» es una decisión sin
            // fecha, y «se programó una nueva fecha» afirma que ya la hay. La
            // revisión ciega del 01-10-2026 lo marcó como un cambio de estado,
            // de pendiente a hecho, cuando las dos estaban en la misma familia.
            List.of("reprogram"),
            // cumplimiento y conformidad con lo pactado
            List.of("cumpl", "conform", "acordad", "pactad", "estipulad", "debida"),
            // estado: «correctamente», «adecuadamente»
            List.of("correct", "adecuad"),
            // valoraciones fuertes: cada una necesita su propia raíz en las notas
            List.of("satisfac"),
            List.of("cabalidad"),
            List.of("especificac"),
            List.of("perfect", "optim", "excelent"),
            List.of("aprob"),
            List.of("complet", "totalidad", "integr"),
            List.of("garantia"),
            List.of("multa", "sancion"),
            List.of("retras", "demora", "atras"),
            // sustento normativo: «su valor es correcto según las regulaciones
            // vigentes» convertía una factura revisada en una verificación
            // legal que nadie hizo (medición del 01-10-2026)
            List.of("regulac", "normativ", "reglament", "legislac"),
            // Revisión ciega del 01-10-2026 de las redacciones aceptadas:
            // «entregó todos los bienes» salió «sin incidencias», y «la otra
            // semana» (la próxima) salió «la semana anterior».
            List.of("incidenc", "contratiemp"),
            List.of("anterior", "pasad"));

    /**
     * «en buen estado», «buen funcionamiento», «óptimas condiciones»: una
     * calificación del estado de lo recibido. En la revisión ciega del
     * 01-10-2026 el modelo la puso por «todo completo», «está bien», «en
     * orden» o «están vigentes», que certifican otra cosa (la cantidad, la
     * corrección, la vigencia), y por «no funcionan», que rebajaba un
     * incumplimiento a «no se encuentran en buen funcionamiento».
     */
    private static final Pattern CALIFICACION_DEL_ESTADO = Pattern.compile("(?<!\\p{L})(?:buen[oa]?s?|perfect[oa]s?"
            + "|optim[oa]s?|excelentes?|adecuad[oa]s?)\\s+(?:estado|funcionamiento|condicion(?:es)?|calidad)(?!\\p{L})");

    /** Lo que en las notas ya califica bien el estado: «llegaron bien», «en buen estado», «óptimas». */
    private static final List<String> CALIFICACION_EN_LAS_NOTAS = List.of("buen", "bien", "perfect", "optim",
            "excelent", "adecuad");

    /**
     * Palabras de las notas que dicen que el plazo NO se cumplió: con ellas,
     * hablar del plazo no autoriza a la redacción a decir que se cumplió
     * («fuera del plazo» redactado como «en cumplimiento del plazo»).
     */
    private static final List<String> PLAZO_INCUMPLIDO = List.of("fuera", "vencid", "prorrog", "ampli", "retras",
            "tarde", "atras", "demora", "incumpl",
            // Reprogramar es que lo previsto no se hizo en su fecha: habla del
            // plazo, pero no autoriza a decir que se cumplió.
            "reprogram");

    /**
     * ¿Afirma la redacción algo de plazos, cumplimiento, calidad o sanciones
     * que las notas no dicen? Si las notas ya hablan de lo mismo con otra
     * palabra de la misma familia («va dentro del plazo» y «en cumplimiento
     * del plazo», «como estaba acordado» y «conforme a lo acordado»), no es una
     * afirmación nueva. Convertir un hecho en una valoración sí lo es:
     * «entregó los muebles» redactado como «cumplió con la entrega».
     */
    public static boolean sinAfirmacionesAgregadas(String redactado, String notas) {
        Set<String> deNotas = palabrasLargas(notas);
        List<String> fs = fichas(redactado);
        for (int i = 0; i < fs.size(); i++) {
            String w = fs.get(i);
            if (w.length() < 4) {
                continue;
            }
            boolean negada = tieneUnNegadorAntes(fs, i);
            for (List<String> familia : AFIRMACIONES) {
                // «no encendían correctamente», «no cumplió puntualmente»: la
                // valoración va negada, no se afirma nada nuevo. Salvo donde
                // la ausencia es lo que se afirma: «sin incidencias», «sin
                // retrasos», «no se aplicaron multas» certifican algo que las
                // notas no dicen (revisión ciega del 01-10-2026).
                if (negada && !familia.contains("incidenc") && !familia.contains("retras")
                        && !familia.contains("multa")) {
                    continue;
                }
                boolean enLaRedaccion = familia.stream().anyMatch(w::startsWith);
                // «No llegó a tiempo» redactado «llegó con retraso» dice lo
                // mismo (sonda del 30-12-2026). «Sin retrasos» no: lo niega.
                boolean retrasoDeLasNotas = !negada && familia.contains("retras") && diceSoloQueFueTardio(notas);
                if (enLaRedaccion && !retrasoDeLasNotas && !familiaEnLasNotas(familia, deNotas)) {
                    return false;
                }
            }
        }
        return !CALIFICACION_DEL_ESTADO.matcher(normalizar(redactado)).find()
                || palabrasDeTresLetrasOMas(notas).stream()
                        .anyMatch(v -> CALIFICACION_EN_LAS_NOTAS.stream().anyMatch(v::startsWith));
    }

    /** Las palabras del texto, incluidas las cortas que {@code palabrasLargas} deja fuera («bien», «buen»). */
    private static Set<String> palabrasDeTresLetrasOMas(String texto) {
        Set<String> r = new HashSet<>();
        for (String p : normalizar(texto == null ? "" : texto).split("[^a-z]+")) {
            if (p.length() >= 3) {
                r.add(p);
            }
        }
        return r;
    }

    /**
     * Lo que en las notas ya dice lo mismo que «correctamente» o
     * «adecuadamente»: «llegaron bien», «en buen estado», «todo en orden»,
     * «funcionan todos». Sin esto, «funcionan correctamente» por «funcionan
     * todos» se descartaba.
     */
    private static final List<String> ESTADO_EN_LAS_NOTAS = List.of("bien", "buen", "orden", "funcion", "debida",
            "normal", "correct", "adecuad");

    private static boolean familiaEnLasNotas(List<String> familia, Set<String> deNotas) {
        if (familia.contains("correct")) {
            return deNotas.stream().anyMatch(v -> ESTADO_EN_LAS_NOTAS.stream().anyMatch(v::startsWith));
        }
        boolean esta = deNotas.stream().anyMatch(v -> familia.stream().anyMatch(v::startsWith));
        // «Cumplir el plazo» es hablar del plazo: si las notas hablan del
        // plazo, la redacción puede decir que se cumple. Pero no si las notas
        // dicen que se venció, se prorrogó o hubo retraso.
        if (!esta && familia.contains("cumpl")) {
            boolean hablanDelPlazo = deNotas.stream()
                    .anyMatch(v -> AFIRMACIONES.getFirst().stream().anyMatch(v::startsWith));
            boolean incumplido = deNotas.stream().anyMatch(v -> PLAZO_INCUMPLIDO.stream().anyMatch(v::startsWith));
            esta = hablanDelPlazo && !incumplido;
        }
        return esta;
    }

    // ── Otra escritura ──────────────────────────────────────────────────────

    /**
     * ¿Trae la redacción texto en otra escritura que no estaba en las notas?
     * El modelo de SICOT (qwen) mezcló párrafos en chino en dos de veinte
     * redacciones de la revisión del 29-09-2026 («Se procedió al退货四箱…»);
     * si no llevan cifras, las demás comprobaciones no los ven. Un símbolo que
     * ya venía en las notas («10 Ω», «5 μm») no cuenta.
     */
    public static boolean enOtraEscritura(String redactado, String notas) {
        if (redactado == null) {
            return false;
        }
        // En inglés la escritura es la misma y ninguna comprobación basada en
        // el español lo veía: qwen respondió «…Pedro Gómez; however, the
        // portable computer loaders are yet to arrive» en 2 de 44 redacciones
        // (revisión del 29-09-2026). Palabras funcionales del inglés que no son
        // palabras del español y no estaban en las notas.
        Set<String> deLasNotas = new HashSet<>(fichas(notas));
        for (String f : fichas(redactado)) {
            if (PALABRAS_DEL_INGLES.contains(f) && !deLasNotas.contains(f)) {
                return true;
            }
        }
        Set<Integer> deNotas = new HashSet<>();
        if (notas != null) {
            notas.codePoints().forEach(deNotas::add);
        }
        return redactado.codePoints().anyMatch(cp -> {
            Character.UnicodeScript s = Character.UnicodeScript.of(cp);
            return s != Character.UnicodeScript.LATIN && s != Character.UnicodeScript.COMMON
                    && s != Character.UnicodeScript.INHERITED && !deNotas.contains(cp);
        });
    }

    // «being» salió en vivo el 29-09-2026: «…en buen estado, being la
    // recepción confirmada por el almacenista». Ninguna de estas es una
    // palabra del español.
    private static final Set<String> PALABRAS_DEL_INGLES = Set.of("the", "and", "of", "is", "are", "was", "were",
            "however", "yet", "still", "with", "have", "been", "will", "which", "this", "these", "those", "from",
            "that", "for", "by", "to", "their", "they", "it", "its", "has", "not", "being", "had", "would", "should",
            "could", "there", "where", "while", "when", "into", "also", "such", "only", "some", "any", "all", "what",
            "who", "than", "then", "because", "after", "before", "without", "within", "between", "our", "your",
            "his", "her", "them", "we", "you", "upon", "whose");

    private static Set<String> palabrasLargas(String texto) {
        Set<String> r = new HashSet<>();
        if (texto == null) {
            return r;
        }
        for (String p : normalizar(texto).split("[^a-z]+")) {
            if (p.length() >= 4) {
                r.add(p);
            }
        }
        return r;
    }

    /** «120.450.000» → «120450000»; «2,5» → «2.5»; «07» → «7». */
    static String valorCanonico(String numero) {
        String n = MILES.matcher(numero).matches()
                ? numero.replace(".", "").replace(',', '.')
                : numero.replace(',', '.');
        try {
            return new BigDecimal(n).stripTrailingZeros().toPlainString();
        } catch (NumberFormatException e) {
            return n;
        }
    }

    static String normalizar(String s) {
        String sinTildes = Normalizer.normalize(s, Normalizer.Form.NFD).replaceAll("\\p{M}", "");
        return sinTildes.toLowerCase(Locale.ROOT).trim();
    }

    /** «m2», «m²», «cm2», «km²»: la unidad, con su exponente pegado. */
    private static final Pattern UNIDAD_CON_EXPONENTE = Pattern.compile("(?<!\\p{L})(k|c)?m(2|3|²|³)(?![\\p{L}\\d])");

    /** «tres de la tarde», «3 y media de la mañana», «la una de la tarde». */
    private static final Pattern HORA_EN_PALABRAS = Pattern.compile("(?<![\\p{L}\\d])(\\d{1,2}|una|dos|tres|cuatro"
            + "|cinco|seis|siete|ocho|nueve|diez|once|doce)(?:\\s+y\\s+(media|cuarto))?\\s+de\\s+la\\s+"
            + "(manana|tarde|noche)(?!\\p{L})");

    private static final List<String> HORAS_EN_LETRAS = List.of("", "una", "dos", "tres", "cuatro", "cinco", "seis",
            "siete", "ocho", "nueve", "diez", "once", "doce");

    /**
     * «el cinco de enero», «el primero de marzo», «el treinta y uno de mayo»:
     * el día escrito en letras delante de un mes. Sin esto, una redacción fiel
     * de «el 5 de enero» se tomaba por una fecha cambiada y por un 5 inventado
     * (revisión del 23-12-2026).
     */
    private static final Pattern DIA_EN_LETRAS_DE_UN_MES = Pattern.compile("(?<![\\p{L}\\d])(primero|uno|dos|tres"
            + "|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|trece|catorce|quince|dieciseis|diecisiete"
            + "|dieciocho|diecinueve|veinte|veintiuno|veintiun|veintidos|veintitres|veinticuatro|veinticinco"
            + "|veintiseis|veintisiete|veintiocho|veintinueve|treinta y uno|treinta y un|treinta)\\s+de\\s+"
            + "(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)"
            + "(?!\\p{L})");

    /** «10 por ciento», «diez por ciento»: lo de antes decide si es un porcentaje. */
    private static final Pattern POR_CIENTO = Pattern.compile(
            "(?<![\\p{L}\\d])(\\d+(?:[.,]\\d+)?|\\p{L}+)\\s+por\\s+ciento(?!\\p{L})");

    private static final List<String> DIAS_EN_LETRAS = List.of("", "uno", "dos", "tres", "cuatro", "cinco", "seis",
            "siete", "ocho", "nueve", "diez", "once", "doce", "trece", "catorce", "quince", "dieciseis", "diecisiete",
            "dieciocho", "diecinueve", "veinte", "veintiuno", "veintidos", "veintitres", "veinticuatro",
            "veinticinco", "veintiseis", "veintisiete", "veintiocho", "veintinueve", "treinta");

    private static int diaEnLetras(String palabra) {
        return switch (palabra) {
            case "primero" -> 1;
            case "veintiun" -> 21;
            case "treinta y uno", "treinta y un" -> 31;
            default -> DIAS_EN_LETRAS.indexOf(palabra);
        };
    }

    /**
     * La normalización de las comprobaciones de cifras, fechas y horas, con
     * las equivalencias de escritura que no cambian lo que se dice. En la
     * medición con qwen2.5:7b del 01-10-2026 se descartaban redacciones
     * fieles por escribir lo mismo de otra forma: «$4'500.000» (los millones
     * con apóstrofo, como se escriben a mano) leído como un 4 y un 500.000,
     * el «2» de «120 m2» tomado por una cantidad que se perdía en «120 metros
     * cuadrados», y «a las 3 pm» redactado «a las tres de la tarde». Una hora
     * o una unidad distinta sigue viéndose: «las cuatro de la tarde» queda
     * como «4 pm» y no es la hora de las notas.
     */
    static String normalizarCifras(String s) {
        String t = normalizar(s).replaceAll("(?<=\\d)['’](?=\\d{3}(?!\\d))", ".");
        // «diez por ciento» es «10 %»: el «ciento» se leía como un 100
        // inventado (revisión del 23-12-2026). Solo detrás de una cifra o de un
        // número en letras: en «por ciento veinte millones» el «ciento» es parte
        // del valor.
        Matcher porciento = POR_CIENTO.matcher(t);
        StringBuilder conPorcentajes = new StringBuilder();
        while (porciento.find()) {
            String antes = porciento.group(1);
            boolean esCantidad = antes.matches("\\d+(?:[.,]\\d+)?") || esPalabraNumerica(antes);
            porciento.appendReplacement(conPorcentajes,
                    Matcher.quoteReplacement(esCantidad ? antes + " %" : porciento.group()));
        }
        porciento.appendTail(conPorcentajes);
        t = conPorcentajes.toString();
        Matcher dia = DIA_EN_LETRAS_DE_UN_MES.matcher(t);
        StringBuilder conDias = new StringBuilder();
        while (dia.find()) {
            String mes = dia.group(2).equals("setiembre") ? "septiembre" : dia.group(2);
            dia.appendReplacement(conDias, diaEnLetras(dia.group(1)) + " de " + mes);
        }
        dia.appendTail(conDias);
        t = conDias.toString();
        Matcher unidad = UNIDAD_CON_EXPONENTE.matcher(t);
        StringBuilder conUnidades = new StringBuilder();
        while (unidad.find()) {
            String prefijo = unidad.group(1) == null ? "" : unidad.group(1).equals("k") ? "kilo" : "centi";
            String potencia = unidad.group(2).equals("2") || unidad.group(2).equals("²") ? "cuadrados" : "cubicos";
            unidad.appendReplacement(conUnidades, " " + prefijo + "metros " + potencia);
        }
        unidad.appendTail(conUnidades);
        Matcher hora = HORA_EN_PALABRAS.matcher(conUnidades.toString());
        StringBuilder conHoras = new StringBuilder();
        while (hora.find()) {
            int h = hora.group(1).matches("\\d+") ? Integer.parseInt(hora.group(1))
                    : HORAS_EN_LETRAS.indexOf(hora.group(1));
            String minutos = hora.group(2) == null ? "" : hora.group(2).equals("media") ? ":30" : ":15";
            // «Las doce de la noche» es la medianoche, 12 am; con «noche» a
            // secas salía 12 pm, que es el mediodía (revisión del 23-12-2026).
            String meridiano = hora.group(3).equals("manana") || h == 12 && hora.group(3).equals("noche")
                    ? " am" : " pm";
            hora.appendReplacement(conHoras, h + minutos + meridiano);
        }
        hora.appendTail(conHoras);
        return conHoras.toString();
    }

    static int distancia(String a, String b) {
        int[] previa = new int[b.length() + 1];
        int[] actual = new int[b.length() + 1];
        for (int j = 0; j <= b.length(); j++) previa[j] = j;
        for (int i = 1; i <= a.length(); i++) {
            actual[0] = i;
            for (int j = 1; j <= b.length(); j++) {
                int costo = a.charAt(i - 1) == b.charAt(j - 1) ? 0 : 1;
                actual[j] = Math.min(Math.min(actual[j - 1] + 1, previa[j] + 1), previa[j - 1] + costo);
            }
            int[] t = previa;
            previa = actual;
            actual = t;
        }
        return previa[b.length()];
    }
}
