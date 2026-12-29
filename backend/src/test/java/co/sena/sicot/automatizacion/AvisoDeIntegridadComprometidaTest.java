package co.sena.sicot.automatizacion;

import co.sena.sicot.automatizacion.reglas.AvisoDeIntegridadComprometida;
import co.sena.sicot.entity.enums.PrioridadAlerta;
import co.sena.sicot.entity.enums.TipoAlerta;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * La alerta de un documento firmado cuyo contenido ya no coincide con su
 * huella. Es la más grave del motor y hasta el 29-12-2026 ninguna prueba
 * unitaria la miraba: las pruebas de mutación la dejaron entera sin cubrir.
 */
class AvisoDeIntegridadComprometidaTest {

    private static final Instant CUANDO = Instant.parse("2026-12-29T15:00:00Z");

    private final AvisoDeIntegridadComprometida regla = new AvisoDeIntegridadComprometida();

    @Test
    void soloAplicaALaIntegridadComprometidaDeUnContrato() {
        assertThat(regla.codigo()).isEqualTo("integridad-comprometida");
        assertThat(regla.aplicaA(evento(7L, "INTEGRIDAD_COMPROMETIDA"))).isTrue();
        assertThat(regla.aplicaA(evento(null, "INTEGRIDAD_COMPROMETIDA"))).isFalse();
        assertThat(regla.aplicaA(evento(7L, "DOCUMENTO_FIRMADO"))).isFalse();
    }

    @Test
    void avisaConPrioridadAltaYDiceQueNoSeDePorValido() {
        List<TareaSolicitada> tareas = regla.evaluar(evento(7L, "INTEGRIDAD_COMPROMETIDA"));

        assertThat(tareas).hasSize(1);
        TareaSolicitada tarea = tareas.getFirst();
        assertThat(tarea.contratoId()).isEqualTo(7L);
        assertThat(tarea.claveIdempotencia()).startsWith("integridad-comprometida:contrato=7:en=");
        PayloadDeTarea.CrearAlerta alerta = (PayloadDeTarea.CrearAlerta) tarea.payload();
        assertThat(alerta.prioridad()).isEqualTo(PrioridadAlerta.ALTA);
        assertThat(alerta.tipoAlerta()).isEqualTo(TipoAlerta.DOCUMENTO);
        assertThat(alerta.mensaje())
                .contains("CT-007")
                .contains("No lo dé por válido")
                .endsWith("Acta de recibo 3.");
    }

    private static EventoDeNegocio evento(Long contratoId, String accion) {
        return new EventoDeNegocio(contratoId, "CT-007", accion, "Acta de recibo 3.", CUANDO);
    }
}
