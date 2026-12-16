package co.sena.sicot.config;

import co.sena.sicot.salud.AvisoDeSalud;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.jdbc.core.JdbcTemplate;

import java.lang.ref.WeakReference;
import java.nio.file.Path;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

/**
 * Las dos métricas de vigilancia siguen dando un número cuando el recolector de
 * basura pasa por encima.
 *
 * <h2>Por qué esta prueba existe</h2>
 * Porque el arreglo que lo impide es una sola llamada —{@code strongReference(true)}
 * al registrar el gauge— y no había nada que la sostuviera. Micrometer guarda una
 * referencia <b>débil</b> al objeto que alimenta la métrica: si nadie más lo
 * sostiene, una recolección de basura deja el gauge en {@code NaN}. Y un gauge en
 * {@code NaN} no se parece a una avería: se parece a una métrica que todavía no
 * tiene dato. La vigilancia sigue publicándose, el tablero sigue dibujando la
 * serie, y nadie se entera de que dejó de vigilar.
 *
 * <p>Eso es justo lo que el sistema no debe poder hacer en silencio, y es lo que
 * pasaba antes del arreglo. Sin esta prueba, basta que alguien reorganice el
 * registro de los gauges —reemplazar el constructor por {@code registry.gauge(...)},
 * por ejemplo, que es la forma corta y la que aparece primero en la documentación—
 * para volver al punto de partida sin que ninguna compuerta se entere.
 *
 * <h2>Qué se prueba y qué no</h2>
 * Se prueba que la métrica sobrevive a la desaparición de quien la alimenta. No se
 * prueba el valor que publica: de eso se encargan {@link VigilanciaDelRespaldoTest}
 * y las pruebas de la vigilancia del almacenamiento.
 *
 * <p>La vigilancia se construye dentro de un método aparte <b>a propósito</b>: así
 * la única referencia fuerte a la instancia —y, con ella, al {@code AtomicLong} que
 * el gauge lee— muere al salir de ese método, y el recolector puede llevárselo. Si
 * se construyera aquí mismo, el marco de pila la sostendría y la prueba pasaría
 * aunque el arreglo no estuviera, que es la peor clase de prueba: la que tranquiliza
 * sin comprobar nada.
 */
class LasMetricasDeVigilanciaNoSeQuedanSinNumeroTest {

    /**
     * Cuántas vueltas se le piden al recolector antes de darlo por imposible.
     *
     * <p>{@code System.gc()} es una sugerencia, no una orden, así que no se puede
     * dar por hecho que una sola llamada recoja nada. Se insiste mientras el
     * testigo siga vivo y se para en seco si no llega a morir: una prueba que no
     * logró provocar la recolección no ha comprobado nada, y conviene que lo diga
     * en vez de pasar por buena.
     */
    private static final int VUELTAS_DE_RECOLECCION = 50;

    @Test
    void laAntiguedadDelRespaldoSigueDandoUnNumeroTrasUnaRecoleccion(@TempDir Path directorio) {
        MeterRegistry registro = new SimpleMeterRegistry();

        WeakReference<?> testigo = new WeakReference<>(
                crearVigilanciaDelRespaldo(registro, directorio));

        provocarLaRecoleccion(testigo);

        assertThat(registro.get("sicot.respaldo.antiguedad.horas").gauge().value())
                .as("la antigüedad del respaldo dejó de publicar un número tras la recolección")
                .isNotNaN();
    }

    @Test
    void elTamanoDeLosDocumentosSigueDandoUnNumeroTrasUnaRecoleccion() {
        MeterRegistry registro = new SimpleMeterRegistry();

        WeakReference<?> testigo = new WeakReference<>(
                crearVigilanciaDeAlmacenamiento(registro));

        provocarLaRecoleccion(testigo);

        assertThat(registro.get("sicot.almacenamiento.documentos.bytes").gauge().value())
                .as("el tamaño de los documentos dejó de publicar un número tras la recolección")
                .isNotNaN();
    }

    /**
     * Construye la vigilancia y no devuelve la instancia: devuelve solo algo con lo
     * que vigilarla. Al volver de aquí, nadie del lado de la prueba la sostiene.
     */
    private Object crearVigilanciaDelRespaldo(MeterRegistry registro, Path directorio) {
        return new VigilanciaDelRespaldo(registro, directorio.toString(), 24, AvisoDeSalud.NINGUNO);
    }

    private Object crearVigilanciaDeAlmacenamiento(MeterRegistry registro) {
        return new VigilanciaDeAlmacenamiento(
                mock(JdbcTemplate.class), registro, 5, AvisoDeSalud.NINGUNO);
    }

    /**
     * Insiste con el recolector hasta que el testigo muera, y falla si no muere:
     * sin recolección no hay nada comprobado.
     */
    private void provocarLaRecoleccion(WeakReference<?> testigo) {
        for (int vuelta = 0; vuelta < VUELTAS_DE_RECOLECCION && testigo.get() != null; vuelta++) {
            System.gc();
            try {
                Thread.sleep(10);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new IllegalStateException("interrumpida mientras se provocaba la recolección", e);
            }
        }

        assertThat(testigo.get())
                .as("no se logró que el recolector se llevara la vigilancia, así que la prueba "
                        + "no llegó a comprobar nada: no se puede dar por buena")
                .isNull();
    }
}
