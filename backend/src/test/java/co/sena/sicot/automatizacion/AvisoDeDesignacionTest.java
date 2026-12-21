package co.sena.sicot.automatizacion;

import co.sena.sicot.automatizacion.reglas.NotificacionDeSupervisorAsignado;
import co.sena.sicot.entity.enums.EstadoContrato;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * Cómo llega el supervisor al contrato según el aviso de designación (paso 1
 * de la lista de chequeo de Alex): con el enlace del instalador y la dirección
 * del servidor si no tiene SICOT, y por el selector de contratos si ya lo
 * tiene, que es la respuesta a la pregunta que Alex dejó en la hoja.
 */
class AvisoDeDesignacionTest {

    private static final String ENLACE = "https://github.com/JuanArangoPuentes/SICOT/releases/latest";

    @Test
    void quienNoLoTieneRecibeElEnlaceYLaDireccionDelServidorEnSuPropioRenglon() {
        String texto = NotificacionDeSupervisorAsignado.comoEntrar(ENLACE, "https://sicot.centro.example");

        assertThat(texto)
                .contains("Si ya tiene SICOT instalado, ábralo: este contrato aparece en el selector de contratos")
                .contains("descárguelo aquí:\n" + ENLACE + "\n")
                .contains("escriba en Configuración la dirección del servidor:\nhttps://sicot.centro.example\n");
    }

    @Test
    void sinDireccionDelServidorNoSePideEscribirNada() {
        assertThat(NotificacionDeSupervisorAsignado.comoEntrar(ENLACE, ""))
                .contains(ENLACE)
                .doesNotContain("Configuración");
    }

    @Test
    void sinEnlaceNoSeOfreceDescargaPeroSiDondeEncontrarElContrato() {
        assertThat(NotificacionDeSupervisorAsignado.comoEntrar("", "https://sicot.centro.example"))
                .startsWith("Ingrese a SICOT")
                .contains("selector de contratos")
                .doesNotContain("descárguelo");
    }

    // ── La regla: a quién avisa y por dónde ────────────────────────────────

    private static final Instant ASIGNADO = Instant.parse("2026-12-18T14:00:00Z");

    private final LectorDeContratos lector = mock(LectorDeContratos.class);

    private NotificacionDeSupervisorAsignado regla() {
        return new NotificacionDeSupervisorAsignado(lector, ENLACE, "https://sicot.centro.example");
    }

    private static EventoDeNegocio asignacion(Long contratoId) {
        return new EventoDeNegocio(contratoId, "CT-001", "SUPERVISOR_ASIGNADO", "Supervisor asignado.", ASIGNADO);
    }

    private static FotoDelContrato contrato(String nombre, String correo, LocalDate inicio, LocalDate fin) {
        return new FotoDelContrato(7L, "CT-001", "Suministro de mobiliario", inicio, fin,
                EstadoContrato.BORRADOR, nombre, correo, 27, 0, 1, 6);
    }

    @Test
    void soloAtiendeAsignacionesDeUnContrato() {
        NotificacionDeSupervisorAsignado regla = regla();

        assertThat(regla.codigo()).isEqualTo(NotificacionDeSupervisorAsignado.CODIGO);
        assertThat(regla.aplicaA(asignacion(7L))).isTrue();
        assertThat(regla.aplicaA(asignacion(null))).isFalse();
        assertThat(regla.aplicaA(new EventoDeNegocio(7L, "CT-001", "DOCUMENTO_FIRMADO", "", ASIGNADO))).isFalse();
    }

    @Test
    void conCorreoAvisaEnLaBandejaYPorCorreoConClavesDeEsaAsignacion() {
        when(lector.porId(7L)).thenReturn(Optional.of(contrato("Ana Gómez", "ana@soy.sena.edu.co",
                LocalDate.of(2026, 12, 1), LocalDate.of(2027, 6, 30))));

        List<TareaSolicitada> tareas = regla().evaluar(asignacion(7L));

        assertThat(tareas).hasSize(2);
        String sufijo = ":contrato=7:asignacion=" + ASIGNADO.toEpochMilli();
        assertThat(tareas.get(0).claveIdempotencia()).isEqualTo("supervisor-asignado:alerta" + sufijo);
        assertThat(tareas.get(1).claveIdempotencia()).isEqualTo("supervisor-asignado:correo" + sufijo);
        PayloadDeTarea.EnviarCorreo correo = (PayloadDeTarea.EnviarCorreo) tareas.get(1).payload();
        assertThat(correo.destinatario()).isEqualTo("ana@soy.sena.edu.co");
        assertThat(correo.cuerpo())
                .startsWith("Hola Ana Gómez,")
                .contains("Plazo: 01/12/2026 a 30/06/2027")
                .contains(ENLACE);
    }

    /**
     * Sin correo registrado la designación igual se avisa: queda en la bandeja,
     * que es lo que el supervisor ve al entrar. No se encola un correo sin
     * destinatario para que falle tres veces.
     */
    @Test
    void sinCorreoAvisaSoloEnLaBandeja() {
        when(lector.porId(7L)).thenReturn(Optional.of(contrato("Ana Gómez", " ", null, null)));

        List<TareaSolicitada> tareas = regla().evaluar(asignacion(7L));

        assertThat(tareas).singleElement()
                .satisfies(t -> assertThat(t.payload()).isInstanceOf(PayloadDeTarea.CrearAlerta.class));
    }

    @Test
    void sinFechasDiceSinDefinirEnVezDeInventarlas() {
        when(lector.porId(7L)).thenReturn(Optional.of(contrato("Ana Gómez", "ana@soy.sena.edu.co", null, null)));

        PayloadDeTarea.EnviarCorreo correo =
                (PayloadDeTarea.EnviarCorreo) regla().evaluar(asignacion(7L)).get(1).payload();

        assertThat(correo.cuerpo()).contains("Plazo: sin definir a sin definir");
    }

    @Test
    void siElContratoYaNoExisteOYaNoTieneSupervisorNoAvisaANadie() {
        when(lector.porId(7L)).thenReturn(Optional.empty());
        assertThat(regla().evaluar(asignacion(7L))).isEmpty();

        when(lector.porId(7L)).thenReturn(Optional.of(contrato(null, null, null, null)));
        assertThat(regla().evaluar(asignacion(7L))).isEmpty();
    }

    @Test
    void sinPropiedadesConfiguradasNoRompeYOfreceElSelector() {
        when(lector.porId(7L)).thenReturn(Optional.of(contrato("Ana Gómez", "ana@soy.sena.edu.co", null, null)));
        NotificacionDeSupervisorAsignado sinConfigurar = new NotificacionDeSupervisorAsignado(lector, null, null);

        PayloadDeTarea.EnviarCorreo correo =
                (PayloadDeTarea.EnviarCorreo) sinConfigurar.evaluar(asignacion(7L)).get(1).payload();

        assertThat(correo.cuerpo()).contains("Ingrese a SICOT").doesNotContain("descárguelo");
    }
}
