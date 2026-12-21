package co.sena.sicot;

import co.sena.sicot.dto.auth.AuthResponse;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Un contrato cerrado tiene el expediente cerrado, recorrido por la API pública.
 *
 * <p>Hallazgo M2 de la revisión del 13-12-2026: en un contrato FINALIZADO o
 * CANCELADO se podían cargar documentos, firmar, mover subetapas y editar los
 * datos, y un contrato se podía finalizar con pasos sin hacer. El cierre era
 * una etiqueta. Aquí se fija lo contrario, y también la puerta que se deja a
 * propósito: Gestión puede reabrirlo para corregir, y entonces vuelve a
 * admitir cambios.
 */
class ContratoCerradoIntegrationTest extends PruebaDeIntegracion {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Test
    void unContratoCanceladoNoAdmiteCambiosHastaQueGestionLoReabre() throws Exception {
        String gestion = login("gestion@soy.sena.edu.co", "Gestion123*");
        String supervisor = login("supervisor@soy.sena.edu.co", "Supervisor123*");
        long contratoId = contratoActivoConSupervisor(gestion, "CO1.PCCNTR.CERRADO01");
        long pasoDelActaId = leerEtapas(contratoId, supervisor).get(1).get("subEtapas").get(0).get("id").asLong();

        // Con pasos sin hacer no se finaliza: el mensaje dice cuáles y qué hacer.
        cambiarEstado(gestion, contratoId, "FINALIZADO")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value(containsString("pasos sin completar")))
                .andExpect(jsonPath("$.message").value(containsString("cancélelo")));

        cambiarEstado(gestion, contratoId, "CANCELADO").andExpect(status().isOk());

        // Cerrado: ni cargas, ni subetapas, ni entregas, ni datos generales.
        cargar(contratoId, pasoDelActaId, supervisor)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value(containsString("expediente quedó cerrado")));
        mockMvc.perform(patch("/api/subetapas/{id}/estado", pasoDelActaId)
                        .header("Authorization", "Bearer " + supervisor)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"estado\":\"COMPLETADA\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value(containsString("expediente quedó cerrado")));
        mockMvc.perform(put("/api/contratos/{id}/entregas-acordadas", contratoId)
                        .header("Authorization", "Bearer " + supervisor)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"entregas\":[{\"fecha\":\"2026-06-30\",\"descripcion\":\"Entrega total\"}]}"))
                .andExpect(status().isBadRequest());
        mockMvc.perform(put("/api/contratos/{id}", contratoId)
                        .header("Authorization", "Bearer " + gestion)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"numeroContrato":"CO1.PCCNTR.CERRADO01","objeto":"Otro objeto",
                                 "valor":1000000,"fechaInicio":"2026-01-01","fechaFin":"2026-12-31"}
                                """))
                .andExpect(status().isBadRequest());

        // Reabrirlo es la puerta para corregir, y vuelve a admitir cambios.
        cambiarEstado(gestion, contratoId, "ACTIVO").andExpect(status().isOk());
        cargar(contratoId, pasoDelActaId, supervisor).andExpect(status().isCreated());
    }

    private ResultActions cambiarEstado(String token, long contratoId, String estado) throws Exception {
        return mockMvc.perform(patch("/api/contratos/{id}/estado", contratoId)
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"estado\":\"" + estado + "\"}"));
    }

    private ResultActions cargar(long contratoId, long subetapaId, String token) throws Exception {
        return mockMvc.perform(multipart("/api/contratos/{id}/documentos", contratoId)
                .file(new MockMultipartFile("archivo", "acta-firmada.pdf", "application/pdf",
                        ArchivoDePrueba.pdfDeUnaPagina("acta firmada")))
                .param("subetapaId", String.valueOf(subetapaId))
                .header("Authorization", "Bearer " + token));
    }

    private long contratoActivoConSupervisor(String gestion, String numero) throws Exception {
        String creado = mockMvc.perform(post("/api/contratos")
                        .header("Authorization", "Bearer " + gestion)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"numeroContrato":"%s","objeto":"Suministro de mobiliario para el CTMA",
                                 "valor":1000000,"fechaInicio":"2026-01-01","fechaFin":"2026-12-31"}
                                """.formatted(numero)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        long contratoId = objectMapper.readTree(creado).get("id").asLong();
        long supervisorId = objectMapper.readTree(
                loginBody("supervisor@soy.sena.edu.co", "Supervisor123*")).get("usuarioId").asLong();
        mockMvc.perform(patch("/api/contratos/{id}/supervisor", contratoId)
                        .header("Authorization", "Bearer " + gestion)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"supervisorId\":" + supervisorId + "}"))
                .andExpect(status().isOk());
        cambiarEstado(gestion, contratoId, "ACTIVO").andExpect(status().isOk());
        return contratoId;
    }

    private JsonNode leerEtapas(long contratoId, String token) throws Exception {
        String json = mockMvc.perform(get("/api/contratos/{id}/etapas", contratoId)
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        return objectMapper.readTree(json);
    }

    private String login(String email, String password) throws Exception {
        return objectMapper.readValue(loginBody(email, password), AuthResponse.class).token();
    }

    private String loginBody(String email, String password) throws Exception {
        return mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"%s\",\"password\":\"%s\"}".formatted(email, password)))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
    }
}
