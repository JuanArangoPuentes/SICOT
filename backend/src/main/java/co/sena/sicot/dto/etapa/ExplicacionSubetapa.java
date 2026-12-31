package co.sena.sicot.dto.etapa;

/**
 * Qué es un sub-paso, para qué sirve y dónde se consigue lo que pide, en
 * palabras llanas.
 *
 * <p>Viaja con el sub-paso y no aparte para que la pantalla la muestre en el
 * mismo sitio donde está el botón que lo cierra. Hasta el 31-12-2026 solo la
 * daba el Copiloto si se le preguntaba, y la fila del sub-paso repetía el
 * título: «Verificación de planillas PILA para recepción», sin decir qué es la
 * PILA ni dónde se consulta.
 *
 * @param queEs       qué se hace en el sub-paso
 * @param paraQue     qué deja hecho y qué depende de él
 * @param deDondeSale dónde se consigue lo que se verifica fuera de SICOT, o
 *                    {@code null} si el sub-paso no pide nada de fuera
 */
public record ExplicacionSubetapa(String queEs, String paraQue, String deDondeSale) {
}
