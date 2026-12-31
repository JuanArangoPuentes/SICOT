package co.sena.sicot.service;

import co.sena.sicot.dto.etapa.EtapaResponse;
import co.sena.sicot.dto.etapa.SubetapaResponse;
import co.sena.sicot.entity.Contrato;
import co.sena.sicot.entity.Etapa;
import co.sena.sicot.entity.Subetapa;
import co.sena.sicot.entity.enums.EstadoEtapa;
import co.sena.sicot.entity.enums.EstadoSubetapa;
import co.sena.sicot.entity.enums.TipoDocumento;
import co.sena.sicot.exception.BusinessException;
import co.sena.sicot.exception.ResourceNotFoundException;
import co.sena.sicot.mapper.EtapaMapper;
import co.sena.sicot.repository.DocumentoRepository;
import co.sena.sicot.repository.EntregaAcordadaRepository;
import co.sena.sicot.repository.EtapaRepository;
import co.sena.sicot.repository.SubetapaRepository;
import co.sena.sicot.security.SecurityUtils;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
public class EtapaService {

    private final EtapaRepository etapaRepository;
    private final SubetapaRepository subetapaRepository;
    private final ContratoService contratoService;
    private final RegistroService registroService;
    private final DocumentoRepository documentoRepository;
    private final EntregaAcordadaRepository entregaRepository;

    public EtapaService(EtapaRepository etapaRepository, SubetapaRepository subetapaRepository,
                        ContratoService contratoService, RegistroService registroService,
                        DocumentoRepository documentoRepository, EntregaAcordadaRepository entregaRepository) {
        this.etapaRepository = etapaRepository;
        this.subetapaRepository = subetapaRepository;
        this.contratoService = contratoService;
        this.registroService = registroService;
        this.documentoRepository = documentoRepository;
        this.entregaRepository = entregaRepository;
    }

    @Transactional
    public List<EtapaResponse> listarPorContrato(Long contratoId) {
        Contrato contrato = contratoService.buscar(contratoId);
        List<Etapa> etapas = etapaRepository.findByContratoIdOrderByNumeroAsc(contratoId);
        // Contratos creados antes de que se agregara el seeding automático (ver
        // ContratoService.crear) quedaron sin etapas. Se completan aquí, de forma
        // perezosa e idempotente, en vez de requerir una migración de datos manual.
        if (etapas.isEmpty()) {
            etapas = etapaRepository.saveAll(GcconP010Plantilla.crearEtapas(contrato));
        }
        return etapas.stream()
                .map(EtapaMapper::toResponse)
                .toList();
    }

    @Transactional(readOnly = true)
    public EtapaResponse obtenerEtapaDeContrato(Long contratoId, Long etapaId) {
        contratoService.buscar(contratoId);
        Etapa etapa = buscar(etapaId);
        if (!etapa.getContrato().getId().equals(contratoId)) {
            throw ResourceNotFoundException.of("Etapa", etapaId);
        }
        return EtapaMapper.toResponse(etapa);
    }

    @Transactional(readOnly = true)
    public List<SubetapaResponse> listarSubetapas(Long etapaId) {
        Etapa etapa = buscar(etapaId);
        SecurityUtils.verificarAccesoAlContrato(etapa.getContrato());
        return subetapaRepository.findByEtapaIdOrderByCodigoAsc(etapaId).stream()
                .map(EtapaMapper::toSubetapaResponse)
                .toList();
    }

