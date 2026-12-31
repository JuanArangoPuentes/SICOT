package co.sena.sicot.service;

import co.sena.sicot.automatizacion.FotoDelContrato;
import co.sena.sicot.automatizacion.LectorDeContratos;
import co.sena.sicot.dto.cronograma.CronogramaResponse;
import co.sena.sicot.dto.etapa.EtapaResponse;
import co.sena.sicot.dto.etapa.SubetapaResponse;
import co.sena.sicot.dto.seguimiento.ConteoPorId;
import co.sena.sicot.dto.seguimiento.ContratoSeguimiento;
import co.sena.sicot.dto.seguimiento.DocumentoResumen;
import co.sena.sicot.dto.seguimiento.ProximaEntrega;
import co.sena.sicot.dto.seguimiento.ResumenDelSeguimiento;
import co.sena.sicot.dto.seguimiento.SeguimientoResponse;
import co.sena.sicot.dto.seguimiento.SupervisorSeguimiento;
import co.sena.sicot.dto.seguimiento.UltimaActividad;
import co.sena.sicot.entity.Contrato;
import co.sena.sicot.entity.Etapa;
import co.sena.sicot.entity.FirmaElectronica;
import co.sena.sicot.entity.Usuario;
import co.sena.sicot.entity.enums.EstadoContrato;
import co.sena.sicot.entity.enums.EstadoEtapa;
import co.sena.sicot.entity.enums.EstadoSubetapa;
import co.sena.sicot.entity.enums.Rol;
import co.sena.sicot.ia.PlantillaDocumentoIA;
import co.sena.sicot.mapper.EtapaMapper;
import co.sena.sicot.repository.AlertaRepository;
import co.sena.sicot.repository.ContratoRepository;
import co.sena.sicot.repository.DocumentoRepository;
import co.sena.sicot.repository.EtapaRepository;
import co.sena.sicot.repository.FirmaElectronicaRepository;
import co.sena.sicot.repository.RegistroRepository;
import co.sena.sicot.repository.UsuarioRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * En qué parte del proceso va cada supervisor, para el panel del Administrador.
 *
 * <h2>Por qué una sola consulta agregada y no llamadas por contrato</h2>
 * El panel podría armarse desde el navegador con los endpoints que ya existen
 * (contratos, etapas, cronograma, documentos, alertas, registros). Serían seis
 * peticiones por contrato: con treinta contratos abiertos, ciento ochenta viajes
 * cada vez que el Administrador abre la pestaña. Aquí son siete consultas en
 * total, agrupadas por conjunto de contratos, sin importar cuántos haya.
 *
 * <h2>Por qué el semáforo sale de {@link LectorDeContratos}</h2>
 * Es el mismo camino que usan el panel del supervisor y el motor de
 * automatizaciones. Si el Administrador viera un semáforo calculado de otra
 * forma, SICOT volvería a decir dos cosas distintas del mismo contrato el mismo
 * día, que es el problema que {@code CronogramaService} ya resolvió una vez.
 *
 * <p>Solo lee: no crea etapas en contratos que no las tengan (eso lo hace
 * {@code EtapaService.listarPorContrato} cuando el supervisor abre su panel).
 * Un contrato sin etapas se muestra con cero subetapas, que es la verdad.
 */
@Service
public class SeguimientoService {

    /** Los estados en los que un contrato todavía está en manos de su supervisor. */
    static final Set<EstadoContrato> ABIERTOS =
            EnumSet.of(EstadoContrato.BORRADOR, EstadoContrato.ACTIVO, EstadoContrato.SUSPENDIDO);

    /**
     * En qué sub-paso se arma cada documento formal del supervisor. Si el
     * sub-paso está cerrado y el documento no está en el expediente, es lo que
     * más le importa saber a quien supervisa. El mismo catálogo que pinta el
     * panel ({@code FORMAL_DOCS} en contractFlow.ts).
     */
    private static final Map<String, String> DOCUMENTO_DEL_SUBPASO = Map.of(
            "3.4", "INFORME_SUPERVISION", "4.3", "ACTA_RECIBO",
            "5.3", "CERTIFICACION_CUMPLIMIENTO", "6.3", "INFORME_FINAL");

