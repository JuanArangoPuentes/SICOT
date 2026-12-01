package co.sena.sicot.vigilancia;

import co.sena.sicot.entity.MuestraDeRendimiento;
import co.sena.sicot.repository.MuestraDeRendimientoRepository;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Timer;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

import java.lang.management.ManagementFactory;
import java.lang.management.MemoryUsage;
import java.time.Duration;
import java.time.Instant;
import java.util.Collection;
import java.util.concurrent.TimeUnit;

/**
 * Guarda cada pocos minutos una foto del rendimiento, para que después se pueda
 * responder «¿estuvo lento el martes?».
 *
 * <h2>Por qué hace falta guardar algo</h2>
 * Micrometer ya mide todo esto y Prometheus lo publica, pero para que alguien lo
 * mire EN ESE INSTANTE: nadie lo guardaba. Un informe semanal sobre datos que
 * solo existen en el presente tendría que inventárselos, y en el servidor del
 * Centro no hay un Prometheus recogiéndolos: hay un contenedor que expone un
 * endpoint que nadie consulta.
 *
 * <h2>Lo del intervalo y lo instantáneo</h2>
 * Las peticiones y su duración son <b>del intervalo</b>: se calculan restando la
 * muestra anterior. La memoria y los hilos son del momento, porque restarlos no
 * significaría nada.
 *
 * <p>Cuando la resta no se puede hacer —la primera muestra, o la primera después
 * de un reinicio, cuando los contadores de Micrometer vuelven a cero— la fila se
 * marca como no comparable y sus contadores quedan nulos. Dos razones: un hueco
 * honesto es mejor que un número inventado, y contar esas filas da gratis el
 * número de reinicios de la semana, que es un dato que el técnico quiere.
 */
@Component
public class MuestreadorDeRendimiento {

    private static final Logger log = LoggerFactory.getLogger(MuestreadorDeRendimiento.class);

    /** La métrica que Spring Boot publica por cada petición HTTP atendida. */
    private static final String PETICIONES = "http.server.requests";

    private static final long MB = 1024L * 1024L;

    private final MuestraDeRendimientoRepository repositorio;
    private final MeterRegistry registro;
    private final TransactionTemplate enSuPropiaTransaccion;
    private final Duration retencion;

    /**
     * Si el muestreo automático corre. Falso en las pruebas, por el mismo
     * motivo que {@code sicot.automatizacion.habilitado}: esta tarea ESCRIBE EN
     * LA BASE cada pocos minutos, y la clase base de las pruebas vacía todas las
     * tablas antes de cada una. Un proceso de fondo insertando filas mientras el
     * arnés trunca tablas es contención de bloqueos y fallos intermitentes que
     * no se parecen a su causa.
     *
     * <p>El interruptor está en el DISPARO, no dentro del método: las pruebas
     * llaman a {@link #muestrear()} directamente, y si el método se guardara a sí
     * mismo se volverían no-ops que pasan sin comprobar nada.
     */
    private final boolean habilitada;

    /** Lo de la muestra anterior, para poder restar. */
    private long peticionesAntes = -1;
    private double milisegundosAntes = -1;

    public MuestreadorDeRendimiento(MuestraDeRendimientoRepository repositorio,
                                    MeterRegistry registro,
                                    PlatformTransactionManager transacciones,
                                    @Value("${sicot.vigilancia.retencion-dias:90}") int retencionDias,
                                    @Value("${sicot.vigilancia.habilitada:true}") boolean habilitada) {
        this.habilitada = habilitada;
        this.repositorio = repositorio;
        this.registro = registro;
        this.enSuPropiaTransaccion = new TransactionTemplate(transacciones);
        this.enSuPropiaTransaccion.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        this.retencion = Duration.ofDays(Math.max(1, retencionDias));
    }

    @Scheduled(fixedDelay = 5, initialDelay = 1, timeUnit = TimeUnit.MINUTES)
    void muestrearPorHorario() {
        if (habilitada) {
            muestrear();
        }
    }

    public void muestrear() {
        try {
            Collection<Timer> medidores = registro.find(PETICIONES).timers();

            long peticionesAhora = 0;
            double milisegundosAhora = 0;
            double maximaMs = 0;
            long conError = 0;
            for (Timer medidor : medidores) {
                peticionesAhora += medidor.count();
                milisegundosAhora += medidor.totalTime(TimeUnit.MILLISECONDS);
                maximaMs = Math.max(maximaMs, medidor.max(TimeUnit.MILLISECONDS));
                // Solo 5xx. Un 401 o un 404 son respuestas correctas de SICOT a
                // peticiones incorrectas —el 404 es además deliberado, para no
                // confirmar que algo existe— y contarlos como errores del
                // servidor haría que el informe pareciera alarmante cada vez que
                // a alguien le caduca la sesión.
                if ("SERVER_ERROR".equals(medidor.getId().getTag("outcome"))) {
                    conError += medidor.count();
                }
            }

            boolean comparable = peticionesAntes >= 0
                    && peticionesAhora >= peticionesAntes
                    && milisegundosAhora >= milisegundosAntes;

            Long peticionesDelIntervalo = null;
            Long erroresDelIntervalo = null;
            Integer mediaMs = null;
            if (comparable) {
                long delta = peticionesAhora - peticionesAntes;
                peticionesDelIntervalo = delta;
                // Los errores también serían un delta, pero su acumulado
                // anterior no se guarda por tipo: se guarda el total. Con el
                // acumulado de 5xx basta para el informe —son raros y lo que
                // importa es si aparecieron— así que se anota el acumulado y se
                // dice así en el informe.
                erroresDelIntervalo = conError;
                double msDelIntervalo = milisegundosAhora - milisegundosAntes;
                mediaMs = delta > 0 ? (int) Math.round(msDelIntervalo / delta) : 0;
            }

            MemoryUsage heap = ManagementFactory.getMemoryMXBean().getHeapMemoryUsage();
            int hilos = ManagementFactory.getThreadMXBean().getThreadCount();

            MuestraDeRendimiento muestra = new MuestraDeRendimiento(
                    peticionesDelIntervalo,
                    erroresDelIntervalo,
                    mediaMs,
                    maximaMs > 0 ? (int) Math.round(maximaMs) : null,
                    (int) (heap.getUsed() / MB),
                    heap.getMax() > 0 ? (int) (heap.getMax() / MB) : null,
                    hilos,
                    comparable);

            enSuPropiaTransaccion.executeWithoutResult(estado -> repositorio.save(muestra));

            peticionesAntes = peticionesAhora;
            milisegundosAntes = milisegundosAhora;
        } catch (RuntimeException e) {
            // Medir no puede tumbar nada.
            log.warn("No se pudo guardar la muestra de rendimiento: {}", e.getMessage());
        }
    }

    @Scheduled(fixedDelay = 1, initialDelay = 1, timeUnit = TimeUnit.DAYS)
    public void purgar() {
        try {
            Instant limite = Instant.now().minus(retencion);
            int borrados = enSuPropiaTransaccion.execute(estado -> repositorio.borrarAnterioresA(limite));
            if (borrados > 0) {
                log.info("Purga de muestras de rendimiento: {} filas anteriores a {}.", borrados, limite);
            }
        } catch (RuntimeException e) {
            log.warn("No se pudo purgar la tabla de muestras de rendimiento: {}", e.getMessage());
        }
    }
}
