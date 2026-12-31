package co.sena.sicot.controller;

import co.sena.sicot.exception.BusinessException;
import co.sena.sicot.dto.documento.AsociarSubetapaRequest;
import co.sena.sicot.dto.documento.DatosDeDocumentosResponse;
import co.sena.sicot.dto.documento.DocumentoResponse;
import co.sena.sicot.dto.documento.FirmarDocumentoRequest;
import co.sena.sicot.dto.documento.VerificacionIntegridadResponse;
import co.sena.sicot.dto.ia.GenerarDocumentoRequest;
import co.sena.sicot.entity.Documento;
import co.sena.sicot.ia.GeneracionDocumentoService;
import co.sena.sicot.ia.GeneracionRepetible;
import co.sena.sicot.security.SecurityUtils;
import co.sena.sicot.service.ArchivoValidator;
import co.sena.sicot.service.AuthService;
import co.sena.sicot.service.DatosDeDocumentosService;
import co.sena.sicot.service.DocumentoService;
import co.sena.sicot.service.LimitadorDeArchivos;
import co.sena.sicot.service.NombreDeDescarga;
import co.sena.sicot.exception.ResourceNotFoundException;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;

@RestController
@RequestMapping("/api/contratos/{contratoId}/documentos")
@Validated
@Tag(name = "Documentos", description = "Documentos y evidencias de un contrato")
public class DocumentoController {

    /** Clave del Acta de Inicio en el catálogo: se rechaza al generar (ver generar). */
    private static final String ACTA_DE_INICIO = "ACTA_INICIO";

    private static final String DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

    /** Estado de integridad del documento que acompaña a cada descarga. */
    static final String CABECERA_INTEGRIDAD = "X-SICOT-Integridad";

    /** Estado de la firma criptográfica de SICOT en la descarga (V31). */
    static final String CABECERA_FIRMA = "X-SICOT-Firma";

    /** Estado del sello de tiempo RFC 3161 en la descarga (V31). */
    static final String CABECERA_SELLO = "X-SICOT-Sello";

    private final DocumentoService documentoService;
    private final GeneracionRepetible generacionRepetible;

    /**
     * Acota cuántos archivos se mueven a la vez. Va en el controlador y no en
     * el servicio a propósito: el permiso tiene que tomarse ANTES de que
     * cualquier byte entre al heap, y el servicio recibe un {@code
     * MultipartFile} que ya está leído. Ver {@link LimitadorDeArchivos}.
     */
    private final LimitadorDeArchivos limitadorDeArchivos;

    /**
     * Reautenticación al firmar. Va en el controlador y no en
     * {@code DocumentoService.firmar} por lo mismo que {@code AuthService.login}
     * no es {@code @Transactional}: la comparación con BCrypt tarda ~100 ms de
     * CPU y no debe retener una conexión del pool.
     */
    private final AuthService authService;

    private final GeneracionDocumentoService generacionDocumentoService;
    private final DatosDeDocumentosService datosDeDocumentosService;

    public DocumentoController(DocumentoService documentoService,
                               GeneracionRepetible generacionRepetible,
                               LimitadorDeArchivos limitadorDeArchivos, AuthService authService,
                               GeneracionDocumentoService generacionDocumentoService,
                               DatosDeDocumentosService datosDeDocumentosService) {
        this.documentoService = documentoService;
        this.generacionRepetible = generacionRepetible;
        this.limitadorDeArchivos = limitadorDeArchivos;
        this.authService = authService;
        this.generacionDocumentoService = generacionDocumentoService;
        this.datosDeDocumentosService = datosDeDocumentosService;
    }

