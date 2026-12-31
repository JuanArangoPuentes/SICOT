package co.sena.sicot.ia;

import org.junit.jupiter.api.Test;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** La foto del teléfono, lista para una celda del informe: liviana, derecha y en JPEG. */
class FotosDeEvidenciaTest {

    /** Mitad izquierda roja y mitad derecha azul: al girarla se ve a dónde fue cada una. */
    private static byte[] rojoYAzul(int ancho, int alto, String formato) throws IOException {
        BufferedImage img = new BufferedImage(ancho, alto, BufferedImage.TYPE_INT_RGB);
        var g = img.createGraphics();
        g.setColor(Color.RED);
        g.fillRect(0, 0, ancho / 2, alto);
        g.setColor(Color.BLUE);
        g.fillRect(ancho / 2, 0, ancho - ancho / 2, alto);
        g.dispose();
        ByteArrayOutputStream salida = new ByteArrayOutputStream();
        ImageIO.write(img, formato, salida);
        return salida.toByteArray();
    }

    /** El mismo JPEG con un bloque EXIF que solo dice cómo se sostenía el teléfono. */
    private static byte[] conOrientacion(byte[] jpeg, int orientacion) {
        byte[] exif = {(byte) 0xFF, (byte) 0xE1, 0, 34, 'E', 'x', 'i', 'f', 0, 0,
                'M', 'M', 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, (byte) orientacion, 0, 0,
                0, 0, 0, 0};
        ByteArrayOutputStream salida = new ByteArrayOutputStream();
        salida.write(jpeg, 0, 2);
        salida.write(exif, 0, exif.length);
        salida.write(jpeg, 2, jpeg.length - 2);
        return salida.toByteArray();
    }

    private static Color color(BloqueDocumento.Foto foto, int x, int y) throws IOException {
        return new Color(ImageIO.read(new ByteArrayInputStream(foto.jpeg())).getRGB(x, y));
    }

    @Test
    void unaFotoGrandeSeReduceA1200PixelesConSuProporcion() throws Exception {
        BloqueDocumento.Foto foto = FotosDeEvidencia.reducir(rojoYAzul(4000, 3000, "jpg"));
        assertThat(foto.ancho()).isEqualTo(1200);
        assertThat(foto.alto()).isEqualTo(900);
        assertThat(foto.jpeg()).hasSizeLessThan(200_000).startsWith((byte) 0xFF, (byte) 0xD8);
    }

    @Test
    void unaFotoPequenaNoSeAgrandaYUnPngSaleEnJpeg() throws Exception {
        BloqueDocumento.Foto foto = FotosDeEvidencia.reducir(rojoYAzul(300, 200, "png"));
        assertThat(foto.ancho()).isEqualTo(300);
        assertThat(foto.jpeg()).startsWith((byte) 0xFF, (byte) 0xD8);
    }

    @Test
    void laFotoTomadaConElTelefonoVerticalSaleDerecha() throws Exception {
        byte[] jpeg = rojoYAzul(400, 200, "jpg");
        // 6: hay que girarla 90° a la derecha; lo que estaba a la izquierda queda arriba.
        BloqueDocumento.Foto derecha = FotosDeEvidencia.reducir(conOrientacion(jpeg, 6));
        assertThat(new int[]{derecha.ancho(), derecha.alto()}).containsExactly(200, 400);
        assertThat(color(derecha, 100, 50).getRed()).isGreaterThan(200);
        assertThat(color(derecha, 100, 350).getBlue()).isGreaterThan(200);
        // 8: al revés, lo de la izquierda queda abajo.
        assertThat(color(FotosDeEvidencia.reducir(conOrientacion(jpeg, 8)), 100, 350).getRed()).isGreaterThan(200);
        // 3: de cabeza, lo de la izquierda pasa a la derecha.
        assertThat(color(FotosDeEvidencia.reducir(conOrientacion(jpeg, 3)), 350, 100).getRed()).isGreaterThan(200);
    }

    @Test
    void loQueNoEsUnaImagenLoDice() {
        assertThatThrownBy(() -> FotosDeEvidencia.reducir("%PDF-1.4".getBytes())).isInstanceOf(IOException.class);
    }
}
