package co.sena.sicot.entity.enums;

/**
 * Qué se detectó. Cada valor corresponde a un camino de código que YA existía y
 * que hasta ahora solo escribía en el log: lo que añade esta tabla es que el
 * hecho sobreviva al reinicio del contenedor y se pueda contar en una semana.
 *
 * <p>Ninguno se inventó para rellenar el informe. Si algún día se aprende a
 * detectar algo nuevo, se añade aquí sin migración —ver la nota de V27 sobre por
 * qué `tipo` no lleva restricción en la base—.
 */
public enum TipoEventoDeSeguridad {

    /** Contraseña incorrecta. Lo detecta {@code AuthService}. */
    INTENTO_FALLIDO(GravedadDeEvento.SOSPECHA, "intento de acceso con contraseña incorrecta"),

    /**
     * Se llegó al tope de intentos y se bloqueó quince minutos. Lo decide
     * {@code LoginAttemptService}, y es la señal más clara de fuerza bruta o
     * de rociado de contraseñas que produce el sistema.
     */
    BLOQUEO_POR_INTENTOS(GravedadDeEvento.GRAVE, "bloqueo temporal por acumular intentos fallidos"),

    /** Se intentó entrar a una cuenta desactivada. */
    CUENTA_INACTIVA(GravedadDeEvento.SOSPECHA, "intento de acceso a una cuenta desactivada"),

    /**
     * Una sesión válida pidió algo que no le corresponde: un contrato ajeno,
     * una ruta de otro rol. SICOT responde 404 para no confirmar que existe
     * (ver {@code AccesoDenegadoException}), y aquí sí se anota lo que pasó.
     */
    ACCESO_DENEGADO(GravedadDeEvento.SOSPECHA, "intento de acceder a algo ajeno"),

    /**
     * Un token que no se aceptó: mal firmado, caducado, revocado o de una
     * sesión ya cerrada. Uno es normal —una pestaña abierta desde ayer—; una
     * ráfaga de tokens mal firmados, no.
     */
    TOKEN_RECHAZADO(GravedadDeEvento.INFORMATIVA, "sesión rechazada por un token no válido"),

    /**
     * El cortafuegos de Spring Security rechazó la petición antes de que
     * llegara a ninguna parte: una cabecera con un salto de línea, una ruta con
     * caracteres codificados dos veces. Es sondeo automático, y por eso es
     * informativa: el valor está en el número, no en cada una.
     */
    PETICION_MALFORMADA(GravedadDeEvento.INFORMATIVA, "petición rechazada por mal formada"),

    /**
     * Un documento firmado ya no coincide con la huella SHA-256 que se calculó
     * al firmarlo. Es el hecho más grave que SICOT puede detectar: significa
     * que el expediente cambió después de firmarse.
     */
    INTEGRIDAD_COMPROMETIDA(GravedadDeEvento.GRAVE, "un documento firmado dejó de coincidir con su huella");

    private final GravedadDeEvento gravedad;
    private final String descripcion;

    TipoEventoDeSeguridad(GravedadDeEvento gravedad, String descripcion) {
        this.gravedad = gravedad;
        this.descripcion = descripcion;
    }

    public GravedadDeEvento gravedad() {
        return gravedad;
    }

    /** En español y en una línea, porque va tal cual al informe. */
    public String descripcion() {
        return descripcion;
    }
}
