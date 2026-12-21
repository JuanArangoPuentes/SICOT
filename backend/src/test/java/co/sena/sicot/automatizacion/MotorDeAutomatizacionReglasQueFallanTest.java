package co.sena.sicot.automatizacion;

import co.sena.sicot.entity.TareaAutomatizada;
import co.sena.sicot.entity.enums.EstadoContrato;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * La promesa del encabezado de {@link MotorDeAutomatizacion}: una regla rota no
 * se lleva por delante a las demás.
 *
 * <p>Era lo único del motor que ninguna prueba ejecutaba —los dos bloques
 * {@code catch}—, y es lo que decide la forma del fallo. Sin ese aislamiento,
 * un error en una regla nueva dejaría de encolar los avisos de vencimiento de
 * todos los contratos, y el síntoma sería «dejaron de llegar las alertas» sin
 * ninguna pista de qué se tocó.
 */
class MotorDeAutomatizacionReglasQueFallanTest {

    private final AlmacenDeTareas almacen = mock(AlmacenDeTareas.class);
    private final LectorDeContratos lector = mock(LectorDeContratos.class);
    private final MeterRegistry metricas = new SimpleMeterRegistry();

    private static final EventoDeNegocio EVENTO = new EventoDeNegocio(
            1L, "CO1.PCCNTR.1", "CONTRATO_ACTIVADO", "Se activó el contrato", Instant.now());

    private static FotoDelContrato contrato(long id) {
        return new FotoDelContrato(id, "CO1.PCCNTR." + id, "Objeto", LocalDate.of(2026, 1, 1),
                LocalDate.of(2026, 12, 31), EstadoContrato.ACTIVO, "Ana", "ana@sena.edu.co",
                10, 3, 2, 6);
    }

    private static TareaSolicitada solicitud(String clave) {
        return TareaSolicitada.ahora("regla", clave, 1L, new PayloadDeTarea.RedactarResumen(7));
    }

    private double reglasConFallo() {
        return metricas.counter("sicot.automatizacion.reglas.fallos").count();
    }

    private double encoladas() {
        return metricas.counter("sicot.automatizacion.tareas.encoladas").count();
    }

    /** Una regla de evento que siempre aplica y encola lo que le den, o revienta. */
    private static ReglaDeEvento reglaDeEvento(String codigo, RuntimeException fallo, List<TareaSolicitada> encola) {
        return new ReglaDeEvento() {
            @Override
            public String codigo() {
                return codigo;
            }

            @Override
            public boolean aplicaA(EventoDeNegocio evento) {
                return true;
            }

            @Override
            public List<TareaSolicitada> evaluar(EventoDeNegocio evento) {
                if (fallo != null) {
                    throw fallo;
                }
                return encola;
            }
        };
    }

    @Test
    @DisplayName("una regla de evento que revienta no impide que la siguiente encole su tarea")
    void unaReglaDeEventoRotaNoTumbaALasDemas() {
        when(almacen.encolar(any())).thenReturn(Optional.of(new TareaAutomatizada()));
        ReglaDeEvento rota = reglaDeEvento("rota", new IllegalStateException("dato inesperado"), List.of());
        ReglaDeEvento sana = reglaDeEvento("sana", null, List.of(solicitud("sana:1")));
        MotorDeAutomatizacion motor = new MotorDeAutomatizacion(
                List.of(rota, sana), List.of(), lector, almacen, metricas);

        motor.alOcurrirUnEvento(EVENTO);

        verify(almacen).encolar(argThat(s -> s.claveIdempotencia().equals("sana:1")));
        assertThat(reglasConFallo()).isEqualTo(1.0);
        assertThat(encoladas()).isEqualTo(1.0);
    }

    @Test
    @DisplayName("una regla de calendario que revienta sobre un contrato no deja sin revisar al resto")
    void unaReglaDeCalendarioRotaNoTumbaALasDemas() {
        when(lector.vigentes()).thenReturn(List.of(contrato(1), contrato(2)));
        when(almacen.encolar(any())).thenReturn(Optional.of(new TareaAutomatizada()));
        List<Long> revisados = new ArrayList<>();
        ReglaDeCalendario rotaConElPrimero = new ReglaDeCalendario() {
            @Override
            public String codigo() {
                return "rota-con-el-primero";
            }

            @Override
            public List<TareaSolicitada> evaluar(FotoDelContrato c, LocalDate hoy) {
                if (c.contratoId() == 1L) {
                    throw new IllegalStateException("fecha nula");
                }
                return List.of();
            }
        };
        ReglaDeCalendario sana = new ReglaDeCalendario() {
            @Override
            public String codigo() {
                return "sana";
            }

            @Override
            public List<TareaSolicitada> evaluar(FotoDelContrato c, LocalDate hoy) {
                revisados.add(c.contratoId());
                return List.of(solicitud("sana:" + c.contratoId()));
            }
        };
        MotorDeAutomatizacion motor = new MotorDeAutomatizacion(
                List.of(), List.of(rotaConElPrimero, sana), lector, almacen, metricas);

        int nuevas = motor.evaluarCalendario(LocalDate.of(2026, 12, 17));

        assertThat(revisados)
                .as("la regla sana revisó los dos contratos, también el que rompió a la otra")
                .containsExactly(1L, 2L);
        assertThat(nuevas).isEqualTo(2);
        assertThat(reglasConFallo()).isEqualTo(1.0);
    }

    @Test
    @DisplayName("una tarea que ya estaba encolada no cuenta como nueva")
    void unaTareaDuplicadaNoCuenta() {
        when(lector.vigentes()).thenReturn(List.of(contrato(1)));
        when(almacen.encolar(any())).thenReturn(Optional.empty());
        ReglaDeCalendario repetida = new ReglaDeCalendario() {
            @Override
            public String codigo() {
                return "repetida";
            }

            @Override
            public List<TareaSolicitada> evaluar(FotoDelContrato c, LocalDate hoy) {
                return List.of(solicitud("repetida:1"));
            }
        };
        MotorDeAutomatizacion motor = new MotorDeAutomatizacion(
                List.of(), List.of(repetida), lector, almacen, metricas);

        assertThat(motor.evaluarCalendario(LocalDate.of(2026, 12, 17))).isZero();
        assertThat(encoladas()).isZero();
    }

    @Test
    @DisplayName("sin contratos ACTIVO no se evalúa ninguna regla")
    void sinContratosNoSeEvaluaNada() {
        when(lector.vigentes()).thenReturn(List.of());
        ReglaDeCalendario nuncaDeberiaCorrer = mock(ReglaDeCalendario.class);
        MotorDeAutomatizacion motor = new MotorDeAutomatizacion(
                List.of(), List.of(nuncaDeberiaCorrer), lector, almacen, metricas);

        assertThat(motor.evaluarCalendario(LocalDate.of(2026, 12, 17))).isZero();
        verify(nuncaDeberiaCorrer, never()).evaluar(any(), any());
    }
}
