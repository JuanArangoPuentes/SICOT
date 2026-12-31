package co.sena.sicot.ia;

import com.drew.imaging.ImageMetadataReader;
import com.drew.imaging.ImageProcessingException;
import com.drew.metadata.MetadataException;
import com.drew.metadata.exif.ExifIFD0Directory;

import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageReadParam;
import javax.imageio.ImageReader;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.stream.ImageInputStream;
import javax.imageio.stream.ImageOutputStream;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.geom.AffineTransform;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.Iterator;

/**
 * Prepara una foto del expediente para ir dentro de un documento.
 *
 * <p>La foto de un teléfono pesa entre 3 y 12 MB y en la celda mide cinco
 * centímetros: incrustada tal cual, un informe con ocho pasaría del tope de lo
 * que el SECOP II deja cargar. A 1200 píxeles de lado se ve nítida impresa y
 * pesa unos 200 KB. La original sigue intacta en el expediente.
 */
final class FotosDeEvidencia {

    /** Lado mayor de la foto dentro del documento, en píxeles. */
    static final int LADO_MAXIMO = 1200;
    private static final float CALIDAD = 0.82f;

    private FotosDeEvidencia() {
    }

    /** La foto reducida, derecha y en JPEG. Lanza si los bytes no son una imagen que se pueda leer. */
    static BloqueDocumento.Foto reducir(byte[] original) throws IOException {
        BufferedImage leida = leer(original);
        BufferedImage derecha = dibujar(leida, orientacion(original));
        return new BloqueDocumento.Foto(jpeg(derecha), derecha.getWidth(), derecha.getHeight());
    }

    /**
     * Lee la imagen ya submuestreada: una foto de 48 megapíxeles abierta entera
     * ocupa unos 150 MB de memoria, y son hasta ocho por informe.
     */
    private static BufferedImage leer(byte[] original) throws IOException {
        try (ImageInputStream entrada = ImageIO.createImageInputStream(new ByteArrayInputStream(original))) {
            Iterator<ImageReader> lectores = ImageIO.getImageReaders(entrada);
            if (!lectores.hasNext()) {
                throw new IOException("Formato de imagen no reconocido.");
            }
            ImageReader lector = lectores.next();
            try {
                lector.setInput(entrada, true, true);
                int salto = Math.max(1, Math.max(lector.getWidth(0), lector.getHeight(0)) / (2 * LADO_MAXIMO));
                ImageReadParam parametros = lector.getDefaultReadParam();
                parametros.setSourceSubsampling(salto, salto, 0, 0);
                return lector.read(0, parametros);
            } finally {
                lector.dispose();
            }
        }
    }

    /**
     * Cómo sostenía el teléfono quien la tomó (etiqueta «Orientation» del EXIF,
     * de 1 a 8). El JPEG nuevo no lleva EXIF: sin aplicarla, las fotos
     * verticales saldrían acostadas en el informe.
     */
    private static int orientacion(byte[] original) {
        try {
            ExifIFD0Directory exif = ImageMetadataReader.readMetadata(new ByteArrayInputStream(original))
                    .getFirstDirectoryOfType(ExifIFD0Directory.class);
            return exif != null && exif.containsTag(ExifIFD0Directory.TAG_ORIENTATION)
                    ? exif.getInt(ExifIFD0Directory.TAG_ORIENTATION) : 1;
        } catch (ImageProcessingException | IOException | MetadataException | RuntimeException e) {
            return 1;
        }
    }

    private static BufferedImage dibujar(BufferedImage leida, int orientacion) {
        double escala = Math.min(1d, (double) LADO_MAXIMO / Math.max(leida.getWidth(), leida.getHeight()));
        double w = leida.getWidth() * escala;
        double h = leida.getHeight() * escala;
        boolean acostada = orientacion >= 5 && orientacion <= 8;
        int ancho = Math.max(1, (int) Math.round(acostada ? h : w));
        int alto = Math.max(1, (int) Math.round(acostada ? w : h));
        AffineTransform t = switch (orientacion) {
            case 2 -> new AffineTransform(-1, 0, 0, 1, w, 0);
            case 3 -> new AffineTransform(-1, 0, 0, -1, w, h);
            case 4 -> new AffineTransform(1, 0, 0, -1, 0, h);
            case 5 -> new AffineTransform(0, 1, 1, 0, 0, 0);
            case 6 -> new AffineTransform(0, 1, -1, 0, h, 0);
            case 7 -> new AffineTransform(0, -1, -1, 0, h, w);
            case 8 -> new AffineTransform(0, -1, 1, 0, 0, w);
            default -> new AffineTransform();
        };
        t.scale(escala, escala);
        // RGB sin transparencia: el JPEG no la admite, y un PNG con fondo
        // transparente saldría negro.
        BufferedImage destino = new BufferedImage(ancho, alto, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = destino.createGraphics();
        try {
            g.setColor(Color.WHITE);
            g.fillRect(0, 0, ancho, alto);
            g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
            g.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
            g.drawImage(leida, t, null);
        } finally {
            g.dispose();
        }
        return destino;
    }

    private static byte[] jpeg(BufferedImage imagen) throws IOException {
        ImageWriter escritor = ImageIO.getImageWritersByFormatName("jpg").next();
        ByteArrayOutputStream salida = new ByteArrayOutputStream();
        try (ImageOutputStream destino = ImageIO.createImageOutputStream(salida)) {
            escritor.setOutput(destino);
            ImageWriteParam parametros = escritor.getDefaultWriteParam();
            parametros.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
            parametros.setCompressionQuality(CALIDAD);
            escritor.write(null, new IIOImage(imagen, null, null), parametros);
        } finally {
            escritor.dispose();
        }
        return salida.toByteArray();
    }
}
