package co.sena.sicot.ia;

import java.util.Optional;
import java.util.Set;

/**
 * Las notas del supervisor que no hace falta mandar a redactar: «sin
 * observaciones», «ninguna», «todo bien», «sin novedad».
 *
 * <h2>Por qué existe (ADR-023)</h2>
 * Redactar las observaciones de un documento es la única llamada al modelo que
 * queda al generar los cuatro documentos del supervisor, y en el portátil del
 * Centro cuesta minutos. Cuando la nota es «ninguna», esos minutos producían
 * «No se registran observaciones.»: lo mismo que se escribe aquí, sin esperar y
 * sin el riesgo de que el modelo añada algo (ver {@code FidelidadDeRedaccion}).
 *
 * <p>Solo se reconocen notas que son exactamente una de estas frases: una
 * palabra más («ninguna, pero faltó una silla») y la nota va al modelo como
 * siempre. Ninguna de las dos fórmulas afirma más de lo que dice la nota.
 */
final class ObservacionesSinModelo {

    static final String SIN_OBSERVACIONES = "Sin observaciones.";
    static final String SIN_NOVEDADES = "Sin novedades.";

    private static final Set<String> NINGUNA = PreguntaNormalizada.normalizarTodas(
            "sin observaciones", "sin observación", "ninguna", "ninguno", "ninguna observación",
            "no hay observaciones", "no hay", "no tengo observaciones", "nada", "n/a", "na", "no aplica",
            "ninguna en particular", "sin comentarios", "ningún comentario");

    private static final Set<String> SIN_NOVEDAD = PreguntaNormalizada.normalizarTodas(
            "sin novedad", "sin novedades", "ninguna novedad", "todo bien", "todo ok", "todo okay", "todo en orden",
            "todo conforme", "todo correcto", "todo normal", "sin problemas", "ningún problema", "todo salió bien",
            "conforme", "a satisfacción", "recibido a satisfacción", "todo a satisfacción");

    private ObservacionesSinModelo() {
    }

    /** La observación formal que equivale a la nota, si la nota es una de las fórmulas de siempre. */
    static Optional<String> formal(String notas) {
        String n = PreguntaNormalizada.normalizar(notas);
        if (NINGUNA.contains(n)) {
            return Optional.of(SIN_OBSERVACIONES);
        }
        if (SIN_NOVEDAD.contains(n)) {
            return Optional.of(SIN_NOVEDADES);
        }
        return Optional.empty();
    }
}
