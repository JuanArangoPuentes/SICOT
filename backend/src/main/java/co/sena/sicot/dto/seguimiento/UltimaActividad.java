package co.sena.sicot.dto.seguimiento;

import java.time.Instant;

/** Lo último que hizo una persona en un contrato, según su auditoría. */
public record UltimaActividad(
        Long contratoId,
        Instant fecha,
        String accion,
        String descripcion
) {
}
