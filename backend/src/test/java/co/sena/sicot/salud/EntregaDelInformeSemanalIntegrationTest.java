package co.sena.sicot.salud;

import co.sena.sicot.PruebaDeIntegracion;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.TestPropertySource;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Comparator;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * El camino de entrega completo, que era lo único del informe que nunca se
 * había ejecutado.
 *
 * <h2>El hueco que cierra</h2>
 * Había once pruebas sobre {@code redactar(...)} —el texto— y ninguna sobre
 * {@code enviarElSemanal()}, que es el método que corre de verdad los lunes:
 * calcula la ventana, redacta, escribe el archivo e intenta el correo. Y ese
 * método <b>atrapa todas las excepciones</b> a propósito, para no tumbar el
 * planificador que comparte con las purgas y el cierre de sesiones caducadas.
 *
 * <p>Esa combinación es la peligrosa: si algo de ahí dentro fallara, el lunes
 * no llegaría nada y lo único que quedaría es una línea en un log que nadie
 * mira. Exactamente la lección del 11-11-2026 que hizo nacer
 * {@link InformeParaElTecnico}.
 *
 * <p>Así que esta prueba comprueba el efecto OBSERVABLE: que el archivo del
 * informe aparezca y esté completo. El correo no se puede comprobar aquí —no
 * hay servidor SMTP en las pruebas— y la aritmética de la ventana la cubre
 * {@link SemanaDelInformeTest} con un calendario en la mano.
 */
@TestPropertySource(properties = "sicot.salud.informes-directorio=target/informes-de-prueba")
class EntregaDelInformeSemanalIntegrationTest extends PruebaDeIntegracion {

    private static final Path DIRECTORIO = Path.of("target", "informes-de-prueba");

    @Autowired
    private InformeSemanalDelServidor informe;

    @BeforeEach
    void dejarElDirectorioLimpio() throws IOException {
        if (Files.exists(DIRECTORIO)) {
            try (var rutas = Files.walk(DIRECTORIO)) {
                rutas.sorted(Comparator.reverseOrder()).forEach(r -> {
                    try {
                        Files.delete(r);
                    } catch (IOException e) {
                        throw new java.io.UncheckedIOException(e);
                    }
                });
            }
        }
    }

    @Test
    @DisplayName("el informe semanal se escribe entero, aunque no haya a quién mandarlo")
    void seEscribeElInformeAunqueNoHayaCorreo() throws IOException {
        // En el perfil de pruebas no hay destinatario ni SMTP. El informe tiene
        // que salir igual por los otros dos canales: eso es lo que impide que un
        // correo roto se lleve por delante la única constancia de lo que pasó.
        informe.enviarElSemanal();

        List<Path> archivos;
        try (var rutas = Files.list(DIRECTORIO)) {
            archivos = rutas.toList();
        }
        assertThat(archivos)
                .as("sin archivo, un correo caído deja la semana sin ninguna constancia")
                .hasSize(1);
        // El nombre lleva la fecha Y la hora al segundo. No es decorativo: si dos
        // informes compartieran nombre, el segundo borraría la constancia del
        // primero, que es justo lo que el canal del archivo existe para evitar.
        // Se comprueba el formato en vez de escribir dos y esperar un segundo.
        assertThat(archivos.getFirst().getFileName().toString())
                .matches("estado-\\d{8}-\\d{6}\\.txt");

        String texto = Files.readString(archivos.getFirst());
        assertThat(texto)
                .contains("SICOT · ESTADO DEL SERVIDOR")
                .contains("Semana del")
                .contains("EN UNA LÍNEA")
                .contains("1. QUIÉN ENTRÓ, DESDE DÓNDE Y CUÁNTO TIEMPO")
                .contains("2. INTENTOS DE ENTRAR SIN PERMISO")
                .contains("3. ¿ESTUVO LENTO?")
                .contains("4. RESPALDO Y ESPACIO")
                .contains("LO QUE ESTE INFORME NO DICE");
    }

    @Test
    @DisplayName("una semana sin datos no produce un informe vacío: dice que no hay datos")
    void unaSemanaSinDatosLoDice() throws IOException {
        // La clase base vacía las tablas, así que la semana informada está
        // vacía de verdad. El informe no puede salir en blanco ni con ceros que
        // se lean como «todo bien».
        informe.enviarElSemanal();

        try (var rutas = Files.list(DIRECTORIO)) {
            String texto = Files.readString(rutas.toList().getFirst());
            assertThat(texto)
                    .contains("No hay NINGÚN dato de esta semana")
                    .contains("Eso no significa que no pasara nada");
        }
    }

}
