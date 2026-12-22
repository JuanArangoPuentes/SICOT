package co.sena.sicot.ia;

import co.sena.sicot.ia.BloqueDocumento.Estilo;
import co.sena.sicot.ia.FormatoInstitucional.Familia;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.font.PDFont;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.io.IOException;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Lo que la fuente del documento no sabe escribir —un emoji que devolvió el
 * modelo, un símbolo pegado de otro documento— se sustituye en vez de hacer
 * fallar la generación de un documento que se firma (MDL-149).
 */
class FuentesDelDocumentoTest {

    @Test
    @DisplayName("los símbolos sin glifo se cambian por un equivalente legible, o por «?»")
    void losSimbolosSinGlifoSeSustituyen() throws IOException {
        try (PDDocument pdf = new PDDocument()) {
            FuentesDelDocumento fuentes = new FuentesDelDocumento(pdf);
            PDFont f = fuentes.fuente(Familia.CALIBRI, Estilo.NORMAL);

            assertThat(fuentes.escribible(f, "\u2705 Entregado \u274C Faltante")).isEqualTo("[OK] Entregado [X] Faltante");
            assertThat(fuentes.escribible(f, "\u2714 revisado")).isEqualTo("[OK] revisado");
            assertThat(fuentes.escribible(f, "Bodega \uD83D\uDCE6")).isEqualTo("Bodega ?");
        }
    }

    @Test
    @DisplayName("control, espacio duro e invisibles de formato no rompen la escritura")
    void controlYFormato() throws IOException {
        try (PDDocument pdf = new PDDocument()) {
            FuentesDelDocumento fuentes = new FuentesDelDocumento(pdf);
            PDFont f = fuentes.fuente(Familia.ARIAL, Estilo.NEGRITA);

            assertThat(fuentes.escribible(f, "Ítem\t1\u00A0de\u200B 35\uFEFF")).isEqualTo("Ítem 1 de 35");
            assertThat(fuentes.escribible(f, null)).isEmpty();
            assertThat(fuentes.escribible(f, "")).isEmpty();
        }
    }
}
