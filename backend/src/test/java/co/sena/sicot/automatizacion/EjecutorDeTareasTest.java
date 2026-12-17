package co.sena.sicot.automatizacion;

import co.sena.sicot.entity.enums.TipoTareaAutomatizada;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.function.Function;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * Lo que hace el ejecutor con cada desenlace de una tarea, sin base ni Spring.
 *
 * <p>{@code EjecutorDeTareas} era la clase peor cubierta de la cola (74 % de
 * línea y 54 % de rama). {@code MotorDeAutomatizacionIntegrationTest} recorre el
 * camino feliz —se reclama, se ejecuta, se completa—, pero las ramas que nadie
 * ejecutaba son justo las que fallan sin síntoma: una tarea que otro trabajador
 * ya se llevó, una acción que dice «esto ya no tiene sentido», una excepción
 * sin mensaje, un tipo sin acción registrada y el apagado con tareas en vuelo.
 * En todos esos casos, si el ejecutor se equivoca, el trabajo simplemente no
 * ocurre y nadie ve un error.
 *
 * <p>El almacén va como doble a propósito: lo que se comprueba aquí es la
 * decisión del ejecutor (qué le pide al almacén y qué cuenta en las métricas),
 * no la escritura en la base, que ya cubre {@code AlmacenDeTareasTest}.
 */
class EjecutorDeTareasTest {

    private static final AutomatizacionProperties PROPIEDADES = new AutomatizacionProperties(
            false, Duration.ofSeconds(30), 10, 2, 5,
            Duration.ofSeconds(30), Duration.ofMinutes(15), Duration.ofDays(30),
            List.of(30, 15, 7), new AutomatizacionProperties.Resumen(7));

    private final AlmacenDeTareas almacen = mock(AlmacenDeTareas.class);
    private final MeterRegistry metricas = new SimpleMeterRegistry();
    private final List<EjecutorDeTareas> creados = new ArrayList<>();

    @AfterEach
    void apagarLosEjecutores() {
        creados.forEach(EjecutorDeTareas::detener);
    }

    private EjecutorDeTareas ejecutorCon(AccionDeTarea... acciones) {
        EjecutorDeTareas ejecutor = new EjecutorDeTareas(almacen, List.of(acciones), PROPIEDADES, metricas);
        creados.add(ejecutor);
        return ejecutor;
    }

    private static AccionDeTarea accion(TipoTareaAutomatizada tipo,
                                        Function<TareaEnEjecucion, ResultadoDeAccion> efecto) {
        return new AccionDeTarea() {
            @Override
            public TipoTareaAutomatizada tipo() {
                return tipo;
            }

            @Override
            public ResultadoDeAccion ejecutar(TareaEnEjecucion tarea) {
                return efecto.apply(tarea);
            }
        };
    }

    /** Hace que el almacén ofrezca una sola tarea pendiente, de ese tipo, reclamable. */
    private void hayUnaPendiente(long id, TipoTareaAutomatizada tipo) {
        when(almacen.idsPendientes(any(Instant.class))).thenReturn(List.of(id));
        when(almacen.reclamar(id)).thenReturn(Optional.of(
                new TareaEnEjecucion(id, "regla-de-prueba", tipo, 1L, "{}")));
    }

    private double contador(String nombre) {
        return metricas.counter(nombre).count();
    }

    @Test
    @DisplayName("dos acciones para el mismo tipo impiden arrancar: una de las dos no correría nunca")
    void dosAccionesParaElMismoTipoNoArrancan() {
        AccionDeTarea una = accion(TipoTareaAutomatizada.CREAR_ALERTA, t -> ResultadoDeAccion.hecha());
        AccionDeTarea otra = accion(TipoTareaAutomatizada.CREAR_ALERTA, t -> ResultadoDeAccion.hecha());

        assertThatThrownBy(() -> new EjecutorDeTareas(almacen, List.of(una, otra), PROPIEDADES, metricas))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("Hay dos acciones registradas para el tipo CREAR_ALERTA");
    }

