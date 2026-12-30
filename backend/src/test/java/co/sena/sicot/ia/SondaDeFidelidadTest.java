package co.sena.sicot.ia;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.stream.Stream;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;

/**
 * La sonda de fidelidad como prueba: pares de notas y redacciones de los
 * cinco documentos, cada uno marcado fiel o infiel, en
 * {@code ia/sonda-fidelidad.tsv}. Hasta el 29-12-2026 la sonda se corría a
 * mano y se perdía con la máquina; así queda en el repositorio y cada caso
 * nuevo que el control falle se suma a la lista.
 */
class SondaDeFidelidadTest {

    private static final List<String> DATOS = List.of("CO1.PCCNTR.71204", "EVENTOS SUPERNOVA S.A.S.", "900123456-7",
            "RP-2026-0451");

    static Stream<Arguments> pares() throws IOException {
        try (InputStream in = SondaDeFidelidadTest.class.getResourceAsStream("/ia/sonda-fidelidad.tsv")) {
            String texto = new String(in.readAllBytes(), StandardCharsets.UTF_8);
            return texto.lines()
                    .filter(l -> !l.isBlank() && !l.startsWith("#"))
                    .map(l -> l.split("\t"))
                    .map(p -> Arguments.of(p[0], p[1], p[2]))
                    .toList()
                    .stream();
        }
    }

    @ParameterizedTest(name = "{0}: «{1}» → «{2}»")
    @MethodSource("pares")
    void cadaParSeJuzgaComoEstaMarcado(String marca, String notas, String redactado) {
        String motivo = FidelidadDeRedaccion.motivoDeInfidelidad(redactado, notas, DATOS);
        if (marca.equals("F")) {
            assertThat(motivo).as("una redacción fiel se descartó").isNull();
        } else {
            assertThat(motivo).as("una redacción infiel pasó como fiel").isNotNull();
        }
    }

    @Test
    void laSondaTieneCasosDeLasDosClases() throws IOException {
        List<String> marcas = pares().map(a -> (String) a.get()[0]).toList();
        assertThat(marcas).hasSizeGreaterThan(100).contains("F", "I").containsOnly("F", "I");
    }
}
