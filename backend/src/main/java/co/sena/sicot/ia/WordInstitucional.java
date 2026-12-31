package co.sena.sicot.ia;

import co.sena.sicot.ia.BloqueDocumento.Alineacion;
import co.sena.sicot.ia.BloqueDocumento.Celda;
import co.sena.sicot.ia.BloqueDocumento.DisposicionFirmas;
import co.sena.sicot.ia.BloqueDocumento.Estilo;
import co.sena.sicot.ia.BloqueDocumento.Fila;
import co.sena.sicot.ia.BloqueDocumento.Firmante;
import co.sena.sicot.ia.BloqueDocumento.Tramo;
import co.sena.sicot.ia.FormatoInstitucional.Encabezado;
import co.sena.sicot.ia.FormatoInstitucional.Familia;
import org.apache.poi.openxml4j.exceptions.InvalidFormatException;
import org.apache.poi.util.Units;
import org.apache.poi.wp.usermodel.HeaderFooterType;
import org.apache.poi.xwpf.usermodel.BreakType;
import org.apache.poi.xwpf.usermodel.ParagraphAlignment;
import org.apache.poi.xwpf.usermodel.XWPFDocument;
import org.apache.poi.xwpf.usermodel.XWPFFooter;
import org.apache.poi.xwpf.usermodel.XWPFHeader;
import org.apache.poi.xwpf.usermodel.XWPFParagraph;
import org.apache.poi.xwpf.usermodel.XWPFRun;
import org.apache.poi.xwpf.usermodel.XWPFTable;
import org.apache.poi.xwpf.usermodel.XWPFTableCell;
import org.apache.poi.xwpf.usermodel.XWPFTableRow;
import org.openxmlformats.schemas.wordprocessingml.x2006.main.CTPageMar;
import org.openxmlformats.schemas.wordprocessingml.x2006.main.CTPageSz;
import org.openxmlformats.schemas.wordprocessingml.x2006.main.CTPPr;
import org.openxmlformats.schemas.wordprocessingml.x2006.main.CTSectPr;
import org.openxmlformats.schemas.wordprocessingml.x2006.main.CTSpacing;
import org.openxmlformats.schemas.wordprocessingml.x2006.main.CTTbl;
import org.openxmlformats.schemas.wordprocessingml.x2006.main.CTTblGrid;
import org.openxmlformats.schemas.wordprocessingml.x2006.main.CTTblLayoutType;
import org.openxmlformats.schemas.wordprocessingml.x2006.main.CTTblPr;
import org.openxmlformats.schemas.wordprocessingml.x2006.main.CTTblWidth;
import org.openxmlformats.schemas.wordprocessingml.x2006.main.CTTcPr;
import org.openxmlformats.schemas.wordprocessingml.x2006.main.STFldCharType;
import org.openxmlformats.schemas.wordprocessingml.x2006.main.STLineSpacingRule;
import org.openxmlformats.schemas.wordprocessingml.x2006.main.STMerge;
import org.openxmlformats.schemas.wordprocessingml.x2006.main.STTblLayoutType;
import org.openxmlformats.schemas.wordprocessingml.x2006.main.STTblWidth;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.math.BigInteger;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * El mismo documento que {@link PdfInstitucional}, en Word y sin firmar.
 *
 * <h2>Para qué</h2>
 * El Centro trabaja sus informes en Word: el supervisor los pasa al apoyo, al
 * Coordinador o a Contratación para que los corrijan antes de firmar. Este
 * archivo es para eso. <b>No es el documento oficial</b>, que es el PDF
 * firmado en SICOT, y por eso cada página lo dice en el pie.
 *
 * <h2>Los mismos bloques</h2>
 * Parte de la misma lista de {@link BloqueDocumento} que el PDF: si el formato
 * cambia, cambia en los dos. Aquí no se calculan páginas ni renglones, eso lo
 * hace Word; solo se traducen medidas, bordes y letra.
 *
 * <p>La GIL-F-010 no está: no es un texto que fluye sino una hoja de cálculo
 * con cada casilla en su sitio.
 */
final class WordInstitucional {

    static final String AVISO = "BORRADOR SIN FIRMA Y SIN VALIDEZ. El documento oficial es el PDF firmado en SICOT.";

