package co.sena.sicot.ia;

import co.sena.sicot.exception.BusinessException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.Locale;
import java.util.stream.Collectors;

/**
 * El único sitio donde un archivo cargado por Gestión se vuelve texto.
 *
 * <p>Dice también si el archivo traía texto o es una imagen, y si no se pudo
 * leer, por qué: hasta el 31-12-2026 la causa se perdía en el registro del
 * servidor y Gestión creía que el acta escaneada no traía la fecha de inicio.
 *
 * <p>El reconocimiento de texto en imágenes, cuando lo haya, entra aquí: donde
 * hoy se devuelve {@link Origen#IMAGEN} sin texto. Quien llama ya distingue los
 * dos orígenes y no tiene que cambiar.
 */
@Component
public class ExtraccionDeTexto {

    private static final Logger log = LoggerFactory.getLogger(ExtraccionDeTexto.class);

    /**
     * Menos letras que estas no son un documento: son la marca que deja la
     * aplicación con que se escaneó («Escaneado con CamScanner»), repetida en
     * cada hoja. Se cuentan sin los renglones repetidos.
     */
    private static final int LETRAS_MINIMAS = 40;

    public enum Origen {
        /** El archivo traía el texto escrito. */
        DIGITAL,
        /** Las hojas son imágenes: un escaneo o una foto. */
        IMAGEN,
        /** No se pudo abrir, o es de un tipo que no se lee. */
        ILEGIBLE
    }

    /**
     * @param texto  lo leído, o {@code null} si no se pudo
     * @param motivo por qué no se pudo leer, para seguir a «porque»: «es una
     *               imagen escaneada». {@code null} si sí se leyó
     */
    public record Lectura(String texto, Origen origen, String motivo) {
        public boolean leida() {
            return texto != null;
        }
    }

    private final PdfTextExtractor pdfTextExtractor;
    private final DocxTextExtractor docxTextExtractor;

    public ExtraccionDeTexto(PdfTextExtractor pdfTextExtractor, DocxTextExtractor docxTextExtractor) {
        this.pdfTextExtractor = pdfTextExtractor;
        this.docxTextExtractor = docxTextExtractor;
    }

    public Lectura leer(MultipartFile archivo) {
        String nombre = archivo.getOriginalFilename() == null ? ""
                : archivo.getOriginalFilename().toLowerCase(Locale.ROOT);
        boolean esPdf = nombre.endsWith(".pdf");
        if (!esPdf && !nombre.endsWith(".docx")) {
            return noLeida(archivo, Origen.ILEGIBLE, nombre.endsWith(".xlsx")
                    ? "es una hoja de Excel" : "no es un PDF ni un documento de Word");
        }
        byte[] contenido;
        try {
            contenido = archivo.getBytes();
        } catch (IOException e) {
            throw new UncheckedIOException("No se pudo leer el archivo cargado: " + archivo.getOriginalFilename(), e);
        }
        String texto;
        try {
            texto = esPdf ? pdfTextExtractor.extraerTexto(contenido) : docxTextExtractor.extraerTexto(contenido);
        } catch (PdfTextExtractor.ConContrasena e) {
            return noLeida(archivo, Origen.ILEGIBLE, "está protegido con contraseña");
        } catch (BusinessException e) {
            return noLeida(archivo, Origen.ILEGIBLE, "está dañado");
        }
        if (casiSinTexto(texto)) {
            return noLeida(archivo, Origen.IMAGEN,
                    esPdf ? "es una imagen escaneada" : "no se encontró texto escrito en él");
        }
        return new Lectura(texto, Origen.DIGITAL, null);
    }

    private static Lectura noLeida(MultipartFile archivo, Origen origen, String motivo) {
        log.info("No se leyó el texto de '{}': {}.", archivo.getOriginalFilename(), motivo);
        return new Lectura(null, origen, motivo);
    }

    private static boolean casiSinTexto(String texto) {
        if (texto == null || texto.isBlank()) {
            return true;
        }
        // Un solo renglón con el número del contrato ya sirve para algo.
        if (ExtraccionDeterminista.numeroDeContrato(texto) != null) {
            return false;
        }
        String sinRepetidos = texto.lines().map(String::strip).distinct().collect(Collectors.joining());
        return sinRepetidos.chars().filter(Character::isLetterOrDigit).limit(LETRAS_MINIMAS).count() < LETRAS_MINIMAS;
    }
}
