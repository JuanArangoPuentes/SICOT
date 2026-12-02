package co.sena.sicot.salud;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.time.ZoneId;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Qué semana cubre el informe. Con un calendario en la mano.
 *
 * <h2>Por qué merece su propia clase</h2>
 * Porque {@code enviarElSemanal()} atrapa todas las excepciones para no tumbar
 * el planificador —que es lo correcto: ahí dentro también viven el cierre de
 * sesiones caducadas y las purgas—, y eso significa que un error de aritmética
 * de fechas <b>no se notaría</b>. Saldría un informe de la semana equivocada,
 * con buen aspecto, números reales y de otro periodo. Nadie revisa un informe
 * que llega puntual.
 *
 * <p>El calendario de referencia: el 7 de diciembre de 2026 es lunes.
 */
class SemanaDelInformeTest {

    private static final ZoneId BOGOTA = ZoneId.of("America/Bogota");

    @Test
    @DisplayName("un lunes cubre la semana que acaba de terminar, no la que empieza")
    void unLunesCubreLaSemanaQueTermino() {
        // Es el caso real: el cron dispara los lunes a las 7:20.
        var semana = InformeSemanalDelServidor.semanaAnterior(LocalDate.of(2026, 12, 7), BOGOTA);

        assertThat(semana.primerDia()).isEqualTo(LocalDate.of(2026, 11, 30));
        assertThat(semana.ultimoDia()).isEqualTo(LocalDate.of(2026, 12, 6));
    }

    @Test
    @DisplayName("un martes cubre la misma semana que el lunes anterior: no se adelanta")
    void unMartesCubreLaMismaSemana() {
        // Importa porque un reinicio del servidor el lunes a las 7:00 hace que
        // el cron se pierda y alguien lo dispare a mano al día siguiente. El
        // informe tiene que ser el mismo.
        var lunes = InformeSemanalDelServidor.semanaAnterior(LocalDate.of(2026, 12, 7), BOGOTA);
        var martes = InformeSemanalDelServidor.semanaAnterior(LocalDate.of(2026, 12, 8), BOGOTA);

        assertThat(martes).isEqualTo(lunes);
    }

    @Test
    @DisplayName("un domingo todavía cubre la semana anterior, no la que está en curso")
    void unDomingoNoCuentaLaSemanaEnCurso() {
        var semana = InformeSemanalDelServidor.semanaAnterior(LocalDate.of(2026, 12, 6), BOGOTA);

        assertThat(semana.primerDia())
                .as("contar la semana en curso daría un informe a medias y dos veces el mismo periodo")
                .isEqualTo(LocalDate.of(2026, 11, 23));
        assertThat(semana.ultimoDia()).isEqualTo(LocalDate.of(2026, 11, 29));
    }

    @Test
    @DisplayName("dos informes seguidos no se solapan ni dejan hueco")
    void dosInformesSeguidosEncajanExactamente() {
        var primera = InformeSemanalDelServidor.semanaAnterior(LocalDate.of(2026, 11, 30), BOGOTA);
        var segunda = InformeSemanalDelServidor.semanaAnterior(LocalDate.of(2026, 12, 7), BOGOTA);

        assertThat(primera.hasta())
                .as("el fin de una es el principio de la siguiente, al instante")
                .isEqualTo(segunda.desde());
    }

    @Test
    @DisplayName("el límite superior es ABIERTO: el lunes a las 00:00 no cae en dos informes")
    void elLimiteSuperiorEsElLunesSiguienteALasCero() {
        var semana = InformeSemanalDelServidor.semanaAnterior(LocalDate.of(2026, 12, 7), BOGOTA);

        // La consulta usa `< hasta`, así que esto es el primer instante que ya
        // NO pertenece a la semana informada.
        assertThat(semana.hasta())
                .isEqualTo(LocalDate.of(2026, 12, 7).atStartOfDay(BOGOTA).toInstant());
    }

    @Test
    @DisplayName("una semana que cruza de año se calcula igual")
    void unaSemanaQueCruzaDeAno() {
        // El lunes 4 de enero de 2027 informa del 28-12-2026 al 3-01-2027. Es
        // el caso que además ejercita la cabecera del informe, que repite el
        // año solo cuando la semana cruza.
        var semana = InformeSemanalDelServidor.semanaAnterior(LocalDate.of(2027, 1, 4), BOGOTA);

        assertThat(semana.primerDia()).isEqualTo(LocalDate.of(2026, 12, 28));
        assertThat(semana.ultimoDia()).isEqualTo(LocalDate.of(2027, 1, 3));
        assertThat(semana.primerDia().getYear()).isNotEqualTo(semana.ultimoDia().getYear());
    }

    @Test
    @DisplayName("la ventana se mide en la zona del Centro, no en UTC")
    void laVentanaUsaLaZonaDelCentro() {
        var bogota = InformeSemanalDelServidor.semanaAnterior(LocalDate.of(2026, 12, 7), BOGOTA);
        var utc = InformeSemanalDelServidor.semanaAnterior(LocalDate.of(2026, 12, 7), ZoneId.of("UTC"));

        // Colombia va cinco horas detrás: su lunes empieza cinco horas después.
        // Si el informe se calculara en UTC, las cinco primeras horas del lunes
        // del Centro caerían en el informe de la semana anterior.
        assertThat(bogota.desde()).isEqualTo(utc.desde().plusSeconds(5 * 3600));
        assertThat(bogota.primerDia()).isEqualTo(utc.primerDia());
    }
}
