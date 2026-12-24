package co.sena.sicot;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.util.zip.GZIPInputStream;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Las respuestas JSON salen comprimidas cuando el cliente lo admite.
 *
 * <h2>El problema que cubre</h2>
 * El proxy pasa /api/* sin tocarlo y el nginx del frontend solo comprime sus
 * propios archivos, así que la API viajaba entera: con 20 contratos de un
 * supervisor, el avance del Administrador pesaba 160 KB y comprimido pesa
 * 7,4 KB (medido el 24-12-2026). La compresión la hace Tomcat con
 * {@code server.compression.*} en application.properties.
 *
 * <h2>Por qué Tomcat de verdad y no MockMvc</h2>
 * La compresión es del conector de Tomcat. MockMvc no pasa por él y esta prueba
 * saldría en verde con la propiedad o sin ella.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class CompresionDeRespuestasIntegrationTest extends PruebaDeIntegracion {

    @LocalServerPort
    private int puerto;

    private final HttpClient http = HttpClient.newHttpClient();
    @Autowired
    private ObjectMapper json;

    @Test
    void unaRespuestaJsonGrandeSaleComprimidaYSeLeeIgual() throws Exception {
        HttpResponse<byte[]> comprimida = pedir("/v3/api-docs", null, true);
        HttpResponse<byte[]> entera = pedir("/v3/api-docs", null, false);

        assertThat(comprimida.statusCode()).isEqualTo(200);
        assertThat(comprimida.headers().firstValue("Content-Encoding")).hasValue("gzip");
        // Lo que llega, descomprimido, es exactamente lo mismo que sin comprimir.
        String descomprimida = descomprimir(comprimida.body());
        assertThat(json.readTree(descomprimida)).isEqualTo(json.readTree(entera.body()));
        // Y el ahorro es el que justificó el cambio, no un par de bytes.
        assertThat(comprimida.body().length).isLessThan(entera.body().length / 4);
    }

    @Test
    void sinAcceptEncodingSaleSinComprimir() throws Exception {
        // Un cliente que no lo pide (un script con curl sin --compressed, el
        // MCP de una versión vieja) tiene que seguir leyendo JSON plano.
        HttpResponse<byte[]> respuesta = pedir("/v3/api-docs", null, false);

        assertThat(respuesta.headers().firstValue("Content-Encoding")).isEmpty();
        assertThat(json.readTree(respuesta.body()).has("paths")).isTrue();
    }

    @Test
    void lasRutasAutenticadasTambienSalenComprimidas() throws Exception {
        String token = entrar("administrador@soy.sena.edu.co", "Admin123*");

        HttpResponse<byte[]> respuesta = pedir("/api/registros", token, true);

        assertThat(respuesta.statusCode()).isEqualTo(200);
        assertThat(respuesta.headers().firstValue("Content-Encoding")).hasValue("gzip");
        assertThat(json.readTree(descomprimir(respuesta.body())).isContainer()).isTrue();
    }

    private HttpResponse<byte[]> pedir(String ruta, String token, boolean admiteGzip) throws Exception {
        HttpRequest.Builder peticion = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + puerto + ruta)).GET();
        if (token != null) peticion.header("Authorization", "Bearer " + token);
        if (admiteGzip) peticion.header("Accept-Encoding", "gzip");
        return http.send(peticion.build(), HttpResponse.BodyHandlers.ofByteArray());
    }

    private String entrar(String correo, String clave) throws Exception {
        HttpRequest peticion = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + puerto + "/api/auth/login"))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(
                        "{\"email\":\"%s\",\"password\":\"%s\"}".formatted(correo, clave)))
                .build();
        HttpResponse<String> respuesta = http.send(peticion, HttpResponse.BodyHandlers.ofString());
        assertThat(respuesta.statusCode()).isEqualTo(200);
        JsonNode cuerpo = json.readTree(respuesta.body());
        return cuerpo.get("token").asString();
    }

    private static String descomprimir(byte[] gzip) throws IOException {
        try (GZIPInputStream entrada = new GZIPInputStream(new ByteArrayInputStream(gzip))) {
            return new String(entrada.readAllBytes(), StandardCharsets.UTF_8);
        }
    }
}
