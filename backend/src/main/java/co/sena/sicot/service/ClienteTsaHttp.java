package co.sena.sicot.service;

import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.InputStream;
import java.net.ProxySelector;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.time.Duration;

/**
 * Envía la petición de sello por HTTP, como dice RFC 3161 §3.4: POST con
 * {@code application/timestamp-query}, respuesta {@code application/timestamp-reply}.
 *
 * <p>Con tiempo de espera para conectar y para responder, y un tope al tamaño
 * de la respuesta: un token de sello pesa unos pocos KB, y una autoridad mal
 * configurada (o una dirección que no es una autoridad) no debe poder llenar
 * la memoria del backend.
 */
@Component
public class ClienteTsaHttp implements ClienteTsa {

    /** Un token con su cadena de certificados ronda 2–8 KB; 256 KB es holgado. */
    static final int TAMANIO_MAXIMO = 256 * 1024;

    @Override
    public byte[] enviar(URI autoridad, byte[] peticion, Duration tiempoDeEspera) throws IOException {
        HttpClient cliente = HttpClient.newBuilder()
                .connectTimeout(tiempoDeEspera)
                .proxy(ProxySelector.getDefault())
                .followRedirects(HttpClient.Redirect.NEVER)
                .build();
        HttpRequest solicitud = HttpRequest.newBuilder(autoridad)
                .timeout(tiempoDeEspera)
                .header("Content-Type", "application/timestamp-query")
                .header("Accept", "application/timestamp-reply")
                .POST(HttpRequest.BodyPublishers.ofByteArray(peticion))
                .build();
        HttpResponse<InputStream> respuesta;
        try {
            respuesta = cliente.send(solicitud, HttpResponse.BodyHandlers.ofInputStream());
        } catch (HttpTimeoutException e) {
            throw new IOException("La autoridad de sellado no respondió en " + tiempoDeEspera.toMillis() + " ms.", e);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IOException("Se interrumpió la espera del sello de tiempo.", e);
        }
        try (InputStream cuerpo = respuesta.body()) {
            if (respuesta.statusCode() != 200) {
                throw new IOException("La autoridad de sellado respondió HTTP " + respuesta.statusCode() + ".");
            }
            byte[] leido = cuerpo.readNBytes(TAMANIO_MAXIMO + 1);
            if (leido.length > TAMANIO_MAXIMO) {
                throw new IOException("La respuesta de la autoridad de sellado supera " + TAMANIO_MAXIMO + " bytes.");
            }
            return leido;
        }
    }
}
