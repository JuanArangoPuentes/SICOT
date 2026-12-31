package co.sena.sicot.dto.seguimiento;

import java.time.Instant;
import java.util.List;

/**
 * En qué parte del proceso va cada supervisor, contrato por contrato, tal como
 * lo consulta el Administrador.
 *
 * <p>Los contratos abiertos que todavía no tienen supervisor van aparte y no se
 * esconden: un contrato activo sin nadie que lo supervise es precisamente lo
 * primero que el Administrador tiene que ver.
 *
 * @param resumen          las cifras de todos los contratos, ya contadas.
 * @param ordenDeAtencion  los identificadores de los contratos, de lo que más
 *                         atención pide a lo que menos: primero los atrasados y,
 *                         a igual gravedad, el que lleva más días sin
 *                         movimiento. La pantalla y el informe lo siguen.
 * @param generadoEn instante de la consulta; el panel lo muestra para que nadie
 *                   confunda una foto de hace una hora con el estado de ahora.
 */
public record SeguimientoResponse(
        List<SupervisorSeguimiento> supervisores,
        List<ContratoSeguimiento> contratosSinSupervisor,
        ResumenDelSeguimiento resumen,
        List<Long> ordenDeAtencion,
        Instant generadoEn
) {
}
