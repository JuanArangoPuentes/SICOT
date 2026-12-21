package co.sena.sicot.service;

import java.io.IOException;
import java.net.URI;
import java.time.Duration;

/**
 * Transporte de una petición de sello de tiempo RFC 3161 hasta la autoridad.
 *
 * <p>Es una interfaz para que las pruebas pongan una autoridad simulada en su
 * lugar: ninguna prueba puede depender de que freeTSA responda. La
 * implementación real es {@link ClienteTsaHttp}.
 */
public interface ClienteTsa {

    /**
     * @param peticion TimeStampReq codificado en DER.
     * @return TimeStampResp codificado en DER, tal como lo devolvió la autoridad.
     * @throws IOException si la autoridad no responde a tiempo o responde con un error.
     */
    byte[] enviar(URI autoridad, byte[] peticion, Duration tiempoDeEspera) throws IOException;
}
