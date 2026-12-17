package co.sena.sicot.automatizacion;

import co.sena.sicot.entity.enums.PrioridadAlerta;
import co.sena.sicot.entity.enums.TipoAlerta;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Lo que se guarda en la columna {@code payload} y cómo se lee de vuelta.
 *
 * <p>La lectura fallida era la única rama sin cubrir, y es la que decide qué
 * se ve en la pantalla de operación cuando una fila no corresponde a su tipo:
 * la tarea acaba FALLIDA con este mensaje, así que el mensaje tiene que decir
 * qué se esperaba.
 */
class PayloadJsonTest {

    private final PayloadJson payloadJson = new PayloadJson(new ObjectMapper());

    @Test
    @DisplayName("lo que se escribe se lee igual")
    void idaYVuelta() {
        PayloadDeTarea.CrearAlerta alerta =
                new PayloadDeTarea.CrearAlerta(TipoAlerta.values()[0], PrioridadAlerta.values()[0], "Vence en 7 días");

        String json = payloadJson.escribir(alerta);

        assertThat(payloadJson.leer(json, PayloadDeTarea.CrearAlerta.class)).isEqualTo(alerta);
    }

    @Test
    @DisplayName("un payload que no corresponde al tipo pedido falla diciendo cuál se esperaba")
    void unPayloadQueNoCorrespondeDiceQueSeEsperaba() {
        assertThatThrownBy(() -> payloadJson.leer("{\"diasDelPeriodo\": \"no es un número\"}",
                PayloadDeTarea.RedactarResumen.class))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageStartingWith("El payload guardado no corresponde a RedactarResumen");
    }

    @Test
    @DisplayName("un JSON roto también falla con el mismo mensaje, no con una excepción de Jackson")
    void unJsonRotoFallaIgual() {
        assertThatThrownBy(() -> payloadJson.leer("{no es json", PayloadDeTarea.EnviarCorreo.class))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageStartingWith("El payload guardado no corresponde a EnviarCorreo");
    }
}