    @Operation(summary = "Listar documentos de un contrato")
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Lista de documentos",
                    content = @Content(schema = @Schema(implementation = DocumentoResponse.class))),
            @ApiResponse(responseCode = "401", description = "No autenticado",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class))),
            @ApiResponse(responseCode = "403", description = "Sin acceso a este contrato",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class))),
            @ApiResponse(responseCode = "404", description = "Contrato no encontrado",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class))),
            @ApiResponse(responseCode = "500", description = "Error interno del servidor",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class)))
    })
    @GetMapping
    public ResponseEntity<List<DocumentoResponse>> listar(@PathVariable Long contratoId) {
        return ResponseEntity.ok(documentoService.listarPorContrato(contratoId));
    }

    @Operation(summary = "Cargar un documento real al contrato (carga real de archivos)")
    @ApiResponses({
            @ApiResponse(responseCode = "201", description = "Documento subido",
                    content = @Content(schema = @Schema(implementation = DocumentoResponse.class))),
            @ApiResponse(responseCode = "400", description = "Archivo inválido o faltante",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class))),
            @ApiResponse(responseCode = "401", description = "No autenticado",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class))),
            @ApiResponse(responseCode = "403", description = "Sin rol SUPERVISOR/GESTION/ADMINISTRADOR",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class))),
            @ApiResponse(responseCode = "404", description = "Contrato no encontrado, o no es el asignado a este supervisor",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class))),
            @ApiResponse(responseCode = "415", description = "Tipo de contenido no soportado",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class))),
            @ApiResponse(responseCode = "500", description = "Error interno del servidor",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class)))
    })
    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    // SUPERVISOR incluido: carga la evidencia fotográfica de la entrega. Solo en
    // su propio contrato, que es lo que comprueba el servicio (ver SecurityConfig).
    @PreAuthorize("hasAnyRole('SUPERVISOR', 'GESTION', 'ADMINISTRADOR')")
    public ResponseEntity<DocumentoResponse> subir(
            @PathVariable Long contratoId,
            @RequestParam(value = "subetapaId", required = false)
            @Positive(message = "El identificador de la subetapa debe ser un número positivo.")
            Long subetapaId,
            @RequestParam(value = "formatoId", required = false)
            @Positive(message = "El identificador del formato documental debe ser un número positivo.")
            Long formatoId,
            @RequestParam(value = "nombre", required = false)
            @Size(max = 255, message = "El nombre del documento no puede superar 255 caracteres.")
            String nombre,
            @RequestParam("archivo") MultipartFile archivo) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(limitadorDeArchivos.ejecutar("subir documento",
                        () -> documentoService.subir(contratoId, subetapaId, formatoId, nombre, archivo)));
    }

    @Operation(summary = "Descargar el archivo de un documento")
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Archivo binario",
                    content = @Content(schema = @Schema(type = "string", format = "binary"))),
            @ApiResponse(responseCode = "401", description = "No autenticado",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class))),
            @ApiResponse(responseCode = "403", description = "Sin acceso a este contrato",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class))),
            @ApiResponse(responseCode = "404", description = "Documento no encontrado, sin archivo guardado, o con un archivo que ningún lector abre",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class))),
            @ApiResponse(responseCode = "500", description = "Error interno del servidor",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class)))
    })
    @GetMapping("/{id}/archivo")
    public ResponseEntity<byte[]> descargar(@PathVariable Long contratoId, @PathVariable Long id) {
        return limitadorDeArchivos.ejecutar("descargar documento", () -> entregar(contratoId, id));
    }

    /** El cuerpo de la descarga, ya con el cupo de memoria concedido. */
    private ResponseEntity<byte[]> entregar(Long contratoId, Long id) {
        Documento documento = documentoService.buscarConContenido(contratoId, id);
        // Un documento sin contenido se servía como 200 con cero bytes, y el
        // navegador guardaba un «.pdf» vacío que el lector daba por dañado
        // (así bajaron tres archivos de las filas de demostración sin archivo,
        // auditoría del 28-09-2026). Un 404 con el motivo es lo honesto.
        if (documento.getContenido() == null || documento.getContenido().length == 0) {
            throw new ResourceNotFoundException("El documento «" + documento.getNombre()
                    + "» no tiene archivo guardado: se registró sin contenido y no hay nada que descargar.");
        }
        // El estado de integridad se calcula ANTES de mirar si el archivo se
        // abre, porque manda sobre esa comprobación: ver más abajo.
        VerificacionIntegridadResponse.Estado integridad = documentoService.estadoDeIntegridad(documento);
        // Lo mismo que lo anterior, un paso más adentro. Desde el 20-10-2026 un
        // archivo que no se abre no entra (ArchivoValidator.porQueNoSeAbre),
        // pero las filas anteriores siguen en el expediente: el acta del
        // contrato de prueba son 44 bytes de texto que empiezan por «%PDF-1.4»,
        // y la descarga los servía como un PDF de verdad. El supervisor bajaba
        // el archivo, su lector lo daba por dañado y nada le decía por qué ni
        // qué hacer. Entregar esos bytes no sirve a nadie: lo que sirve es el
        // motivo.
        //
        // Un documento ALTERADO queda fuera de esta regla a propósito. Que sus
        // bytes ya no coincidan con lo que se firmó es un hallazgo más grave y
        // más preciso que «no se abre», y tiene su propio aviso en el cliente;
        // además, negar la descarga escondería la evidencia justo cuando hay
        // que examinarla. Se entrega, con la cabecera diciendo qué pasó.
        if (integridad != VerificacionIntegridadResponse.Estado.ALTERADO) {
            ArchivoValidator.porQueNoSeAbreAlEntregarlo(documento.getContenido(), documento.getTipo(), documento.getNombre())
                    .ifPresent(motivo -> {
                        throw new ResourceNotFoundException("El archivo guardado de «" + documento.getNombre()
                                + "» no se puede abrir" + (motivo == ArchivoValidator.NoSeAbre.SIN_CONTENIDO_DENTRO
                                ? ": no tiene ninguna página."
                                : ": está dañado o su carga se cortó a mitad.")
                                + " Entró al expediente antes de que SICOT comprobara que los archivos se abren."
                                + " Cárguelo de nuevo" + (documento.getFirmaId() != null
                                ? "; al estar firmado, genere y firme otra vez el documento." : "."));
                    });
        }
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        NombreDeDescarga.cabecera(documento.getNombre(), documento.getContentType()))
                // Estado de integridad en la propia descarga, para que una
                // auditoría automatizada pueda comprobarlo sin una segunda
                // petición. La verificación legible para una persona está en
                // GET /{id}/verificacion.
                .header(CABECERA_INTEGRIDAD, integridad.name())
                .header(CABECERA_FIRMA, documentoService.estadoDeFirmaCriptografica(documento).name())
                .header(CABECERA_SELLO, documentoService.estadoDelSello(documento).name())
                // mediaTypeSeguro y no parseMediaType: esta cadena viene de la
                // base, y las filas anteriores a la corrección del Content-Type
                // pueden contener un valor que parseMediaType rechaza — lo que
                // dejaba ese documento indescargable con un 500 permanente.
                .contentType(ArchivoValidator.mediaTypeSeguro(documento.getContentType()))
                .body(documento.getContenido());
    }

    @Operation(summary = "Verificar que un documento firmado no cambió desde que se firmó",
            description = "Recalcula el SHA-256 del contenido almacenado y lo compara con la huella "
                    + "registrada en el momento de la firma. Si el documento tiene firma criptográfica de SICOT "
                    + "y sello de tiempo RFC 3161, también dice si son válidos y devuelve la firma, la clave "
                    + "pública y el token para comprobarlos fuera de SICOT.")
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Resultado de la verificación",
                    content = @Content(schema = @Schema(implementation = VerificacionIntegridadResponse.class))),
            @ApiResponse(responseCode = "401", description = "No autenticado",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class))),
            @ApiResponse(responseCode = "404", description = "Documento no encontrado o sin acceso",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class))),
            @ApiResponse(responseCode = "500", description = "Error interno del servidor",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class)))
    })
    @GetMapping("/{id}/verificacion")
    public ResponseEntity<VerificacionIntegridadResponse> verificar(@PathVariable Long contratoId,
                                                                    @PathVariable Long id) {
        return ResponseEntity.ok(documentoService.verificarIntegridad(contratoId, id));
    }

    @Operation(summary = "Generar (redactar) un documento formal con el Copiloto IA a partir de los datos reales del contrato",
            description = "Crea el documento en estado PENDIENTE — el supervisor lo revisa y firma después con "
                    + "POST /{id}/firmar. Si las observaciones las redactó el Copiloto "
                    + "(observacionesRedactadasConIa), el cliente debe mostrarlas antes de firmar y firmar con "
                    + "?huellaRevisada=<huellaDelBorrador>. Con redactarConIa=false van las notas tal cual. "
                    + "Con idSolicitud, repetir la misma solicitud tras un corte recoge el borrador del primer "
                    + "intento en vez de redactarlo otra vez.")
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Documento generado, con cómo quedaron sus observaciones",
                    content = @Content(schema = @Schema(
                            implementation = co.sena.sicot.dto.documento.DocumentoGeneradoResponse.class))),
            @ApiResponse(responseCode = "400", description = "Datos inválidos: un dato o una celda demasiado largos, "
                    + "una tabla con más filas o columnas de las que admite, o, en el Informe Final, órdenes de pago "
                    + "que no suman el valor total pagado (cuando todas se leen como cifras)",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class))),
            @ApiResponse(responseCode = "401", description = "No autenticado",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class))),
            @ApiResponse(responseCode = "403", description = "Sin rol SUPERVISOR/ADMINISTRADOR o no es el supervisor del contrato",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class))),
            @ApiResponse(responseCode = "404", description = "Contrato o subetapa no encontrados",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class))),
            @ApiResponse(responseCode = "503", description = "Servicio de IA (Ollama) no disponible",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class))),
            @ApiResponse(responseCode = "500", description = "Error interno del servidor",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class)))
    })
    @PostMapping("/generar")
    @PreAuthorize("hasAnyRole('SUPERVISOR', 'ADMINISTRADOR')")
    public ResponseEntity<co.sena.sicot.dto.documento.DocumentoGeneradoResponse> generar(
            @PathVariable Long contratoId, @Valid @RequestBody GenerarDocumentoRequest request) {
        rechazarActaDeInicio(request);
        return ResponseEntity.ok(generacionRepetible.generar(contratoId, request));
    }

    /**
     * El formato sigue en el catálogo (lo usan las pruebas de fidelidad del PDF
     * y los documentos de prueba), pero desde el 15-10-2026 el acta la elabora
     * Contratación y el supervisor la carga firmada. Generada aquí, un acta de
     * SICOT en el paso del acta lo dejaba cerrar sin la real.
     */
    private static void rechazarActaDeInicio(GenerarDocumentoRequest request) {
        if (ACTA_DE_INICIO.equals(request.tipo())) {
            throw new BusinessException("SICOT ya no arma el Acta de Inicio: la elabora la Unidad de Contratación. "
                    + "Cárguela firmada, con la evidencia de su envío, en el sub-paso del acta (paso 2).");
        }
    }

    @Operation(summary = "Descargar en Word, sin firmar, el documento que se está preparando",
            description = "Recibe el mismo cuerpo que POST /generar y devuelve un .docx con el mismo contenido. No "
                    + "guarda nada ni llama a la IA: en notas van las observaciones ya revisadas, y salen tal cual. "
                    + "Es un borrador sin validez, rotulado como tal: el documento oficial es el PDF firmado. La "
                    + "GIL-F-010 no se entrega en Word porque es una hoja de cálculo (enWord en GET /api/ia/plantillas).")
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "El borrador en Word",
                    content = @Content(schema = @Schema(type = "string", format = "binary"))),
            @ApiResponse(responseCode = "400", description = "Datos inválidos, una foto que no es de este contrato o un formato que no se entrega en Word",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class))),
            @ApiResponse(responseCode = "401", description = "No autenticado",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class))),
            @ApiResponse(responseCode = "403", description = "Sin rol SUPERVISOR/ADMINISTRADOR",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class))),
            @ApiResponse(responseCode = "404", description = "Contrato no encontrado o sin acceso",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class))),
            @ApiResponse(responseCode = "429", description = "Demasiados archivos a la vez; reintente en unos segundos",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class))),
            @ApiResponse(responseCode = "500", description = "Error interno del servidor",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class)))
    })
    @PostMapping("/borrador-word")
    @PreAuthorize("hasAnyRole('SUPERVISOR', 'ADMINISTRADOR')")
    public ResponseEntity<byte[]> borradorEnWord(@PathVariable Long contratoId,
                                                 @Valid @RequestBody GenerarDocumentoRequest request) {
        rechazarActaDeInicio(request);
        GeneracionDocumentoService.BorradorEnWord borrador = limitadorDeArchivos.ejecutar("borrador en Word",
                () -> generacionDocumentoService.borradorEnWord(contratoId, request.tipo(), request.notas(),
                        request.datos(), request.tablas()));
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, NombreDeDescarga.cabecera(borrador.nombre(), DOCX))
                .contentType(MediaType.parseMediaType(DOCX))
                .body(borrador.contenido());
    }

    @Operation(summary = "Lo que ya se escribió del contrato al hacer documentos anteriores",
            description = "Para ofrecerlo escrito en el siguiente documento, en cualquier equipo: fecha de "
                    + "suscripción, forma de pago, póliza, rubro y el texto de las obligaciones, por clave de "
                    + "GET /api/ia/plantillas. Se guarda al generar un documento. No incluye cédulas, cuentas "
                    + "bancarias ni correos, que no se guardan.")
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Los datos recordados; vacíos si no hay",
                    content = @Content(schema = @Schema(implementation = DatosDeDocumentosResponse.class))),
            @ApiResponse(responseCode = "401", description = "No autenticado",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class))),
            @ApiResponse(responseCode = "404", description = "Contrato no encontrado o sin acceso",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class))),
            @ApiResponse(responseCode = "500", description = "Error interno del servidor",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class)))
    })
    @GetMapping("/datos-recordados")
    public ResponseEntity<DatosDeDocumentosResponse> datosRecordados(@PathVariable Long contratoId) {
        return ResponseEntity.ok(datosDeDocumentosService.leer(contratoId));
    }

    @Operation(summary = "Firmar un documento con la firma electrónica de la cuenta actual",
            description = "Solo lo firma el supervisor asignado al contrato, y debe reescribir su contraseña en el "
                    + "cuerpo: la sesión abierta demuestra quién entró hace hasta 8 horas, no quién está frente al "
                    + "teclado ahora. Un documento generado por SICOT exige además huellaRevisada (la "
                    + "huellaDelBorrador que devolvió la generación): solo se firma si el borrador sigue siendo el "
                    + "que el supervisor revisó; sin ella o con otra, 400. En un documento cargado es opcional.")
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Documento firmado",
                    content = @Content(schema = @Schema(implementation = DocumentoResponse.class))),
            @ApiResponse(responseCode = "400", description = "No se puede firmar: la contraseña no es correcta, ya "
                    + "está firmado o sin contenido, falta la huella del borrador revisado o ya no es ese, quien "
                    + "firma no es el supervisor del contrato, no tiene firma electrónica activa o no se pudo poner "
                    + "la firma visible",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class))),
            @ApiResponse(responseCode = "401", description = "No autenticado",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class))),
            @ApiResponse(responseCode = "403", description = "Sin rol SUPERVISOR",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class))),
            @ApiResponse(responseCode = "404", description = "Documento no encontrado, o de un contrato que no es el asignado a este supervisor",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class))),
            @ApiResponse(responseCode = "429", description = "Demasiados intentos con la contraseña equivocada; "
                    + "reintente más tarde (la cabecera Retry-After indica cuántos segundos)",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class))),
            @ApiResponse(responseCode = "500", description = "Error interno del servidor",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class)))
    })
    @PostMapping("/{id}/firmar")
    // Solo SUPERVISOR: los documentos de un contrato los firma su supervisor
    // asignado, y Gestión solo asigna usuarios con ese rol. El servicio lo
    // vuelve a comprobar contra el contrato (auditoría del 02-10-2026).
    @PreAuthorize("hasRole('SUPERVISOR')")
    public ResponseEntity<DocumentoResponse> firmar(@PathVariable Long contratoId, @PathVariable Long id,
                                                    @Valid @RequestBody FirmarDocumentoRequest request,
                                                    HttpServletRequest peticion) {
        // Antes de cualquier otra cosa, y fuera de cualquier transacción: ver
        // el comentario del campo authService más arriba.
        authService.confirmarContrasena(SecurityUtils.currentUsuario(), request.contrasena(),
                peticion.getRemoteAddr());
        // Firmar es la operación más cara en memoria de las tres: estampar la
        // firma visible produce un segundo PDF completo junto al original.
        DocumentoResponse firmado = limitadorDeArchivos.ejecutar("firmar documento",
                () -> documentoService.firmar(contratoId, id, request.huellaRevisada()));
        // El sello de tiempo va después y fuera del limitador: la firma ya está
        // guardada, y lo que queda es esperar a una autoridad externa, que no
        // gasta memoria ni debe retener una conexión. Si no responde, el
        // documento queda firmado sin sello (DocumentoService.sellarFirma).
        documentoService.sellarFirma(id);
        return ResponseEntity.ok(firmado);
    }

    @Operation(summary = "Asociar a un sub-paso un documento que ya estaba cargado en el contrato",
            description = "Para el acta que cargó Gestión al registrar el contrato: el supervisor confirma que ya "
                    + "está firmada y cuenta como soporte del sub-paso, sin subirla otra vez. Solo documentos "
                    + "cargados y que no sean ya de otro sub-paso. Repetir la misma petición no cambia nada.")
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Documento asociado",
                    content = @Content(schema = @Schema(implementation = DocumentoResponse.class))),
            @ApiResponse(responseCode = "400", description = "Falta el sub-paso o no es de este contrato, el documento "
                    + "lo generó SICOT o ya es de otro sub-paso, o el contrato está cerrado",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class))),
            @ApiResponse(responseCode = "401", description = "No autenticado",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class))),
            @ApiResponse(responseCode = "403", description = "Sin rol SUPERVISOR",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class))),
            @ApiResponse(responseCode = "404", description = "Documento no encontrado, o de un contrato que no es el asignado a este supervisor",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class))),
            @ApiResponse(responseCode = "500", description = "Error interno del servidor",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class)))
    })
    @PatchMapping("/{id}/subetapa")
    // Solo SUPERVISOR: decir «esta acta ya está firmada» es responder por el
    // sub-paso, y por sus sub-pasos responde el supervisor asignado.
    @PreAuthorize("hasRole('SUPERVISOR')")
    public ResponseEntity<DocumentoResponse> asociarASubetapa(@PathVariable Long contratoId, @PathVariable Long id,
                                                              @Valid @RequestBody AsociarSubetapaRequest request) {
        return ResponseEntity.ok(documentoService.asociarASubetapa(contratoId, id, request.subetapaId()));
    }
}
