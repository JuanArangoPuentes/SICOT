package co.sena.sicot.vigilancia;

import co.sena.sicot.entity.enums.ClienteDeAcceso;

/**
 * Con qué entró alguien, traducido a algo que una persona pueda leer en el
 * informe semanal.
 *
 * <h2>Esto es una DECLARACIÓN del cliente, no una prueba</h2>
 * Todo lo que hay aquí sale de cabeceras HTTP, y una cabecera la escribe quien
 * hace la petición: cualquiera puede mandar la que quiera con dos líneas de
 * código. Así que esta etiqueta sirve para responder «¿desde qué se trabaja
 * normalmente?» y NO sirve como prueba de nada en una investigación. El informe
 * lo dice con esas palabras —«según lo declarado»— en vez de presentarlo como
 * un hecho verificado, que es la clase de detalle que convierte un informe útil
 * en uno engañoso.
 *
 * <h2>Por qué hay una cabecera propia y no basta el User-Agent</h2>
 * Porque daría un dato FALSO en el caso más importante. La instalación de
 * escritorio usa el motor web del sistema operativo (WebView2 en Windows), así
 * que su {@code User-Agent} es indistinguible del de un navegador: el informe
 * diría «navegador» de todo el mundo y la aplicación de escritorio no
 * aparecería nunca, aunque sea con la que trabaja el supervisor (ADR-001 y
 * ADR-015).
 *
 * <p>El frontend sí lo sabe sin adivinar —comprueba si corre dentro de Tauri—,
 * así que lo dice en {@link #CABECERA}. El {@code User-Agent} se usa solo para
 * poner el sistema y el navegador en la etiqueta, que es para lo que sirve.
 *
 * <p>Cuando esa cabecera no llega (un cliente antiguo, un {@code curl}, un
 * sondeo) no se adivina: se clasifica por lo que el {@code User-Agent} permita
 * afirmar, y si no permite nada, queda {@link ClienteDeAcceso#DESCONOCIDO}.
 */
public record Dispositivo(ClienteDeAcceso cliente, String etiqueta) {

    /** La cabecera con la que el frontend declara qué es. */
    public static final String CABECERA = "X-SICOT-Cliente";

    /** Lo que cabe en {@code ingresos.dispositivo}. */
    public static final int MAXIMO_ETIQUETA = 80;

    private static final Dispositivo NADA = new Dispositivo(ClienteDeAcceso.DESCONOCIDO, null);

    /**
     * @param clienteDeclarado valor de {@link #CABECERA}: {@code escritorio},
     *                         {@code android} o {@code navegador}. Puede faltar.
     * @param userAgent        cabecera {@code User-Agent}. Puede faltar.
     * @param agente           cabecera {@code X-SICOT-Agente} (V26): si viene,
     *                         manda sobre todo lo demás, porque una acción de un
     *                         agente no es una persona frente a una pantalla.
     */
    public static Dispositivo leer(String clienteDeclarado, String userAgent, String agente) {
        if (noEstaVacia(agente)) {
            return new Dispositivo(ClienteDeAcceso.AGENTE, recortar(limpiar(agente)));
        }

        String declarado = clienteDeclarado == null ? "" : clienteDeclarado.trim().toLowerCase();
        String sistema = sistemaOperativo(userAgent);
        String navegador = navegador(userAgent);

        return switch (declarado) {
            case "escritorio" -> new Dispositivo(ClienteDeAcceso.ESCRITORIO,
                    etiqueta("Escritorio", sistema));
            case "android" -> new Dispositivo(ClienteDeAcceso.ANDROID,
                    etiqueta("Android", "app de SICOT"));
            case "navegador" -> new Dispositivo(ClienteDeAcceso.NAVEGADOR,
                    etiqueta(sistema == null ? "Navegador" : sistema, navegador));
            default -> sinDeclaracion(sistema, navegador);
        };
    }

    /**
     * Sin cabecera propia, solo se afirma lo que el {@code User-Agent} sostiene:
     * si parece un navegador conocido, es un navegador; si no se reconoce nada,
     * desconocido. Nunca «escritorio», porque eso es justo lo que el
     * {@code User-Agent} no puede decir.
     */
    private static Dispositivo sinDeclaracion(String sistema, String navegador) {
        if (navegador == null && sistema == null) {
            return NADA;
        }
        return new Dispositivo(ClienteDeAcceso.NAVEGADOR,
                etiqueta(sistema == null ? "Navegador" : sistema, navegador));
    }

    private static String etiqueta(String primero, String segundo) {
        String texto = segundo == null ? primero : primero + " · " + segundo;
        return recortar(texto);
    }

    private static String sistemaOperativo(String ua) {
        if (ua == null) return null;
        // El orden importa: "Android" lleva "Linux" dentro, y un iPad dice
        // "Mac OS X". Lo específico antes que lo general.
        if (ua.contains("Android")) return "Android";
        if (ua.contains("iPhone") || ua.contains("iPad")) return "iOS";
        if (ua.contains("Windows")) return "Windows";
        if (ua.contains("CrOS")) return "ChromeOS";
        if (ua.contains("Mac OS X")) return "macOS";
        if (ua.contains("Linux")) return "Linux";
        return null;
    }

    private static String navegador(String ua) {
        if (ua == null) return null;
        // También por orden, y por el mismo motivo: Edge se anuncia como Chrome
        // y Chrome se anuncia como Safari. Mirar primero lo general daría la
        // respuesta equivocada en los tres casos.
        if (ua.contains("Edg/")) return "Edge";
        if (ua.contains("OPR/") || ua.contains("Opera")) return "Opera";
        if (ua.contains("Firefox/")) return "Firefox";
        if (ua.contains("Chrome/")) return "Chrome";
        if (ua.contains("Safari/")) return "Safari";
        return null;
    }

    /**
     * Quita lo que no debe llegar a la base desde una cabecera: caracteres de
     * control, que un atacante usaría para partir una línea del informe en dos
     * y hacer que diga otra cosa. Mismo criterio que el interceptor del agente.
     */
    private static String limpiar(String texto) {
        StringBuilder limpio = new StringBuilder(texto.length());
        for (char c : texto.trim().toCharArray()) {
            if (!Character.isISOControl(c)) {
                limpio.append(c);
            }
        }
        return limpio.toString();
    }

    private static String recortar(String texto) {
        if (texto == null || texto.isBlank()) return null;
        return texto.length() <= MAXIMO_ETIQUETA ? texto : texto.substring(0, MAXIMO_ETIQUETA);
    }

    private static boolean noEstaVacia(String texto) {
        return texto != null && !texto.isBlank();
    }
}
