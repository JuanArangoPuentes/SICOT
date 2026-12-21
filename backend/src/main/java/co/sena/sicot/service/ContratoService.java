package co.sena.sicot.service;

import co.sena.sicot.dto.contrato.ActualizarContratoRequest;
import co.sena.sicot.dto.contrato.AsignarSupervisorRequest;
import co.sena.sicot.dto.contrato.InvitacionDeSupervisorResponse;
import co.sena.sicot.dto.contrato.InvitarSupervisorRequest;
import co.sena.sicot.dto.contrato.CambiarEstadoContratoRequest;
import co.sena.sicot.dto.contrato.ContratoResponse;
import co.sena.sicot.dto.contrato.CrearContratoRequest;
import co.sena.sicot.entity.Contrato;
import co.sena.sicot.entity.Etapa;
import co.sena.sicot.entity.Usuario;
import co.sena.sicot.entity.enums.EstadoContrato;
import co.sena.sicot.entity.enums.EstadoEtapa;
import co.sena.sicot.exception.BusinessException;
import co.sena.sicot.exception.ResourceNotFoundException;
import co.sena.sicot.entity.enums.Rol;
import co.sena.sicot.mapper.ContratoMapper;
import co.sena.sicot.repository.ContratoRepository;
import co.sena.sicot.repository.EtapaRepository;
import co.sena.sicot.repository.UsuarioRepository;
import co.sena.sicot.security.SecurityUtils;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.List;

@Service
public class ContratoService {

    /**
     * Tope del listado de contratos.
     *
     * <p>Mismo criterio que {@code MAX_ALERTAS_LISTADO} y
     * {@code MAX_REGISTROS_LISTADO}: no es una paginación de verdad —que el
     * frontend todavía no sabe recorrer— sino un techo que impide que una
     * pantalla cargue la tabla entera. Quinientos contratos es más de lo que un
     * Centro maneja en varios años, así que hoy nadie lo alcanza; está para que
     * el día que se alcance el sistema siga respondiendo en lugar de degradarse
     * sin que nadie sepa por qué.
     */
    public static final int MAX_CONTRATOS_LISTADO = 500;

    private final ContratoRepository contratoRepository;
    private final UsuarioRepository usuarioRepository;
    private final RegistroService registroService;
    private final EtapaRepository etapaRepository;
    private final UsuarioService usuarioService;

    /**
     * Para abrir la transacción de la invitación a mano y mandar el correo
     * después del commit (ver {@link #invitarYAsignarSupervisor}).
     */
    private final TransactionTemplate transaccion;

    public ContratoService(ContratoRepository contratoRepository,
                           UsuarioRepository usuarioRepository,
                           RegistroService registroService,
                           EtapaRepository etapaRepository,
                           UsuarioService usuarioService,
                           TransactionTemplate transaccion) {
        this.transaccion = transaccion;
        this.contratoRepository = contratoRepository;
        this.usuarioRepository = usuarioRepository;
        this.registroService = registroService;
        this.etapaRepository = etapaRepository;
        this.usuarioService = usuarioService;
    }

    @Transactional(readOnly = true)
    public List<ContratoResponse> listar(Long supervisorId, EstadoContrato estado) {
        Usuario actual = SecurityUtils.currentUsuario();
        if (actual != null && actual.getRol() == Rol.SUPERVISOR) {
            // Un supervisor solo puede listar SUS propios contratos — se ignora
            // cualquier supervisorId que haya pedido en la consulta para que no
            // pueda ver los contratos de otro supervisor con solo cambiar el
            // parámetro, y sin filtro no ve el listado completo del sistema.
            supervisorId = actual.getId();
        }
        Pageable limite = PageRequest.of(0, MAX_CONTRATOS_LISTADO);
        List<Contrato> contratos;
        if (supervisorId != null && estado != null) {
            contratos = contratoRepository
                    .findBySupervisorIdAndEstadoOrderByFechaCreacionDesc(supervisorId, estado, limite);
        } else if (supervisorId != null) {
            contratos = contratoRepository.findBySupervisorIdOrderByFechaCreacionDesc(supervisorId, limite);
        } else if (estado != null) {
            contratos = contratoRepository.findByEstadoOrderByFechaCreacionDesc(estado, limite);
        } else {
            contratos = contratoRepository.findAllByOrderByFechaCreacionDesc(limite);
        }
        return contratos.stream().map(ContratoMapper::toResponse).toList();
    }

