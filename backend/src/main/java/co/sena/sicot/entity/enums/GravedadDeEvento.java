package co.sena.sicot.entity.enums;

/**
 * Cuánto importa un hecho de seguridad. Es lo único cerrado de
 * {@code eventos_de_seguridad} —el tipo puede crecer sin migración, esto no—
 * porque decide cómo sale en el informe, y ahí una errata se convierte en una
 * alarma que nadie atiende o en un aviso que nadie ve.
 */
public enum GravedadDeEvento {

    /**
     * Pasa y se cuenta, pero no significa que alguien esté atacando. Una
     * petición mal formada, un token caducado: ruido normal de internet. Sale
     * en el informe como número, no como aviso.
     */
    INFORMATIVA,

    /**
     * Compatible con un error honesto Y con un ataque. Un intento fallido de
     * acceso es exactamente esto: una vez es alguien que se equivocó de tecla;
     * cuarenta desde la misma dirección, otra cosa. El informe los agrupa para
     * que el patrón se vea, que es la única forma de distinguirlos.
     */
    SOSPECHA,

    /**
     * No tiene lectura inocente. Un bloqueo por acumulación de intentos, una
     * firma cuyo documento ya no coincide con su huella. Sale destacado y, si
     * ocurre, el informe lo pone primero.
     */
    GRAVE
}
