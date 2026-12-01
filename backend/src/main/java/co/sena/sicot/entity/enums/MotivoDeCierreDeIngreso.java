package co.sena.sicot.entity.enums;

/**
 * Por qué terminó una sesión. Los tres casos se distinguen porque significan
 * cosas distintas en una revisión de seguridad.
 */
public enum MotivoDeCierreDeIngreso {

    /** La persona pulsó «cerrar sesión» y el servidor lo cumplió (V25). */
    CIERRE("cerró sesión"),

    /**
     * Nadie la cerró: dejó de haber actividad y el token terminó caducando.
     * Es el caso MÁS FRECUENTE —cerrar el portátil no es cerrar sesión— y por
     * eso la duración del informe no se calcula con esta fecha, sino con la
     * última actividad real. Ver la cabecera de V27.
     */
    CADUCIDAD("caducó sin cerrarse"),

    /**
     * Se revocó la cuenta entera: cambio de contraseña, desactivación, o un
     * cierre de sesión con un token sin `jti` (V19 y V25). En una revisión esto
     * es una señal: alguien tomó una medida sobre esa cuenta.
     */
    REVOCACION("revocada");

    private final String etiqueta;

    MotivoDeCierreDeIngreso(String etiqueta) {
        this.etiqueta = etiqueta;
    }

    public String etiqueta() {
        return etiqueta;
    }
}