    @Transactional(readOnly = true)
    public ContratoResponse obtener(Long id) {
        return ContratoMapper.toResponse(buscar(id));
    }

    @Transactional
    public ContratoResponse crear(CrearContratoRequest request) {
        String numero = request.numeroContrato().trim();
        if (contratoRepository.existsByNumeroContrato(numero)) {
            throw new BusinessException("Ya existe un contrato con el número " + numero + ".");
        }
        if (request.fechaFin() != null && request.fechaInicio() != null
                && request.fechaFin().isBefore(request.fechaInicio())) {
            throw new BusinessException("La fecha de fin no puede ser anterior a la fecha de inicio.");
        }

        Contrato contrato = new Contrato();
        contrato.setNumeroContrato(numero);
        contrato.setObjeto(request.objeto().trim());
        contrato.setValor(request.valor());
        contrato.setFechaInicio(request.fechaInicio());
        contrato.setFechaFin(request.fechaFin());
        contrato.setEstado(EstadoContrato.BORRADOR);
        contrato.setTipoContrato(request.tipoContrato());
        contrato.setContratista(request.contratista());
        contrato.setContratistaNit(request.contratistaNit());
        contrato.setRepresentanteLegal(request.representanteLegal());
        contrato.setLugarEjecucion(request.lugarEjecucion());
        contrato.setNumeroRegistroPresupuestal(request.numeroRegistroPresupuestal());
        contrato.setFechaRegistroPresupuestal(request.fechaRegistroPresupuestal());
        contrato.setCentroCosto(request.centroCosto());
        contrato.setPlazo(enBlancoComoNulo(request.plazo()));
        contrato.setFechaAprobacionGarantias(request.fechaAprobacionGarantias());
        contrato.setEnlaceSecop(enBlancoComoNulo(request.enlaceSecop()));
        contrato.setApoyoSupervision(enBlancoComoNulo(request.apoyoSupervision()));
        contrato.setFechaDesignacion(request.fechaDesignacion());
        contrato.setCorreoContratista(enBlancoComoNulo(request.correoContratista()));
        contrato.setTelefonoContratista(enBlancoComoNulo(request.telefonoContratista()));
        Usuario supervisor = request.supervisorId() != null ? buscarSupervisor(request.supervisorId()) : null;
        contrato.setSupervisor(supervisor);
        Contrato guardado = contratoRepository.save(contrato);
        etapaRepository.saveAll(GcconP010Plantilla.crearEtapas(guardado));
        registroService.registrar(guardado, "CONTRATO_CREADO",
                "Contrato " + numero + " creado en estado BORRADOR.");
        // Elegir al supervisor en el mismo formulario de creación es el camino
        // habitual de Gestión, y antes no dejaba SUPERVISOR_ASIGNADO: el
        // supervisor no recibía la alerta ni el correo (las dispara esa acción
        // de la auditoría) y solo se avisaba si después se reasignaba con el
        // PATCH. Ahora los dos caminos registran lo mismo, que es justo lo que
        // el proceso real le pide al sistema en el paso 1.
        if (supervisor != null) {
            registrarAsignacion(guardado, supervisor);
            registroService.registrar(guardado, "DESIGNACION_REGISTRADA",
                    "Etapa 1 (designación de la supervisión) completada al registrar el contrato con su supervisor;"
                            + " el proceso arranca en la firma del Acta de Inicio.");
        }
        return ContratoMapper.toResponse(guardado);
    }

