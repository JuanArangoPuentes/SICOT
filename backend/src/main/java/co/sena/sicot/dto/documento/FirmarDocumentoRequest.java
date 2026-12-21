package co.sena.sicot.dto.documento;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Lo que manda el supervisor para firmar un documento.
 *
 * <p>La contraseña va en el cuerpo y no en la URL a propósito: una URL queda
 * en los registros del proxy, en el historial del navegador y en los paneles
 * de depuración, y una contraseña ahí es exactamente lo que se quiere evitar
 * al pedirla.
 */
public record FirmarDocumentoRequest(
        /** La huella del borrador que el supervisor revisó. Ver {@code DocumentoController.firmar}. */
        String huellaRevisada,

        /**
         * Reautenticación en el instante de firmar (revisión del 16-12-2026): la
         * sesión abierta demuestra quién entró hace hasta 8 horas, no quién está
         * frente al teclado ahora mismo. Sin esto, un equipo con la sesión
         * abierta y sin bloquear dejaba firmar a cualquiera a nombre del
         * supervisor.
         */
        @NotBlank(message = "Escriba su contraseña para firmar.")
        @Size(max = 200, message = "La contraseña no puede superar 200 caracteres.")
        String contrasena
) {
}