    @Transactional
    public SubetapaResponse cambiarEstadoSubetapa(Long subetapaId, EstadoSubetapa nuevoEstado) {
        Subetapa subetapa = subetapaRepository.findById(subetapaId)
                .orElseThrow(() -> ResourceNotFoundException.of("Subetapa", subetapaId));
        SecurityUtils.verificarAccesoAlContrato(subetapa.getEtapa().getContrato());
        TransicionesDeEstado.exigirQueAdmitaCambios(subetapa.getEtapa().getContrato());

        EstadoSubetapa anterior = subetapa.getEstado();
        // Antes esto era un setEstado directo: cualquier destino pasaba, y una
        // subetapa podía volver de COMPLETADA a PENDIENTE sin dejar constancia.
        TransicionesDeEstado.Sentido sentido = TransicionesDeEstado.validarSubetapa(anterior, nuevoEstado);
        if (sentido == TransicionesDeEstado.Sentido.SIN_CAMBIO) {
            return EtapaMapper.toSubetapaResponse(subetapa);
        }
        if (nuevoEstado == EstadoSubetapa.COMPLETADA) {
            exigirDocumentos(subetapa);
        }

        subetapa.setEstado(nuevoEstado);
        subetapaRepository.save(subetapa);

        // Traza propia de la subetapa, distinguible entre avance y retroceso: sin
        // esto, reabrir un sub-paso solo dejaba (a veces) un ETAPA_ACTUALIZADA
        // genérico que no decía qué sub-paso ni en qué dirección se movió.
        Contrato contrato = subetapa.getEtapa().getContrato();
        if (sentido == TransicionesDeEstado.Sentido.RETROCESO) {
            registroService.registrar(contrato, "SUBETAPA_REVERTIDA",
                    "Sub-paso " + subetapa.getCodigo() + " (" + subetapa.getNombre() + "): abierto otra vez para "
                            + "corregirlo. Estaba " + enPalabras(anterior) + " y queda " + enPalabras(nuevoEstado)
                            + ".");
        } else {
            registroService.registrar(contrato, "SUBETAPA_AVANZADA",
                    "Sub-paso " + subetapa.getCodigo() + " (" + subetapa.getNombre() + "): "
                            + enPalabras(nuevoEstado) + ".");
        }

        recalcularEtapa(subetapa.getEtapa());
        // Con el acta de inicio firmada y devuelta, el contrato está en
        // ejecución: pasa a ACTIVO para que corran los avisos de plazo (ver
        // ContratoService.activarPorActaDeInicioFirmada).
        if (nuevoEstado == EstadoSubetapa.COMPLETADA
                && GcconP010Plantilla.ACTA_FIRMADA_Y_ENVIO.equals(subetapa.getDocumentosRequeridos())) {
            contratoService.activarPorActaDeInicioFirmada(contrato);
        }
        return EtapaMapper.toSubetapaResponse(subetapa);
    }

    /**
     * El paso del acta de inicio «queda esperando», como lo describe el
     * proceso real, hasta que el supervisor carga el acta firmada y la
     * evidencia de que la devolvió por correo. Se exige aquí y no solo en el
     * panel: cerrar el paso con una llamada directa a la API dejaba el
     * expediente sin el acta, que es lo único que el paso tiene que dejar.
     *
     * <p>La regla es deliberadamente simple: al menos un PDF que no sea la
     * evidencia (el acta) y al menos dos documentos en el paso (el acta y la
     * evidencia). Hasta el 18-10-2026 bastaba cualquier PDF: dos PDF de la
     * evidencia del envío cerraban el paso sin el acta. La evidencia se
     * reconoce por el nombre con que la guarda el panel
     * ({@code ActaFirmadaYEnvio.NOMBRE_EVIDENCIA}).
     *
     * <p>Y al revés: desde que un acta equivocada se puede cambiar con «Cargar
     * otra» (31-12-2026), dos actas sumaban dos documentos y el paso se cerraba
     * sin la evidencia. Al menos uno de los dos tiene que no ser un acta.
     */
    private void exigirDocumentos(Subetapa subetapa) {
        if (GcconP010Plantilla.ENTREGAS_ACORDADAS.equals(subetapa.getDocumentosRequeridos())) {
            exigirEntregasAcordadas(subetapa);
            return;
        }
        if (!GcconP010Plantilla.ACTA_FIRMADA_Y_ENVIO.equals(subetapa.getDocumentosRequeridos())) {
            return;
        }
        long cargados = documentoRepository.countBySubetapaId(subetapa.getId());
        boolean hayActa = documentoRepository.existsBySubetapaIdAndTipoAndNombreNotLike(subetapa.getId(),
                TipoDocumento.PDF, NOMBRE_DE_LA_EVIDENCIA + "%");
        boolean hayEvidencia = cargados >= 2
                && documentoRepository.existsBySubetapaIdAndNombreNotLike(subetapa.getId(), NOMBRE_DEL_ACTA + "%");
        if (!hayActa || !hayEvidencia) {
            String loQueFalta = cargados == 0 ? "Todavía no ha cargado ninguno."
                    : !hayActa ? "Hay " + cargados + (cargados == 1 ? " cargado" : " cargados")
                            + ", pero falta el acta firmada en PDF."
                    : cargados == 1 ? "Falta uno: hay 1 documento cargado."
                    : "Hay " + cargados + " cargados, pero falta la evidencia de que la devolvió.";
            throw new BusinessException("Para cerrar este paso cargue el Acta de Inicio firmada (PDF) y la evidencia"
                    + " de que la devolvió por correo (pantallazo o PDF del correo). " + loQueFalta);
        }
    }

