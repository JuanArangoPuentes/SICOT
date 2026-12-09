package co.sena.sicot;

import co.sena.sicot.dto.auth.AuthResponse;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.ObjectMapper;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Las métricas del servidor son del Administrador; el healthcheck, de nadie.
 *
 * <h2>Qué había antes</h2>
 * Hasta la salida a producción (01-12-2026) SecurityConfig solo liberaba
 * {@code /actuator/health} y dejaba el resto en «cualquier sesión»: un
 * supervisor podía leer la latencia de cada ruta, la memoria y el pool de la
 * base. No le sirve para su trabajo y le cuenta cómo está hecho el servidor.
 */
class ActuatorSoloParaElAdministradorIntegrationTest extends PruebaDeIntegracion {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Test
    void elHealthcheckSigueLibre() throws Exception {
        mockMvc.perform(get("/actuator/health")).andExpect(status().isOk());
    }

    @Test
    void sinSesionLasMetricasPidenAutenticarse() throws Exception {
        mockMvc.perform(get("/actuator/metrics")).andExpect(status().isUnauthorized());
    }

    @Test
    void unSupervisorNoLeeLasMetricas() throws Exception {
        String supervisor = login("supervisor@soy.sena.edu.co", "Supervisor123*");

        mockMvc.perform(get("/actuator/metrics").header("Authorization", "Bearer " + supervisor))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/actuator/info").header("Authorization", "Bearer " + supervisor))
                .andExpect(status().isForbidden());
    }

    @Test
    void gestionTampocoLeeLasMetricas() throws Exception {
        String gestion = login("gestion@soy.sena.edu.co", "Gestion123*");

        mockMvc.perform(get("/actuator/metrics").header("Authorization", "Bearer " + gestion))
                .andExpect(status().isForbidden());
    }

    @Test
    void elAdministradorSiLeeLasMetricas() throws Exception {
        String administrador = login("administrador@soy.sena.edu.co", "Admin123*");

        mockMvc.perform(get("/actuator/metrics").header("Authorization", "Bearer " + administrador))
                .andExpect(status().isOk());
    }

    private String login(String email, String password) throws Exception {
        String body = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"password\":\"" + password + "\"}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        return objectMapper.readValue(body, AuthResponse.class).token();
    }
}
