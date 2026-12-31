package co.sena.sicot.ia;

import co.sena.sicot.exception.BusinessException;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.io.MemoryUsageSetting;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.encryption.InvalidPasswordException;
import org.apache.pdfbox.text.PDFTextStripper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.Writer;

/**
 * Extrae el texto plano de un PDF real para pasárselo a la IA como contexto.
 *
 * <h2>Por qué con topes</h2>
 * Hasta el 15-12-2026 se abría con {@code Loader.loadPDF(contenido)} y se
 * extraía todo con {@link PDFTextStripper}. PDFBox descomprime en memoria cada
 * flujo que lee, así que un PDF de menos de 20 MB con flujos FlateDecode muy
 * comprimidos podía expandirse a gigabytes en el heap; con
 * {@code -XX:+ExitOnOutOfMemoryError} el backend se reiniciaba. Llegaba
 * cualquier supervisor con la lectura de contactos del estudio previo
 * (barrido del 15-12-2026, hallazgo N2). Ahora:
 * <ul>
 *   <li>lo descomprimido por encima de {@link #MEMORIA_MAXIMA} va a un archivo
 *   temporal, no al heap;</li>
 *   <li>se leen como mucho {@link #PAGINAS_MAXIMAS} páginas, y</li>
 *   <li>el texto se corta en {@link #CARACTERES_MAXIMOS}: ni el estudio previo
 *   más largo se acerca, y quien lo usa (la extracción de datos, la búsqueda
 *   de correos) no necesita más.</li>
 * </ul>
 * El mensaje de error ya no repite el de PDFBox: describía su interior y no le
 * decía nada útil a quien cargó el archivo.
 */
@Component
public class PdfTextExtractor {

    private static final Logger log = LoggerFactory.getLogger(PdfTextExtractor.class);

    static final long MEMORIA_MAXIMA = 32L * 1024 * 1024;
    static final int PAGINAS_MAXIMAS = 300;
    static final int CARACTERES_MAXIMOS = 2_000_000;

    public String extraerTexto(byte[] contenido) {
        try (PDDocument documento = Loader.loadPDF(contenido, "", null, null,
                MemoryUsageSetting.setupMixed(MEMORIA_MAXIMA).streamCache)) {
            PDFTextStripper stripper = new PDFTextStripper();
            stripper.setEndPage(Math.min(documento.getNumberOfPages(), PAGINAS_MAXIMAS));
            TextoAcotado salida = new TextoAcotado(CARACTERES_MAXIMOS);
            try {
                stripper.writeText(documento, salida);
            } catch (TextoAcotado.Lleno lleno) {
                log.info("Texto del PDF cortado en {} caracteres.", CARACTERES_MAXIMOS);
            }
            return salida.toString();
        } catch (InvalidPasswordException e) {
            log.info("PDF con contraseña de apertura: no se lee.");
            throw new ConContrasena();
        } catch (IOException e) {
            log.info("PDF sin texto legible: {}", e.toString());
            throw new BusinessException(NO_SE_PUDO_LEER);
        }
    }

    private static final String NO_SE_PUDO_LEER = "No se pudo leer el contenido del PDF: está dañado o protegido con "
            + "contraseña. Vuelva a exportarlo y cárguelo de nuevo.";

    /** El PDF pide una contraseña para abrirse. Aparte, porque a quien lo cargó se le dice qué hacer con él. */
    public static class ConContrasena extends BusinessException {
        ConContrasena() {
            super(NO_SE_PUDO_LEER);
        }
    }

    /** Un {@link Writer} que deja de aceptar texto al llegar al tope. */
    static final class TextoAcotado extends Writer {

        /** Se lanza al llenarse; la extracción se detiene y se usa lo que haya. */
        static final class Lleno extends IOException {
            Lleno() {
                super("tope de caracteres alcanzado");
            }
        }

        private final StringBuilder texto = new StringBuilder();
        private final int tope;

        TextoAcotado(int tope) {
            this.tope = tope;
        }

        @Override
        public void write(char[] cbuf, int off, int len) throws IOException {
            int cabe = Math.min(len, tope - texto.length());
            texto.append(cbuf, off, Math.max(cabe, 0));
            if (cabe < len) {
                throw new Lleno();
            }
        }

        @Override
        public void flush() {
            // Nada que vaciar: todo queda en memoria.
        }

        @Override
        public void close() {
            // Nada que cerrar.
        }

        @Override
        public String toString() {
            return texto.toString();
        }
    }
}
