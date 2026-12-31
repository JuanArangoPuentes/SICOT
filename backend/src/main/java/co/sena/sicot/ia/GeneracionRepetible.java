package co.sena.sicot.ia;

import co.sena.sicot.dto.documento.DocumentoGeneradoResponse;
import co.sena.sicot.dto.ia.GenerarDocumentoRequest;
import co.sena.sicot.service.ContratoService;
import co.sena.sicot.service.DatosDeDocumentosService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.time.Clock;

/**
 * Genera un documento formal reconociendo el reintento de una misma solicitud.
 *
 * <p>Redactar las observaciones tarda minutos en CPU y, en el teléfono, la
 * conexión se corta si el supervisor sale de SICOT. El servidor terminaba el
 * borrador igual, pero nadie lo recogía: había que volver a pedirlo y se
 * redactaba entero otra vez (MDL-187). Con {@code idSolicitud}, el reintento
 * recibe el borrador que ya se hizo o el que se está haciendo.
 *
 * <p>No relaja nada de la firma: el resultado guardado trae la huella de su
 * borrador, y si entre medias se regeneró, firmar con esa huella da 400.
 *
 * <p>Va aparte de {@link GeneracionDocumentoService} porque ese servicio hace el
 * documento y no tiene que saber cuántas veces se lo pidieron.
 */
@Service
public class GeneracionRepetible {

    private final GeneracionDocumentoService generacion;
    private final ContratoService contratoService;
    private final DatosDeDocumentosService datosDeDocumentos;
    private final SolicitudesRepetibles<DocumentoGeneradoResponse> solicitudes;

    public GeneracionRepetible(GeneracionDocumentoService generacion, ContratoService contratoService,
                               DatosDeDocumentosService datosDeDocumentos, Clock reloj,
                               @Value("${sicot.ia.timeout-seconds}") int timeoutDeLaIa) {
        this.generacion = generacion;
        this.contratoService = contratoService;
        this.datosDeDocumentos = datosDeDocumentos;
        // El primer intento puede esperar a otra inferencia y luego redactar.
        this.solicitudes = new SolicitudesRepetibles<>(reloj, 2L * timeoutDeLaIa + 30,
                new SolicitudesRepetibles.Avisos("El documento no se pudo generar. Vuelva a intentarlo.",
                        "El documento está tardando más de lo normal. Vuelva a intentarlo en unos minutos.",
                        "Se interrumpió la espera del documento. Vuelva a intentarlo."));
    }

    public DocumentoGeneradoResponse generar(Long contratoId, GenerarDocumentoRequest peticion) {
        return solicitudes.atender(contratoId, peticion.idSolicitud(), () -> contratoService.buscar(contratoId),
                () -> {
                    DocumentoGeneradoResponse generado = generacion.generar(contratoId, peticion.subetapaId(),
                            peticion.tipo(), peticion.notas(), peticion.datos(), peticion.tablas(),
                            !Boolean.FALSE.equals(peticion.redactarConIa()));
                    // Solo lo de un documento que sí se generó: lo rechazado
                    // por mal escrito no debe volver precargado.
                    datosDeDocumentos.recordar(contratoId, peticion.tipo(), peticion.datos(), peticion.tablas());
                    return generado;
                });
    }
}
