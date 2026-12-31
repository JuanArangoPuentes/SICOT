package co.sena.sicot.dto.seguimiento;

import java.time.LocalDate;

/**
 * Las cifras con que empieza el avance de los supervisores, ya contadas.
 *
 * <p>Las cuenta el servidor porque salen en dos sitios —la pantalla del
 * Administrador y el informe en PDF que se lleva a una reunión— y tienen que
 * ser las mismas en los dos.
 *
 * @param corte               día al que corresponden las cifras, en la hora del Centro
 * @param frase               el resumen en una frase, listo para leer
 * @param activos             contratos activos: la suma de los cuatro siguientes
 * @param suspendidos         no se evalúan contra el plazo; se cuentan aparte
 * @param borradores          igual: todavía no están activos
 * @param pasosSinDocumento   sub-pasos cerrados sin el documento que los respalda
 */
public record ResumenDelSeguimiento(
        LocalDate corte,
        String frase,
        long activos,
        long aTiempo,
        long enRiesgo,
        long atrasados,
        long sinDatos,
        long suspendidos,
        long borradores,
        long sinSupervisor,
        long supervisoresSinFirma,
        long pasosSinDocumento
) {
}
