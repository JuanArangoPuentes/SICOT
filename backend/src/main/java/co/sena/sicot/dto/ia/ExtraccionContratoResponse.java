package co.sena.sicot.dto.ia;

import co.sena.sicot.ia.ReconocedorDeDocumento;

import java.util.List;

/**
 * Campos que la IA propone extraer del documento cargado por Gestión.
 * Son una PROPUESTA — el usuario los revisa, corrige y confirma antes de que
 * se cree el contrato real (POST /api/contratos). Ningún campo se persiste
 * desde aquí.
 *
 * <p>Los cinco últimos salen del acto de designación (GCCON-F-032) y del acta
 * de inicio, que son los documentos con que el contrato entra de verdad al
 * proceso del supervisor (ver docs/producto/LISTA_CHEQUEO_ALEX.md).
 *
 * @param telefonoContratista no lo trae ningún documento del contrato: sale del
 *                             registro de proveedores del SECOP II
 * @param plazo                el plazo PACTADO, como lo escribe el acta: «Tres
 *                             (03) meses». No es la diferencia entre las
 *                             fechas, que el redactor solo deduce cuando es un
 *                             número exacto de meses
 * @param fechaAprobacionGarantias cuándo aprobó la entidad las garantías. Los
 *                             dos los piden el Informe GCCON-F-031, el Acta
 *                             GIL-F-010 y la certificación, que antes los
 *                             pedían a mano CADA VEZ aunque son del contrato y
 *                             vienen en el acta que SICOT ya lee
 * @param completadoDesdeSecop los campos que el documento no traía y se
 *                             tomaron de los datos abiertos del SECOP II; el
 *                             formulario los señala para que Gestión sepa de
 *                             dónde vino cada dato
 * @param fechaRegistroPresupuestal la que el acta escribe junto al número
 *                             («123726 del 14/10/2026»)
 * @param documentos           qué es cada archivo recibido, en el orden en que
 *                             llegaron, también los que no se pudieron leer
 * @param diferenciasConSecop  datos del documento que no coinciden con los que
 *                             publica el SECOP II. Manda el documento; la
 *                             pantalla enseña los dos y decide la persona
 * @param consultaSecop        cómo le fue a la consulta de los datos abiertos
 */
