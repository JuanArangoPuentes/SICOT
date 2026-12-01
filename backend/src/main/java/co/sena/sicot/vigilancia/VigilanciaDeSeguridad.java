package co.sena.sicot.vigilancia;

import co.sena.sicot.entity.EventoDeSeguridad;
import co.sena.sicot.entity.Usuario;
import co.sena.sicot.entity.enums.GravedadDeEvento;
import co.sena.sicot.entity.enums.TipoEventoDeSeguridad;
import co.sena.sicot.repository.EventoDeSeguridadRepository;
import co.sena.sicot.repository.UsuarioRepository;
import co.sena.sicot.salud.InformeParaElTecnico;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicLong;

/**
 * Deja constancia de lo que no debería haber pasado, de forma que sobreviva al
 * reinicio del contenedor.
 *
 * <h2>Dos caminos, y el motivo es seguridad, no estilo</h2>
 * <ul>
 *   <li><b>Lo grave y lo sospechoso se escribe al momento</b>, una fila por
 *       hecho. Son pocos por construcción —el límite de intentos los acota— y
 *       cada uno interesa con su hora exacta.</li>
 *   <li><b>Lo informativo se cuenta en memoria y se vuelca cada pocos
 *       minutos</b>, una fila con el total. Un token no válido o una petición
 *       mal formada los puede provocar cualquiera sin autenticarse, tan rápido
 *       como quiera: con una fila por hecho, llenar el disco del servidor
 *       costaría minutos y la tabla que detecta ataques sería el ataque. El
 *       conteo sigue siendo exacto porque el informe suma {@code veces}.</li>
 * </ul>
 *
 * <h2>Transacción propia, siempre</h2>
 * Se llama desde caminos de error, y algunos corren dentro de una transacción
 * que ya está condenada al rollback. Una escritura que se uniera a ella se
 * perdería justo en el caso que más importa: el del fallo. Por eso cada
 * escritura va en una transacción nueva, con {@link TransactionTemplate} y no
 * con {@code @Transactional(REQUIRES_NEW)}, que dependería de pasar por el
 * proxy de Spring y aquí hay llamadas internas.
 *
 * <h2>Prohibido fallar</h2>
 * Igual que {@code InformeParaElTecnico}: si esto lanzara, taparía el problema
 * original con uno propio. Todo va envuelto y lo que no se pudo anotar queda en
 * el log.
 */
@Component
public class VigilanciaDeSeguridad implements AvisoDeSeguridad {

    private static final Logger log = LoggerFactory.getLogger(VigilanciaDeSeguridad.class);

    /**
     * Tope de combinaciones (tipo, origen) vigiladas a la vez. El origen lo
     * elige quien ataca, así que sin tope bastaría rotar direcciones de un
     * rango IPv6 para hacer crecer el mapa hasta agotar la memoria —el mismo
     * razonamiento que {@code LoginAttemptService.MAX_ENTRADAS}—. Pasado el
     * tope, lo que llegue se suma a un cubo sin origen, que en el informe sale
     * como «otros orígenes»: se pierde de dónde vino, no cuántos fueron.
     */
    private static final int MAX_CLAVES = 2_000;

    private static final int MAX_DETALLE = 500;

    /**
     * Cada cuánto, como mucho, se avisa por correo de un hecho grave DEL MISMO
     * TIPO. Sin este freno, un ataque de fuerza bruta contra veinte cuentas
     * serían veinte correos en un minuto: el técnico dejaría de leerlos justo
     * cuando importan, y SICOT estaría usando su propio servidor de correo para
     * inundarse. Lo que se suprime no se pierde: está en la tabla y sale en el
     * informe del lunes con su recuento.
     */
    private static final Duration ESPERA_ENTRE_AVISOS = Duration.ofMinutes(30);

    private record Clave(TipoEventoDeSeguridad tipo, String origen) { }

    private final ConcurrentHashMap<Clave, AtomicLong> agrupados = new ConcurrentHashMap<>();

