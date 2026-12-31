package co.sena.sicot.service;

import co.sena.sicot.dto.documento.DatosDeDocumentosResponse;
import co.sena.sicot.entity.Contrato;
import co.sena.sicot.entity.DatosDeDocumentos;
import co.sena.sicot.ia.PlantillaDocumentoIA;
import co.sena.sicot.ia.RedactorDeDocumentos;
import co.sena.sicot.repository.DatosDeDocumentosRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Recuerda, por contrato, lo que el supervisor copia del contrato al hacer un
 * documento, para que no lo vuelva a escribir desde otro equipo.
 *
 * <h2>Qué se guarda y qué no</h2>
 * Solo lo que es del contrato: los campos que no son de un documento concreto
 * ({@link PlantillaDocumentoIA#esPorDocumento}) y las columnas marcadas
 * {@code delContrato}. Las cédulas, las cuentas bancarias y los correos
 * ({@link PlantillaDocumentoIA#esPersonal}) no se guardan nunca: se piden cada
 * vez para escribir el documento y ahí se quedan. Tampoco lo que ya tiene su
 * columna en el contrato (el plazo, el apoyo a la supervisión): guardado aquí,
 * taparía la corrección que Gestión haga después.
 */
@Service
public class DatosDeDocumentosService {

    private static final Logger log = LoggerFactory.getLogger(DatosDeDocumentosService.class);

    private final DatosDeDocumentosRepository repositorio;
    private final ContratoService contratoService;
    private final ObjectMapper objectMapper;

    public DatosDeDocumentosService(DatosDeDocumentosRepository repositorio, ContratoService contratoService,
                                    ObjectMapper objectMapper) {
        this.repositorio = repositorio;
        this.contratoService = contratoService;
        this.objectMapper = objectMapper;
    }

    /** Lo recordado del contrato, vacío si no hay nada. 404 si no es un contrato de quien pregunta. */
    @Transactional(readOnly = true)
    public DatosDeDocumentosResponse leer(Long contratoId) {
        contratoService.buscar(contratoId);
        return repositorio.findByContratoId(contratoId).map(d -> leerJson(d.getContenido()))
                .orElseGet(DatosDeDocumentosService::vacio);
    }

    /**
     * Suma lo que trae este documento a lo recordado. No lanza: el documento ya
     * se generó, y no recordar sus datos solo cuesta volver a escribirlos.
     */
    public void recordar(Long contratoId, String tipo, Map<String, String> datos,
                         Map<String, List<List<String>>> tablas) {
        PlantillaDocumentoIA plantilla = PlantillaDocumentoIA.CATALOGO.get(tipo);
        if (plantilla == null) {
            return;
        }
        try {
            Contrato contrato = contratoService.buscar(contratoId);
            DatosDeDocumentos fila = repositorio.findByContratoId(contratoId)
                    .orElseGet(() -> new DatosDeDocumentos(contratoId));
            DatosDeDocumentosResponse antes = fila.getContenido() == null ? vacio() : leerJson(fila.getContenido());
            DatosDeDocumentosResponse ahora = sumar(antes, plantilla,
                    RedactorDeDocumentos.loQueSabeElContrato(contrato), datos, tablas);
            if (!ahora.equals(antes)) {
                fila.setContenido(objectMapper.writeValueAsString(ahora));
                repositorio.save(fila);
            }
        } catch (RuntimeException e) {
            log.warn("No se pudieron recordar los datos del contrato {} para el siguiente documento: {}", contratoId,
                    e.getMessage());
        }
    }

    static DatosDeDocumentosResponse sumar(DatosDeDocumentosResponse antes, PlantillaDocumentoIA plantilla,
                                           Map<String, String> delContrato, Map<String, String> datos,
                                           Map<String, List<List<String>>> tablas) {
        Map<String, String> recordados = new LinkedHashMap<>(antes.datos());
        for (PlantillaDocumentoIA.CampoDelDocumento campo : plantilla.campos()) {
            String clave = campo.clave();
            String valor = datos == null ? null : datos.get(clave);
            if (valor == null || valor.isBlank() || delContrato.containsKey(clave)
                    || PlantillaDocumentoIA.esPorDocumento(clave) || PlantillaDocumentoIA.esPersonal(clave)) {
                continue;
            }
            recordados.put(clave, valor.strip());
        }
        Map<String, List<List<String>>> filasRecordadas = new LinkedHashMap<>(antes.tablas());
        for (PlantillaDocumentoIA.TablaDelDocumento tabla : plantilla.tablas()) {
            List<List<String>> filas = tablas == null ? null : tablas.get(tabla.clave());
            List<List<String>> soloDelContrato = filas == null ? List.of() : soloDelContrato(tabla, filas);
            if (!soloDelContrato.isEmpty()) {
                filasRecordadas.put(tabla.clave(), soloDelContrato);
            }
        }
        return new DatosDeDocumentosResponse(recordados, filasRecordadas);
    }

    private static List<List<String>> soloDelContrato(PlantillaDocumentoIA.TablaDelDocumento tabla,
                                                      List<List<String>> filas) {
        List<List<String>> limpias = new ArrayList<>();
        for (List<String> fila : filas) {
            List<String> celdas = new ArrayList<>();
            for (int i = 0; i < tabla.columnas().size(); i++) {
                String v = fila != null && i < fila.size() ? fila.get(i) : null;
                celdas.add(v != null && tabla.columnas().get(i).delContrato() ? v.strip() : "");
            }
            if (celdas.stream().anyMatch(c -> !c.isEmpty())) {
                limpias.add(celdas);
            }
        }
        return limpias;
    }

    private DatosDeDocumentosResponse leerJson(String json) {
        try {
            DatosDeDocumentosResponse r = objectMapper.readValue(json, DatosDeDocumentosResponse.class);
            return new DatosDeDocumentosResponse(r.datos() == null ? Map.of() : r.datos(),
                    r.tablas() == null ? Map.of() : r.tablas());
        } catch (JacksonException e) {
            log.warn("Los datos de documentos guardados no se pueden leer; se empieza de cero: {}", e.getMessage());
            return vacio();
        }
    }

    private static DatosDeDocumentosResponse vacio() {
        return new DatosDeDocumentosResponse(Map.of(), Map.of());
    }
}