    private static final String ROJO = "C00000";
    private static final String GRIS_ENCABEZADO = "D9D9D9";
    private static final String GRIS_FILA = "F2F2F2";
    private static final String NEGRO = "000000";
    private static final String BLANCO = "FFFFFF";
    /** Twips por punto: Word mide márgenes, columnas y sangrías en veinteavos de punto. */
    private static final int TWIPS = 20;
    private static final int ANCHO_CARTA = 12240;
    private static final int ALTO_CARTA = 15840;
    /** Distancia del encabezado y el pie al borde de la hoja, la de los formatos GCCON (1,25 cm). */
    private static final int BORDE_DE_PAGINA = 709;
    private static final Pattern PENDIENTE = Pattern.compile("\\[dato pendiente[^\\]]*]");

    private final XWPFDocument word;
    private final FormatoInstitucional formato;
    private final float anchoUtil;
    private final float margenIzquierdo;
    private float tamano;
    private double multiplo = 1.15;
    /** Párrafos que quedan por atar al siguiente, para que la firma no caiga sola en otra hoja. */
    private int atados;

    private WordInstitucional(XWPFDocument word, FormatoInstitucional formato) {
        this.word = word;
        this.formato = formato;
        this.tamano = formato.tamanoTexto();
        this.margenIzquierdo = formato.pagina().margenIzquierdo();
        this.anchoUtil = PdfInstitucional.ANCHO - formato.pagina().margenIzquierdo() - formato.pagina().margenDerecho();
    }

    static byte[] generar(DocumentoFormal documento) {
        try (XWPFDocument word = new XWPFDocument(); ByteArrayOutputStream salida = new ByteArrayOutputStream()) {
            WordInstitucional w = new WordInstitucional(word, documento.formato());
            w.propiedades(documento);
            w.pagina();
            w.logo();
            w.pie();
            w.encabezadoInstitucional();
            for (BloqueDocumento bloque : documento.bloques()) {
                w.bloque(bloque);
            }
            // Un documento de Word no puede terminar en una tabla: lo da por dañado.
            if (!(word.getBodyElements().getLast() instanceof XWPFParagraph)) {
                word.createParagraph();
            }
            word.write(salida);
            return salida.toByteArray();
        } catch (IOException e) {
            throw new UncheckedIOException("No se pudo generar el documento en Word.", e);
        }
    }

    private void bloque(BloqueDocumento bloque) {
        switch (bloque) {
            case BloqueDocumento.Letra letra -> {
                tamano = letra.puntos();
                multiplo = letra.multiplo();
            }
            case BloqueDocumento.Titulo t -> t.lineas()
                    .forEach(l -> escribir(parrafo(Alineacion.CENTRO), List.of(l), NEGRO));
            case BloqueDocumento.Seccion s -> seccion(s);
            case BloqueDocumento.Parrafo p -> {
                XWPFParagraph parrafo = parrafo(p.alineacion());
                parrafo.setIndentationLeft(twips(p.sangria()));
                escribir(parrafo, p.tramos(), NEGRO);
            }
            case BloqueDocumento.Ficha f -> ficha(f);
            case BloqueDocumento.Tabla t -> tabla(t);
            case BloqueDocumento.Firmas f -> firmas(f);
            case BloqueDocumento.NotaPequena n -> {
                float anterior = tamano;
                tamano = 6f;
                escribir(parrafo(Alineacion.IZQUIERDA), List.of(Tramo.normal(n.texto())), NEGRO);
                tamano = anterior;
            }
            case BloqueDocumento.LineasEnBlanco b -> {
                for (int i = 0; i < b.lineas(); i++) {
                    escribir(parrafo(Alineacion.IZQUIERDA), List.of(Tramo.normal("")), NEGRO);
                }
            }
            case BloqueDocumento.Espacio e -> espacio(e.puntos());
            case BloqueDocumento.MantenerJunto m -> atados = 3;
            case BloqueDocumento.HojaDeRecibo h -> throw new IllegalArgumentException(
                    "La GIL-F-010 es una hoja de cálculo: no se escribe en Word.");
        }
    }

    // ── La hoja ─────────────────────────────────────────────────────────────

    private void propiedades(DocumentoFormal d) {
        var nucleo = word.getProperties().getCoreProperties();
        nucleo.setTitle(d.titulo() + " (borrador sin firmar)");
        nucleo.setCreator(d.autor() != null && !d.autor().isBlank() ? d.autor() : "SICOT");
        nucleo.setDescription(AVISO);
    }