    /** Cuándo se avisó por última vez de cada tipo grave. */
    private final ConcurrentHashMap<TipoEventoDeSeguridad, Instant> ultimoAviso = new ConcurrentHashMap<>();

    /** Ver la nota de {@code MuestreadorDeRendimiento.habilitada}. */
    private final boolean habilitada;

    private final EventoDeSeguridadRepository repositorio;
    private final UsuarioRepository usuarioRepository;
    private final InformeParaElTecnico informe;
    private final TransactionTemplate enSuPropiaTransaccion;
    private final Duration retencion;

    public VigilanciaDeSeguridad(EventoDeSeguridadRepository repositorio,
                                 UsuarioRepository usuarioRepository,
                                 InformeParaElTecnico informe,
                                 PlatformTransactionManager transacciones,
                                 @Value("${sicot.vigilancia.retencion-dias:90}") int retencionDias,
                                 @Value("${sicot.vigilancia.habilitada:true}") boolean habilitada) {
        this.habilitada = habilitada;
        this.repositorio = repositorio;
        this.usuarioRepository = usuarioRepository;
        this.informe = informe;
        this.enSuPropiaTransaccion = new TransactionTemplate(transacciones);
        this.enSuPropiaTransaccion.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        this.retencion = Duration.ofDays(Math.max(1, retencionDias));
    }

    @Override
    public void anotar(TipoEventoDeSeguridad tipo, String origen, String correo, String detalle) {
        if (tipo == null) return;
        try {
            if (tipo.gravedad() == GravedadDeEvento.INFORMATIVA) {
                agrupar(tipo, origen);
            } else {
                escribir(tipo, origen, correo, recortar(detalle), 1);
                if (tipo.gravedad() == GravedadDeEvento.GRAVE) {
                    avisarAlTecnico(tipo, origen, correo, detalle);
                }
            }
        } catch (RuntimeException e) {
            // Nunca hacia arriba: esto se llama desde el camino de error de
            // otro componente.
            log.warn("No se pudo anotar el hecho de seguridad {}: {}", tipo, e.getMessage());
        }
    }

    /**
     * Avisa al momento de un hecho grave, sin esperar al informe del lunes. Un
     * bloqueo por fuerza bruta descubierto cinco días después no sirve de nada:
     * quien lo intentaba ya terminó.
     *
     * <p>Solo los GRAVES. Los sospechosos —un intento fallido suelto— son ruido
     * normal de cualquier semana, y avisar de cada uno garantizaría que nadie
     * lea el siguiente.
     */
    private void avisarAlTecnico(TipoEventoDeSeguridad tipo, String origen, String correo, String detalle) {
        Instant ahora = Instant.now();
        Instant anterior = ultimoAviso.get(tipo);
        if (anterior != null && anterior.plus(ESPERA_ENTRE_AVISOS).isAfter(ahora)) {
            return;
        }
        ultimoAviso.put(tipo, ahora);

        StringBuilder cuerpo = new StringBuilder();
        cuerpo.append(" Qué se detectó:  ").append(tipo.descripcion()).append('\n');
        if (correo != null && !correo.isBlank()) {
            cuerpo.append(" Cuenta:          ").append(correo).append('\n');
        }
        cuerpo.append(" Desde:           ")
                .append(origen == null || origen.isBlank() ? "dirección no determinada" : origen).append('\n');
        if (detalle != null && !detalle.isBlank()) {
            cuerpo.append('\n').append(" ").append(recortar(detalle)).append('\n');
        }
        cuerpo.append('\n').append(" Si vuelve a pasar en los próximos ")
                .append(ESPERA_ENTRE_AVISOS.toMinutes())
                .append(" minutos NO se manda otro correo, para no\n")
                .append(" inundar la bandeja: queda anotado igual y sale en el informe del lunes.");

        informe.informarHechoDeSeguridad(tipo.descripcion(), cuerpo.toString());
    }

