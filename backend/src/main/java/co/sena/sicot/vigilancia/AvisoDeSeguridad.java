package co.sena.sicot.vigilancia;

import co.sena.sicot.entity.enums.TipoEventoDeSeguridad;

/**
 * Por dónde avisa un componente de que detectó algo, sin tener que conocer la
 * base de datos.
 *
 * <p>Mismo patrón y mismo motivo que {@code AvisoDeSalud}: {@code
 * LoginAttemptService} es una clase en memoria, sin repositorios, probada con
 * pruebas unitarias que no levantan Spring. Inyectarle un repositorio para que
 * pudiera anotar un bloqueo convertiría esas pruebas en pruebas de integración
 * y le daría a una clase de seguridad una dependencia que no necesita para su
 * trabajo.
 *
 * <p>{@link #NINGUNO} es lo que usan esas pruebas: detectar sigue funcionando
 * aunque nadie esté anotando.
 */
public interface AvisoDeSeguridad {

    /**
     * @param tipo    qué se detectó
     * @param origen  IP de donde vino, o {@code null} si no se pudo determinar
     * @param correo  correo implicado, o {@code null}. Puede no existir como
     *                cuenta: en un rociado de contraseñas eso es el dato
     * @param detalle una línea en español para quien lea el informe, o
     *                {@code null}. Nunca una traza ni un token
     */
    void anotar(TipoEventoDeSeguridad tipo, String origen, String correo, String detalle);

    /** No anota nada. Para las pruebas unitarias y para arrancar sin la base. */
    AvisoDeSeguridad NINGUNO = (tipo, origen, correo, detalle) -> {
        // Nada a propósito.
    };
}
