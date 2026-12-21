package co.sena.sicot;

import co.sena.sicot.dto.auth.AuthResponse;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.ObjectMapper;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * La contraseña que asigna otra persona se cambia al entrar, y lo exige el
 * servidor: con ella, la API no responde nada más que el propio cambio.
 */
class ContrasenaTemporalIntegrationTest extends PruebaDeIntegracion {

    private static final String ADMIN = "administrador@soy.sena.edu.co";
    private static final String CORREO = "nuevo.temporal@soy.sena.edu.co";
    private static final String TEMPORAL = "Temporal-Quetzal-71";
    private static final String PROPIA = "Propia-Guayacan-82";

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Test
    void laCuentaNuevaNoHaceNadaHastaCambiarLaContrasena() throws Exception {
        crearCuenta();
        AuthResponse sesion = entrar(CORREO, TEMPORAL);
        assertThat(sesion.contrasenaTemporal()).isTrue();

        contratos(sesion.token())
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.codigo").value("CONTRASENA_TEMPORAL"));

        AuthResponse nueva = leer(mockMvc.perform(put("/api/cuenta/contrasena")
                        .header("Authorization", "Bearer " + sesion.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"contrasenaActual\":\"%s\",\"contrasenaNueva\":\"%s\"}"
                                .formatted(TEMPORAL, PROPIA)))
                .andExpect(status().isOk()));

        assertThat(nueva.contrasenaTemporal()).isFalse();
        contratos(nueva.token()).andExpect(status().isOk());
        assertThat(entrar(CORREO, PROPIA).contrasenaTemporal()).isFalse();
    }

    @Test
    void conLaTemporalSePuedeCerrarLaSesion() throws Exception {
        crearCuenta();
        mockMvc.perform(post("/api/cuenta/cerrar-sesion")
                        .header("Authorization", "Bearer " + entrar(CORREO, TEMPORAL).token()))
                .andExpect(status().isNoContent());
    }

    /** Restablecerle la contraseña a otra persona la vuelve a dejar en temporal. */
    @Test
    void restablecerLaDeOtraCuentaLaDejaTemporal() throws Exception {
        long id = entrar("supervisor@soy.sena.edu.co", "Supervisor123*").usuarioId();
        actualizar(id, "Alex Fernando Zapata", "supervisor@soy.sena.edu.co", "SUPERVISOR");
        assertThat(entrar("supervisor@soy.sena.edu.co", TEMPORAL).contrasenaTemporal()).isTrue();
    }

    /** El administrador que se pone una a sí mismo ya eligió la suya. */
    @Test
    void ponerselaASiMismoNoLaDejaTemporal() throws Exception {
        long id = entrar(ADMIN, "Admin123*").usuarioId();
        actualizar(id, "Administrador SICOT", ADMIN, "ADMINISTRADOR");
        assertThat(entrar(ADMIN, TEMPORAL).contrasenaTemporal()).isFalse();
    }

    /** Desplegar esto no le pide nada a quien ya trabaja en SICOT. */
    @Test
    void lasCuentasQueYaExistianNoQuedanMarcadas() throws Exception {
        assertThat(entrar("gestion@soy.sena.edu.co", "Gestion123*").contrasenaTemporal()).isFalse();
    }

    private void crearCuenta() throws Exception {
        mockMvc.perform(post("/api/usuarios")
                        .header("Authorization", "Bearer " + entrar(ADMIN, "Admin123*").token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"nombre":"Persona Nueva","email":"%s","password":"%s",
                                 "telefono":"3000000000","rol":"GESTION"}
                                """.formatted(CORREO, TEMPORAL)))
                .andExpect(status().isCreated());
    }

    private void actualizar(long id, String nombre, String correo, String rol) throws Exception {
        mockMvc.perform(put("/api/usuarios/{id}", id)
                        .header("Authorization", "Bearer " + entrar(ADMIN, "Admin123*").token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"nombre":"%s","email":"%s","password":"%s","telefono":"3000000000","rol":"%s"}
                                """.formatted(nombre, correo, TEMPORAL, rol)))
                .andExpect(status().isOk());
    }

    private ResultActions contratos(String token) throws Exception {
        return mockMvc.perform(get("/api/contratos").header("Authorization", "Bearer " + token));
    }

    private AuthResponse entrar(String correo, String clave) throws Exception {
        return leer(mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"%s\",\"password\":\"%s\"}".formatted(correo, clave)))
                .andExpect(status().isOk()));
    }

    private AuthResponse leer(ResultActions respuesta) throws Exception {
        return objectMapper.readValue(respuesta.andReturn().getResponse().getContentAsString(), AuthResponse.class);
    }
}
