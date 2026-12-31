package co.sena.sicot.automatizacion.reglas;

import co.sena.sicot.automatizacion.EventoDeNegocio;
import co.sena.sicot.automatizacion.FotoDelContrato;
import co.sena.sicot.automatizacion.LectorDeContratos;
import co.sena.sicot.automatizacion.PayloadDeTarea;
import co.sena.sicot.automatizacion.ReglaDeEvento;
import co.sena.sicot.automatizacion.TareaSolicitada;
import co.sena.sicot.entity.enums.PrioridadAlerta;
import co.sena.sicot.entity.enums.TipoAlerta;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Optional;

/**
 * Avisa al supervisor de que le asignaron un contrato.
 *
 * <h2>Por qué esta regla existe</h2>
 * Hoy, cuando GESTIÓN asigna un supervisor, la asignación queda en la base y en
 * la auditoría — y ahí se acaba. La persona se entera la próxima vez que entra a
 * SICOT y mira, o cuando alguien se lo dice por otro canal. En un proceso donde
 * el reloj del contrato ya está corriendo, «se entera cuando entre» es una
 * ventana de días.
 *
 * <h2>Dos efectos, dos tareas</h2>
 * La alerta en el panel y el correo se encolan por separado a propósito. Son
 * fallos independientes: si el servidor de correo está caído, la alerta ya está
 * puesta y visible; si no hay dirección, el correo se descarta sin afectar a la
 * alerta. Una sola tarea que hiciera las dos cosas obligaría a repetir la
 * primera al reintentar la segunda, y el supervisor acabaría con cinco alertas
 * idénticas por un problema de SMTP.
 */
@Component
public class NotificacionDeSupervisorAsignado implements ReglaDeEvento {

    public static final String CODIGO = "supervisor-asignado";

    /** El mismo código que escribe {@code ContratoService} en la auditoría. */
    private static final String ACCION = "SUPERVISOR_ASIGNADO";
    private static final DateTimeFormatter FECHA = DateTimeFormatter.ofPattern("dd/MM/yyyy");

    private final LectorDeContratos lectorDeContratos;

    /**
     * Dónde descarga el supervisor la instalación local de SICOT. El paso 1 de
     * la lista de chequeo de Alex pide que el aviso de designación lo lleve
     * («el sistema envía la notificación con el enlace para la descarga del
     * sistema e iniciar el proceso de supervisión»). Desde la versión 0.5.0 hay
     * instalador publicado y es el valor por defecto; vacío, el correo no
     * ofrece ningún enlace, en vez de uno que no lleve a ninguna parte.
     */
    private final String enlaceDescarga;

    /**
     * La dirección del servidor de SICOT: la que el supervisor abre en el
     * navegador, que es la entrada que sirve en cualquier equipo. Los
     * instaladores publicados ya la traen puesta desde la 1.0.0; escribirla en
     * Configuración queda como ayuda si la aplicación no conecta.
     */
    private final String direccionDelServidor;

    public NotificacionDeSupervisorAsignado(LectorDeContratos lectorDeContratos,
                                            @Value("${sicot.supervisor.enlace-descarga:}") String enlaceDescarga,
                                            @Value("${sicot.servidor.direccion-publica:}") String direccionDelServidor) {
        this.lectorDeContratos = lectorDeContratos;
        this.enlaceDescarga = enlaceDescarga == null ? "" : enlaceDescarga.strip();
        this.direccionDelServidor = direccionDelServidor == null ? "" : direccionDelServidor.strip();
    }

    @Override
    public String codigo() {
        return CODIGO;
    }

    @Override
    public boolean aplicaA(EventoDeNegocio evento) {
        return evento.esAccion(ACCION) && evento.tieneContrato();
    }