    private static final DateTimeFormatter FECHA = DateTimeFormatter.ofPattern("dd/MM/yyyy");

    private final UsuarioRepository usuarioRepository;
    private final ContratoRepository contratoRepository;
    private final EtapaRepository etapaRepository;
    private final DocumentoRepository documentoRepository;
    private final AlertaRepository alertaRepository;
    private final RegistroRepository registroRepository;
    private final FirmaElectronicaRepository firmaRepository;
    private final LectorDeContratos lectorDeContratos;
    private final Clock reloj;

    public SeguimientoService(UsuarioRepository usuarioRepository, ContratoRepository contratoRepository,
                              EtapaRepository etapaRepository, DocumentoRepository documentoRepository,
                              AlertaRepository alertaRepository, RegistroRepository registroRepository,
                              FirmaElectronicaRepository firmaRepository, LectorDeContratos lectorDeContratos,
                              Clock reloj) {
        this.usuarioRepository = usuarioRepository;
        this.contratoRepository = contratoRepository;
        this.etapaRepository = etapaRepository;
        this.documentoRepository = documentoRepository;
        this.alertaRepository = alertaRepository;
        this.registroRepository = registroRepository;
        this.firmaRepository = firmaRepository;
        this.lectorDeContratos = lectorDeContratos;
        this.reloj = reloj;
    }

    @Transactional(readOnly = true)
    public SeguimientoResponse supervisores() {
        LocalDate hoy = LocalDate.now(reloj);
        List<Contrato> contratos = contratoRepository.findByEstadoInOrderByFechaCreacionDesc(ABIERTOS);
        List<Long> ids = contratos.stream().map(Contrato::getId).toList();

        Map<Long, FotoDelContrato> fotos = lectorDeContratos.de(contratos).stream()
                .collect(Collectors.toMap(FotoDelContrato::contratoId, Function.identity()));
        // Un IN con la lista vacía no es válido en todas las bases: sin
        // contratos abiertos no hay nada que consultar.
        Map<Long, List<Etapa>> etapas = ids.isEmpty() ? Map.of()
                : etapaRepository.findByContratoIdInOrderByNumeroAsc(ids).stream()
                        .collect(Collectors.groupingBy(e -> e.getContrato().getId()));
        Map<Long, List<DocumentoResumen>> documentos = ids.isEmpty() ? Map.of()
                : documentoRepository.resumenPorContratos(ids).stream()
                        .collect(Collectors.groupingBy(DocumentoResumen::contratoId));
        Map<Long, Long> alertas = ids.isEmpty() ? Map.of()
                : alertaRepository.contarSinLeerPorContrato(ids).stream()
                        .collect(Collectors.toMap(ConteoPorId::id, ConteoPorId::total));
        Map<Long, UltimaActividad> ultima = ids.isEmpty() ? Map.of()
                : registroRepository.ultimaPorContrato(ids).stream()
                        .collect(Collectors.toMap(UltimaActividad::contratoId, Function.identity(), (a, b) -> a));
        Map<Long, Long> finalizados = contratoRepository.contarFinalizadosPorSupervisor().stream()
                .collect(Collectors.toMap(ConteoPorId::id, ConteoPorId::total));
        Set<Long> conFirma = firmaRepository.findAllByOrderByFechaAsignacionDesc().stream()
                .filter(FirmaElectronica::isActiva)
                .map(f -> f.getUsuario().getId())
                .collect(Collectors.toSet());

        Map<Long, List<ContratoSeguimiento>> porSupervisor = new LinkedHashMap<>();
        List<ContratoSeguimiento> sinSupervisor = new ArrayList<>();
        List<ContratoSeguimiento> todos = new ArrayList<>();
        for (Contrato contrato : contratos) {
            Usuario supervisor = contrato.getSupervisor();
            // Una cuenta a la que se le cambió el rol no supervisa nada: el
            // contrato sale entre los que no tienen supervisor, y lo que le
            // falta es eso, no una firma.
            boolean tieneSupervisor = supervisor != null && supervisor.getRol() == Rol.SUPERVISOR;
            boolean leFaltaLaFirma = tieneSupervisor && !conFirma.contains(supervisor.getId());
            ContratoSeguimiento fila = fila(contrato, fotos.get(contrato.getId()),
                    etapas.getOrDefault(contrato.getId(), List.of()),
                    documentos.getOrDefault(contrato.getId(), List.of()),
                    alertas.getOrDefault(contrato.getId(), 0L),
                    ultima.get(contrato.getId()), tieneSupervisor, leFaltaLaFirma, hoy);
            todos.add(fila);
            if (supervisor == null) {
                sinSupervisor.add(fila);
            } else {
                porSupervisor.computeIfAbsent(supervisor.getId(), k -> new ArrayList<>()).add(fila);
            }
        }

        List<SupervisorSeguimiento> supervisores = new ArrayList<>();
        Set<Long> listados = new java.util.HashSet<>();
        for (Usuario u : usuarioRepository.findByRolOrderByNombreAsc(Rol.SUPERVISOR)) {
            listados.add(u.getId());
            List<ContratoSeguimiento> suyos = porSupervisor.getOrDefault(u.getId(), List.of());
            // Una cuenta desactivada sin contratos abiertos ya no es nadie a
            // quien hacer seguimiento. Con contratos abiertos sí se muestra:
            // es justamente el caso que el Administrador tiene que reasignar.
            if (!u.isActivo() && suyos.isEmpty()) {
                continue;
            }
            supervisores.add(new SupervisorSeguimiento(u.getId(), u.getNombre(), u.getEmail(), u.isActivo(),
                    conFirma.contains(u.getId()), finalizados.getOrDefault(u.getId(), 0L), suyos));
        }
        // Un contrato abierto cuya cuenta asignada ya no tiene el rol Supervisor
        // (se le cambió el rol después de asignarlo) no aparecía en ninguna
        // lista: ni con su supervisor, que ya no se lista, ni sin supervisor,
        // porque el campo no es nulo. Es la desaparición silenciosa contra la
        // que advierte ContratoRepository; se muestra con los que no tienen
        // supervisor, que es lo que en la práctica le pasa.
        porSupervisor.forEach((idSupervisor, contratosDeEl) -> {
            if (!listados.contains(idSupervisor)) {
                sinSupervisor.addAll(contratosDeEl);
            }
        });
        return new SeguimientoResponse(supervisores, sinSupervisor,
                resumir(hoy, todos, sinSupervisor.size(), supervisores),
                todos.stream().sorted(ORDEN_DE_ATENCION).map(ContratoSeguimiento::id).toList(),
                Instant.now(reloj));
    }

