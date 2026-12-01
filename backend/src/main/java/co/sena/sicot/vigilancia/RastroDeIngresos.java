package co.sena.sicot.vigilancia;

import co.sena.sicot.entity.Ingreso;
import co.sena.sicot.entity.Usuario;
import co.sena.sicot.entity.enums.MotivoDeCierreDeIngreso;
import co.sena.sicot.repository.IngresoRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.Limit;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;

/**
 * Quién entró, desde dónde, con qué y hasta cuándo hubo actividad.
 *
 * <p>Es la mitad del informe semanal que antes no se podía escribir sin
 * inventarla (ver la cabecera de V27). No sustituye a la bitácora: {@code
 * Registro} guarda lo que se HIZO con los contratos; esto, los accesos.
 *
 * <h2>La duración honesta</h2>
 * El dato que se pidió es «cuánto tiempo». Lo fácil habría sido restar la
 * caducidad del token menos la hora de entrada, y es FALSO: cerrar el portátil
 * no cierra la sesión, así que una visita de diez minutos saldría como ocho
 * horas. Lo que se mide es el tiempo con actividad, refrescando una marca con
 * las peticiones que de verdad llegan.
 *
 * <h2>Y por qué no se refresca en cada petición</h2>
 * Porque sería una escritura en la base por cada clic de cada persona, para
 * mover una fecha. Se refresca como mucho una vez cada {@link #GRANULARIDAD}.
 * El precio es que la duración tiene esa precisión, y el informe lo dice en vez
 * de presentar un número exacto que no lo es.
 *
 * <h2>Prohibido hacer fallar una petición</h2>
 * Entrar a SICOT no puede depender de que su rastro se guarde. Todo va envuelto
 * y en transacción propia, por el mismo motivo que {@link VigilanciaDeSeguridad}:
 * se llama desde sitios donde la transacción de alrededor puede estar condenada.
 */
@Component
public class RastroDeIngresos {

    private static final Logger log = LoggerFactory.getLogger(RastroDeIngresos.class);

    /**
     * Cada cuánto, como máximo, se mueve la marca de actividad de una sesión.
     * Cinco minutos: una sesión de ocho horas cuesta unas 96 escrituras en vez
     * de una por clic, y la duración del informe queda con precisión de cinco
     * minutos, que es de sobra para «¿cuánto se usó SICOT esta semana?».
     */
    public static final Duration GRANULARIDAD = Duration.ofMinutes(5);

    /**
     * Tope de sesiones cuya última escritura se recuerda en memoria. Solo entran
     * sesiones con token válido —el filtro ya lo validó— así que está acotado
     * por el uso real; el tope es por si algún día no lo está.
     */
    private static final int MAX_RECORDADAS = 10_000;

    /** Tope de filas que una pasada de cierre o de lectura toca de golpe. */
    private static final int MAX_POR_PASADA = 5_000;

    private final ConcurrentHashMap<String, Instant> ultimaEscritura = new ConcurrentHashMap<>();

    /** Ver la nota de {@code MuestreadorDeRendimiento.habilitada}. */
    private final boolean habilitada;

    private final IngresoRepository repositorio;
    private final TransactionTemplate enSuPropiaTransaccion;
    private final Duration vidaDelToken;
    private final Duration retencion;

    public RastroDeIngresos(IngresoRepository repositorio,
                            PlatformTransactionManager transacciones,
                            @Value("${sicot.security.jwt-expiration-ms}") long vidaDelTokenMs,
                            @Value("${sicot.vigilancia.retencion-dias:90}") int retencionDias,
                            @Value("${sicot.vigilancia.habilitada:true}") boolean habilitada) {
        this.habilitada = habilitada;
        this.repositorio = repositorio;
        this.enSuPropiaTransaccion = new TransactionTemplate(transacciones);
        this.enSuPropiaTransaccion.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        this.vidaDelToken = Duration.ofMillis(vidaDelTokenMs);
        this.retencion = Duration.ofDays(Math.max(1, retencionDias));
    }

    /** Alguien entró. Se llama tras un inicio de sesión correcto. */
    public void abrir(Usuario usuario, String jti, String origen, Dispositivo dispositivo) {
        if (usuario == null) return;
        try {
            Instant ahora = Instant.now();
            enSuPropiaTransaccion.executeWithoutResult(estado ->
                    repositorio.save(new Ingreso(usuario, jti, origen,
                            dispositivo == null ? null : dispositivo.cliente(),
                            dispositivo == null ? null : dispositivo.etiqueta(), ahora)));
            if (jti != null) {
                recordar(jti, ahora);
            }
        } catch (RuntimeException e) {
            log.warn("No se pudo anotar el ingreso de {}: {}", usuario.getEmail(), e.getMessage());
        }
    }

    /**
     * Hubo una petición en esta sesión. Barata y silenciosa: la mayoría de las
     * veces no toca la base, porque la marca ya se movió hace poco.
     */
    public void huboActividad(String jti) {
        if (jti == null || jti.isBlank()) return;
        Instant ahora = Instant.now();
        Instant anterior = ultimaEscritura.get(jti);
        if (anterior != null && anterior.plus(GRANULARIDAD).isAfter(ahora)) {
            return;
        }
        try {
            // Se recuerda ANTES de escribir. Si la escritura falla, se habrá
            // perdido un refresco en lugar de intentarlo en cada petición
            // siguiente contra una base que ya dijo que no.
            recordar(jti, ahora);
            enSuPropiaTransaccion.executeWithoutResult(estado -> repositorio.anotarActividad(jti, ahora));
        } catch (RuntimeException e) {
            log.debug("No se pudo mover la marca de actividad de una sesión: {}", e.getMessage());
        }
    }

