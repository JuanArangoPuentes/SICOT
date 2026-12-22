package co.sena.sicot.ia;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

import static org.assertj.core.api.Assertions.assertThat;

class ObservacionesSinModeloTest {

    @ParameterizedTest(name = "«{0}» → «{1}»")
    @CsvSource(delimiter = '|', value = {
            "Ninguna.               | Sin observaciones.",
            "sin observaciones      | Sin observaciones.",
            "N/A                    | Sin observaciones.",
            "No hay                 | Sin observaciones.",
            "todo bien              | Sin novedades.",
            "Sin novedad!           | Sin novedades.",
            "Recibido a satisfacción | Sin novedades."})
    @DisplayName("las fórmulas de siempre se escriben sin el modelo")
    void lasFormulasDeSiempre(String nota, String formal) {
        assertThat(ObservacionesSinModelo.formal(nota)).contains(formal);
    }

    @ParameterizedTest(name = "«{0}» va al modelo")
    @ValueSource(strings = {"ninguna, pero faltó una silla", "todo bien salvo el color de las mesas",
            "entregaron 26 unidades", "no hay pintura en dos mesas", ""})
    @DisplayName("una palabra más y la nota va al modelo como siempre")
    void unaPalabraMasVaAlModelo(String nota) {
        assertThat(ObservacionesSinModelo.formal(nota)).isEmpty();
    }
}
