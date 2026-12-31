package co.sena.sicot.service;

import co.sena.sicot.dto.etapa.EtapaResponse;
import co.sena.sicot.entity.Contrato;
import co.sena.sicot.entity.Usuario;
import co.sena.sicot.mapper.EtapaMapper;

import java.util.List;

/**
 * Las etapas de un contrato recién registrado, sembradas por la plantilla de
 * verdad ({@link GcconP010Plantilla}) y no copiadas a mano: una prueba que las
 * copie sigue en verde cuando el proceso cambia. Está en este paquete porque la
 * plantilla no es pública.
 */
public final class EtapasDelProceso {

    private EtapasDelProceso() {
    }

    /** Con supervisor asignado: la designación hecha y el contrato en el 2.1. */
    public static List<EtapaResponse> deUnContratoNuevo() {
        Contrato contrato = new Contrato();
        contrato.setSupervisor(new Usuario());
        return GcconP010Plantilla.crearEtapas(contrato).stream().map(EtapaMapper::toResponse).toList();
    }
}