    private void agrupar(TipoEventoDeSeguridad tipo, String origen) {
        Clave clave = new Clave(tipo, agrupados.size() >= MAX_CLAVES ? null : origen);
        agrupados.computeIfAbsent(clave, k -> new AtomicLong()).incrementAndGet();
    }

    /**
     * Vuelca lo acumulado. Cada cinco minutos: suficientemente seguido para que
     * un ataque en curso aparezca en el informe del día, y suficientemente
     * espaciado para que un sondeo continuo no escriba más de una fila por
     * origen y tipo en ese rato.
     *
     * <p>Se vacía ANTES de escribir, con {@code remove}: si la escritura
     * falla, se pierde ese recuento en lugar de contarlo dos veces en el
     * siguiente volcado. Un número de menos es un hueco; uno de más es un
     * informe que miente.
     */
    @Scheduled(fixedDelay = 5, initialDelay = 5, timeUnit = TimeUnit.MINUTES)
    void volcarPorHorario() {
        if (habilitada) {
            volcarAgrupados();
        }
    }

    public void volcarAgrupados() {
        if (agrupados.isEmpty()) return;
        List<Clave> claves = new ArrayList<>(agrupados.keySet());
        for (Clave clave : claves) {
            AtomicLong contador = agrupados.remove(clave);
            if (contador == null) continue;
            long veces = contador.get();
            if (veces <= 0) continue;
            try {
                escribir(clave.tipo(), clave.origen(), null,
                        clave.origen() == null ? "Agrupado de varios orígenes." : null,
                        (int) Math.min(veces, Integer.MAX_VALUE));
            } catch (RuntimeException e) {
                log.warn("No se pudo volcar el recuento de {} ({} veces): {}",
                        clave.tipo(), veces, e.getMessage());
            }
        }
    }

    private void escribir(TipoEventoDeSeguridad tipo, String origen, String correo,
                          String detalle, int veces) {
        enSuPropiaTransaccion.executeWithoutResult(estado -> {
            Usuario usuario = correo == null || correo.isBlank()
                    ? null
                    : usuarioRepository.findByEmail(correo.trim().toLowerCase()).orElse(null);
            repositorio.save(new EventoDeSeguridad(tipo, origen, correo, usuario, detalle, veces));
        });
    }

    /**
     * Purga lo que ya pasó el plazo de conservación. Esto no es mantenimiento
     * opcional: son datos personales (IP y correos intentados), y guardarlos sin
     * plazo es guardarlos para siempre. El plazo es una sola variable,
     * {@code sicot.vigilancia.retencion-dias}, para que cambiarlo sea una
     * decisión y no una búsqueda por el código.
     */
    @Scheduled(fixedDelay = 1, initialDelay = 1, timeUnit = TimeUnit.DAYS)
    public void purgar() {
        try {
            Instant limite = Instant.now().minus(retencion);
            int borrados = enSuPropiaTransaccion.execute(estado -> repositorio.borrarAnterioresA(limite));
            if (borrados > 0) {
                log.info("Purga de hechos de seguridad: {} filas anteriores a {}.", borrados, limite);
            }
        } catch (RuntimeException e) {
            log.warn("No se pudo purgar la tabla de hechos de seguridad: {}", e.getMessage());
        }
    }

    /** Para las pruebas: cuántas ocurrencias hay esperando volcado. */
    Map<Clave, AtomicLong> pendientes() {
        return Map.copyOf(agrupados);
    }

    /**
     * Tira lo acumulado sin escribirlo. Para las pruebas, por lo mismo que
     * {@code LoginAttemptService.reiniciar()}: lo agrupado vive en memoria y
     * vaciar las tablas no lo alcanza, así que sin esto una prueba vería en su
     * volcado los hechos que provocó la anterior.
     */
    public void reiniciar() {
        agrupados.clear();
        ultimoAviso.clear();
    }

    private static String recortar(String detalle) {
        if (detalle == null || detalle.isBlank()) return null;
        String limpio = detalle.trim();
        return limpio.length() <= MAX_DETALLE ? limpio : limpio.substring(0, MAX_DETALLE) + "…";
    }
}