    @Test
    @DisplayName("sin candidatas no hay ronda, pero antes se rescatan las abandonadas")
    void sinCandidatasNoHaceNadaPeroRescataLasAbandonadas() {
        when(almacen.idsPendientes(any(Instant.class))).thenReturn(List.of());

        int procesadas = ejecutorCon().procesarPendientes();

        assertThat(procesadas).isZero();
        verify(almacen).liberarAbandonadas();
        verify(almacen, never()).reclamar(anyLong());
    }

    @Test
    @DisplayName("una tarea que otro trabajador ya reclamó no se ejecuta ni se cuenta")
    void unaTareaQueOtroReclamoNoSeEjecuta() {
        when(almacen.idsPendientes(any(Instant.class))).thenReturn(List.of(7L));
        when(almacen.reclamar(7L)).thenReturn(Optional.empty());
        boolean[] seEjecuto = {false};
        EjecutorDeTareas ejecutor = ejecutorCon(accion(TipoTareaAutomatizada.CREAR_ALERTA, t -> {
            seEjecuto[0] = true;
            return ResultadoDeAccion.hecha();
        }));

        assertThat(ejecutor.procesarPendientes()).isZero();
        assertThat(seEjecuto[0]).isFalse();
        verify(almacen, never()).marcarCompletada(anyLong());
    }

    @Test
    @DisplayName("una tarea ejecutada se marca completada y suma en la métrica")
    void unaTareaEjecutadaSeCompleta() {
        hayUnaPendiente(1L, TipoTareaAutomatizada.CREAR_ALERTA);
        EjecutorDeTareas ejecutor = ejecutorCon(
                accion(TipoTareaAutomatizada.CREAR_ALERTA, t -> ResultadoDeAccion.hecha()));

        assertThat(ejecutor.procesarPendientes()).isEqualTo(1);
        verify(almacen).marcarCompletada(1L);
        assertThat(contador("sicot.automatizacion.tareas.completadas")).isEqualTo(1.0);
    }

    @Test
    @DisplayName("una acción que descarta la tarea la deja DESCARTADA con su motivo, no como fallo")
    void unaAccionQueDescartaNoEsUnFallo() {
        hayUnaPendiente(2L, TipoTareaAutomatizada.ENVIAR_CORREO);
        EjecutorDeTareas ejecutor = ejecutorCon(accion(TipoTareaAutomatizada.ENVIAR_CORREO,
                t -> ResultadoDeAccion.descartada("el contrato ya no tiene supervisor")));

        assertThat(ejecutor.procesarPendientes()).isEqualTo(1);
        verify(almacen).marcarDescartada(2L, "el contrato ya no tiene supervisor");
        verify(almacen, never()).registrarFallo(anyLong(), anyString());
        assertThat(contador("sicot.automatizacion.tareas.descartadas")).isEqualTo(1.0);
        assertThat(contador("sicot.automatizacion.tareas.fallidas")).isZero();
    }

    @Test
    @DisplayName("un tipo sin acción registrada se descarta en vez de quedarse en cola para siempre")
    void unTipoSinAccionSeDescarta() {
        hayUnaPendiente(3L, TipoTareaAutomatizada.REDACTAR_RESUMEN);
        EjecutorDeTareas ejecutor = ejecutorCon(
                accion(TipoTareaAutomatizada.CREAR_ALERTA, t -> ResultadoDeAccion.hecha()));

        assertThat(ejecutor.procesarPendientes()).isEqualTo(1);
        verify(almacen).marcarDescartada(eq(3L), eq("No hay ninguna acción registrada para este tipo de tarea."));
        assertThat(contador("sicot.automatizacion.tareas.descartadas")).isEqualTo(1.0);
    }

    @Test
    @DisplayName("una excepción se registra como fallo con su clase y su mensaje, para reintentar")
    void unaExcepcionSeRegistraConSuMensaje() {
        hayUnaPendiente(4L, TipoTareaAutomatizada.ENVIAR_CORREO);
        when(almacen.registrarFallo(anyLong(), anyString())).thenReturn(true);
        EjecutorDeTareas ejecutor = ejecutorCon(accion(TipoTareaAutomatizada.ENVIAR_CORREO, t -> {
            throw new IllegalStateException("el servidor de correo no responde");
        }));

        assertThat(ejecutor.procesarPendientes())
                .as("acabar mal también es haberla procesado en esta ronda")
                .isEqualTo(1);
        verify(almacen).registrarFallo(4L, "IllegalStateException: el servidor de correo no responde");
        assertThat(contador("sicot.automatizacion.tareas.fallidas"))
                .as("quedó programada para reintentar: todavía no es una fallida")
                .isZero();
    }

