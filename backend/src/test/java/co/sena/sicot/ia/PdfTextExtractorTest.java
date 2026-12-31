package co.sena.sicot.ia;

import co.sena.sicot.exception.BusinessException;
import org.junit.jupiter.api.Test;

import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * La primera pieza por la que pasa un documento subido por Gestión: convierte
 * los bytes de un PDF en el texto que después se le da al modelo.
 *
 * <p>Es la clase más pequeña del paquete y por eso mismo conviene fijarla: todo
 * lo que hay aguas abajo —la extracción de campos, el prompt, la propuesta que
 * ve el funcionario— parte de lo que devuelva este método. Si aquí un archivo
 * corrupto se convirtiera en una excepción que nadie espera, el fallo aparecería
 * como un 500 opaco a mitad de la carga en vez de como un mensaje que el usuario
 * puede entender.
 */
class PdfTextExtractorTest {

    private final PdfTextExtractor extractor = new PdfTextExtractor();
    private final PdfInstitucional escritor = new PdfInstitucional(Clock.systemDefaultZone());

    private byte[] documento(String numeroContrato, String texto) {
        PlantillaDocumentoIA acta = PlantillaDocumentoIA.CATALOGO.get("ACTA_INICIO");
        return escritor.generar(new DocumentoFormal(acta.formato(), "Acta de Inicio", numeroContrato, "Alex Zapata",
                "Generado en SICOT", List.of(new BloqueDocumento.Titulo(List.of(BloqueDocumento.Tramo.negrita(
                        "FORMATO ACTA DE INICIO " + numeroContrato))), new BloqueDocumento.Parrafo(texto))));
    }

    @Test
    void extraeElTextoDeUnPdfRealGeneradoPorElPropioSistema() {
        byte[] pdf = documento("CO1.PCCNTR.7986334",
                "El presente documento deja constancia del inicio de la ejecucion.");

        String texto = extractor.extraerTexto(pdf);

        assertThat(texto)
                .contains("FORMATO ACTA DE INICIO")
                .contains("GCCON-F-018 V.04")
                .contains("CO1.PCCNTR.7986334")
                .contains("deja constancia del inicio");
    }

    /**
     * El caso del ejecutable renombrado ya lo cubre {@code ArchivoValidator} por
     * bytes mágicos antes de llegar aquí. Esta prueba cubre el escalón siguiente:
     * un archivo que sí pasa por PDFBox pero está truncado o corrupto.
     */
    @Test
    void bytesQueNoSonUnPdfSalenComoErrorDeNegocioYNoComoFalloTecnico() {
        byte[] basura = "esto no es un PDF, es texto plano".getBytes(StandardCharsets.UTF_8);

        assertThatThrownBy(() -> extractor.extraerTexto(basura))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("No se pudo leer el contenido del PDF");
    }

    @Test
    void unPdfTruncadoAMitadTampocoRompeElContratoDeErrores() {
        byte[] completo = documento("CO1.PCCNTR.1", "contenido");
        byte[] truncado = new byte[completo.length / 2];
        System.arraycopy(completo, 0, truncado, 0, truncado.length);

        assertThatThrownBy(() -> extractor.extraerTexto(truncado))
                .isInstanceOf(BusinessException.class);
    }

    @Test
    void unArchivoVacioNoSeConfundeConUnPdfSinTexto() {
        assertThatThrownBy(() -> extractor.extraerTexto(new byte[0]))
                .isInstanceOf(BusinessException.class);
    }

    /** Barrido del 15-12-2026 (N2): el mensaje ya no repite el interior de PDFBox. */
    @Test
    void elMensajeEsParaQuienCargoElArchivoYNoRepiteElDePdfBox() {
        byte[] danado = "%PDF-1.4 esto no es un pdf".getBytes(StandardCharsets.US_ASCII);

        assertThatThrownBy(() -> extractor.extraerTexto(danado))
                .isInstanceOf(BusinessException.class)
                .hasMessage("No se pudo leer el contenido del PDF: está dañado o protegido con contraseña. "
                        + "Vuelva a exportarlo y cárguelo de nuevo.");
    }

    /** Un PDF con contraseña no está dañado: quien lo cargó puede guardarlo sin ella. */
    @Test
    void unPdfConContrasenaDeAperturaSeDistingueDeUnoDanado() throws java.io.IOException {
        ByteArrayOutputStream salida = new ByteArrayOutputStream();
        try (PDDocument documento = new PDDocument()) {
            documento.addPage(new PDPage());
            documento.protect(new org.apache.pdfbox.pdmodel.encryption.StandardProtectionPolicy(
                    "duena", "apertura", new org.apache.pdfbox.pdmodel.encryption.AccessPermission()));
            documento.save(salida);
        }

        assertThatThrownBy(() -> extractor.extraerTexto(salida.toByteArray()))
                .isInstanceOf(PdfTextExtractor.ConContrasena.class);
    }

    /** Barrido del 15-12-2026 (N2): el texto extraído tiene tope, y llegar a él detiene la extracción. */
    @Test
    void elTextoSeCortaEnElTopeYDetieneLaExtraccion() throws java.io.IOException {
        PdfTextExtractor.TextoAcotado salida = new PdfTextExtractor.TextoAcotado(5);
        salida.write("abc");

        assertThatThrownBy(() -> salida.write("defgh"))
                .isInstanceOf(PdfTextExtractor.TextoAcotado.Lleno.class);
        assertThat(salida.toString()).isEqualTo("abcde");
    }
}