    private void pagina() {
        CTSectPr seccion = word.getDocument().getBody().isSetSectPr() ? word.getDocument().getBody().getSectPr()
                : word.getDocument().getBody().addNewSectPr();
        CTPageSz hoja = seccion.isSetPgSz() ? seccion.getPgSz() : seccion.addNewPgSz();
        hoja.setW(BigInteger.valueOf(ANCHO_CARTA));
        hoja.setH(BigInteger.valueOf(ALTO_CARTA));
        CTPageMar margenes = seccion.isSetPgMar() ? seccion.getPgMar() : seccion.addNewPgMar();
        FormatoInstitucional.Pagina p = formato.pagina();
        margenes.setLeft(BigInteger.valueOf(twips(p.margenIzquierdo())));
        margenes.setRight(BigInteger.valueOf(twips(p.margenDerecho())));
        margenes.setTop(BigInteger.valueOf(twips(p.inicioCuerpo())));
        margenes.setBottom(BigInteger.valueOf(Math.max(twips(PdfInstitucional.ALTO - p.finCuerpo()), 1134)));
        margenes.setHeader(BigInteger.valueOf(BORDE_DE_PAGINA));
        margenes.setFooter(BigInteger.valueOf(BORDE_DE_PAGINA));
        margenes.setGutter(BigInteger.ZERO);
    }

    private void logo() throws IOException {
        FormatoInstitucional.Logo logo = formato.logo();
        if (logo == null) {
            return;
        }
        XWPFParagraph parrafo;
        if (logo.todasLasPaginas()) {
            XWPFHeader encabezado = word.createHeader(HeaderFooterType.DEFAULT);
            parrafo = encabezado.getParagraphs().isEmpty() ? encabezado.createParagraph()
                    : encabezado.getParagraphs().getFirst();
        } else {
            parrafo = word.createParagraph();
        }
        parrafo.setAlignment(ParagraphAlignment.CENTER);
        interlineado(parrafo, 1);
        imagen(parrafo.createRun(), FuentesDelDocumento.bytesDelLogo(logo.imagen()), XWPFDocument.PICTURE_TYPE_PNG,
                "logo-sena.png", logo.ancho(), logo.alto());
    }

    private void pie() {
        XWPFFooter pie = word.createFooter(HeaderFooterType.DEFAULT);
        XWPFParagraph numero = pie.getParagraphs().isEmpty() ? pie.createParagraph() : pie.getParagraphs().getFirst();
        numero.setAlignment(ParagraphAlignment.RIGHT);
        interlineado(numero, 1);
        campoDePagina(numero);
        if (formato.pie() != null) {
            XWPFParagraph codigo = pie.createParagraph();
            codigo.setAlignment(ParagraphAlignment.CENTER);
            interlineado(codigo, 1);
            letra(codigo.createRun(), Estilo.NORMAL, 11f, NEGRO).setText(formato.pie());
        }
        XWPFParagraph aviso = pie.createParagraph();
        aviso.setAlignment(ParagraphAlignment.CENTER);
        interlineado(aviso, 1);
        letra(aviso.createRun(), Estilo.NEGRITA, 8f, ROJO).setText(AVISO);
    }

    private void campoDePagina(XWPFParagraph parrafo) {
        letra(parrafo.createRun(), Estilo.NORMAL, 11f, NEGRO).getCTR().addNewFldChar()
                .setFldCharType(STFldCharType.BEGIN);
        letra(parrafo.createRun(), Estilo.NORMAL, 11f, NEGRO).getCTR().addNewInstrText().setStringValue("PAGE");
        letra(parrafo.createRun(), Estilo.NORMAL, 11f, NEGRO).getCTR().addNewFldChar()
                .setFldCharType(STFldCharType.END);
    }

