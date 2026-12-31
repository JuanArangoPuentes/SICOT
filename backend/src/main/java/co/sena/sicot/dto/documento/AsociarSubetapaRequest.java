package co.sena.sicot.dto.documento;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;

/** El sub-paso al que el supervisor asocia un documento que ya estaba cargado en el contrato. */
public record AsociarSubetapaRequest(
        @NotNull(message = "Indique el sub-paso al que corresponde el documento.")
        @Positive(message = "El sub-paso indicado no es válido.")
        Long subetapaId
) {
}
