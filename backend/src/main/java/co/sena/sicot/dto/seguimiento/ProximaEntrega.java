package co.sena.sicot.dto.seguimiento;

import java.time.LocalDate;

/**
 * La próxima entrega acordada con el contratista (sub-paso 2.4) cuya fecha
 * todavía no pasa.
 *
 * <p>Es la fecha que alguien acordó, no una señal de que se haya entregado:
 * SICOT no marca las entregas como cumplidas.
 */
public record ProximaEntrega(int numero, LocalDate fecha, String descripcion) {
}