    @Transactional
    public ContratoResponse actualizar(Long id, ActualizarContratoRequest request) {
        Contrato contrato = buscar(id);
        TransicionesDeEstado.exigirQueAdmitaCambios(contrato);
        String numero = request.numeroContrato().trim();
        if (contratoRepository.existsByNumeroContratoAndIdNot(numero, id)) {
            throw new BusinessException("Ya existe un contrato con el número " + numero + ".");
        }
        if (request.fechaFin() != null && request.fechaInicio() != null
                && request.fechaFin().isBefore(request.fechaInicio())) {
            throw new BusinessException("La fecha de fin no puede ser anterior a la fecha de inicio.");
        }
        contrato.setNumeroContrato(numero);
        contrato.setObjeto(request.objeto().trim());
        contrato.setValor(request.valor());
        contrato.setFechaInicio(request.fechaInicio());
        contrato.setFechaFin(request.fechaFin());
        contrato.setTipoContrato(request.tipoContrato());
        contrato.setContratista(request.contratista());
        contrato.setContratistaNit(request.contratistaNit());
        contrato.setRepresentanteLegal(request.representanteLegal());
        contrato.setLugarEjecucion(request.lugarEjecucion());
        contrato.setNumeroRegistroPresupuestal(request.numeroRegistroPresupuestal());
        contrato.setFechaRegistroPresupuestal(request.fechaRegistroPresupuestal());
        contrato.setCentroCosto(request.centroCosto());
        contrato.setPlazo(enBlancoComoNulo(request.plazo()));
        contrato.setFechaAprobacionGarantias(request.fechaAprobacionGarantias());
        contrato.setEnlaceSecop(enBlancoComoNulo(request.enlaceSecop()));
        contrato.setApoyoSupervision(enBlancoComoNulo(request.apoyoSupervision()));
        contrato.setFechaDesignacion(request.fechaDesignacion());
        // Correo y teléfono: sin el campo (null) se conserva el que había; vacío
        // lo borra. Desde el 22-10-2026 el supervisor también los llena (desde
        // el registro de proveedores del SECOP II), y una corrección de Gestión
        // hecha con la lista cargada antes no debe borrarlos: la pantalla los
        // manda solo cuando Gestión los cambió. Las instalaciones de escritorio
        // anteriores no envían el teléfono.
        if (request.correoContratista() != null) {
            contrato.setCorreoContratista(enBlancoComoNulo(request.correoContratista()));
        }
        if (request.telefonoContratista() != null) {
            contrato.setTelefonoContratista(enBlancoComoNulo(request.telefonoContratista()));
        }
        Contrato guardado = contratoRepository.save(contrato);
        registroService.registrar(guardado, "CONTRATO_ACTUALIZADO",
                "Se actualizó la información general del contrato " + numero + ".");
        return ContratoMapper.toResponse(guardado);
    }

    @Transactional
    public ContratoResponse asignarSupervisor(Long id, AsignarSupervisorRequest request) {
        Contrato contrato = buscar(id);
        Usuario supervisor = buscarSupervisor(request.supervisorId());
        if (contrato.getSupervisor() != null && contrato.getSupervisor().getId().equals(supervisor.getId())) {
            // Ya es su supervisor: no hay asignación nueva que auditar ni que
            // avisar. Como cada asignación avisa por sí misma (ver
            // NotificacionDeSupervisorAsignado), repetir la misma elección le
            // mandaría otra vez la alerta y el correo de «se le asignó».
            return ContratoMapper.toResponse(contrato);
        }
        contrato.setSupervisor(supervisor);
        Contrato guardado = contratoRepository.save(contrato);
        registrarAsignacion(guardado, supervisor);
        // Si el contrato nació sin supervisor, asignárselo es la designación:
        // la etapa 1 queda hecha y el supervisor arranca en el paso del acta.
        List<Etapa> etapas = etapaRepository.findByContratoIdOrderByNumeroAsc(guardado.getId());
        if (GcconP010Plantilla.completarDesignacion(etapas)) {
            etapaRepository.saveAll(etapas);
            registroService.registrar(guardado, "DESIGNACION_REGISTRADA",
                    "Etapa 1 (designación de la supervisión) completada al asignar al supervisor; el proceso pasa"
                            + " a la firma del Acta de Inicio.");
        }
        return ContratoMapper.toResponse(guardado);
    }

