package co.sena.sicot.service;

import co.sena.sicot.dto.cronograma.CronogramaResponse;
import co.sena.sicot.dto.etapa.EtapaResponse;
import co.sena.sicot.dto.seguimiento.ContratoSeguimiento;
import co.sena.sicot.dto.seguimiento.ResumenDelSeguimiento;
import co.sena.sicot.dto.seguimiento.SeguimientoResponse;
import co.sena.sicot.dto.seguimiento.SupervisorSeguimiento;
import co.sena.sicot.entity.enums.EstadoContrato;
import co.sena.sicot.entity.enums.EstadoEtapa;
import co.sena.sicot.ia.PdfInstitucional;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.IntStream;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * El informe que la Subdirección se lleva a una reunión: que diga lo mismo que
 * la pantalla, que quepa y que nadie lo confunda con un formato oficial.
 */
class InformeDeSeguimientoTest {

    private static final LocalDate CORTE = LocalDate.of(2026, 12, 31);
    private static final Clock RELOJ =
            Clock.fixed(Instant.parse("2026-12-31T15:00:00Z"), ZoneId.of("America/Bogota"));

    private final InformeDeSeguimiento informe = new InformeDeSeguimiento(new PdfInstitucional(RELOJ));

    @Test
    void traeLaFechaDeCorteLasCifrasYUnaFilaPorContrato() throws Exception {
        String texto = texto(informe.generar(datos(7)));

        assertThat(texto)
                .contains("Al 31/12/2026: 7 contratos activos, 2 atrasados, 1 en riesgo.")
                .contains("1 contrato abierto sin supervisor.")
                .contains("CO1.PCCNTR.9000001", "Proveedor de Prueba 1", "Atrasado", "Sin supervisor")
                .contains("Sin iniciar", "45 días")
                .contains("no es un formato oficial del SENA");
        assertThat(texto).doesNotContain("GCCON", "dato pendiente", "null");
        // Para mirar cómo quedó la hoja: -Dsicot.muestra-informe=ruta.pdf
        String muestra = System.getProperty("sicot.muestra-informe");
        if (muestra != null) {
            Files.write(Path.of(muestra), informe.generar(datos(24)));
        }
    }

    /** Con muchos contratos sigue en otra hoja, con su encabezado y el rótulo de reporte interno. */
    @Test
    void variasHojasRepitenElEncabezadoYElRotulo() throws Exception {
        try (var pdf = Loader.loadPDF(informe.generar(datos(40)))) {
            assertThat(pdf.getNumberOfPages()).isGreaterThan(1);
            PDFTextStripper lector = new PDFTextStripper();
            for (int i = 1; i <= pdf.getNumberOfPages(); i++) {
                lector.setStartPage(i);
                lector.setEndPage(i);
                assertThat(lector.getText(pdf)).as("hoja " + i).contains("Reporte interno de SICOT");
            }
            lector.setStartPage(2);
            lector.setEndPage(2);
            assertThat(lector.getText(pdf)).contains("Contrato y contratista");
        }
    }

    @Test
    void sinContratosLoDiceEnVezDeDejarUnaTablaVacia() throws Exception {
        ResumenDelSeguimiento vacio = new ResumenDelSeguimiento(CORTE, "Al 31/12/2026: no hay contratos activos.",
                0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
        String texto = texto(informe.generar(
                new SeguimientoResponse(List.of(), List.of(), vacio, List.of(), RELOJ.instant())));

        assertThat(texto).contains("No hay contratos abiertos.").doesNotContain("Qué falta");
    }

    private static String texto(byte[] pdf) throws Exception {
        try (var d = Loader.loadPDF(pdf)) {
            return new PDFTextStripper().getText(d);
        }
    }

    private static SeguimientoResponse datos(int n) {
        List<ContratoSeguimiento> suyos = new ArrayList<>(
                IntStream.rangeClosed(1, n - 1).mapToObj(InformeDeSeguimientoTest::contrato).toList());
        ContratoSeguimiento huerfano = contrato(n);
        List<Long> orden = new ArrayList<>(suyos.stream().map(ContratoSeguimiento::id).toList());
        orden.add(huerfano.id());
        ResumenDelSeguimiento r = new ResumenDelSeguimiento(CORTE,
                "Al 31/12/2026: " + n + " contratos activos, 2 atrasados, 1 en riesgo.",
                n, n - 3, 1, 2, 0, 0, 0, 1, 0, 0);
        return new SeguimientoResponse(List.of(new SupervisorSeguimiento(1L, "Supervisora de Prueba del Centro",
                "supervisora@ejemplo.test", true, true, 0, suyos)), List.of(huerfano), r, orden, RELOJ.instant());
    }

    private static ContratoSeguimiento contrato(int i) {
        Cronograma.Semaforo semaforo = i <= 2 ? Cronograma.Semaforo.ROJO
                : i == 3 ? Cronograma.Semaforo.AMARILLO : Cronograma.Semaforo.VERDE;
        List<EtapaResponse> etapas = IntStream.rangeClosed(1, 6)
                .mapToObj(e -> new EtapaResponse((long) e, e, "Etapa " + e, EstadoEtapa.PENDIENTE, 0, List.of()))
                .toList();
        return new ContratoSeguimiento((long) i, "CO1.PCCNTR.90000%02d".formatted(i), "Objeto de prueba",
                i == 4 ? null : "Proveedor de Prueba " + i + " S.A.S.", EstadoContrato.ACTIVO,
                new BigDecimal("23999325"), LocalDate.of(2026, 9, 2), LocalDate.of(2026, 12, 20),
                new CronogramaResponse(semaforo, 1.0, 0.6, 0.4, 3, null, 5, "Mensaje"),
                12, 21, 3, "Inspección y seguimiento", null, etapas, List.of(), 0, null,
                i == 1 ? null : i == 2 ? 45L : i == 3 ? 1L : 0L, 0, null,
                List.of("3.2 Inspección física de los bienes entregados"));
    }
}