    /** La persona cerró sesión. */
    public void cerrar(String jti, MotivoDeCierreDeIngreso motivo) {
        if (jti == null || jti.isBlank()) return;
        try {
            Instant ahora = Instant.now();
            enSuPropiaTransaccion.executeWithoutResult(estado ->
                    repositorio.findByJti(jti).ifPresent(ingreso -> ingreso.cerrar(ahora, motivo)));
            ultimaEscritura.remove(jti);
        } catch (RuntimeException e) {
            log.warn("No se pudo cerrar el rastro de una sesión: {}", e.getMessage());
        }
    }

    /**
     * Se revocó la cuenta entera (cambio de contraseña, desactivación, o un
     * cierre de sesión con un token sin {@code jti}). Todas sus sesiones
     * abiertas terminan aquí, y el informe puede decir por qué.
     */
    public void cerrarTodasDe(Long usuarioId, MotivoDeCierreDeIngreso motivo) {
        if (usuarioId == null) return;
        try {
            Instant ahora = Instant.now();
            enSuPropiaTransaccion.executeWithoutResult(estado -> {
                List<Ingreso> abiertas = repositorio.abiertasDe(usuarioId);
                abiertas.forEach(ingreso -> ingreso.cerrar(ahora, motivo));
                abiertas.stream().map(Ingreso::getJti).filter(j -> j != null).forEach(ultimaEscritura::remove);
            });
        } catch (RuntimeException e) {
            log.warn("No se pudieron cerrar los rastros de la cuenta {}: {}", usuarioId, e.getMessage());
        }
    }

    /**
     * Cierra las que quedaron abiertas y ya no pueden estarlo: sin actividad
     * desde hace más que la vida del token, así que ese token ya no vale.
     *
     * <p>Sin esto, la mayoría de las sesiones se quedarían abiertas para
     * siempre —nadie pulsa «cerrar sesión» al terminar el día— y el informe no
     * podría distinguir «hay alguien dentro ahora» de «aquí hubo alguien el mes
     * pasado». La duración NO cambia al cerrarlas: se calculó con la última
     * actividad, que es lo que ocurrió de verdad.
     */
    @Scheduled(fixedDelay = 30, initialDelay = 5, timeUnit = TimeUnit.MINUTES)
    void cerrarAbandonadasPorHorario() {
        if (habilitada) {
            cerrarAbandonadas();
        }
    }

    public void cerrarAbandonadas() {
        try {
            Instant limite = Instant.now().minus(vidaDelToken);
            enSuPropiaTransaccion.executeWithoutResult(estado -> {
                List<Ingreso> abandonadas =
                        repositorio.abiertasSinActividadDesde(limite, Limit.of(MAX_POR_PASADA));
                abandonadas.forEach(i -> i.cerrar(i.getUltimaActividad(), MotivoDeCierreDeIngreso.CADUCIDAD));
                if (!abandonadas.isEmpty()) {
                    log.debug("Cerradas {} sesiones por caducidad.", abandonadas.size());
                }
            });
        } catch (RuntimeException e) {
            log.warn("No se pudieron cerrar las sesiones caducadas: {}", e.getMessage());
        }
    }

    /**
     * Purga el rastro pasado el plazo de conservación. Son datos personales
     * (IP y dispositivo), y el plazo es la variable
     * {@code sicot.vigilancia.retencion-dias}.
     */
    @Scheduled(fixedDelay = 1, initialDelay = 1, timeUnit = TimeUnit.DAYS)
    public void purgar() {
        try {
            Instant limite = Instant.now().minus(retencion);
            int borrados = enSuPropiaTransaccion.execute(estado -> repositorio.borrarAnterioresA(limite));
            if (borrados > 0) {
                log.info("Purga del rastro de ingresos: {} filas anteriores a {}.", borrados, limite);
            }
        } catch (RuntimeException e) {
            log.warn("No se pudo purgar el rastro de ingresos: {}", e.getMessage());
        }
    }

    /**
     * Olvida lo que recuerda del refresco de actividad. Para las pruebas, por lo
     * mismo que {@code LoginAttemptService.reiniciar()}: este estado está en
     * memoria, así que vaciar las tablas entre pruebas no lo alcanza y una
     * prueba contagiaría a la siguiente.
     *
     * <p>Olvidarlo no pierde ningún dato: solo provoca, como mucho, una
     * escritura de más por sesión.
     */
    public void reiniciar() {
        ultimaEscritura.clear();
    }

    private void recordar(String jti, Instant momento) {
        if (ultimaEscritura.size() >= MAX_RECORDADAS) {
            // Lo más viejo que ya no puede estar vivo. Si aun así no baja, se
            // vacía: perder la memoria de los refrescos solo causa una escritura
            // de más por sesión, no un dato incorrecto.
            Instant caducado = Instant.now().minus(vidaDelToken);
            ultimaEscritura.entrySet().removeIf(e -> e.getValue().isBefore(caducado));
            if (ultimaEscritura.size() >= MAX_RECORDADAS) {
                ultimaEscritura.clear();
            }
        }
        ultimaEscritura.put(jti, momento);
    }
}
