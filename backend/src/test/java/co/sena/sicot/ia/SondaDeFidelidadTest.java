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

    /**
     * Las notas copiadas tal cual siempre son fieles, también si terminan en
     * una palabra que las comprobaciones miran con la siguiente («pendiente»,
     * «sin», «ninguna», «no hubo»): los supervisores escriben a medias, y una
     * comprobación que mira una palabra de más no puede caerse ni descartar el
     * texto del propio supervisor. Lo pidió la prueba de mutación del
     * 30-12-2026, que dejaba vivos los mutantes de esos límites.
     */
    @Test
    void lasNotasCopiadasTalCualSonFieles() throws IOException {
        List<String> notas = new java.util.ArrayList<>(pares().map(a -> (String) a.get()[1]).distinct().toList());
        notas.addAll(List.of("la firma, pendiente", "en la bodega hay ausencia", "quejas, ninguna",
                "la factura falta", "llegaron sin", "no hubo", "no hubo prórroga ni", "quedan por", "el 2do",
                "se revisó el 10mo piso", "no llegó a", "fuera de", "llegó tarde", "hay carencia de",
                "falta la", "pendiente la", "ninguna", "sin embargo", "no se"));
        for (String n : notas) {
            assertThat(FidelidadDeRedaccion.motivoDeInfidelidad(n, n, DATOS)).as(n).isNull();
        }
    }

    @Test
    void laSondaTieneCasosDeLasDosClases() throws IOException {
        List<String> marcas = pares().map(a -> (String) a.get()[0]).toList();
        assertThat(marcas).hasSizeGreaterThan(100).contains("F", "I").containsOnly("F", "I");
    }
}
