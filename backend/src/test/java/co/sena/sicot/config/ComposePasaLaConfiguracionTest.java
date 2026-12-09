package co.sena.sicot.config;

import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Set;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Toda variable de entorno que lee {@code application.properties} llega al
 * contenedor del backend.
 *
 * <p>Compose solo entrega al contenedor las variables que se nombran: el
 * {@code .env} le sirve para resolver las {@code ${…}} del archivo, nada más. Una
 * variable nueva en {@code application.properties} que nadie nombre en Compose
 * se puede escribir en el {@code .env} del servidor y no hace nada, sin error ni
 * aviso. Había quince así cuando se escribió esta prueba.
 */
class ComposePasaLaConfiguracionTest {

    /** El puerto lo fijan la imagen, su chequeo de salud y el proxy: cambiarlo solo aquí dejaría el backend sin entrada. */
    private static final Set<String> NO_SE_CONFIGURAN_DESDE_EL_ENV = Set.of("PORT");

    @Test
    void composeNombraTodaVariableQueLeeElBackend() throws IOException {
        Set<String> leidas = extraer("[$][{]([A-Z][A-Z0-9_]*)",
                Files.readString(Path.of("src/main/resources/application.properties")));
        // El despliegue del servidor suma los dos archivos (COMPOSE_FILE en su .env).
        Set<String> nombradas = extraer("(?m)^ {6}([A-Z][A-Z0-9_]*):",
                Files.readString(Path.of("../docker-compose.yml"))
                        + "\n" + Files.readString(Path.of("../docker-compose.prod.yml")));

        assertThat(leidas).as("application.properties se leyó bien").contains("JWT_SECRET", "DB_URL");
        leidas.removeAll(NO_SE_CONFIGURAN_DESDE_EL_ENV);
        leidas.removeAll(nombradas);
        assertThat(leidas)
                .as("Variables que el backend lee y Compose no le pasa: ponerlas en el .env no haría nada. "
                        + "Añádalas sin valor al servicio backend de docker-compose.yml")
                .isEmpty();
    }

    private static Set<String> extraer(String patron, String texto) {
        Set<String> nombres = new TreeSet<>();
        Matcher m = Pattern.compile(patron).matcher(texto);
        while (m.find()) {
            nombres.add(m.group(1));
        }
        return nombres;
    }
}
