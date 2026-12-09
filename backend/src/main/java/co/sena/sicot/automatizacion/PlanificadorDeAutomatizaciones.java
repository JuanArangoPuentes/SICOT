package co.sena.sicot.automatizacion;

import co.sena.sicot.config.ZonaHoraria;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalTime;

/**
 * El reloj del motor: lo único de este módulo que decide <b>cuándo</b>.
 *
 * <h2>Por qué está separado del ejecutor y del motor</h2>
 * Para que la suite de pruebas no dependa del reloj. Todo lo que hace esta clase
 * es llamar a métodos públicos de otros dos beans; apagándola por configuración,
 * una prueba puede encolar, ejecutar y comprobar el resultado en el orden que
 * quiera, de forma determinista.
 *
 * <p>Con el {@code @Scheduled} dentro del ejecutor eso no sería posible: los
 * temporizadores dispararían en mitad de las comprobaciones y la suite pasaría o
 * fallaría según lo cargada que estuviera la máquina. Ese tipo de prueba
 * intermitente termina desactivada, y con ella la cobertura real del módulo.
 *
 * <h2>Por qué {@code fixedDelay} y no {@code fixedRate}</h2>
 * {@code fixedDelay} cuenta desde que termina la ronda anterior, así que dos
 * rondas nunca se solapan. Con {@code fixedRate}, una ronda lenta se pisaría con
 * la siguiente y ambas competirían por las mismas tareas; funcionaría igual
 * gracias a la reserva atómica, pero se estaría gastando esa garantía en tapar
 * un solapamiento que no hace falta tener.
 */
@Component
@ConditionalOnProperty(name = "sicot.automatizacion.habilitado", havingValue = "true", matchIfMissing = true)
public class PlanificadorDeAutomatizaciones {

    private static final Logger log = LoggerFactory.getLogger(PlanificadorDeAutomatizaciones.class);

    private final MotorDeAutomatizacion motor;
    private final EjecutorDeTareas ejecutor;
    private final AlmacenDeTareas almacen;
    private final AutomatizacionProperties propiedades;
    private final Clock reloj;

    public PlanificadorDeAutomatizaciones(MotorDeAutomatizacion motor,
                                          EjecutorDeTareas ejecutor,
                                          AlmacenDeTareas almacen,
                                          AutomatizacionProperties propiedades,
                                          Clock reloj) {
        this.motor = motor;
        this.ejecutor = ejecutor;
        this.almacen = almacen;
        this.propiedades = propiedades;
        this.reloj = reloj;
        log.info("Automatizaciones activas: sondeo cada {}, {} trabajador(es), hasta {} intento(s) por tarea.",
                propiedades.sondeo(), propiedades.trabajadores(), propiedades.maximoDeIntentos());
    }

    /** Consume la cola. Ver {@link EjecutorDeTareas#procesarPendientes()}. */
    @Scheduled(fixedDelayString = "${sicot.automatizacion.sondeo:PT1M}")
    public void consumirLaCola() {
        try {
            ejecutor.procesarPendientes();
        } catch (Exception e) {
            // Una excepción que escape de un método @Scheduled cancela las
            // ejecuciones futuras de ESA tarea en silencio. El síntoma sería
            // «las automatizaciones dejaron de correr» sin nada más en el log
            // que una traza de hace días.
            log.error("Fallo inesperado consumiendo la cola de automatizaciones. "
                    + "El sondeo continúa en la siguiente ronda.", e);
        }
    }

    /**
     * Evalúa las reglas de calendario, todos los días a las 06:00.
     *
     * <p>Antes de la jornada, para que los avisos del día estén puestos cuando
     * el supervisor entra, y no a mediodía. ({@code VigilanciaDeAlmacenamiento}
     * ya no corre a una hora fija de la noche: corre cada seis horas contadas
     * desde el arranque, y es una lectura liviana que no estorba a esta.)
     *
     * <p>Un cron no se recupera solo: si el backend estaba apagado o
     * reiniciándose a las 06:00, ese día no había avisos. Por eso
     * {@link #recuperarAlArrancar()} también lo evalúa (ver {@link #HORA_DEL_CALENDARIO}).
     */
    @Scheduled(cron = "0 0 6 * * *", zone = ZonaHoraria.PROPIEDAD)
    public void evaluarCalendario() {
        try {
            motor.evaluarCalendario(LocalDate.now(reloj));
        } catch (Exception e) {
            log.error("Fallo inesperado evaluando las reglas de calendario. "
                    + "Se reintentará mañana; la cola no se ve afectada.", e);
        }
    }

    /**
     * Purga diaria de la cola, a las 05:00.
     *
     * <p>Antes de la evaluación del calendario (06:00): así la tabla llega
     * encogida a la pasada que va a escribir en ella, y el respaldo de las
     * 02:00 todavía conserva lo que se borra aquí durante los días de
     * retención que fija ADR-002.
     */
    @Scheduled(cron = "0 0 5 * * *", zone = ZonaHoraria.PROPIEDAD)
    public void purgarLaCola() {
        try {
            almacen.purgarResueltas();
        } catch (Exception e) {
            log.error("Fallo purgando la cola de automatizaciones. Se reintentará mañana.", e);
        }
    }

    /**
     * Rescate al arrancar: nada más levantar, se consume lo que quedara
     * pendiente del despliegue anterior.
     *
     * <p>El primer sondeo tardaría lo que diga {@code sicot.automatizacion.sondeo}
     * en llegar. No es mucho, pero un despliegue que interrumpió el envío de un
     * aviso debería retomarlo en cuanto pueda, no en cuanto toque.
     *
     * <p>Y si ya pasaron las 06:00 de hoy en la zona del Centro, se evalúa el
     * calendario: el cron de las 06:00 no se recupera solo, y un backend que
     * se reinició a esa hora (una actualización, un corte de luz) dejaba el
     * día sin avisos. Evaluarlo otra vez el mismo día no duplica nada: la
     * clave de idempotencia de cada regla de calendario no depende de la hora
     * (contrato y umbral, tramo o semana) y la base rechaza la repetida.
     */
    @Scheduled(initialDelay = 15_000, fixedDelay = Long.MAX_VALUE)
    public void recuperarAlArrancar() {
        try {
            int procesadas = ejecutor.procesarPendientes();
            if (procesadas > 0) {
                log.info("Al arrancar se recuperaron {} tarea(s) que quedaron pendientes.", procesadas);
            }
        } catch (Exception e) {
            log.error("Fallo recuperando tareas pendientes al arrancar.", e);
        }
        // Aparte del try de arriba: que la cola falle no es motivo para dejar
        // el día sin avisos, ni al revés.
        if (!LocalTime.now(reloj).isBefore(HORA_DEL_CALENDARIO)) {
            evaluarCalendario();
        }
    }

    /** La hora del cron de {@link #evaluarCalendario()}, para saber al arrancar si ya pasó. */
    static final LocalTime HORA_DEL_CALENDARIO = LocalTime.of(6, 0);
}