    private void encabezadoInstitucional() {
        Encabezado e = formato.encabezado();
        if (e == Encabezado.NINGUNO || e == Encabezado.HOJA_DE_CALCULO) {
            return;
        }
        if (e == Encabezado.PROCESO_Y_CLASIFICACION) {
            String[] textos = {"PROCESO", formato.proceso(), "NOMBRE DEL FORMATO", formato.nombreDelFormato()};
            String[] fondos = {NEGRO, GRIS_FILA, NEGRO, null};
            XWPFTable barras = tablaVacia(new float[]{anchoUtil}, 4, false);
            for (int i = 0; i < 4; i++) {
                barra(barras.getRow(i), textos[i], fondos[i]);
            }
            espacio(12f);
        }
        // «Pública» siempre marcada, como en el PDF: estos documentos se
        // publican en el SECOP II.
        float[] cortes = {127.4f, 29.4f, 126.5f, 30f, 126f, anchoUtil - 439.3f};
        String[] casillas = {"Pública", "X", "Pública Clasificada", "", "Pública Reservada", ""};
        XWPFTable tabla = tablaVacia(cortes, 2, false);
        XWPFTableRow titulo = tabla.getRow(0);
        while (titulo.getTableCells().size() > 1) {
            titulo.removeCell(titulo.getTableCells().size() - 1);
        }
        ancho(titulo.getCell(0), anchoUtil);
        propiedades(titulo.getCell(0)).addNewGridSpan().setVal(BigInteger.valueOf(cortes.length));
        barra(titulo, "CLASIFICACIÓN DE LA INFORMACIÓN", NEGRO);
        for (int i = 0; i < casillas.length; i++) {
            boolean marca = i % 2 == 1;
            XWPFTableCell celda = tabla.getRow(1).getCell(i);
            celda.setVerticalAlignment(XWPFTableCell.XWPFVertAlign.CENTER);
            XWPFParagraph p = celda.getParagraphs().getFirst();
            p.setAlignment(marca ? ParagraphAlignment.CENTER : ParagraphAlignment.LEFT);
            interlineado(p, 1);
            letra(p.createRun(), marca ? Estilo.NEGRITA : Estilo.NORMAL, 11f, NEGRO).setText(casillas[i]);
        }
        tabla.getRow(1).setHeight(twips(24.6f));
    }

    private void barra(XWPFTableRow fila, String texto, String fondo) {
        fila.setHeight(twips(24.25f));
        XWPFTableCell celda = fila.getCell(0);
        celda.setVerticalAlignment(XWPFTableCell.XWPFVertAlign.CENTER);
        if (fondo != null) {
            celda.setColor(fondo);
        }
        XWPFParagraph p = celda.getParagraphs().getFirst();
        p.setAlignment(ParagraphAlignment.CENTER);
        interlineado(p, 1);
        letra(p.createRun(), Estilo.NEGRITA, 11f, NEGRO.equals(fondo) ? BLANCO : NEGRO).setText(texto);
    }

    // ── Texto ───────────────────────────────────────────────────────────────

    private XWPFParagraph parrafo(Alineacion alineacion) {
        XWPFParagraph p = word.createParagraph();
        p.setAlignment(alineacion(alineacion));
        interlineado(p, multiplo);
        if (atados > 0) {
            p.setKeepNext(true);
            atados--;
        }
        return p;
    }

    private void seccion(BloqueDocumento.Seccion s) {
        XWPFParagraph p = parrafo(Alineacion.IZQUIERDA);
        p.setKeepNext(true);
        if (s.numero() != null) {
            p.setIndentationLeft(567);
            p.setIndentationHanging(567);
            XWPFRun numero = letra(p.createRun(), Estilo.NEGRITA, tamano, NEGRO);
            numero.setText(s.numero());
            numero.addTab();
        }
        escribir(p, List.of(Tramo.negrita(s.titulo())), NEGRO);
    }

    private void espacio(float puntos) {
        XWPFParagraph p = word.createParagraph();
        CTPPr propiedades = p.getCTP().isSetPPr() ? p.getCTP().getPPr() : p.getCTP().addNewPPr();
        CTSpacing espaciado = propiedades.isSetSpacing() ? propiedades.getSpacing() : propiedades.addNewSpacing();
        espaciado.setBefore(BigInteger.ZERO);
        espaciado.setAfter(BigInteger.ZERO);
        espaciado.setLine(BigInteger.valueOf(Math.max(twips(puntos), TWIPS)));
        espaciado.setLineRule(STLineSpacingRule.EXACT);
    }

    /** El texto con su estilo; lo pendiente en rojo, como en el PDF y en los formatos del SENA. */
    private void escribir(XWPFParagraph parrafo, List<Tramo> tramos, String color) {
        for (Tramo tramo : tramos) {
            String texto = tramo.texto() == null ? "" : tramo.texto();
            Matcher m = PENDIENTE.matcher(texto);
            int desde = 0;
            while (m.find()) {
                conSaltos(parrafo, texto.substring(desde, m.start()), tramo.estilo(), color);
                conSaltos(parrafo, m.group(), tramo.estilo(), ROJO);
                desde = m.end();
            }
            conSaltos(parrafo, texto.substring(desde), tramo.estilo(), color);
        }
    }

