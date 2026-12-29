package co.sena.sicot.security;

import co.sena.sicot.entity.enums.TipoEventoDeSeguridad;
import co.sena.sicot.exception.DemasiadasSolicitudesException;
import co.sena.sicot.vigilancia.AvisoDeSeguridad;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Lo que las pruebas de mutación del 29-12-2026 (perfil {@code mutacion} del
 * pom) mostraron que ninguna prueba de {@link LoginAttemptService} notaba: que
 * se anote el bloqueo, que liberar un intento devuelva también el de la red,
 * que una reserva devuelta no deje la clave vigilada, que {@code reiniciar}
 * olvide de verdad y que sin avisador no falle.
 */
class LoginAttemptServiceMutacionTest {

    private static final String EMAIL = "usuario@soy.sena.edu.co";
    private static final String IP = "10.0.0.7";

    private record Anotado(TipoEventoDeSeguridad tipo, String origen, String correo, String detalle) {
    }

    private final List<Anotado> anotados = new ArrayList<>();
    private final AvisoDeSeguridad avisador = (tipo, origen, correo, detalle) ->
            anotados.add(new Anotado(tipo, origen, correo, detalle));

    @Test
    void elBloqueoPorCorreoQuedaAnotado() {
        LoginAttemptService servicio = new LoginAttemptService(avisador);
        for (int i = 0; i < 5; i++) {
            servicio.reservarIntento(EMAIL, IP);
        }
        assertThat(anotados).isEmpty();

        assertThatThrownBy(() -> servicio.reservarIntento(EMAIL, IP))
                .isInstanceOf(DemasiadasSolicitudesException.class);

        assertThat(anotados).singleElement().satisfies(a -> {
            assertThat(a.tipo()).isEqualTo(TipoEventoDeSeguridad.BLOQUEO_POR_INTENTOS);
            assertThat(a.origen()).isEqualTo(IP);
            assertThat(a.correo()).isEqualTo(EMAIL);
            assertThat(a.detalle()).contains("5 intentos fallidos sobre esta cuenta");
        });
    }

    @Test
    void elBloqueoPorRedQuedaAnotado() {
        LoginAttemptService servicio = new LoginAttemptService(avisador);
        for (int i = 0; i < 20; i++) {
            servicio.reservarIntento("cuenta" + i + "@soy.sena.edu.co", IP);
        }

        assertThatThrownBy(() -> servicio.reservarIntento("otra@soy.sena.edu.co", IP))
                .isInstanceOf(DemasiadasSolicitudesException.class);

        assertThat(anotados).singleElement().satisfies(a -> {
            assertThat(a.tipo()).isEqualTo(TipoEventoDeSeguridad.BLOQUEO_POR_INTENTOS);
            assertThat(a.detalle()).contains("rociado de contraseñas");
        });
    }

    /** Una caída de la base en el intento que bloqueó la red no puede dejar la red bloqueada. */
    @Test
    void liberarDevuelveTambienElIntentoDeLaRed() {
        LoginAttemptService servicio = new LoginAttemptService(avisador);
        for (int i = 0; i < 19; i++) {
            servicio.reservarIntento("cuenta" + i + "@soy.sena.edu.co", IP);
        }
        servicio.reservarIntento("vigesima@soy.sena.edu.co", IP);
        servicio.liberarIntento("vigesima@soy.sena.edu.co", IP);

        assertThatCode(() -> servicio.reservarIntento("otra@soy.sena.edu.co", IP)).doesNotThrowAnyException();
    }

    @Test
    void unaReservaDevueltaNoDejaLaClaveVigilada() {
        LoginAttemptService servicio = new LoginAttemptService(avisador);

        servicio.reservarIntento(EMAIL, IP);
        servicio.liberarIntento(EMAIL, IP);

        assertThat(servicio.clavesVigiladas()).isZero();
    }

    @Test
    void liberarSinDireccionDeOrigenNoFalla() {
        LoginAttemptService servicio = new LoginAttemptService(avisador);
        servicio.reservarIntento(EMAIL, null);

        assertThatCode(() -> servicio.liberarIntento(EMAIL, null)).doesNotThrowAnyException();
        assertThatCode(() -> servicio.liberarIntento(EMAIL, "  ")).doesNotThrowAnyException();
        assertThat(servicio.clavesVigiladas()).isZero();
    }

    @Test
    void reiniciarOlvidaLosBloqueos() {
        LoginAttemptService servicio = new LoginAttemptService(avisador);
        for (int i = 0; i < 5; i++) {
            servicio.reservarIntento(EMAIL, IP);
        }

        servicio.reiniciar();

        assertThat(servicio.clavesVigiladas()).isZero();
        assertThatCode(() -> servicio.reservarIntento(EMAIL, IP)).doesNotThrowAnyException();
    }

    @Test
    void sinAvisadorBloqueaIgualYNoFalla() {
        LoginAttemptService servicio = new LoginAttemptService(null);
        for (int i = 0; i < 5; i++) {
            servicio.reservarIntento(EMAIL, IP);
        }

        assertThatThrownBy(() -> servicio.reservarIntento(EMAIL, IP))
                .isInstanceOf(DemasiadasSolicitudesException.class);
    }
}
