package co.sena.sicot.entity.enums;

/**
 * Con qué se entró a SICOT, en grueso.
 *
 * <p>Grueso a propósito. Lo que el informe semanal tiene que poder responder es
 * «¿alguien entró desde algo que no esperamos?», y para eso basta distinguir el
 * navegador de la aplicación de escritorio, del teléfono y del servidor MCP.
 * Guardar la versión exacta del navegador y del sistema convertiría esta columna
 * en una huella que identifica un equipo concreto entre varios iguales, lo que
 * no hace falta para informar y sí es un dato personal más que custodiar.
 */
public enum ClienteDeAcceso {

    /** Un navegador, por la web. Es el caso normal en el Centro. */
    NAVEGADOR("navegador"),

    /** La instalación de escritorio (Tauri, ADR-001 y ADR-015). */
    ESCRITORIO("aplicación de escritorio"),

    /** El APK (ADR-012). Es con lo que el supervisor va a bodega. */
    ANDROID("aplicación de Android"),

    /**
     * El servidor MCP, que entra con credenciales de una persona y actúa por
     * ella. Se distingue porque una acción suya no es una acción de alguien
     * sentado frente a una pantalla, y la bitácora ya lo separa (V26).
     */
    AGENTE("agente automático"),

    /**
     * No se pudo determinar. No es un error: una petición puede llegar sin
     * `User-Agent`, y eso por sí solo no la hace sospechosa. Se guarda como lo
     * que es —desconocido— en vez de adivinar.
     */
    DESCONOCIDO("origen no identificado");

    private final String etiqueta;

    ClienteDeAcceso(String etiqueta) {
        this.etiqueta = etiqueta;
    }

    /** Para el informe, que lo lee una persona. */
    public String etiqueta() {
        return etiqueta;
    }
}