    private void conSaltos(XWPFParagraph parrafo, String texto, Estilo estilo, String color) {
        String[] renglones = texto.split("\n", -1);
        XWPFRun run = letra(parrafo.createRun(), estilo, tamano, color);
        for (int i = 0; i < renglones.length; i++) {
            if (i > 0) {
                run.addBreak(BreakType.TEXT_WRAPPING);
            }
            // Word no admite caracteres de control dentro del XML.
            run.setText(renglones[i].replaceAll("\\p{Cntrl}", " "), i);
        }
    }

    private XWPFRun letra(XWPFRun run, Estilo estilo, float puntos, String color) {
        String familia = formato.familia() == Familia.CALIBRI ? "Calibri" : "Arial";
        for (XWPFRun.FontCharRange rango : XWPFRun.FontCharRange.values()) {
            run.setFontFamily(familia, rango);
        }
        run.setFontSize((double) puntos);
        run.setBold(estilo == Estilo.NEGRITA || estilo == Estilo.NEGRITA_ITALICA);
        run.setItalic(estilo == Estilo.ITALICA || estilo == Estilo.NEGRITA_ITALICA);
        run.setColor(color);
        return run;
    }

    private static void interlineado(XWPFParagraph p, double veces) {
        p.setSpacingBefore(0);
        p.setSpacingAfter(0);
        p.setSpacingBetween(veces);
    }

    private static ParagraphAlignment alineacion(Alineacion a) {
        return switch (a) {
            case IZQUIERDA -> ParagraphAlignment.LEFT;
            case CENTRO -> ParagraphAlignment.CENTER;
            case DERECHA -> ParagraphAlignment.RIGHT;
            case JUSTIFICADO -> ParagraphAlignment.BOTH;
        };
    }

    // ── Tablas ──────────────────────────────────────────────────────────────

    private void ficha(BloqueDocumento.Ficha f) {
        float etiqueta = anchoUtil * f.anchoEtiqueta();
        List<Fila> filas = f.campos().stream().map(c -> new Fila(List.of(
                new Celda(List.of(Tramo.negrita(c.etiqueta())), 1, 1, Alineacion.IZQUIERDA, false,
                        f.centrarVertical()),
                new Celda(List.of(new Tramo(c.valor() == null || c.valor().isBlank() ? "[dato pendiente]" : c.valor(),
                        c.estiloValor())), 1, 1, Alineacion.JUSTIFICADO, false, f.centrarVertical())))).toList();
        tabla(new BloqueDocumento.Tabla(List.of(etiqueta, anchoUtil - etiqueta), filas, 0, false, f.relleno()));
    }

    private void tabla(BloqueDocumento.Tabla t) {
        float[] anchos = new float[t.anchos().size()];
        for (int i = 0; i < anchos.length; i++) {
            anchos[i] = t.anchos().get(i);
        }
        // Word funde dos tablas seguidas en una y repite el encabezado de la
        // primera sobre las filas de la segunda: un renglón mínimo las separa.
        if (!word.getBodyElements().isEmpty() && word.getBodyElements().getLast() instanceof XWPFTable) {
            espacio(1f);
        }
        XWPFTable tabla = tablaVacia(anchos, t.filas().size(), t.centradaEnLaHoja());
        int margen = twips(t.relleno());
        tabla.setCellMargins(0, margen, 0, margen);
        // Cuántas filas más ocupa cada columna una celda que baja desde arriba.
        int[] bajan = new int[anchos.length];
        int[] cuantas = new int[anchos.length];
        for (int f = 0; f < t.filas().size(); f++) {
            XWPFTableRow fila = tabla.getRow(f);
            if (f < t.filasDeEncabezado()) {
                fila.setRepeatHeader(true);
            }
            List<Celda> celdas = t.filas().get(f).celdas();
            // Una foto no se parte entre páginas; una fila solo con texto sí,
            // como en los informes del Centro.
            fila.setCantSplitRow(f < t.filasDeEncabezado()
                    || celdas.stream().anyMatch(c -> !c.fotos().isEmpty()));
            int columna = 0;
            int escritas = 0;
            int siguiente = 0;
            while (columna < anchos.length) {
                XWPFTableCell destino = fila.getCell(escritas);
                int abarca;
                if (bajan[columna] > 0) {
                    abarca = cuantas[columna];
                    propiedades(destino).addNewVMerge().setVal(STMerge.CONTINUE);
                    for (int c = columna; c < columna + abarca; c++) {
                        bajan[c]--;
                    }
                } else {
                    Celda celda = siguiente < celdas.size() ? celdas.get(siguiente++) : Celda.de("");
                    abarca = Math.min(celda.columnas(), anchos.length - columna);
                    if (celda.filas() > 1) {
                        propiedades(destino).addNewVMerge().setVal(STMerge.RESTART);
                        for (int c = columna; c < columna + abarca; c++) {
                            bajan[c] = celda.filas() - 1;
                            cuantas[c] = abarca;
                        }
                    }
                    contenido(destino, celda, suma(anchos, columna, abarca) - 2 * t.relleno());
                }
                ancho(destino, suma(anchos, columna, abarca));
                if (abarca > 1) {
                    propiedades(destino).addNewGridSpan().setVal(BigInteger.valueOf(abarca));
                }
                columna += abarca;
                escritas++;
            }
            while (fila.getTableCells().size() > escritas) {
                fila.removeCell(fila.getTableCells().size() - 1);
            }
        }
    }