public record ExtraccionContratoResponse(
        String idContrato,
        String objeto,
        String proveedor,
        String nit,
        String representanteLegal,
        String valor,
        String vigenciaInicio,
        String vigenciaFin,
        String lugarEjecucion,
        String registroPresupuestal,
        String tipoContrato,
        String enlaceSecop,
        String supervisorDesignado,
        String apoyoSupervision,
        String fechaDesignacion,
        String correoContratista,
        String telefonoContratista,
        String plazo,
        String fechaAprobacionGarantias,
        String fechaRegistroPresupuestal,
        List<String> completadoDesdeSecop,
        List<DocumentoLeido> documentos,
        List<Diferencia> diferenciasConSecop,
        ConsultaSecop consultaSecop
) {

    /**
     * Qué es un archivo cargado y si sirvió.
     *
     * @param codigo      el del formato institucional, si lo trae impreso
     * @param leido       si se pudo leer su texto
     * @param motivo      por qué no se leyó o no aportó nada, para seguir a
     *                    «porque»; {@code null} si no hay nada que explicar
     * @param aportaDatos si de él salió algún dato del contrato
     */
    public record DocumentoLeido(String nombre, ReconocedorDeDocumento.Tipo tipo, String codigo, String version,
                                 boolean leido, String motivo, boolean aportaDatos) {
    }

    /** Un mismo dato, como lo escribe el documento y como lo publica el SECOP II. */
    public record Diferencia(String campo, String documento, String secop) {
    }

    /** Por qué hay, o no hay, datos del SECOP II en la respuesta. */
    public enum ConsultaSecop {
        CONSULTADO,
        /** El SECOP II todavía no publica ese contrato en sus datos abiertos. */
        NO_PUBLICADO,
        /** datos.gov.co no respondió. */
        SIN_CONEXION,
        /** No se consultó: no hay un número de contrato con el que preguntar. */
        SIN_NUMERO
    }

    public ExtraccionContratoResponse {
        completadoDesdeSecop = completadoDesdeSecop == null ? List.of() : List.copyOf(completadoDesdeSecop);
        documentos = documentos == null ? List.of() : List.copyOf(documentos);
        diferenciasConSecop = diferenciasConSecop == null ? List.of() : List.copyOf(diferenciasConSecop);
        consultaSecop = consultaSecop == null ? ConsultaSecop.SIN_NUMERO : consultaSecop;
    }

    /** Lo que se lee de un documento, antes de mirar el SECOP II. */
    public ExtraccionContratoResponse(String idContrato, String objeto, String proveedor, String nit,
                                      String representanteLegal, String valor, String vigenciaInicio,
                                      String vigenciaFin, String lugarEjecucion, String registroPresupuestal,
                                      String tipoContrato, String enlaceSecop, String supervisorDesignado,
                                      String apoyoSupervision, String fechaDesignacion, String correoContratista,
                                      String telefonoContratista, String plazo, String fechaAprobacionGarantias,
                                      String fechaRegistroPresupuestal) {
        this(idContrato, objeto, proveedor, nit, representanteLegal, valor, vigenciaInicio, vigenciaFin,
                lugarEjecucion, registroPresupuestal, tipoContrato, enlaceSecop, supervisorDesignado,
                apoyoSupervision, fechaDesignacion, correoContratista, telefonoContratista, plazo,
                fechaAprobacionGarantias, fechaRegistroPresupuestal, null, null, null, null);
    }

    /**
     * Los once campos de siempre, con los de la designación vacíos. Es lo que
     * propone el modelo, que solo devuelve objeto y tipo.
     */
    public ExtraccionContratoResponse(String idContrato, String objeto, String proveedor, String nit,
                                      String representanteLegal, String valor, String vigenciaInicio,
                                      String vigenciaFin, String lugarEjecucion, String registroPresupuestal,
                                      String tipoContrato) {
        this(idContrato, objeto, proveedor, nit, representanteLegal, valor, vigenciaInicio, vigenciaFin,
                lugarEjecucion, registroPresupuestal, tipoContrato, null, null, null, null, null, null,
                null, null, null);
    }

    /** Solo el número del contrato: con él se le pregunta al SECOP II. */
    public static ExtraccionContratoResponse soloNumero(String idContrato) {
        return new ExtraccionContratoResponse(idContrato, null, null, null, null, null, null, null, null, null, null);
    }

    public ExtraccionContratoResponse conTipo(String tipo) {
        return new ExtraccionContratoResponse(idContrato, objeto, proveedor, nit, representanteLegal, valor,
                vigenciaInicio, vigenciaFin, lugarEjecucion, registroPresupuestal, tipo, enlaceSecop,
                supervisorDesignado, apoyoSupervision, fechaDesignacion, correoContratista, telefonoContratista,
                plazo, fechaAprobacionGarantias, fechaRegistroPresupuestal, completadoDesdeSecop, documentos,
                diferenciasConSecop, consultaSecop);
    }

    public ExtraccionContratoResponse conDocumentos(List<DocumentoLeido> leidos) {
        return new ExtraccionContratoResponse(idContrato, objeto, proveedor, nit, representanteLegal, valor,
                vigenciaInicio, vigenciaFin, lugarEjecucion, registroPresupuestal, tipoContrato, enlaceSecop,
                supervisorDesignado, apoyoSupervision, fechaDesignacion, correoContratista, telefonoContratista,
                plazo, fechaAprobacionGarantias, fechaRegistroPresupuestal, completadoDesdeSecop, leidos,
                diferenciasConSecop, consultaSecop);
    }

    public ExtraccionContratoResponse conConsultaSecop(ConsultaSecop consulta) {
        return new ExtraccionContratoResponse(idContrato, objeto, proveedor, nit, representanteLegal, valor,
                vigenciaInicio, vigenciaFin, lugarEjecucion, registroPresupuestal, tipoContrato, enlaceSecop,
                supervisorDesignado, apoyoSupervision, fechaDesignacion, correoContratista, telefonoContratista,
                plazo, fechaAprobacionGarantias, fechaRegistroPresupuestal, completadoDesdeSecop, documentos,
                diferenciasConSecop, consulta);
    }
}