    /**
     * Pone un supervisor en el contrato <b>por su correo</b>, creándole la
     * cuenta y mandándole con qué entrar si todavía no la tenía.
     *
     * <h2>Por qué un camino propio y no el de siempre</h2>
     * {@link #asignarSupervisor} recibe el id de alguien que ya está en SICOT,
     * y eso obligaba a que antes el Administrador creara la cuenta y le
     * mandara la clave: tres pasos repartidos entre dos personas para lo que
     * en el Centro es uno solo. Un supervisor nuevo se quedaba sin recibir
     * nada y nadie se enteraba de que faltaba un paso.
     *
     * <p>El aviso de designación sale igual que siempre, porque esto termina
     * pasando por {@link #asignarSupervisor}: quien lo recibe ya tiene cuenta
     * —la acaba de recibir por correo— y el aviso le dice dónde descargar
     * SICOT y qué hacer primero.
     */
    // Sin @Transactional a propósito: la transacción va por dentro, con
    // TransactionTemplate, para que el correo con la clave salga DESPUÉS del
    // commit. Antes salía dentro, y si algo fallaba después de crear la cuenta
    // (la asignación, la auditoría) la transacción se deshacía pero el correo
    // ya había llegado: una clave para una cuenta que no existe. Se hace aquí y
    // no con un afterCommit porque la respuesta tiene que decir si el correo
    // salió, y entregar la clave en mano cuando no.
    public InvitacionDeSupervisorResponse invitarYAsignarSupervisor(Long id, InvitarSupervisorRequest request) {
        Invitacion hecha = transaccion.execute(estado -> {
            // Que el contrato exista se comprueba ANTES de crear a nadie: si
            // no, un id equivocado dejaría una cuenta de supervisor huérfana.
            buscar(id);
            UsuarioService.SupervisorInvitado creado =
                    usuarioService.invitarSupervisor(request.nombre(), request.email(), request.telefono());
            return new Invitacion(creado,
                    asignarSupervisor(id, new AsignarSupervisorRequest(creado.usuario().getId())));
        });
        // Ya confirmado: la cuenta existe de verdad, y ahora sí sale la clave.
        UsuarioService.SupervisorInvitado invitado = usuarioService.enviarCredencialesAlInvitado(hecha.invitado());
        ContratoResponse contrato = hecha.contrato();

        String detalle;
        if (!invitado.cuentaCreada()) {
            detalle = invitado.usuario().getNombre() + " ya tenía cuenta en SICOT; conserva su clave de siempre."
                    + " Le llega el aviso de la designación a su bandeja.";
        } else if (invitado.credencialesEnviadas()) {
            detalle = "Se le creó la cuenta y se enviaron sus datos de acceso a " + invitado.usuario().getEmail()
                    + ". Con ellos entra después de instalar SICOT.";
        } else {
            detalle = "Se le creó la cuenta, pero el correo no pudo salir (el servidor de correo no está"
                    + " configurado o lo rechazó). Entréguele usted el usuario «" + invitado.usuario().getEmail()
                    + "» y la clave que aparece aquí: no se vuelve a mostrar.";
        }
        return new InvitacionDeSupervisorResponse(contrato, invitado.cuentaCreada(),
                invitado.credencialesEnviadas(),
                invitado.credencialesEnviadas() ? null : invitado.claveNueva(), detalle);
    }

    /** Lo que deja la transacción de {@link #invitarYAsignarSupervisor}, antes del correo. */
    private record Invitacion(UsuarioService.SupervisorInvitado invitado, ContratoResponse contrato) {
    }

    /**
     * Deja la acción SUPERVISOR_ASIGNADO en la auditoría. Es lo que, al
     * confirmarse la transacción, dispara la regla NotificacionDeSupervisorAsignado
     * (alerta en el panel y correo al supervisor), así que todo camino que
     * asigne un supervisor tiene que pasar por aquí.
     */
    private void registrarAsignacion(Contrato contrato, Usuario supervisor) {
        registroService.registrar(contrato, "SUPERVISOR_ASIGNADO",
                "Supervisor asignado: " + supervisor.getNombre() + " (" + supervisor.getEmail() + ").");
    }

    @Transactional
    public ContratoResponse cambiarEstado(Long id, CambiarEstadoContratoRequest request) {
        Contrato contrato = buscar(id);
        EstadoContrato anterior = contrato.getEstado();
        EstadoContrato destino = request.estado();

        // Antes esto era un setEstado directo: cualquier destino desde cualquier
        // origen pasaba, así que FINALIZADO -> BORRADOR era una petición válida.
        // validarContrato solo cierra lo que contradice el código (* -> BORRADOR);
        // el resto de la máquina de estados del contrato no está confirmada en la
        // documentación del SENA y queda PENDIENTE_DE_DEFINIR, permitida.
        TransicionesDeEstado.Sentido sentido = TransicionesDeEstado.validarContrato(anterior, destino);
        if (sentido == TransicionesDeEstado.Sentido.SIN_CAMBIO) {
            return ContratoMapper.toResponse(contrato);
        }
        if (destino == EstadoContrato.FINALIZADO) {
            exigirEtapasCompletas(contrato);
        }

        contrato.setEstado(destino);
        Contrato guardado = contratoRepository.save(contrato);
        registroService.registrar(guardado, "ESTADO_CAMBIADO",
                "Estado del contrato: " + anterior.name() + " → " + destino.name() + ".");
        return ContratoMapper.toResponse(guardado);
    }