    @Test
    @DisplayName("una excepción sin mensaje deja al menos el nombre de la clase, nunca un error vacío")
    void unaExcepcionSinMensajeDejaLaClase() {
        hayUnaPendiente(5L, TipoTareaAutomatizada.ENVIAR_CORREO);
        when(almacen.registrarFallo(anyLong(), anyString())).thenReturn(true);
        EjecutorDeTareas ejecutor = ejecutorCon(accion(TipoTareaAutomatizada.ENVIAR_CORREO, t -> {
            throw new NullPointerException();
        }));

        ejecutor.procesarPendientes();

        verify(almacen).registrarFallo(5L, "NullPointerException");
    }

    @Test
    @DisplayName("un mensaje en blanco cuenta como sin mensaje")
    void unMensajeEnBlancoCuentaComoSinMensaje() {
        hayUnaPendiente(6L, TipoTareaAutomatizada.ENVIAR_CORREO);
        when(almacen.registrarFallo(anyLong(), anyString())).thenReturn(true);
        EjecutorDeTareas ejecutor = ejecutorCon(accion(TipoTareaAutomatizada.ENVIAR_CORREO, t -> {
            throw new RuntimeException("   ");
        }));

        ejecutor.procesarPendientes();

        verify(almacen).registrarFallo(6L, "RuntimeException");
    }

    @Test
    @DisplayName("cuando el almacén se rinde, la tarea cuenta como fallida: es la métrica que pide intervención")
    void cuandoElAlmacenSeRindeCuentaComoFallida() {
        hayUnaPendiente(8L, TipoTareaAutomatizada.ENVIAR_CORREO);
        when(almacen.registrarFallo(anyLong(), anyString())).thenReturn(false);
        EjecutorDeTareas ejecutor = ejecutorCon(accion(TipoTareaAutomatizada.ENVIAR_CORREO, t -> {
            throw new IllegalStateException("sin forma");
        }));

        ejecutor.procesarPendientes();

        assertThat(contador("sicot.automatizacion.tareas.fallidas")).isEqualTo(1.0);
    }

    @Test
    @DisplayName("apagar con una tarea en vuelo y el hilo interrumpido corta en vez de colgarse")
    void apagarInterrumpidoCortaLasTareasEnVuelo() throws Exception {
        hayUnaPendiente(9L, TipoTareaAutomatizada.ENVIAR_CORREO);
        CountDownLatch empezo = new CountDownLatch(1);
        CountDownLatch interrumpida = new CountDownLatch(1);
        EjecutorDeTareas ejecutor = ejecutorCon(accion(TipoTareaAutomatizada.ENVIAR_CORREO, t -> {
            empezo.countDown();
            try {
                // Una tarea que no termina sola: solo sale si la interrumpen.
                new CountDownLatch(1).await();
            } catch (InterruptedException e) {
                interrumpida.countDown();
                Thread.currentThread().interrupt();
            }
            return ResultadoDeAccion.hecha();
        }));

        Thread ronda = new Thread(ejecutor::procesarPendientes);
        ronda.start();
        assertThat(empezo.await(5, TimeUnit.SECONDS)).isTrue();

        // Quien apaga llega ya interrumpido (por ejemplo, un segundo SIGTERM):
        // no puede quedarse 20 s esperando, tiene que cortar y dejar la marca.
        Thread.currentThread().interrupt();
        try {
            ejecutor.detener();
            assertThat(Thread.currentThread().isInterrupted())
                    .as("la interrupción se conserva para quien llamó")
                    .isTrue();
        } finally {
            Thread.interrupted();
        }

        assertThat(interrumpida.await(5, TimeUnit.SECONDS))
                .as("shutdownNow interrumpió la tarea en vuelo")
                .isTrue();
        ronda.join(5_000);
        assertThat(ronda.isAlive()).isFalse();
    }
}
