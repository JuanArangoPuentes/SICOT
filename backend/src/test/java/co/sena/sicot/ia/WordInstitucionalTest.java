package co.sena.sicot.ia;

import co.sena.sicot.ia.BloqueDocumento.Celda;
import co.sena.sicot.ia.BloqueDocumento.Fila;
import co.sena.sicot.ia.BloqueDocumento.Firmante;
import co.sena.sicot.ia.BloqueDocumento.Parrafo;
import co.sena.sicot.ia.BloqueDocumento.Tabla;
import org.apache.poi.util.Units;
import org.apache.poi.xwpf.extractor.XWPFWordExtractor;
import org.apache.poi.xwpf.usermodel.XWPFDocument;
import org.apache.poi.xwpf.usermodel.XWPFParagraph;
import org.apache.poi.xwpf.usermodel.XWPFTable;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.math.BigInteger;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * El borrador en Word. Se vuelve a abrir con POI para comprobar lo que Word
 * leería: la hoja, las tablas con su ancho y sus celdas combinadas, las fotos
 * en su celda y el aviso de que no vale como documento.
 */
class WordInstitucionalTest {

    private static final PlantillaDocumentoIA INFORME = PlantillaDocumentoIA.CATALOGO.get("INFORME_SUPERVISION");

    static String texto(byte[] docx) throws IOException {
        try (XWPFWordExtractor e = new XWPFWordExtractor(abrir(docx))) {
            return e.getText();
        }
    }

    private static XWPFDocument abrir(byte[] docx) throws IOException {
        return new XWPFDocument(new ByteArrayInputStream(docx));
    }

    private static byte[] generar(PlantillaDocumentoIA p, List<BloqueDocumento> bloques) {
        return WordInstitucional.generar(new DocumentoFormal(p.formato(), p.nombre() + " — CO1.PCCNTR.1",
                "CO1.PCCNTR.1", "Paola Mejía", "Generado en SICOT", bloques));
    }

    @Test
    void laHojaEsCartaConLosMargenesElLogoYElPieDelFormato() throws Exception {
        try (XWPFDocument d = abrir(generar(INFORME, List.of(new Parrafo("Texto."))))) {
            var seccion = d.getDocument().getBody().getSectPr();
            assertThat(seccion.getPgSz().getW()).isEqualTo(BigInteger.valueOf(12240));
            assertThat(seccion.getPgSz().getH()).isEqualTo(BigInteger.valueOf(15840));
            assertThat(seccion.getPgMar().getLeft()).isEqualTo(BigInteger.valueOf(1418));
            assertThat(seccion.getPgMar().getTop()).isEqualTo(BigInteger.valueOf(1701));
            assertThat(d.getHeaderList().getFirst().getAllPictures()).hasSize(1);
            assertThat(d.getFooterList().getFirst().getText()).contains("GCCON-F-031 V05")
                    .contains("BORRADOR SIN FIRMA Y SIN VALIDEZ");
            assertThat(d.getFooterList().getFirst()._getHdrFtr().xmlText()).contains("PAGE");
            assertThat(d.getProperties().getCoreProperties().getTitle()).endsWith("(borrador sin firmar)");
        }
    }

    @Test
    void lasCeldasCombinadasYElEncabezadoGrisSonLosDeLaTabla() throws Exception {
        Tabla tabla = new Tabla(List.of(100f, 80f, 80f, 120f), List.of(
                Fila.de(Celda.encabezado("AMPARO").abarcando(1, 2), Celda.encabezado("VIGENCIA").abarcando(2, 1),
                        Celda.encabezado("VALOR").abarcando(1, 2)),
                Fila.de(Celda.encabezado("DESDE"), Celda.encabezado("HASTA")),
                Fila.de(Celda.de("Cumplimiento"), Celda.de("09/10/2026"), Celda.de("15/06/2027"),
                        Celda.de("$ 9.180.060,00"))), 1, false, 5.4f);
        try (XWPFDocument d = abrir(generar(INFORME, List.of(tabla)))) {
            XWPFTable t = d.getTables().getLast();
            assertThat(t.getRow(0).getTableCells()).hasSize(3);
            assertThat(t.getRow(0).getCell(1).getCTTc().getTcPr().getGridSpan().getVal())
                    .isEqualTo(BigInteger.TWO);
            assertThat(t.getRow(0).getCell(0).getColor()).isEqualTo("D9D9D9");
            assertThat(t.getRow(0).isRepeatHeader()).isTrue();
            // La segunda fila lleva las celdas que siguen bajando, vacías, y las suyas en su sitio.
            assertThat(t.getRow(1).getTableCells()).extracting(c -> c.getText())
                    .containsExactly("", "DESDE", "HASTA", "");
            assertThat(t.getRow(2).getTableCells()).extracting(c -> c.getText())
                    .containsExactly("Cumplimiento", "09/10/2026", "15/06/2027", "$ 9.180.060,00");
            assertThat(t.getCTTbl().getTblGrid().getGridColArray(3).getW()).isEqualTo(BigInteger.valueOf(2400));
        }
    }