    @Override
    public List<TareaSolicitada> evaluar(EventoDeNegocio evento) {
        Optional<FotoDelContrato> encontrado = lectorDeContratos.porId(evento.contratoId());
        if (encontrado.isEmpty()) {
            return List.of();
        }
        FotoDelContrato contrato = encontrado.get();
        if (contrato.supervisorNombre() == null) {
            // La acción quedó registrada pero el contrato ya no tiene supervisor:
            // pasa si se asignó y se retiró en la misma sesión. No hay a quién avisar.
            return List.of();
        }

        // El hecho es la asignación concreta, y la identifica el instante en que
        // quedó en la auditoría: reprocesar el mismo evento no duplica, pero
        // cada asignación avisa, también la que devuelve el contrato a quien ya
        // lo tuvo. Con el correo del supervisor en la clave, pasar el contrato
        // de A a B y de vuelta a A no avisaba a A la segunda vez, porque su
        // clave seguía en la tabla. (Asignar al que ya es el supervisor no
        // llega aquí: ContratoService no lo registra como asignación.)
        String sufijo = ":contrato=" + contrato.contratoId() + ":asignacion=" + evento.ocurridoEn().toEpochMilli();

        // El primer paso que se le anuncia es el del proceso real: el acta la
        // elabora Contratación y llega por correo; el supervisor la firma, la
        // devuelve y la carga en SICOT con la evidencia del envío.
        String comoEntrar = comoEntrar(enlaceDescarga, direccionDelServidor);
        String cuerpo = ("Hola %s,\n\n"
                + "Usted fue designado(a) supervisor(a) del contrato %s, y la designación ya quedó registrada en "
                + "SICOT.\n\n"
                + "Objeto: %s\n"
                + "Plazo: %s a %s\n\n"
                + "Su primer paso es el Acta de Inicio: Contratación se la enviará por correo. Fírmela, "
                + "devuélvala respondiendo ese mismo correo y cargue en SICOT el acta firmada junto con la "
                + "evidencia del envío.\n\n"
                + "%s"
                + "— SICOT · Centro Tecnológico del Mobiliario (SENA)")
                .formatted(contrato.supervisorNombre(), contrato.numeroContrato(), contrato.objeto(),
                        contrato.fechaInicio() == null ? "sin definir" : FECHA.format(contrato.fechaInicio()),
                        contrato.fechaFin() == null ? "sin definir" : FECHA.format(contrato.fechaFin()),
                        comoEntrar);

        // La alerta no repite cómo instalar SICOT: quien la lee ya lo tiene abierto.
        List<TareaSolicitada> tareas = new java.util.ArrayList<>();
        tareas.add(TareaSolicitada.ahora(
                CODIGO,
                CODIGO + ":alerta" + sufijo,
                contrato.contratoId(),
                new PayloadDeTarea.CrearAlerta(
                        TipoAlerta.SOLICITUD,
                        PrioridadAlerta.MEDIA,
                        ("Fue designado supervisor del contrato %s. Su primer paso: firmar y devolver el Acta "
                                + "de Inicio que le envía Contratación, y cargarla aquí con la evidencia del envío.")
                                .formatted(contrato.numeroContrato()))));

        if (contrato.tieneSupervisorConCorreo()) {
            tareas.add(TareaSolicitada.ahora(
                    CODIGO,
                    CODIGO + ":correo" + sufijo,
                    contrato.contratoId(),
                    new PayloadDeTarea.EnviarCorreo(
                            contrato.supervisorEmail(),
                            "SICOT — Se le asignó la supervisión del contrato " + contrato.numeroContrato(),
                            cuerpo)));
        }
        return tareas;
    }

    /**
     * Cómo llega el supervisor al contrato. Responde la pregunta que Alex dejó
     * en el paso 1 de su hoja —«¿qué pasa si el supervisor tiene instalado el
     * SISTEMA y realizará un nuevo contrato?»—: el contrato nuevo se suma a los
     * que ya tiene, en el selector de contratos de su panel.
     *
     * <p>Primero va el navegador. El correo solo ofrecía descargar el
     * instalador, que existe para Windows y Android: quien tiene iPhone, Mac o
     * Linux abría una página de descargas sin nada para su equipo y se quedaba
     * sin entrar, cuando le bastaba con la dirección.
     */
    public static String comoEntrar(String enlaceDescarga, String direccionDelServidor) {
        String enElSelector = "este contrato aparece en el selector de contratos de su panel, junto a los que ya "
                + "supervisa.";
        // Cada dirección en su propio renglón y sin punto detrás: pegado a la
        // dirección, el punto termina dentro del enlace en más de un lector de
        // correo.
        String navegador = direccionDelServidor.isEmpty()
                ? "Ingrese a SICOT para ver las etapas del contrato y el paso en curso: " + enElSelector
                : "Abra SICOT en el navegador de cualquier computador o teléfono:\n"
                        + direccionDelServidor + "\n\nAl entrar, por el navegador o por la aplicación instalada, "
                        + enElSelector;
        if (enlaceDescarga.isEmpty()) {
            return navegador + "\n\n";
        }
        // Los instaladores publicados ya traen la dirección puesta: escribirla
        // solo hace falta si la aplicación no logra conectarse.
        String ayuda = direccionDelServidor.isEmpty() ? ""
                : "Si la aplicación instalada no logra conectarse, escriba en Configuración la dirección de arriba.\n";
        return navegador + "\n\nSi prefiere instalarlo (Windows o Android), descárguelo aquí:\n"
                + enlaceDescarga + "\n" + ayuda + "\n";
    }
}