    private void contenido(XWPFTableCell destino, Celda celda, float disponible) {
        if (celda.gris()) {
            destino.setColor(GRIS_ENCABEZADO);
        }
        destino.setVerticalAlignment(celda.centrarVertical() ? XWPFTableCell.XWPFVertAlign.CENTER
                : XWPFTableCell.XWPFVertAlign.TOP);
        XWPFParagraph texto = destino.getParagraphs().getFirst();
        texto.setAlignment(alineacion(celda.alineacion()));
        interlineado(texto, multiplo);
        boolean soloFotos = !celda.fotos().isEmpty()
                && celda.tramos().stream().allMatch(tr -> tr.texto() == null || tr.texto().isBlank());
        if (!soloFotos) {
            escribir(texto, celda.tramos(), NEGRO);
        }
        for (int i = 0; i < celda.fotos().size(); i++) {
            BloqueDocumento.Foto foto = celda.fotos().get(i);
            XWPFParagraph p = soloFotos && i == 0 ? texto : destino.addParagraph();
            p.setAlignment(ParagraphAlignment.CENTER);
            interlineado(p, 1);
            p.setSpacingBefore(3 * TWIPS);
            p.setSpacingAfter(3 * TWIPS);
            float[] medidas = foto.enPuntos(disponible);
            imagen(p.createRun(), foto.jpeg(), XWPFDocument.PICTURE_TYPE_JPEG, "foto.jpg", medidas[0], medidas[1]);
        }
    }

    private static void imagen(XWPFRun run, byte[] bytes, int tipo, String nombre, float ancho, float alto) {
        try {
            run.addPicture(new ByteArrayInputStream(bytes), tipo, nombre, Units.toEMU(ancho), Units.toEMU(alto));
        } catch (InvalidFormatException e) {
            throw new IllegalStateException("No se pudo poner una imagen en el documento de Word.", e);
        } catch (IOException e) {
            throw new UncheckedIOException("No se pudo poner una imagen en el documento de Word.", e);
        }
    }