    /** Word funde dos tablas seguidas y repite el encabezado de la primera en la segunda. */
    @Test
    void dosTablasSeguidasNoSeFunden() throws Exception {
        Tabla tabla = new Tabla(List.of(100f), List.of(Fila.de(Celda.de("Obligación"))), 0, false, 5.4f);
        try (XWPFDocument d = abrir(generar(INFORME, List.of(tabla, tabla)))) {
            int ultimo = d.getBodyElements().lastIndexOf(d.getTables().getLast());
            assertThat(d.getBodyElements().get(ultimo - 1)).isInstanceOf(XWPFParagraph.class);
            assertThat(d.getBodyElements().get(ultimo - 2)).isInstanceOf(XWPFTable.class);
        }
    }

    /** Los márgenes de la Certificación son desiguales: centrada entre ellos, la tabla se salía de la hoja. */
    @Test
    void laTablaAnchaDeLaCertificacionCabeEnLaHoja() throws Exception {
        PlantillaDocumentoIA certificacion = PlantillaDocumentoIA.CATALOGO.get("CERTIFICACION_CUMPLIMIENTO");
        Tabla ancha = new Tabla(List.of(300f, 273f), List.of(Fila.de(Celda.de("a"), Celda.de("b"))), 0, true, 3f);
        try (XWPFDocument d = abrir(generar(certificacion, List.of(ancha)))) {
            long sangria = ((BigInteger) d.getTables().getLast().getCTTbl().getTblPr().getTblInd().getW()).longValue();
            long izquierda = ((BigInteger) d.getDocument().getBody().getSectPr().getPgMar().getLeft()).longValue();
            assertThat(izquierda + sangria).isBetween(300L, 600L);
        }
    }

    @Test
    void laFotoVaEnSuCeldaSinPasarDelAnchoYSuFilaNoSeParte() throws Exception {
        try (XWPFDocument d = abrir(generar(INFORME, List.of(new Tabla(List.of(156.6f, 156.6f), List.of(
                Fila.de(Celda.de("Se recibió."),
                        Celda.de("").conFotos(List.of(RedactorDeDocumentosTest.foto(800, 600)))),
                Fila.de(Celda.de("Solo texto."), Celda.de("Factura"))), 0, false, 5.4f))))) {
            XWPFTable t = d.getTables().getLast();
            var extension = t.getRow(0).getCell(1).getParagraphs().getFirst().getRuns().getFirst().getCTR()
                    .getDrawingArray(0).getInlineArray(0).getExtent();
            assertThat(extension.getCx()).isLessThanOrEqualTo(Units.toEMU(156.6 - 10.8));
            assertThat((double) extension.getCx() / extension.getCy())
                    .isCloseTo(4d / 3, org.assertj.core.data.Offset.offset(0.01));
            assertThat(t.getRow(0).isCantSplitRow()).isTrue();
            assertThat(t.getRow(1).isCantSplitRow()).isFalse();
        }
    }

    @Test
    void loPendienteVaEnRojoYLoDemasEnNegro() throws Exception {
        try (XWPFDocument d = abrir(generar(INFORME, List.of(
                new Parrafo("Póliza [dato pendiente: número de la póliza] vigente."))))) {
            XWPFParagraph p = d.getParagraphs().stream().filter(x -> x.getText().startsWith("Póliza")).findFirst()
                    .orElseThrow();
            assertThat(p.getRuns()).extracting(r -> r.getColor()).containsExactly("000000", "C00000", "000000");
        }
    }

    @Test
    void cadaFirmanteTieneSuRecuadro() throws Exception {
        try (XWPFDocument d = abrir(generar(INFORME, List.of(new BloqueDocumento.Firmas(List.of(
                new Firmante("PAOLA MEJÍA", true, List.of("Supervisor(a) del contrato")),
                new Firmante("CAMILA TORRES", true, List.of("Apoyo a la supervisión"))),
                BloqueDocumento.DisposicionFirmas.TABLA, 60f))))) {
            assertThat(d.getTables().getLast().getRow(0).getTableCells()).extracting(c -> c.getText())
                    .containsExactly("PAOLA MEJÍASupervisor(a) del contrato", "CAMILA TORRESApoyo a la supervisión");
            // Word da por dañado un documento que termina en una tabla.
            assertThat(d.getBodyElements().getLast()).isInstanceOf(XWPFParagraph.class);
        }
    }

    /** Todos los formatos que se ofrecen en Word se pueden abrir, con los mismos textos que el PDF. */
    @ParameterizedTest
    @ValueSource(strings = {"INFORME_SUPERVISION", "INFORME_FINAL", "CERTIFICACION_CUMPLIMIENTO"})
    void cadaFormatoSeEscribeConElContenidoDelPdf(String tipo) throws Exception {
        PlantillaDocumentoIA p = PlantillaDocumentoIA.CATALOGO.get(tipo);
        assertThat(p.seEscribeEnWord()).isTrue();
        var contrato = new co.sena.sicot.entity.Contrato();
        contrato.setNumeroContrato("CO1.PCCNTR.10057820");
        contrato.setContratista("SUMINISTROS MAYBE S.A.S");
        contrato.setObjeto("Contratar el suministro de materiales");
        String t = texto(generar(p, RedactorDeDocumentos.componer(p, contrato, java.time.LocalDate.of(2026, 11, 20),
                "Observaciones revisadas.")));
        assertThat(t).contains("CO1.PCCNTR.10057820").contains("SUMINISTROS MAYBE S.A.S").contains("[dato pendiente");
        assertThat(PlantillaDocumentoIA.CATALOGO.get("ACTA_RECIBO").seEscribeEnWord()).isFalse();
    }
}
