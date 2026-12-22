package co.sena.sicot.ia;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

class GlosarioTest {

    /**
     * La copia en los recursos es la que lee el Copiloto; el original es el que
     * lee la gente. Si alguien edita uno solo, el Copiloto contestaría con una
     * definición que la documentación ya no dice.
     */
    @Test
    @DisplayName("la copia del glosario en los recursos es idéntica a docs/producto/GLOSARIO.md")
    void laCopiaEsIdenticaAlOriginal() throws IOException {
        Path original = Path.of("..", "docs", "producto", "GLOSARIO.md");
        assumeTrue(Files.exists(original), "solo se puede comparar con el repositorio entero");
        Path copia = Path.of("src", "main", "resources", "copiloto", "glosario.md");

        assertThat(Files.mismatch(original, copia))
                .as("Copie docs/producto/GLOSARIO.md en backend/src/main/resources/copiloto/glosario.md")
                .isEqualTo(-1L);
    }

    @Test
    @DisplayName("cada término se encuentra por su nombre, su sigla y su otra forma")
    void cadaTerminoSeEncuentraPorTodasSusFormas() {
        Map<String, Glosario.Termino> g = Glosario.cargar();

        assertThat(g.get("cdp").nombre()).isEqualTo("CDP (certificado de disponibilidad presupuestal)");
        assertThat(g.get("certificado de disponibilidad presupuestal")).isEqualTo(g.get("cdp"));
        assertThat(g.get("rp")).isEqualTo(g.get("crp"));
        assertThat(g.get("gccon f 030")).isEqualTo(g.get("informe final de supervision"));
        assertThat(g.get("secop ii").definicion()).startsWith("Plataforma pública donde se publica el contrato")
                .doesNotContain("\n");
    }

    @Test
    @DisplayName("las claves salen de la sigla, del paréntesis, de la raya y de «, o»")
    void lasClavesDeUnNombre() {
        assertThat(Glosario.claves("CRP (Certificado de Registro Presupuestal), o RP"))
                .containsExactlyInAnyOrder("rp", "certificado de registro presupuestal", "crp");
        assertThat(Glosario.claves("GCCON-F-031 — Informe de Supervisión"))
                .containsExactlyInAnyOrder("gccon f 031", "informe de supervision");
    }
}