    /**
     * Primero lo que va mal y, a igual gravedad, lo que lleva más tiempo
     * quieto. Un contrato en el que nadie ha hecho nada va antes que cualquiera
     * de su grupo: es el más quieto de todos.
     */
    static final Comparator<ContratoSeguimiento> ORDEN_DE_ATENCION = Comparator
            .comparingInt(SeguimientoService::gravedad)
            .thenComparing(ContratoSeguimiento::diasSinMovimiento,
                    Comparator.nullsFirst(Comparator.reverseOrder()))
            .thenComparing(ContratoSeguimiento::id);

    private static int gravedad(ContratoSeguimiento c) {
        return switch (c.estado()) {
            case ACTIVO -> switch (semaforo(c)) {
                case ROJO -> 0;
                case AMARILLO -> 1;
                case SIN_DATOS -> 2;
                case VERDE -> 3;
            };
            case SUSPENDIDO -> 4;
            default -> 5;
        };
    }

    private static Cronograma.Semaforo semaforo(ContratoSeguimiento c) {
        return c.cronograma() == null ? Cronograma.Semaforo.SIN_DATOS : c.cronograma().semaforo();
    }

    private static ResumenDelSeguimiento resumir(LocalDate hoy, List<ContratoSeguimiento> todos, long sinSupervisor,
                                                 List<SupervisorSeguimiento> supervisores) {
        Map<EstadoContrato, Long> porEstado = todos.stream()
                .collect(Collectors.groupingBy(ContratoSeguimiento::estado, Collectors.counting()));
        Map<Cronograma.Semaforo, Long> porSemaforo = todos.stream()
                .filter(c -> c.estado() == EstadoContrato.ACTIVO)
                .collect(Collectors.groupingBy(SeguimientoService::semaforo, Collectors.counting()));
        long activos = porEstado.getOrDefault(EstadoContrato.ACTIVO, 0L);
        long atrasados = porSemaforo.getOrDefault(Cronograma.Semaforo.ROJO, 0L);
        long enRiesgo = porSemaforo.getOrDefault(Cronograma.Semaforo.AMARILLO, 0L);
        long sinDatos = porSemaforo.getOrDefault(Cronograma.Semaforo.SIN_DATOS, 0L);
        long suspendidos = porEstado.getOrDefault(EstadoContrato.SUSPENDIDO, 0L);
        long borradores = porEstado.getOrDefault(EstadoContrato.BORRADOR, 0L);
        return new ResumenDelSeguimiento(hoy,
                frase(hoy, activos, atrasados, enRiesgo, sinDatos, suspendidos, borradores),
                activos, porSemaforo.getOrDefault(Cronograma.Semaforo.VERDE, 0L), enRiesgo, atrasados, sinDatos,
                suspendidos, borradores, sinSupervisor,
                supervisores.stream().filter(s -> !s.firmaVigente() && !s.contratos().isEmpty()).count(),
                todos.stream().mapToLong(c -> subpasosSinDocumento(c.etapas(), c.documentos()).size()).sum());
    }

