package co.sena.sicot.dto.seguimiento;

import co.sena.sicot.dto.cronograma.CronogramaResponse;
import co.sena.sicot.dto.etapa.EtapaResponse;
import co.sena.sicot.dto.etapa.SubetapaResponse;
import co.sena.sicot.entity.enums.EstadoContrato;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/**
 * Cómo va un contrato: dónde está dentro de GCCON-P-010, cómo va contra su
 * plazo, qué documentos tiene y qué fue lo último que pasó.
 *
 * @param cronograma       el mismo cálculo que ve el supervisor en su panel y
 *                         que evalúa el motor (ver {@code Cronograma}).
 * @param etapaActual      número de la primera etapa sin cerrar; {@code null}
 *                         si el flujo está completo.
 * @param subetapaEnCurso  la subetapa en la que está trabajando el supervisor;
 *                         {@code null} si no hay ninguna en curso.
 * @param etapas           las seis etapas con sus subetapas, para el detalle.
 * @param ultimaActividad  lo último que hizo una persona en el contrato, sin
 *                         los avisos automáticos de SICOT; {@code null} si nadie
 *                         ha hecho nada en él.
 * @param diasSinMovimiento días calendario desde esa última actividad, en la
 *                         hora del Centro; {@code null} si no hay ninguna.
 * @param entregasAcordadas cuántas fechas de entrega se acordaron con el
 *                         contratista (sub-paso 2.4).
 * @param proximaEntrega   la primera de ellas que no ha pasado, o {@code null}
 *                         si no hay ninguna o todas pasaron.
 * @param queFalta         lo que hay pendiente ahora mismo, en frases cortas y
 *                         de lo más urgente a lo menos; vacía si no falta nada.
 */
public record ContratoSeguimiento(
        Long id,
        String numeroContrato,
        String objeto,
        String contratista,
        EstadoContrato estado,
        BigDecimal valor,
        LocalDate fechaInicio,
        LocalDate fechaFin,
        CronogramaResponse cronograma,
        long subetapasCompletadas,
        long subetapasTotales,
        Integer etapaActual,
        String etapaActualNombre,
        SubetapaResponse subetapaEnCurso,
        List<EtapaResponse> etapas,
        List<DocumentoResumen> documentos,
        long alertasSinLeer,
        UltimaActividad ultimaActividad,
        Long diasSinMovimiento,
        int entregasAcordadas,
        ProximaEntrega proximaEntrega,
        List<String> queFalta
) {
}
