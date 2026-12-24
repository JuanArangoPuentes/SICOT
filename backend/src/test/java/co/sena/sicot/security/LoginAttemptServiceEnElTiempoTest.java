package co.sena.sicot.security;

import co.sena.sicot.exception.DemasiadasSolicitudesException;
import co.sena.sicot.vigilancia.AvisoDeSeguridad;
import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Lo que {@link LoginAttemptService} hace con el paso del tiempo, que sin un
 * reloj que se pueda adelantar no comprobaba nada: que el bloqueo dura 15
 * minutos y se levanta solo, que los fallos viejos dejan de contar, que una
 * cuenta que llegó al tope no queda atrapada para siempre (un error real, ver
 * {@code reservar}) y que el tope de claves vigiladas purga las caducadas.
 */
class LoginAttemptServiceEnElTiempoTest {

    private static final String EMAIL = "usuario@soy.sena.edu.co";
    private static final String IP = "10.0.0.7";

    /** Un reloj que solo avanza cuando la prueba lo dice. */
    private static final class RelojDePrueba extends Clock {
        private Instant ahora = Instant.parse("2026-12-24T14:00:00Z");

        void adelantar(Duration cuanto) {
            ahora = ahora.plus(cuanto);
        }

        @Override
        public ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(ZoneId zone) {
            return this;
        }

        @Override
        public Instant instant() {
            return ahora;
        }
    }

    private final RelojDePrueba reloj = new RelojDePrueba();
    private final LoginAttemptService servicio = new LoginAttemptService(AvisoDeSeguridad.NINGUNO, reloj);

    private void fallar(String email, String origen, int veces) {
        for (int i = 0; i < veces; i++) {
            servicio.reservarIntento(email, origen);
        }
    }

    @Test
    void elBloqueoPorCorreoDuraQuinceMinutosYSeLevantaSolo() {
        fallar(EMAIL, null, 5);

        reloj.adelantar(Duration.ofMinutes(14));
        assertThatThrownBy(() -> servicio.reservarIntento(EMAIL, null))
                .isInstanceOf(DemasiadasSolicitudesException.class);

        reloj.adelantar(Duration.ofMinutes(1).plusSeconds(1));
        assertThatCode(() -> servicio.reservarIntento(EMAIL, null)).doesNotThrowAnyException();
    }

    @Test
    void unaCuentaQueLlegoAlTopeNoQuedaAtrapadaConCadaFalloSuelto() {
        fallar(EMAIL, null, 5);
        reloj.adelantar(Duration.ofMinutes(15).plusSeconds(1));

        // Pasado el bloqueo, cada error de tecleo vuelve a contar desde uno: antes
        // cualquier fallo posterior la bloqueaba otros 15 minutos, sin fin.
        fallar(EMAIL, null, 4);
        assertThatCode(() -> servicio.reservarIntento(EMAIL, null))
                .as("el quinto fallo de la nueva tanda es el que bloquea, no el primero")
                .doesNotThrowAnyException();
        assertThatThrownBy(() -> servicio.reservarIntento(EMAIL, null))
                .isInstanceOf(DemasiadasSolicitudesException.class);
    }

    @Test
    void losFallosDentroDeLaVentanaSeAcumulan() {
        fallar(EMAIL, null, 4);
        reloj.adelantar(Duration.ofMinutes(10));
        fallar(EMAIL, null, 1);

        assertThatThrownBy(() -> servicio.reservarIntento(EMAIL, null))
                .isInstanceOf(DemasiadasSolicitudesException.class);
    }

    @Test
    void losFallosFueraDeLaVentanaDejanDeContar() {
        fallar(EMAIL, null, 4);
        reloj.adelantar(Duration.ofMinutes(15).plusSeconds(1));

        // Cuatro de antes y cuatro de ahora son ocho, pero no un ataque.
        fallar(EMAIL, null, 4);
        assertThatCode(() -> servicio.reservarIntento(EMAIL, null)).doesNotThrowAnyException();
    }

    @Test
    void elBloqueoPorRedTambienSeLevantaALosQuinceMinutos() {
        for (int i = 0; i < 20; i++) {
            servicio.reservarIntento("cuenta" + i + "@soy.sena.edu.co", IP);
        }
        assertThatThrownBy(() -> servicio.reservarIntento("otra@soy.sena.edu.co", IP))
                .isInstanceOf(DemasiadasSolicitudesException.class)
                .hasMessageContaining("esta red");

        reloj.adelantar(Duration.ofMinutes(15).plusSeconds(1));
        assertThatCode(() -> servicio.reservarIntento("otra@soy.sena.edu.co", IP)).doesNotThrowAnyException();
    }

    @Test
    void elBloqueoDiceCuantoFaltaSegunElReloj() {
        fallar(EMAIL, null, 5);
        reloj.adelantar(Duration.ofMinutes(10));

        assertThatThrownBy(() -> servicio.reservarIntento(EMAIL, null))
                .isInstanceOfSatisfying(DemasiadasSolicitudesException.class,
                        e -> assertThat(e.getSegundosDeEspera()).isEqualTo(5 * 60));
    }

    @Test
    void alLlegarAlTopeDeClavesSeOlvidanLasCaducadasYNoLasVigentes() {
        // Diez mil correos distintos, que es lo que haría quien intenta llenar
        // la memoria. Ninguno llega a bloquearse.
        for (int i = 0; i < 10_000; i++) {
            servicio.reservarIntento("relleno" + i + "@x.test", null);
        }
        reloj.adelantar(Duration.ofMinutes(15).plusSeconds(1));
        fallar(EMAIL, null, 5);
        assertThat(servicio.clavesVigiladas())
                .as("los diez mil caducados se purgaron; queda el correo que sigue bloqueado")
                .isEqualTo(1);
        assertThatThrownBy(() -> servicio.reservarIntento(EMAIL, null))
                .isInstanceOf(DemasiadasSolicitudesException.class);
    }
}
