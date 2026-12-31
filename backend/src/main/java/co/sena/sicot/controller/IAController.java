package co.sena.sicot.controller;

import co.sena.sicot.dto.ia.ExtraccionContratoResponse;
import co.sena.sicot.dto.ia.PlantillaDocumentoResponse;
import co.sena.sicot.ia.ExtraccionContratoService;
import co.sena.sicot.ia.PlantillaDocumentoIA;
import co.sena.sicot.service.LimitadorDeArchivos;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.util.Comparator;
import java.util.List;
import java.util.stream.IntStream;

@RestController
@RequestMapping("/api/ia")
@Tag(name = "IA (Ollama local)", description = "Copiloto IA: extracción de datos de documentos y redacción asistida — sin costo de licencia, corre localmente")
public class IAController {

    private final ExtraccionContratoService extraccionContratoService;

    /**
     * Un solo permiso para toda la petición, aunque traiga varios archivos:
     * entre todos no pueden pasar de {@code max-request-size}. Ver
     * {@link LimitadorDeArchivos}.
     */
    private final LimitadorDeArchivos limitadorDeArchivos;

    public IAController(ExtraccionContratoService extraccionContratoService,
                        LimitadorDeArchivos limitadorDeArchivos) {
        this.limitadorDeArchivos = limitadorDeArchivos;
        this.extraccionContratoService = extraccionContratoService;
    }

    @Operation(summary = "Extraer datos propuestos de uno o varios documentos de contrato (Gestión revisa y confirma)",
            description = "No crea el contrato — solo propone valores para el formulario, combinando lo encontrado en todos los archivos. La confirmación es manual vía POST /api/contratos. "
                    + "Dice qué documento es cada archivo y, si alguno no se pudo leer, por qué: que ninguno se lea no es un error, es una respuesta sin datos.")
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Datos extraídos",
                    content = @Content(schema = @Schema(implementation = ExtraccionContratoResponse.class))),
            @ApiResponse(responseCode = "400", description = "Archivos inválidos o vacíos, más de seis, o de contratos distintos",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class))),
            @ApiResponse(responseCode = "401", description = "No autenticado",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class))),
            @ApiResponse(responseCode = "403", description = "Sin rol GESTION/ADMINISTRADOR",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class))),
            @ApiResponse(responseCode = "415", description = "Tipo de contenido no soportado (no multipart)",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class))),
            @ApiResponse(responseCode = "500", description = "Error interno del servidor",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class)))
    })
    @PostMapping(value = "/extraer-contrato", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAnyRole('GESTION', 'ADMINISTRADOR')")
    public ResponseEntity<ExtraccionContratoResponse> extraerContrato(@RequestParam("archivos") List<MultipartFile> archivos) {
        return ResponseEntity.ok(limitadorDeArchivos.ejecutar("extraer datos de la ficha",
                () -> extraccionContratoService.extraer(archivos)));
    }

    @Operation(summary = "Datos que publica el SECOP II de un contrato, a partir de su número",
            description = "Para cuando el acta es una imagen o todavía no ha llegado. Devuelve la misma forma que la "
                    + "extracción: «completadoDesdeSecop» dice qué campos se encontraron y «consultaSecop», si no hay "
                    + "datos, si es porque no está publicado o porque no hubo conexión. No crea ni cambia nada.")
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Lo encontrado, o el motivo por el que no hay datos",
                    content = @Content(schema = @Schema(implementation = ExtraccionContratoResponse.class))),
            @ApiResponse(responseCode = "400", description = "Falta el número o no tiene la forma CO1.PCCNTR.…",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class))),
            @ApiResponse(responseCode = "401", description = "No autenticado",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class))),
            @ApiResponse(responseCode = "403", description = "Sin rol GESTION/ADMINISTRADOR",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class))),
            @ApiResponse(responseCode = "500", description = "Error interno del servidor",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class)))
    })
    @GetMapping("/datos-secop")
    @PreAuthorize("hasAnyRole('GESTION', 'ADMINISTRADOR')")
    public ExtraccionContratoResponse datosDelSecop(@RequestParam("numero") String numero) {
        return extraccionContratoService.datosDelSecop(numero);
    }

    @Operation(summary = "Documentos formales que SICOT arma y los datos que pide cada uno",
            description = "Los datos listados no están en el contrato (factura, póliza, cédulas…). El supervisor "
                    + "los envía en POST /api/contratos/{id}/documentos/generar, campo «datos»; las tablas que se "
                    + "llenan fila por fila (obligaciones, amparos, órdenes de pago), en el campo «tablas». Lo que "
                    + "falte sale en el PDF como «[dato pendiente…]».")
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Catálogo de documentos"),
            @ApiResponse(responseCode = "401", description = "No autenticado",
                    content = @Content(schema = @Schema(implementation = co.sena.sicot.exception.ErrorResponse.class)))
    })
    @GetMapping("/plantillas")
    public List<PlantillaDocumentoResponse> plantillas() {
        return PlantillaDocumentoIA.CATALOGO.values().stream()
                // Solo los que SICOT arma: el Acta de Inicio llega de Contratación
                // (ver DocumentoController.generar).
                .filter(p -> !"ACTA_INICIO".equals(p.clave()))
                .sorted(Comparator.comparing(PlantillaDocumentoIA::clave))
                .map(p -> new PlantillaDocumentoResponse(p.clave(), p.codigo(), p.nombre(), p.llevaObservaciones(),
                        p.campos().stream()
                                .map(c -> new PlantillaDocumentoResponse.Campo(c.clave(), c.etiqueta(), c.ejemplo(),
                                        c.opcional(), PlantillaDocumentoIA.dependeDe(c.clave()),
                                        PlantillaDocumentoIA.esPorDocumento(c.clave()), c.largo(), c.casilla(),
                                        PlantillaDocumentoIA.esPersonal(c.clave())))
                                .toList(),
                        p.tablas().stream()
                                .map(t -> new PlantillaDocumentoResponse.Tabla(t.clave(), t.etiqueta(), t.ayuda(),
                                        t.columnas().stream()
                                                .map(col -> new PlantillaDocumentoResponse.Columna(col.etiqueta(),
                                                        col.ejemplo(), col.delContrato(), col.admiteFotos()))
                                                .toList(),
                                        conTodasSusCeldas(t), t.avisoDeSugeridas(), t.opcional()))
                                .toList(),
                        p.seEscribeEnWord()))
                .toList();
    }

    /** Las filas sugeridas con una celda por columna, que es como las espera el formulario. */
    private static List<List<String>> conTodasSusCeldas(PlantillaDocumentoIA.TablaDelDocumento tabla) {
        return tabla.filasSugeridas().stream()
                .map(fila -> IntStream.range(0, tabla.columnas().size())
                        .mapToObj(i -> i < fila.size() ? fila.get(i) : "").toList())
                .toList();
    }
}