    /** El nombre con que el panel guarda la evidencia del envío del acta (ActaFirmadaYEnvio.tsx). */
    static final String NOMBRE_DE_LA_EVIDENCIA = "Evidencia del envío del acta";
    /** Así empiezan el acta que carga el supervisor y la que cargó Gestión (archivosDeLaCarga.ts). */
    private static final String NOMBRE_DEL_ACTA = "Acta de Inicio";

    /**
     * El paso del contacto con el contratista se llama «acuerdo de entregas», y
     * la hoja de Alex dice que en él «se establecen fechas de entrega». Hasta el
     * 22-10-2026 se cerraba con un clic y sin una sola fecha; ahora espera a que
     * el supervisor registre al menos una, igual que el del acta espera el acta.
     */
    private void exigirEntregasAcordadas(Subetapa subetapa) {
        Long contratoId = subetapa.getEtapa().getContrato().getId();
        if (entregaRepository.countByContratoId(contratoId) == 0) {
            throw new BusinessException("Para cerrar este paso registre las fechas de entrega que acordó con el "
                    + "contratista (en «Fechas de entrega acordadas», debajo del correo). Deben quedar dentro del "
                    + "plazo del contrato. Si su SICOT no muestra esa sección, es una versión anterior al "
                    + "22-10-2026: actualícelo.");
        }
    }

    @Transactional(readOnly = true)
    public Etapa buscar(Long id) {
        return etapaRepository.findById(id)
                .orElseThrow(() -> ResourceNotFoundException.of("Etapa", id));
    }

    /**
     * El estado como lo dice la pantalla. Estos textos los leen el supervisor y
     * el Administrador en Registros: hasta el 31-12-2026 decían «avanzó de
     * EN_CURSO a COMPLETADA».
     */
    private static String enPalabras(EstadoSubetapa estado) {
        return switch (estado) {
            case PENDIENTE -> "pendiente";
            case EN_CURSO -> "en curso";
            case COMPLETADA -> "completado";
        };
    }

    private void recalcularEtapa(Etapa etapa) {
        List<Subetapa> subetapas = subetapaRepository.findByEtapaIdOrderByCodigoAsc(etapa.getId());
        if (subetapas.isEmpty()) {
            return;
        }
        long completadas = subetapas.stream().filter(s -> s.getEstado() == EstadoSubetapa.COMPLETADA).count();
        boolean enProgreso = subetapas.stream()
                .anyMatch(s -> s.getEstado() == EstadoSubetapa.EN_CURSO || s.getEstado() == EstadoSubetapa.COMPLETADA);
        int porcentaje = (int) Math.round(completadas * 100.0 / subetapas.size());

        EstadoEtapa nuevoEstado;
        if (porcentaje == 100) {
            nuevoEstado = EstadoEtapa.COMPLETADA;
        } else if (enProgreso) {
            nuevoEstado = EstadoEtapa.EN_CURSO;
        } else {
            nuevoEstado = EstadoEtapa.PENDIENTE;
        }

        EstadoEtapa estadoAnterior = etapa.getEstado();
        int porcentajeAnterior = etapa.getPorcentaje();
        etapa.setEstado(nuevoEstado);
        etapa.setPorcentaje(porcentaje);
        etapaRepository.save(etapa);

        TransicionesDeEstado.Sentido sentido = TransicionesDeEstado.sentidoRecalculoEtapa(
                estadoAnterior, porcentajeAnterior, nuevoEstado, porcentaje);
        Contrato contrato = etapa.getContrato();
        if (sentido == TransicionesDeEstado.Sentido.RETROCESO) {
            // Antes avanzar y retroceder dejaban el mismo texto: quien auditara el
            // contrato no distinguía una corrección de un avance.
            registroService.registrar(contrato, "ETAPA_RETROCEDIDA",
                    "Paso " + etapa.getNumero() + " (" + etapa.getNombre() + "): baja del " + porcentajeAnterior
                            + " % al " + porcentaje + " % por una corrección.");
        } else if (sentido == TransicionesDeEstado.Sentido.AVANCE) {
            registroService.registrar(contrato, "ETAPA_ACTUALIZADA",
                    "Paso " + etapa.getNumero() + " (" + etapa.getNombre() + "): "
                            + (nuevoEstado == EstadoEtapa.COMPLETADA ? "completado." : "va en el " + porcentaje + " %."));
        }
    }
}
