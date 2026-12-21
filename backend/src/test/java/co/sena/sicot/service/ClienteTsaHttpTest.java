package co.sena.sicot.service;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.URI;
import java.time.Duration;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * El cliente HTTP real, contra un servidor local en 127.0.0.1: comprueba el
 * protocolo (POST, tipos de contenido) y los topes sin salir a la red.
 */
class ClienteTsaHttpTest {

    private HttpServer servidor;

    @AfterEach
    void apagar() {
        if (servidor != null) {
            servidor.stop(0);
        }
    }

    private URI servir(int estado, byte[] cuerpo, long demoraMs, AtomicReference<String> tipoRecibido)
            throws IOException {
        servidor = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        servidor.createContext("/tsr", intercambio -> {
            if (tipoRecibido != null) {
                tipoRecibido.set(intercambio.getRequestMethod() + " "
                        + intercambio.getRequestHeaders().getFirst("Content-Type"));
            }
            intercambio.getRequestBody().readAllBytes();
            try {
                Thread.sleep(demoraMs);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
            intercambio.sendResponseHeaders(estado, cuerpo.length == 0 ? -1 : cuerpo.length);
            try (OutputStream salida = intercambio.getResponseBody()) {
                salida.write(cuerpo);
            } catch (IOException e) {
                // El cliente ya se fue (prueba del tiempo de espera).
            }
        });
        servidor.start();
        return URI.create("http://127.0.0.1:" + servidor.getAddress().getPort() + "/tsr");
    }

    @Test
    void enviaUnPostRfc3161YDevuelveElCuerpo() throws Exception {
        AtomicReference<String> recibido = new AtomicReference<>();
        URI autoridad = servir(200, new byte[] {0x30, 0x03, 0x02, 0x01, 0x00}, 0, recibido);

        byte[] respuesta = new ClienteTsaHttp().enviar(autoridad, new byte[] {1, 2, 3}, Duration.ofSeconds(5));

        assertThat(respuesta).containsExactly(0x30, 0x03, 0x02, 0x01, 0x00);
        assertThat(recibido.get()).isEqualTo("POST application/timestamp-query");
    }

    @Test
    void unaRespuestaQueNoEs200EsUnError() throws Exception {
        URI autoridad = servir(503, new byte[0], 0, null);

        assertThatThrownBy(() -> new ClienteTsaHttp().enviar(autoridad, new byte[] {1}, Duration.ofSeconds(5)))
                .isInstanceOf(IOException.class).hasMessageContaining("503");
    }

    @Test
    void unaRespuestaDemasiadoGrandeEsUnError() throws Exception {
        URI autoridad = servir(200, new byte[ClienteTsaHttp.TAMANIO_MAXIMO + 10], 0, null);

        assertThatThrownBy(() -> new ClienteTsaHttp().enviar(autoridad, new byte[] {1}, Duration.ofSeconds(5)))
                .isInstanceOf(IOException.class).hasMessageContaining("supera");
    }

    @Test
    void unaAutoridadLentaSeCortaEnElTiempoDeEspera() throws Exception {
        URI autoridad = servir(200, new byte[] {1}, 3000, null);

        assertThatThrownBy(() -> new ClienteTsaHttp().enviar(autoridad, new byte[] {1}, Duration.ofMillis(200)))
                .isInstanceOf(IOException.class).hasMessageContaining("no respondió");
    }
}
