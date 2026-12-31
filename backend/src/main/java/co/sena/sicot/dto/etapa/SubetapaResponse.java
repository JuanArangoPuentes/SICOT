package co.sena.sicot.dto.etapa;

import co.sena.sicot.entity.enums.EstadoSubetapa;

/**
 * @param documentosRequeridos lo que el supervisor debe cargar antes de cerrar
 *                             el paso, o {@code null}; hoy solo
 *                             {@code ACTA_FIRMADA_Y_ENVIO}
 * @param explicacion          qué es el sub-paso y dónde se consigue lo que
 *                             pide; {@code null} en los sub-pasos de los
 *                             contratos anteriores al proceso actual, que esa
 *                             tabla no conoce
 */
public record SubetapaResponse(
        Long id,
        String codigo,
        String nombre,
        String descripcion,
        EstadoSubetapa estado,
        String responsable,
        String documentosRequeridos,
        ExplicacionSubetapa explicacion
) {

    public SubetapaResponse(Long id, String codigo, String nombre, String descripcion, EstadoSubetapa estado,
                            String responsable, String documentosRequeridos) {
        this(id, codigo, nombre, descripcion, estado, responsable, documentosRequeridos, null);
    }

    public SubetapaResponse(Long id, String codigo, String nombre, String descripcion, EstadoSubetapa estado,
                            String responsable) {
        this(id, codigo, nombre, descripcion, estado, responsable, null, null);
    }
}
