package co.sena.sicot.vigilancia;

import co.sena.sicot.PruebaDeIntegracion;
import co.sena.sicot.dto.auth.AuthResponse;
import co.sena.sicot.entity.EventoDeSeguridad;
import co.sena.sicot.entity.Ingreso;
import co.sena.sicot.entity.enums.ClienteDeAcceso;
import co.sena.sicot.entity.enums.MotivoDeCierreDeIngreso;
import co.sena.sicot.entity.enums.TipoEventoDeSeguridad;
import co.sena.sicot.repository.EventoDeSeguridadRepository;
import co.sena.sicot.repository.IngresoRepository;
import tools.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Todo lo anterior, pero <b>por la API de verdad</b>: entrando, fallando y
 * cerrando sesión como lo haría una persona.
 *
 * <p>Las piezas sueltas ya tienen sus pruebas. Lo que esta clase comprueba es
 * que estén ENCHUFADAS, que es lo que se rompe en silencio: un informe que sale
 * vacío porque nadie llamó al que anota es indistinguible de una semana en la
 * que no pasó nada.
 */
class AccesosPorLaApiIntegrationTest extends PruebaDeIntegracion {

    private static final String SUPERVISOR = "supervisor@soy.sena.edu.co";
    private static final String CLAVE = "Supervisor123*";

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private IngresoRepository ingresos;

    @Autowired
    private EventoDeSeguridadRepository eventos;

    @Autowired
    private VigilanciaDeSeguridad vigilancia;

    @Test
    @DisplayName("entrar deja el rastro, con el dispositivo que declaró el cliente")
    void entrarDejaRastro() throws Exception {
        intentarLogin(SUPERVISOR, CLAVE, "escritorio",
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/142.0.0.0 Safari/537.36")
                .andExpect(status().isOk());

        assertThat(ingresos.count()).isEqualTo(1);
        // Por `entreFechas` y no por `findAll`: la relación con el usuario es
        // perezosa y esta prueba no es transaccional a propósito, así que leer
        // el correo por ahí daría LazyInitializationException. Es además la
        // consulta que usa el informe de verdad.
        Ingreso ingreso = ingresos.entreFechas(
                java.time.Instant.now().minusSeconds(300),
                java.time.Instant.now().plusSeconds(300),
                org.springframework.data.domain.Limit.of(10)).getFirst();
        assertThat(ingreso.getUsuario().getEmail()).isEqualTo(SUPERVISOR);
        assertThat(ingreso.getCliente()).isEqualTo(ClienteDeAcceso.ESCRITORIO);
        assertThat(ingreso.getDispositivo()).isEqualTo("Escritorio · Windows");
        assertThat(ingreso.getJti())
                .as("sin el jti no se podría cerrar esta sesión al cerrar sesión")
                .isNotNull();
        assertThat(ingreso.estaAbierto()).isTrue();
    }

    @Test
    @DisplayName("cerrar sesión cierra el rastro, no lo deja caducar")
    void cerrarSesionCierraElRastro() throws Exception {
        String token = token(intentarLogin(SUPERVISOR, CLAVE, "navegador", "Chrome/142.0.0.0"));

        mockMvc.perform(post("/api/cuenta/cerrar-sesion")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isNoContent());

        Ingreso ingreso = ingresos.findAll().getFirst();
        assertThat(ingreso.estaAbierto()).isFalse();
        assertThat(ingreso.getMotivoFin()).isEqualTo(MotivoDeCierreDeIngreso.CIERRE);
    }

    @Test
    @DisplayName("una contraseña equivocada queda anotada, y distingue si la cuenta existe")
    void unIntentoFallidoQuedaAnotado() throws Exception {
        intentarLogin(SUPERVISOR, "Equivocada123*", "navegador", "Chrome/142.0.0.0")
                .andExpect(status().isUnauthorized());
        intentarLogin("nadie@sena.edu.co", "Equivocada123*", "navegador", "Chrome/142.0.0.0")
                .andExpect(status().isUnauthorized());

        assertThat(eventos.findAll())
                .hasSize(2)
                .allMatch(e -> e.getTipo() == TipoEventoDeSeguridad.INTENTO_FALLIDO);
        // El detalle distingue los dos casos; la RESPUESTA al cliente no, y eso
        // es lo que impide usar el login para averiguar qué correos existen.
        assertThat(eventos.findAll()).extracting(EventoDeSeguridad::getDetalle)
                .anyMatch(d -> d.contains("La cuenta existe"))
                .anyMatch(d -> d.contains("no corresponde a ninguna cuenta"));
    }

    @Test
    @DisplayName("el bloqueo por insistir queda anotado como grave")
    void elBloqueoQuedaAnotado() throws Exception {
        // Cinco fallos es el tope por correo; el sexto ya es el bloqueo.
        for (int i = 0; i < 6; i++) {
            intentarLogin(SUPERVISOR, "Equivocada123*", "navegador", "Chrome/142.0.0.0");
        }

        assertThat(eventos.findAll())
                .extracting(EventoDeSeguridad::getTipo)
                .contains(TipoEventoDeSeguridad.BLOQUEO_POR_INTENTOS);
    }

    @Test
    @DisplayName("un token inventado se cuenta, agrupado, sin una fila por intento")
    void unTokenInventadoSeCuenta() throws Exception {
        for (int i = 0; i < 10; i++) {
            mockMvc.perform(get("/api/contratos").header("Authorization", "Bearer esto-no-es-un-token"))
                    .andExpect(status().isUnauthorized());
        }

        assertThat(eventos.count())
                .as("cualquiera puede mandar esto sin autenticarse: no puede ser una fila por vez")
                .isZero();

        vigilancia.volcarAgrupados();

        assertThat(eventos.findAll()).hasSize(1);
        assertThat(eventos.findAll().getFirst().getTipo())
                .isEqualTo(TipoEventoDeSeguridad.TOKEN_RECHAZADO);
        assertThat(eventos.findAll().getFirst().getVeces()).isEqualTo(10);
    }

    @Test
    @DisplayName("sin la cabecera del cliente se entra igual: el rastro no es un requisito")
    void sinLaCabeceraSeEntraIgual() throws Exception {
        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                Map.of("email", SUPERVISOR, "password", CLAVE))))
                .andExpect(status().isOk());

        Ingreso ingreso = ingresos.findAll().getFirst();
        assertThat(ingreso.getCliente())
                .as("sin cabeceras lo honesto es «desconocido», y entrar tiene que seguir funcionando")
                .isEqualTo(ClienteDeAcceso.DESCONOCIDO);
    }

    private ResultActions intentarLogin(String email, String clave, String cliente, String userAgent)
            throws Exception {
        return mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-SICOT-Cliente", cliente)
                .header("User-Agent", userAgent)
                .content(objectMapper.writeValueAsString(Map.of("email", email, "password", clave))));
    }

    private String token(ResultActions resultado) throws Exception {
        String cuerpo = resultado.andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        return objectMapper.readValue(cuerpo, AuthResponse.class).token();
    }
}
