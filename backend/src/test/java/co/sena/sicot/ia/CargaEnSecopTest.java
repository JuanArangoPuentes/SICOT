package co.sena.sicot.ia;

import co.sena.sicot.dto.ia.ChatResponse;
import co.sena.sicot.entity.Contrato;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import static org.assertj.core.api.Assertions.assertThat;

class CargaEnSecopTest {

    private static Contrato contrato(String numero) {
        Contrato c = new Contrato();
        c.setNumeroContrato(numero);
        return c;
    }

    @Test
    void contestaLosOchoPasosDeAlexConElNumeroDelContrato() {
        ChatResponse r = CargaEnSecop.responder("¿Cómo subo el informe de supervisión al SECOP?",
                contrato("CO1.PCCNTR.10057820")).orElseThrow();

        assertThat(r.respuesta()).isEqualTo("""
                Así se carga un documento en el SECOP II:

                1. Entre al SECOP II con su usuario y contraseña: \
                https://community.secop.gov.co/STS/Users/Login/Index?SkinName=CCE
                2. Haga clic en «Contratos».
                3. Escriba en la caja de búsqueda el número del contrato, CO1.PCCNTR.10057820.
                4. Haga clic en «Detalle».
                5. Haga clic en «Ejecución del contrato».
                6. Haga clic en «Cargar nuevo».
                7. Haga clic en «Buscar documento» y elija el archivo.
                8. Haga clic en «Anexar».

                Los documentos que firma en SICOT se descargan en Documentos: ese PDF es el que se anexa. SICOT no \
                carga nada en el SECOP; lo hace usted con su usuario.""");
        assertThat(r.fuente()).isEqualTo(ChatResponse.Fuente.SISTEMA);
        assertThat(r.accion().tipo()).isEqualTo(ChatResponse.TipoAccion.MOSTRAR_DOCUMENTOS);
    }

    @Test
    void sinNumeroDelContratoNoInventaUno() {
        String r = CargaEnSecop.responder("¿cómo cargo un documento en el SECOP?", contrato("  ")).orElseThrow()
                .respuesta();

        assertThat(r).contains("3. Escriba en la caja de búsqueda el número del contrato.");
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "¿Cómo subo el informe de supervisión al SECOP?",
            "como cargo el acta de recibo en el secop ii",
            "¿Dónde anexo el informe final en el SECOP II?",
            "sube el documento al SECOP",
            "súbelo al secop",
            "¿Cómo se adjunta un archivo en el SECOP?",
            "¿Tengo que publicar la certificación en el SECOP?",
            "¿cómo puedo montar el informe en el secopII?",
            "¿Cómo cargo un PDF en el SECOP 2?"})
    void reconoceLasFormasDePedirloQueSeEscribenDeVerdad(String pregunta) {
        assertThat(CargaEnSecop.reconoce(pregunta)).as(pregunta).isTrue();
    }

    @ParameterizedTest
    @ValueSource(strings = {
            // Otras preguntas sobre el SECOP, que tienen su propio atajo
            "¿Qué tengo que revisar en el SECOP II para verificar las especificaciones del contrato?",
            "¿Dónde reviso las pólizas en el SECOP?",
            "¿Está publicado el contrato en el SECOP?",
            "¿Qué información pública trae el SECOP?",
            "¿Cuál es el monto del contrato en el SECOP?",
            "¿Dónde está el anexo técnico en el SECOP?",
            "¿Cuál es el cargo del supervisor en el SECOP?",
            "¿En qué subetapa se revisa el SECOP?",
            // Cargar, pero no en el SECOP
            "¿Cómo subo el acta firmada?",
            "carga la foto de la entrega",
            // Un caso con problema: consejo, va al modelo
            "¿Qué hago si el SECOP no me deja anexar el informe?",
            "Me sale un error al cargar el informe en el SECOP"})
    void loQueNoEsCargarEnElSecopSigueSuCamino(String pregunta) {
        assertThat(CargaEnSecop.reconoce(pregunta)).as(pregunta).isFalse();
        assertThat(CargaEnSecop.responder(pregunta, contrato("CO1.PCCNTR.1"))).isEmpty();
    }

    @Test
    void laLineaDelPromptDiceLosMismosPasos() {
        // El prompt del modelo y la respuesta sin modelo no pueden contar dos
        // procedimientos distintos.
        assertThat(CargaEnSecop.EN_UNA_LINEA.split(" → ")).hasSize(CargaEnSecop.pasos("X").size());
        for (String boton : new String[] {"«Contratos»", "«Detalle»", "«Ejecución del contrato»", "«Cargar nuevo»",
                "«Buscar documento»", "«Anexar»"}) {
            assertThat(CargaEnSecop.EN_UNA_LINEA).contains(boton);
            assertThat(String.join(" ", CargaEnSecop.pasos("X"))).contains(boton);
        }
    }
}