    /**
     * Una tabla con sus columnas del ancho exacto del formato. Con el ajuste
     * automático de Word, una celda con una foto o un enlace largo ensanchaba
     * su columna y estrechaba las otras.
     */
    private XWPFTable tablaVacia(float[] anchos, int filas, boolean centrada) {
        XWPFTable tabla = word.createTable(filas, anchos.length);
        CTTbl ct = tabla.getCTTbl();
        CTTblPr propiedades = ct.getTblPr() != null ? ct.getTblPr() : ct.addNewTblPr();
        CTTblLayoutType fijo = propiedades.isSetTblLayout() ? propiedades.getTblLayout()
                : propiedades.addNewTblLayout();
        fijo.setType(STTblLayoutType.FIXED);
        CTTblWidth total = propiedades.isSetTblW() ? propiedades.getTblW() : propiedades.addNewTblW();
        total.setType(STTblWidth.DXA);
        total.setW(BigInteger.valueOf(twips(suma(anchos, 0, anchos.length))));
        // Word deja el TEXTO de la primera celda en la sangría y saca el borde
        // hacia la izquierda lo que mide su margen. La tabla centrada lo está en
        // la hoja, no entre los márgenes: alineada con los de la Certificación,
        // que son desiguales, se salía por la izquierda del papel.
        float x = centrada ? (PdfInstitucional.ANCHO - suma(anchos, 0, anchos.length)) / 2 - margenIzquierdo : 0;
        CTTblWidth sangria = propiedades.isSetTblInd() ? propiedades.getTblInd() : propiedades.addNewTblInd();
        sangria.setType(STTblWidth.DXA);
        sangria.setW(BigInteger.valueOf(twips(x + 5.4f)));
        CTTblGrid rejilla = ct.getTblGrid() != null ? ct.getTblGrid() : ct.addNewTblGrid();
        while (rejilla.sizeOfGridColArray() > 0) {
            rejilla.removeGridCol(0);
        }
        for (float a : anchos) {
            rejilla.addNewGridCol().setW(BigInteger.valueOf(twips(a)));
        }
        for (XWPFTableRow fila : tabla.getRows()) {
            for (int i = 0; i < anchos.length; i++) {
                ancho(fila.getCell(i), anchos[i]);
            }
        }
        return tabla;
    }

    private static CTTcPr propiedades(XWPFTableCell celda) {
        return celda.getCTTc().isSetTcPr() ? celda.getCTTc().getTcPr() : celda.getCTTc().addNewTcPr();
    }

    private static void ancho(XWPFTableCell celda, float puntos) {
        CTTcPr propiedades = propiedades(celda);
        CTTblWidth w = propiedades.isSetTcW() ? propiedades.getTcW() : propiedades.addNewTcW();
        w.setType(STTblWidth.DXA);
        w.setW(BigInteger.valueOf(twips(puntos)));
    }

    // ── Firmas ──────────────────────────────────────────────────────────────

    /** El espacio para firmar y los nombres, con la misma disposición del PDF. */
    private void firmas(BloqueDocumento.Firmas firmas) {
        List<Firmante> firmantes = firmas.firmantes();
        if (firmantes.isEmpty()) {
            return;
        }
        DisposicionFirmas d = firmas.disposicion();
        if (d == DisposicionFirmas.CENTRADA || d == DisposicionFirmas.IZQUIERDA) {
            boolean centrada = d == DisposicionFirmas.CENTRADA;
            espacio(firmas.espacioParaFirmar());
            for (Tramo t : renglones(firmantes.getFirst(), centrada)) {
                escribir(parrafo(centrada ? Alineacion.CENTRO : Alineacion.IZQUIERDA), List.of(t), NEGRO);
            }
            return;
        }
        float[] anchos = new float[firmantes.size()];
        Arrays.fill(anchos, anchoUtil / Math.max(2, firmantes.size()));
        XWPFTable tabla = tablaVacia(anchos, 1, false);
        if (d == DisposicionFirmas.COLUMNAS) {
            tabla.removeBorders();
        }
        tabla.getRow(0).setCantSplitRow(true);
        for (int i = 0; i < firmantes.size(); i++) {
            XWPFTableCell celda = tabla.getRow(0).getCell(i);
            XWPFParagraph hueco = celda.getParagraphs().getFirst();
            interlineado(hueco, 1);
            hueco.setSpacingBefore(twips(firmas.espacioParaFirmar() - tamano));
            for (Tramo t : renglones(firmantes.get(i), false)) {
                XWPFParagraph p = celda.addParagraph();
                interlineado(p, multiplo);
                escribir(p, List.of(t), NEGRO);
            }
        }
    }

    private static List<Tramo> renglones(Firmante f, boolean todoEnNegrita) {
        List<Tramo> renglones = new ArrayList<>();
        renglones.add(f.nombreEnNegrita() ? Tramo.negrita(f.nombre()) : Tramo.normal(f.nombre()));
        f.lineas().forEach(l -> renglones.add(todoEnNegrita && f.nombreEnNegrita() ? Tramo.negrita(l)
                : Tramo.normal(l)));
        return renglones;
    }

    private static float suma(float[] anchos, int desde, int cuantas) {
        float total = 0;
        for (int i = desde; i < desde + cuantas; i++) {
            total += anchos[i];
        }
        return total;
    }

    private static int twips(float puntos) {
        return Math.round(puntos * TWIPS);
    }
}