    /** «Al 31/12/2026: 7 contratos activos, 2 atrasados, 1 en riesgo. Además, 1 suspendido.» */
    private static String frase(LocalDate hoy, long activos, long atrasados, long enRiesgo, long sinDatos,
                                long suspendidos, long borradores) {
        StringBuilder frase = new StringBuilder("Al ").append(FECHA.format(hoy)).append(": ");
        if (activos == 0) {
            frase.append("no hay contratos activos");
        } else {
            frase.append(cantidad(activos, "contrato activo", "contratos activos"));
            if (atrasados + enRiesgo + sinDatos == 0) {
                frase.append(activos == 1 ? ", a tiempo" : ", todos a tiempo");
            }
            if (atrasados > 0) {
                frase.append(", ").append(cantidad(atrasados, "atrasado", "atrasados"));
            }
            if (enRiesgo > 0) {
                frase.append(", ").append(enRiesgo).append(" en riesgo");
            }
            if (sinDatos > 0) {
                frase.append(", ").append(sinDatos).append(" sin datos de plazo");
            }
        }
        frase.append('.');
        List<String> aparte = new ArrayList<>();
        if (suspendidos > 0) {
            aparte.add(cantidad(suspendidos, "suspendido", "suspendidos"));
        }
        if (borradores > 0) {
            aparte.add(borradores + " en borrador");
        }
        if (!aparte.isEmpty()) {
            frase.append(" Además, ").append(String.join(" y ", aparte)).append('.');
        }
        return frase.toString();
    }

    private static String cantidad(long n, String uno, String varios) {
        return n + " " + (n == 1 ? uno : varios);
    }

    /** Los sub-pasos cerrados cuyo documento formal no está en el expediente. */
    private static List<String> subpasosSinDocumento(List<EtapaResponse> etapas, List<DocumentoResumen> documentos) {
        return etapas.stream().flatMap(e -> e.subEtapas().stream())
                .filter(s -> s.estado() == EstadoSubetapa.COMPLETADA
                        && DOCUMENTO_DEL_SUBPASO.containsKey(s.codigo())
                        && documentos.stream().noneMatch(d -> s.codigo().equals(d.subetapaCodigo())))
                .map(SubetapaResponse::codigo)
                .toList();
    }