    /**
     * Un contrato solo se finaliza con sus etapas completas: cerrarlo con pasos
     * sin hacer dejaba un expediente cerrado e incompleto, y desde el 15-12-2026
     * un contrato cerrado ya no admite cambios (revisión del 13-12-2026,
     * hallazgo M2). El que termina antes de tiempo se cancela.
     */
    private void exigirEtapasCompletas(Contrato contrato) {
        List<Etapa> etapas = etapaRepository.findByContratoIdOrderByNumeroAsc(contrato.getId());
        List<String> pendientes = etapas.stream()
                .filter(e -> e.getEstado() != EstadoEtapa.COMPLETADA)
                .map(e -> String.valueOf(e.getNumero()))
                .toList();
        if (etapas.isEmpty() || !pendientes.isEmpty()) {
            throw new BusinessException("El contrato no se puede finalizar con pasos sin completar"
                    + (pendientes.isEmpty() ? "" : " (falta" + (pendientes.size() == 1 ? " el paso " : "n los pasos ")
                    + String.join(", ", pendientes) + ")")
                    + ". Si el contrato terminó antes de tiempo, cancélelo.");
        }
    }

    /**
     * El contrato entra en ejecución cuando el supervisor devuelve firmada el
     * Acta de Inicio: lo llama {@code EtapaService} al cerrarse el paso 2.1.
     *
     * <h2>Por qué no basta el botón «Activar» de Gestión</h2>
     * Las reglas de calendario del motor —el aviso de vencimiento, el
     * recordatorio de cada entrega acordada— solo miran contratos ACTIVO
     * ({@code LectorDeContratos.vigentes}). En el proceso real nadie «activa»
     * un contrato: arranca con el acta de inicio firmada (hoja de Alex, paso 2).
     * Si Gestión no pulsaba «Activar», el contrato se quedaba en BORRADOR todo
     * su plazo y ninguno de esos avisos salía, sin que nada lo dijera: en el
     * recorrido del 06-11-2026 el contrato del Lote 4 llegó al cierre del paso
     * 6 en BORRADOR.
     *
     * <p>Solo mueve BORRADOR → ACTIVO, la única transición del contrato que el
     * backend tiene confirmada; un contrato suspendido, finalizado o cancelado
     * no se toca. Queda en la bitácora con el motivo.
     */
    @Transactional
    public void activarPorActaDeInicioFirmada(Contrato contrato) {
        if (contrato.getEstado() != EstadoContrato.BORRADOR) {
            return;
        }
        contrato.setEstado(EstadoContrato.ACTIVO);
        Contrato guardado = contratoRepository.save(contrato);
        registroService.registrar(guardado, "ESTADO_CAMBIADO",
                "Estado del contrato: BORRADOR → ACTIVO, porque el supervisor cargó el Acta de Inicio firmada y "
                        + "la evidencia de que la devolvió (paso 2.1).");
    }

    @Transactional(readOnly = true)
    public Contrato buscar(Long id) {
        Contrato contrato = contratoRepository.findById(id)
                .orElseThrow(() -> ResourceNotFoundException.of("Contrato", id));
        SecurityUtils.verificarAccesoAlContrato(contrato);
        return contrato;
    }

    private Usuario buscarSupervisor(Long supervisorId) {
        Usuario supervisor = usuarioRepository.findById(supervisorId)
                .orElseThrow(() -> ResourceNotFoundException.of("Usuario (supervisor)", supervisorId));
        if (supervisor.getRol() != Rol.SUPERVISOR) {
            throw new BusinessException("El usuario seleccionado no tiene rol de SUPERVISOR.");
        }
        // /api/usuarios lista también las cuentas desactivadas, así que Gestión
        // podía elegir a alguien que ya no puede iniciar sesión: el contrato
        // quedaba a cargo de una cuenta muerta, el aviso iba a nadie y ningún
        // documento podía firmarlo su supervisor, sin que nada lo dijera.
        if (!supervisor.isActivo()) {
            throw new BusinessException("El supervisor seleccionado (" + supervisor.getNombre()
                    + ") está desactivado. Elija un supervisor activo.");
        }
        return supervisor;
    }

    /**
     * El formulario de Gestión manda «» cuando el campo quedó vacío. Guardado
     * así, un enlace en blanco chocaría con la restricción de la base, que solo
     * admite enlaces del SECOP o nada.
     */
    private static String enBlancoComoNulo(String v) {
        return v == null || v.isBlank() ? null : v.strip();
    }
}
