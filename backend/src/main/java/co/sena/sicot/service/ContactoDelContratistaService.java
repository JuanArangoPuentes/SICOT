package co.sena.sicot.service;

import co.sena.sicot.dto.contrato.ContratoResponse;
import co.sena.sicot.dto.secop.VerificacionSecopResponse.Proveedor;
import co.sena.sicot.entity.Contrato;
import co.sena.sicot.exception.BusinessException;
import co.sena.sicot.mapper.ContratoMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.ArrayList;
import java.util.List;

/**
 * Completa el teléfono y el correo del contratista con su inscripción en el
 * registro de proveedores del SECOP II.
 *
 * <h2>Por qué existe</h2>
 * El paso 5 de la lista de chequeo de Alex Zapata dice que en el acta de inicio
 * «debe reposar un correo de contacto + número de teléfono». El acta del Lote 4
 * trae el correo y no el teléfono; el registro de proveedores sí lo publica. A
 * los contratos nuevos se les completa al registrarlos (la extracción de
 * Gestión); esto es para los que ya estaban registrados, y lo pide el
 * supervisor desde el paso 2.4.
 *
 * <h2>Qué no hace</h2>
 * No pisa nada: solo llena lo que está vacío. El correo del acta es el que
 * Contratación le dio al supervisor, y si difiere del registro, manda el acta,
 * igual que en la extracción («lo leído del documento siempre gana»).
 */
@Service
public class ContactoDelContratistaService {

    private static final Logger log = LoggerFactory.getLogger(ContactoDelContratistaService.class);

    private final ContratoService contratoService;
    private final DatosAbiertosSecop datosAbiertos;
    private final RegistroService registroService;
    private final TransactionTemplate transaccion;
    private final TransactionTemplate soloLectura;

    public ContactoDelContratistaService(ContratoService contratoService, DatosAbiertosSecop datosAbiertos,
                                         RegistroService registroService, PlatformTransactionManager transacciones) {
        this.contratoService = contratoService;
        this.datosAbiertos = datosAbiertos;
        this.registroService = registroService;
        this.transaccion = new TransactionTemplate(transacciones);
        this.soloLectura = new TransactionTemplate(transacciones);
        this.soloLectura.setReadOnly(true);
    }

    /**
     * El acceso lo restringe {@code ContratoService.buscar}: el supervisor solo
     * completa sus contratos.
     *
     * <p>Va en tres pasos y no en una sola transacción: la consulta a
     * datos.gov.co puede tardar hasta 20 s, y mientras tanto una transacción
     * abierta retenía una conexión del pool (que es de 10). Primero se lee el
     * contrato en una transacción corta, luego se consulta el SECOP sin
     * conexión tomada, y al final se vuelve a cargar el contrato en otra
     * transacción para escribir sobre su estado de ese momento: si alguien lo
     * cerró o llenó el teléfono mientras tanto, eso es lo que cuenta.
     */
    public ContratoResponse completarDesdeSecop(Long contratoId) {
        String nit = soloLectura.execute(estado -> {
            Contrato contrato = contratoService.buscar(contratoId);
            TransicionesDeEstado.exigirQueAdmitaCambios(contrato);
            return contrato.getContratistaNit();
        });
        if (DatosAbiertosSecop.nitSinVerificacion(nit) == null) {
            throw new BusinessException("El contrato no tiene registrado el NIT del contratista, y es con el NIT "
                    + "como se busca en el registro de proveedores del SECOP II. Pídale a Gestión que lo complete.");
        }
        Proveedor proveedor;
        try {
            proveedor = datosAbiertos.proveedor(nit).orElseThrow(() -> new BusinessException(
                    "No se encontró en el registro de proveedores del SECOP II un proveedor con el NIT " + nit
                            + ". Pídale el teléfono al contratista en el primer correo."));
        } catch (DatosAbiertosSecop.NoDisponible e) {
            log.warn("Registro de proveedores no consultado para el contrato {}: {}", contratoId, e.getMessage());
            throw new BusinessException("No hay conexión con datos.gov.co en este momento. Intente más tarde, o "
                    + "pídale el teléfono al contratista en el primer correo.");
        }
        return transaccion.execute(estado -> completar(contratoId, nit, proveedor));
    }

    private ContratoResponse completar(Long contratoId, String nitConsultado, Proveedor proveedor) {
        Contrato contrato = contratoService.buscar(contratoId);
        TransicionesDeEstado.exigirQueAdmitaCambios(contrato);
        if (!nitConsultado.equals(contrato.getContratistaNit())) {
            // Gestión corrigió el NIT mientras se consultaba el SECOP: lo
            // encontrado es de otro proveedor y no se escribe.
            throw new BusinessException("El NIT del contratista cambió mientras se consultaba el SECOP II. "
                    + "Vuelva a intentarlo.");
        }
        List<String> completados = new ArrayList<>();
        // El teléfono ya viene normalizado o en null (DatosAbiertosSecop.telefonoUtilizable):
        // cumple lo mismo que el formulario de Gestión, que si no lo rechazaría después.
        if (vacio(contrato.getTelefonoContratista()) && proveedor.telefono() != null) {
            contrato.setTelefonoContratista(proveedor.telefono());
            completados.add("el teléfono (" + proveedor.telefono() + ")");
        }
        if (vacio(contrato.getCorreoContratista()) && proveedor.correo() != null) {
            contrato.setCorreoContratista(proveedor.correo());
            completados.add("el correo (" + proveedor.correo() + ")");
        }
        if (completados.isEmpty()) {
            if (proveedor.telefono() == null && vacio(contrato.getTelefonoContratista())) {
                throw new BusinessException("El registro de proveedores del SECOP II no publica un teléfono "
                        + "utilizable para este contratista. Pídaselo en el primer correo.");
            }
            return ContratoMapper.toResponse(contrato);
        }
        registroService.registrar(contrato, "CONTACTO_CONTRATISTA_COMPLETADO",
                "Se completó " + String.join(" y ", completados) + " del contratista desde el registro de "
                        + "proveedores del SECOP II.");
        return ContratoMapper.toResponse(contrato);
    }

    private static boolean vacio(String valor) {
        return valor == null || valor.isBlank();
    }
}