    /**
     * Lo que hay pendiente en un contrato, de lo que lo tiene detenido a lo que
     * sigue. Solo dice lo que se deduce de los datos: qué sub-paso toca, qué
     * documento falta y si hay quien lo firme.
     */
    private static List<String> queFalta(Contrato c, List<EtapaResponse> etapas, List<DocumentoResumen> documentos,
                                         SubetapaResponse enCurso, boolean tieneSupervisor, boolean leFaltaLaFirma) {
        List<String> falta = new ArrayList<>();
        if (!tieneSupervisor) {
            falta.add("Asignarle un supervisor");
        }
        if (leFaltaLaFirma) {
            falta.add("La firma electrónica del supervisor");
        }
        for (String codigo : subpasosSinDocumento(etapas, documentos)) {
            falta.add(PlantillaDocumentoIA.CATALOGO.get(DOCUMENTO_DEL_SUBPASO.get(codigo)).nombre()
                    + ": el " + codigo + " se cerró sin el documento");
        }
        if (c.getEstado() == EstadoContrato.BORRADOR) {
            falta.add("Que Gestión active el contrato");
        } else if (c.getEstado() == EstadoContrato.SUSPENDIDO) {
            falta.add("Que se reanude el contrato");
        } else if (enCurso != null) {
            falta.add(enCurso.codigo() + " " + enCurso.nombre());
        }
        return falta;
    }

    private ContratoSeguimiento fila(Contrato c, FotoDelContrato foto, List<Etapa> etapas,
                                     List<DocumentoResumen> documentos, long alertasSinLeer,
                                     UltimaActividad ultima, boolean tieneSupervisor, boolean leFaltaLaFirma,
                                     LocalDate hoy) {
        List<EtapaResponse> etapasDto = etapas.stream().map(EtapaMapper::toResponse).toList();
        Etapa enCurso = etapas.stream().filter(e -> e.getEstado() != EstadoEtapa.COMPLETADA).findFirst().orElse(null);
        // La subetapa en la que se está trabajando es la primera sin cerrar de
        // la etapa actual, igual que en GuiaDelPasoActual. Antes se buscaba la
        // primera en estado EN_CURSO, pero en el flujo real ese estado solo lo
        // tiene la primera subetapa de cada paso: el panel del supervisor cierra
        // las demás directamente de PENDIENTE a COMPLETADA. Con eso «Trabajando
        // en» salía casi siempre vacío (revisión del 24-09-2026).
        SubetapaResponse subEnCurso = enCurso == null ? null : etapasDto.stream()
                .filter(e -> e.numero() == enCurso.getNumero())
                .flatMap(e -> e.subEtapas().stream())
                .filter(s -> s.estado() != EstadoSubetapa.COMPLETADA)
                .findFirst()
                .orElse(null);
        long total = foto != null ? foto.subetapasTotales() : 0;
        long completadas = foto != null ? foto.subetapasCompletadas() : 0;
        CronogramaResponse cronograma = foto != null ? CronogramaResponse.de(foto.cronograma(hoy)) : null;
        List<FotoDelContrato.Entrega> entregas = foto != null ? foto.entregas() : List.of();
        ProximaEntrega proxima = entregas.stream()
                .filter(e -> !e.fecha().isBefore(hoy))
                .min(Comparator.comparing(FotoDelContrato.Entrega::fecha))
                .map(e -> new ProximaEntrega(e.numero(), e.fecha(), e.descripcion()))
                .orElse(null);
        // Días de calendario del Centro: lo que se hizo anoche a las 11 es de
        // ayer, no de «hace 0 días» ni del día siguiente en UTC.
        Long diasSinMovimiento = ultima == null ? null
                : Math.max(0, ChronoUnit.DAYS.between(LocalDate.ofInstant(ultima.fecha(), reloj.getZone()), hoy));
        return new ContratoSeguimiento(
                c.getId(), c.getNumeroContrato(), c.getObjeto(), c.getContratista(), c.getEstado(),
                c.getValor(), c.getFechaInicio(), c.getFechaFin(), cronograma,
                completadas, total,
                enCurso != null ? enCurso.getNumero() : null,
                enCurso != null ? enCurso.getNombre() : null,
                subEnCurso, etapasDto,
                documentos,
                alertasSinLeer, ultima, diasSinMovimiento, entregas.size(), proxima,
                queFalta(c, etapasDto, documentos, subEnCurso, tieneSupervisor, leFaltaLaFirma));
    }
}
