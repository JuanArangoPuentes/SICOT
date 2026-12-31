package co.sena.sicot.service;

import co.sena.sicot.dto.documento.DatosDeDocumentosResponse;
import co.sena.sicot.ia.PlantillaDocumentoIA;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/** Qué se recuerda del contrato entre un documento y el siguiente, y sobre todo qué no. */
class DatosDeDocumentosServiceTest {

    private static final DatosDeDocumentosResponse NADA = new DatosDeDocumentosResponse(Map.of(), Map.of());

    private static DatosDeDocumentosResponse sumar(DatosDeDocumentosResponse antes, String tipo,
                                                   Map<String, String> delContrato, Map<String, String> datos,
                                                   Map<String, List<List<String>>> tablas) {
        return DatosDeDocumentosService.sumar(antes, PlantillaDocumentoIA.CATALOGO.get(tipo), delContrato, datos,
                tablas);
    }

    @Test
    void recuerdaLoDelContratoYNoLoDelPeriodo() {
        var r = sumar(NADA, "INFORME_SUPERVISION", Map.of(),
                Map.of("fechaSuscripcion", "14/10/2026", "formaDePago", "Pagos parciales", "numeroPoliza", "14-44",
                        "numeroFactura", "FE18352", "multas", "NO", "antecedentes", "SI", "inventado", "x"),
                Map.of("obligacionesGenerales", List.of(List.of("Ejecutar el objeto.", "Se recibió.", "[[foto:3]]"))));

        assertThat(r.datos()).containsOnlyKeys("fechaSuscripcion", "formaDePago", "numeroPoliza");
        assertThat(r.tablas()).containsExactly(
                Map.entry("obligacionesGenerales", List.of(List.of("Ejecutar el objeto.", "", ""))));
    }

    /** Ninguna cédula, cuenta ni correo llega a la base, venga del formato que venga. */
    @Test
    void lasCedulasLasCuentasYLosCorreosNoSeGuardan() {
        for (PlantillaDocumentoIA p : PlantillaDocumentoIA.CATALOGO.values()) {
            Map<String, String> todos = new java.util.HashMap<>();
            p.campos().forEach(c -> todos.put(c.clave(), "dato"));
            assertThat(sumar(NADA, p.clave(), Map.of(), todos, null).datos().keySet())
                    .noneMatch(c -> c.toLowerCase().matches(".*(cedula|cuenta|banco|correo).*"));
        }
    }

    @Test
    void loQueYaTieneElContratoNoSeGuardaParaNoTaparSuCorreccion() {
        assertThat(sumar(NADA, "INFORME_SUPERVISION", Map.of("plazo", "67 días"),
                Map.of("plazo", "67 días", "formaDePago", "Pagos parciales"), null).datos())
                .containsOnlyKeys("formaDePago");
    }

    @Test
    void loNuevoSeSumaALoQueYaHabiaYUnVacioNoLoBorra() {
        var antes = new DatosDeDocumentosResponse(Map.of("formaDePago", "Único pago", "numeroPoliza", "14-44"),
                Map.of("obligacionesGenerales", List.of(List.of("Una", "", ""))));
        var r = sumar(antes, "INFORME_FINAL", Map.of(), Map.of("formaDePago", "Pagos parciales", "numeroPoliza", " "),
                Map.of("ordenesDePago", List.of(List.of("7061", "11/03/2026", "1"))));
        assertThat(r.datos()).containsEntry("formaDePago", "Pagos parciales").containsEntry("numeroPoliza", "14-44");
        assertThat(r.tablas()).containsOnlyKeys("obligacionesGenerales");
    }
}
