package co.sena.sicot.ia;

import co.sena.sicot.entity.Usuario;
import co.sena.sicot.security.SecurityUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.time.Clock;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.function.Supplier;

/**
 * Peticiones largas de IA en curso y respondidas hace poco, por (usuario,
 * contrato, idSolicitud), para que el reintento de una misma petición no lance
 * otra inferencia.
 *
 * <h2>El fallo que esto corrige</h2>
 * En el teléfono, si el supervisor pasa a otra aplicación mientras espera,
 * Android corta la conexión (a los 17 s, medido el 18-09-2026) y el cliente
 * repite la petición al volver. La llamada bloqueante del primer intento no se
 * cancela al cerrarse el socket: sigue en Ollama ocupando la CPU y uno de los
 * cupos de {@link LimitadorDeUsoIa}. El reintento competía con ella —el doble de
 * lento, o un 429 si había otra inferencia— y lo que ya se había calculado se
 * perdía. Aquí el reintento espera ese mismo resultado o lo recibe ya guardado.
 *
 * <p>Acotado y en memoria a propósito: un resultado solo sirve unos minutos y
 * solo a quien lo pidió. Vale dentro de una instancia del backend, que es como
 * se despliega SICOT; si el backend se reinicia, el reintento empieza de cero.
 *
 * <p>Nació dentro del chat del Copiloto y salió de ahí cuando la generación de
 * documentos necesitó lo mismo (MDL-187).
 *
 * @param <R> lo que se devuelve y se guarda para el reintento.
 */
final class SolicitudesRepetibles<R> {

    private static final Logger log = LoggerFactory.getLogger(SolicitudesRepetibles.class);

    private static final long VIGENCIA_DE_UN_RESULTADO_MS = TimeUnit.MINUTES.toMillis(10);
    private static final int MAX_RECORDADAS = 256;

    private final ConcurrentHashMap<Clave, Solicitud<R>> solicitudes = new ConcurrentHashMap<>();
    private final Clock reloj;
    private final long esperaMaximaSegundos;
    private final Avisos avisos;

    /** Lo que se le dice al supervisor cuando el reintento no llega a recoger el resultado. */
    record Avisos(String fallo, String tardanza, String interrupcion) {
    }

    private record Clave(Long usuarioId, Long contratoId, String idSolicitud) {
    }

    private static final class Solicitud<R> {
        private final CompletableFuture<R> resultado = new CompletableFuture<>();
        /** Mientras está en curso no caduca: el reintento tiene que poder engancharse. */
        private volatile long caducaEn = Long.MAX_VALUE;
    }

    /** @param esperaMaximaSegundos lo más que un reintento espera al primer intento. */
    SolicitudesRepetibles(Clock reloj, long esperaMaximaSegundos, Avisos avisos) {
        this.reloj = reloj;
        this.esperaMaximaSegundos = esperaMaximaSegundos;
        this.avisos = avisos;
    }

    /**
     * Hace {@code trabajo}, salvo que esa misma solicitud ya esté en curso o se
     * haya respondido hace poco: entonces devuelve aquel resultado. Sin
     * {@code idSolicitud} no hay nada que reconocer y siempre se hace.
     *
     * @param exigirAcceso lanza la excepción de siempre si quien llama ya no puede
     *                     ver el contrato. La clave lleva al usuario, pero pudo
     *                     perder el contrato entre el primer intento y este.
     */
    R atender(Long contratoId, String idSolicitud, Runnable exigirAcceso, Supplier<R> trabajo) {
        if (idSolicitud == null || idSolicitud.isBlank()) {
            return trabajo.get();
        }
        Usuario usuario = SecurityUtils.currentUsuario();
        Clave clave = new Clave(usuario == null ? null : usuario.getId(), contratoId, idSolicitud);
        olvidarLasCaducadas();
        Solicitud<R> nueva = new Solicitud<>();
        Solicitud<R> previa = solicitudes.putIfAbsent(clave, nueva);
        if (previa != null) {
            exigirAcceso.run();
            log.info("Solicitud repetida del contrato {} (reintento tras un corte): se entrega el resultado del "
                    + "primer intento en vez de lanzar otra inferencia.", contratoId);
            return esperar(previa);
        }
        try {
            R resultado = trabajo.get();
            nueva.caducaEn = reloj.millis() + VIGENCIA_DE_UN_RESULTADO_MS;
            nueva.resultado.complete(resultado);
            return resultado;
        } catch (RuntimeException | Error e) {
            // Un fallo no se guarda: el reintento tiene que poder volver a
            // intentarlo (Ollama puede haber vuelto). Los Error también: sin
            // soltar la clave, los reintentos esperarían minutos a un resultado
            // que ya no va a llegar.
            solicitudes.remove(clave, nueva);
            nueva.resultado.completeExceptionally(e);
            throw e;
        }
    }

    private R esperar(Solicitud<R> solicitud) {
        try {
            return solicitud.resultado.get(esperaMaximaSegundos, TimeUnit.SECONDS);
        } catch (ExecutionException e) {
            if (e.getCause() instanceof RuntimeException fallo) {
                throw fallo;
            }
            throw new IaNoDisponibleException(avisos.fallo(), e.getCause());
        } catch (TimeoutException e) {
            throw new IaNoDisponibleException(avisos.tardanza());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IaNoDisponibleException(avisos.interrupcion(), e);
        }
    }

    private void olvidarLasCaducadas() {
        long ahora = reloj.millis();
        solicitudes.values().removeIf(s -> s.caducaEn <= ahora);
        if (solicitudes.size() >= MAX_RECORDADAS) {
            // Las que siguen en curso se quedan: alguien puede estar esperándolas.
            solicitudes.values().removeIf(s -> s.resultado.isDone());
        }
    }
}
