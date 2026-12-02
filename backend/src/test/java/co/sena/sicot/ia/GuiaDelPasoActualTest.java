package co.sena.sicot.ia;

import co.sena.sicot.dto.etapa.EtapaResponse;
import co.sena.sicot.dto.etapa.SubetapaResponse;
import co.sena.sicot.dto.ia.ChatResponse;
import co.sena.sicot.entity.enums.EstadoEtapa;
import co.sena.sicot.entity.enums.EstadoSubetapa;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * El «¿en qué paso voy?» se contesta con los datos, no con el modelo.
 *
 * <h2>Por qué estas pruebas pueden ser tan estrictas</h2>
 * Porque el texto ya no lo escribe un modelo. Mientras lo escribía, lo único
 * afirmable era «responde algo»; ahora se puede exigir la etapa exacta, el
 * subpaso exacto por el que debe empezar y que no se cuele ningún paso ya
 * completado. Esa es, en sí misma, la mitad del argumento para haberlo sacado
 * del modelo.
 *
 * <p>La prueba que más importa es {@link #noSeInventaLaEtapaCuandoLaPrimeraYaEstaCerrada()}:
 * el 14 de septiembre de 2026, `qwen2.5:1.5b` y `qwen2.5:3b` respondieron
 * «etapa 4» a un contrato que estaba en la etapa 1, copiando el número de un
 * ejemplo del prompt. Aquí eso es imposible por construcción.
 */
class GuiaDelPasoActualTest {

    private final GuiaDelPasoActual guia = new GuiaDelPasoActual();

    private static SubetapaResponse sub(String codigo, String nombre, EstadoSubetapa estado) {
        return new SubetapaResponse(1L, codigo, nombre, null, estado, "SUPERVISOR");
    }

    private static EtapaResponse etapa(int numero, String nombre, EstadoEtapa estado,
                                       int porcentaje, List<SubetapaResponse> subs) {
        return new EtapaResponse((long) numero, numero, nombre, estado, porcentaje, subs);
    }

    private static List<EtapaResponse> contratoReciénRecibido() {
        return List.of(
                etapa(1, "INICIO — Estudios y Suscripción", EstadoEtapa.EN_CURSO, 0, List.of(
                        sub("1.1", "Revisar estudios previos", EstadoSubetapa.PENDIENTE),
                        sub("1.2", "Verificar disponibilidad presupuestal", EstadoSubetapa.PENDIENTE))),
                etapa(2, "INICIO — Acta de Inicio", EstadoEtapa.PENDIENTE, 0, List.of(
                        sub("2.1", "Elaborar acta de inicio", EstadoSubetapa.PENDIENTE))));
    }

    @Test
    @DisplayName("reconoce las formas en que un supervisor pregunta por su paso")
    void reconoceLaPregunta() {
        assertThat(guia.puedeResponder("¿En qué paso voy?")).isTrue();
        assertThat(guia.puedeResponder("que tengo que hacer")).isTrue();
        assertThat(guia.puedeResponder("¿Qué sigue?")).isTrue();
        assertThat(guia.puedeResponder("por donde empiezo")).isTrue();
    }

    /**
     * El caso que se escapó, medido contra el sistema real el 15 de septiembre
     * de 2026: con el contrato en el paso 3, el copiloto respondió que faltaba
     * cerrar el <b>paso 4</b> y mandó al supervisor a los sub-pasos 4.1 y 4.2.
     *
     * <p>No falló la plantilla: falló su puerta de entrada. La lista de señales
     * traía «qué falta», y «qué ME falta» no contiene esa subcadena, así que la
     * pregunta se fue al modelo — la ruta que esta clase existe para evitar.
     *
     * <p>Si alguien vuelve a recortar la lista de señales, esta prueba es la
     * que debe ponerse roja.
     */
    @Test
    @DisplayName("reconoce la pregunta aunque lleve pronombre: «qué ME falta»")
    void reconoceLasOrdenesCortas() {
        // 25-09-2026: «siguiente paso» a secas iba al modelo y tardaba minutos.
        assertThat(guia.puedeResponder("siguiente paso")).isTrue();
        assertThat(guia.puedeResponder("Siguiente paso")).isTrue();
        assertThat(guia.puedeResponder("próximo paso")).isTrue();
        assertThat(guia.puedeResponder("¿qué hago si el contratista no entrega la póliza?")).isFalse();
    }

    @Test
    void reconoceLasVariantesConPronombre() {
        assertThat(guia.puedeResponder("¿Qué me falta para cerrar el paso en el que estoy?")).isTrue();
        assertThat(guia.puedeResponder("¿qué me falta?")).isTrue();
        assertThat(guia.puedeResponder("¿Qué me toca ahora?")).isTrue();
        assertThat(guia.puedeResponder("¿qué me queda pendiente en este paso?")).isTrue();
        assertThat(guia.puedeResponder("¿qué falta para terminar este paso?")).isTrue();
    }

    @Test
    @DisplayName("deja pasar al modelo lo que no es una pregunta de estado")
    void noSecuestraLasPreguntasAbiertas() {
        assertThat(guia.puedeResponder("¿De dónde saco la póliza de cumplimiento?")).isFalse();
        assertThat(guia.puedeResponder("¿qué pasa si el contratista se atrasa?")).isFalse();
        assertThat(guia.puedeResponder("hola")).isFalse();
        assertThat(guia.puedeResponder(null)).isFalse();
        assertThat(guia.puedeResponder("")).isFalse();
    }

    @Test
    @DisplayName("una pregunta larga se deja al modelo aunque contenga la frase")
    void noSecuestraPreguntasLargasConMatices() {
        String larga = "que tengo que hacer " + "y ademas necesito saber el detalle de ".repeat(6);
        assertThat(larga.length()).isGreaterThan(200);
        assertThat(guia.puedeResponder(larga)).isFalse();
    }

    @Test
    @DisplayName("indica la etapa en curso, sus pendientes y por dónde empezar")
    void componeLaRespuestaConLosDatosReales() {
        String r = guia.responder(contratoReciénRecibido()).orElseThrow();

        assertThat(r).startsWith("Está en el paso 1: INICIO — Estudios y Suscripción.");
        assertThat(r).contains("1.1 Revisar estudios previos");
        assertThat(r).contains("1.2 Verificar disponibilidad presupuestal");
        assertThat(r).contains("Empiece por 1.1: Revisar estudios previos.");
        // No debe adelantar trabajo de una etapa que todavía no toca.
        assertThat(r).doesNotContain("2.1");
    }

    @Test
    @DisplayName("no se inventa la etapa cuando la primera ya está cerrada")
    void noSeInventaLaEtapaCuandoLaPrimeraYaEstaCerrada() {
        List<EtapaResponse> etapas = List.of(
                etapa(1, "INICIO — Estudios y Suscripción", EstadoEtapa.COMPLETADA, 100, List.of(
                        sub("1.1", "Revisar estudios previos", EstadoSubetapa.COMPLETADA))),
                etapa(2, "INICIO — Acta de Inicio", EstadoEtapa.EN_CURSO, 50, List.of(
                        sub("2.1", "Elaborar acta de inicio", EstadoSubetapa.COMPLETADA),
                        sub("2.2", "Firmar acta con el contratista", EstadoSubetapa.EN_CURSO))));

        String r = guia.responder(etapas).orElseThrow();

        assertThat(r).startsWith("Está en el paso 2: INICIO — Acta de Inicio (50% completado).");
        assertThat(r).contains("2.2 Firmar acta con el contratista").contains("← en curso");
        // El subpaso ya cerrado no se le vuelve a pedir.
        assertThat(r).doesNotContain("2.1");
    }

    @Test
    @DisplayName("cuando no queda nada pendiente lo dice, en vez de señalar un paso cualquiera")
    void avisaCuandoYaNoQuedaNada() {
        List<EtapaResponse> todasCerradas = List.of(
                etapa(1, "INICIO", EstadoEtapa.COMPLETADA, 100, List.of(
                        sub("1.1", "Revisar estudios previos", EstadoSubetapa.COMPLETADA))));

        assertThat(guia.responder(todasCerradas).orElseThrow())
                .contains("Ya están completados los 1 pasos del contrato");
    }

    @Test
    @DisplayName("sin etapas no responde nada, para que quien llama siga su camino normal")
    void sinEtapasNoInventa() {
        assertThat(guia.responder(List.of())).isEqualTo(Optional.empty());
        assertThat(guia.responder(null)).isEqualTo(Optional.empty());
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 1-10-2026: la puerta de entrada, normalizada
    // ─────────────────────────────────────────────────────────────────────────

    @Test
    @DisplayName("da igual la tilde, la mayúscula o un teclado que manda la tilde aparte")
    void daIgualLaTildeOLaMayuscula() {
        assertThat(guia.puedeResponder("en que paso voy")).isTrue();
        assertThat(guia.puedeResponder("EN QUÉ PASO VOY")).isTrue();
        assertThat(guia.puedeResponder("¿En qué paso voy?")).isTrue();
        assertThat(guia.puedeResponder("¿cual es el siguiente paso?")).isTrue();
        assertThat(guia.puedeResponder("¡Siguiente sub-paso!")).isTrue();
    }

    /**
     * Las dos que citó la revisión del 1-10-2026: «¿qué documento falta?» no
     * contenía «qué falta» porque el sustantivo va en medio, y «qué necesito» no
     * estaba en la lista. Las dos iban al modelo: minutos en CPU.
     */
    @Test
    @DisplayName("reconoce «¿qué documento falta?» y «¿qué necesito?»")
    void reconoceLoQueFaltaDichoPorElDocumento() {
        assertThat(guia.puedeResponder("¿Qué documento falta?")).isTrue();
        assertThat(guia.puedeResponder("¿qué documentos faltan?")).isTrue();
        assertThat(guia.puedeResponder("qué necesito")).isTrue();
        assertThat(guia.puedeResponder("¿Qué documentos necesito?")).isTrue();
        assertThat(guia.puedeResponder("¿Qué hago?")).isTrue();
        assertThat(guia.puedeResponder("¿Cuál es el paso actual?")).isTrue();
        // La sugerencia rápida del panel (SupervisorPanel.tsx, QUICK_SUGGESTIONS)
        // y la que tenía hasta el 1-10-2026.
        assertThat(guia.puedeResponder("¿Qué me falta en el paso en el que estoy y cómo lo registro en SICOT?"))
                .isTrue();
        assertThat(guia.puedeResponder("¿Qué necesito hacer en el paso en el que estoy ahora mismo? Deme el paso a "
                + "paso completo: de dónde consigo cada insumo y cómo lo registro en SICOT.")).isTrue();
    }

    @Test
    @DisplayName("«qué necesito» y «qué hago» solo se atajan si son la pregunta entera")
    void lasPreguntasCortasSoloSiSonLaPreguntaEntera() {
        assertThat(guia.puedeResponder("¿qué necesito para renovar la póliza?")).isFalse();
        assertThat(guia.puedeResponder("¿Qué hago con la factura que llegó mal?")).isFalse();
    }

    /**
     * Una pregunta condicional trae la frase pero pide consejo sobre un caso.
     * Antes «¿qué tengo que hacer si el contratista se atrasa?» se contestaba
     * con la lista de pendientes, que no es lo que preguntó.
     */
    @Test
    @DisplayName("una pregunta condicional («si…») se deja al modelo aunque traiga la frase")
    void lasCondicionalesVanAlModelo() {
        assertThat(guia.puedeResponder("¿Qué tengo que hacer si el contratista se atrasa?")).isFalse();
        assertThat(guia.puedeResponder("¿qué me falta si ya cargué la foto?")).isFalse();
    }

    @Test
    @DisplayName("«qué falta» ya no se encuentra dentro de «porque faltan»")
    void queFaltaNoSeEncuentraDentroDeOtraPalabra() {
        assertThat(guia.puedeResponder("No firmé el acta porque faltan las fotos")).isFalse();
    }

    /**
     * El texto completo, letra por letra. Lo puede afirmar porque ya no lo
     * escribe un modelo, y es lo que ve el supervisor cuando el contrato está en
     * el sub-paso de la evidencia fotográfica: la guía tiene que decirle que ahí
     * SÍ se carga la foto, igual que la guía del tutorial (guiaSubPaso.ts).
     */
    @Test
    @DisplayName("en el sub-paso de la foto, el texto exacto dice cómo cargar la evidencia")
    void elTextoExactoEnElSubPasoDeLaFoto() {
        List<EtapaResponse> etapas = List.of(
                etapa(3, "INSPECCIÓN — Monitoreo y Ejecución", EstadoEtapa.EN_CURSO, 25, List.of(
                        sub("3.1", "Verificación física de la entrega en bodega", null,
                                EstadoSubetapa.COMPLETADA, "Supervisor"),
                        sub("3.2", "Carga de evidencia fotográfica georreferenciada",
                                "Evidencia fotográfica con georreferenciación activa.",
                                EstadoSubetapa.EN_CURSO, "Supervisor"),
                        sub("3.3", "Comparación cantidad/calidad vs. ficha técnica", null,
                                EstadoSubetapa.PENDIENTE, "Supervisor"),
                        sub("3.4", "Firma del Informe de Supervisión (GCCON-F-031)", null,
                                EstadoSubetapa.PENDIENTE, "Supervisor"))));

        assertThat(guia.responder(etapas).orElseThrow()).isEqualTo("""
                Está en el paso 3: INSPECCIÓN — Monitoreo y Ejecución (25% completado).

                Lo que le falta aquí:

                3.2 Carga de evidencia fotográfica georreferenciada  ← en curso
                3.3 Comparación cantidad/calidad vs. ficha técnica
                3.4 Firma del Informe de Supervisión (GCCON-F-031)

                Empiece por 3.2: Carga de evidencia fotográfica georreferenciada. Evidencia fotográfica con \
                georreferenciación activa. Responsable: Supervisor.

                En SICOT: tome la foto con «Tomar foto de la entrega» o elija una con «Elegir una foto», pulse \
                «Cargar evidencia» y, cuando aparezca como cargada, marque el sub-paso como completado.

                Si necesita detalle de alguno de estos sub-pasos —qué documento sirve de soporte, de dónde sale \
                un insumo— pregúnteme por él y se lo explico.""");
    }

    @Test
    @DisplayName("dice qué botón pulsar según el sub-paso: firmar, cargar la foto o marcar completado")
    void diceQueBotonPulsarSegunElSubPaso() {
        assertThat(GuiaDelPasoActual.comoSeRegistra(
                sub("3.4", "Firma del Informe de Supervisión (GCCON-F-031)", null, EstadoSubetapa.PENDIENTE,
                        "Supervisor")))
                .isEqualTo("En SICOT: cuando tenga lo necesario, pulse «Firmar documento». SICOT arma «Informe de "
                        + "Supervisión» (GCCON-F-031) con los datos exactos del contrato: le pide los datos que el "
                        + "contrato no tiene, le muestra el borrador en «Revisar antes de firmar» y solo se firma "
                        + "cuando usted pulsa «Firmar». Ya firmado, descárguelo en Documentos y cárguelo en el "
                        + "SECOP II, en «Ejecución del contrato»: los pasos están en Documentos.");
        // El paso del acta (proceso real): se carga firmada, con la evidencia del
        // envío. Es el texto de guiaSubPaso.ts para el mismo sub-paso.
        assertThat(GuiaDelPasoActual.comoSeRegistra(new SubetapaResponse(1L, "2.1",
                "Firma y devolución del Acta de Inicio (GCCON-F-018)", null, EstadoSubetapa.EN_CURSO, "Supervisor",
                "ACTA_FIRMADA_Y_ENVIO")))
                .startsWith("En SICOT: cuando haya firmado el acta y la haya devuelto respondiendo el correo de "
                        + "Contratación, cargue en este sub-paso el acta firmada (PDF) y la evidencia del envío")
                .endsWith("SICOT no lo deja cerrar sin ellas.");
        // La Certificación no tiene código oficial: no se le pone ninguno.
        assertThat(GuiaDelPasoActual.comoSeRegistra(
                sub("5.3", "Firma de la Certificación de cumplimiento", null, EstadoSubetapa.PENDIENTE, "Supervisor")))
                .isEqualTo("En SICOT: cuando tenga lo necesario, pulse «Firmar documento». SICOT arma «Certificación "
                        + "de cumplimiento» con los datos exactos del contrato: " + FlujoDeFirma.CORTO + " "
                        + CargaEnSecop.DESPUES_DE_FIRMAR);
        assertThat(GuiaDelPasoActual.comoSeRegistra(
                sub("2.6", "Registro de garantías vigentes", null, EstadoSubetapa.PENDIENTE, "Unidad de Contratación")))
                .isEqualTo("En SICOT: este sub-paso lo realiza Unidad de Contratación; márquelo como completado "
                        + "cuando le confirmen que está hecho.");
        assertThat(GuiaDelPasoActual.comoSeRegistra(
                sub("2.2", "Verificación de datos del contratista y NIT", null, EstadoSubetapa.PENDIENTE, "Supervisor")))
                .isEqualTo("En SICOT: cuando lo haya hecho, márquelo como completado.");
    }

    private static SubetapaResponse sub(String codigo, String nombre, String descripcion,
                                        EstadoSubetapa estado, String responsable) {
        return new SubetapaResponse(1L, codigo, nombre, descripcion, estado, responsable);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 2-10-2026: la pregunta nombra otro paso, un sub-paso o un documento
    // ─────────────────────────────────────────────────────────────────────────

    /** Un contrato que va en el paso 2 (2.3 pendiente) y tiene por delante el 4 y el 5. */
    private static List<EtapaResponse> contratoEnElPaso2() {
        return List.of(
                etapa(2, "INICIO — Acta de Inicio", EstadoEtapa.EN_CURSO, 50, List.of(
                        sub("2.1", "Recibir el contrato", null, EstadoSubetapa.COMPLETADA, "Supervisor"),
                        sub("2.3", "Verificación de pólizas", null, EstadoSubetapa.PENDIENTE, "Supervisor"),
                        sub("2.7", "Firma del Acta de Inicio (GCCON-F-018)", null, EstadoSubetapa.PENDIENTE,
                                "Supervisor"))),
                etapa(4, "RECEPCIÓN — Acta de Recibo", EstadoEtapa.PENDIENTE, 0, List.of(
                        sub("4.1", "Verificar la entrega", null, EstadoSubetapa.PENDIENTE, "Supervisor"),
                        sub("4.2", "Verificar factura electrónica", "Factura electrónica validada en la DIAN.",
                                EstadoSubetapa.PENDIENTE, "Supervisor"))),
                etapa(5, "CERTIFICACIÓN — Cumplimiento y Trámite de Pago", EstadoEtapa.PENDIENTE, 0, List.of(
                        sub("5.1", "Revisar la cuenta de cobro", null, EstadoSubetapa.PENDIENTE, "Supervisor"))));
    }

    private ChatResponse respuesta(String pregunta) {
        assertThat(guia.puedeResponder(pregunta)).as(pregunta).isTrue();
        return guia.responder(pregunta, contratoEnElPaso2()).orElseThrow();
    }

    @Test
    @DisplayName("«¿qué me falta en el paso 4?» contesta el paso 4, no el paso en curso")
    void conUnPasoExplicitoContestaEsePaso() {
        ChatResponse r = respuesta("¿qué me falta en el paso 4?");

        assertThat(r.respuesta()).isEqualTo("""
                Paso 4: RECEPCIÓN — Acta de Recibo.

                Lo que le falta ahí:

                4.1 Verificar la entrega
                4.2 Verificar factura electrónica

                El primero es 4.1: Verificar la entrega. Responsable: Supervisor.

                En SICOT: cuando lo haya hecho, márquelo como completado.

                Usted va en el paso 2: INICIO — Acta de Inicio.""");
        assertThat(r.accion().tipo()).isEqualTo(ChatResponse.TipoAccion.IR_A_SUBPASO);
        assertThat(r.accion().subpaso()).isEqualTo("4.1");
        assertThat(r.accion().paso()).isEqualTo(4);
    }

    @Test
    @DisplayName("«explícame el paso 4», «qué debo hacer en la etapa cuatro» y «qué sigue después del 4»")
    void otrasFormasDeNombrarUnPaso() {
        assertThat(respuesta("explícame el paso 4").respuesta()).startsWith("Paso 4: RECEPCIÓN");
        assertThat(respuesta("que debo hacer en la etapa cuatro").respuesta()).startsWith("Paso 4: RECEPCIÓN");
        assertThat(respuesta("¿qué paso sigue después del 4?").respuesta()).startsWith("Paso 5: CERTIFICACIÓN");
        // Nombrar el paso en el que ya va es la pregunta de siempre.
        assertThat(respuesta("¿qué me falta en el paso 2?").respuesta()).startsWith("Está en el paso 2");
        // «Explícame» sin paso sigue la conversación: eso lo hace el modelo.
        assertThat(guia.puedeResponder("explícame eso")).isFalse();
    }

    @Test
    @DisplayName("«¿qué debo hacer en el 4.2?» contesta ese sub-paso, con lo que queda antes de él")
    void conUnSubpasoContestaEseSubpaso() {
        ChatResponse r = respuesta("¿qué debo hacer en el sub-paso 4.2?");

        assertThat(r.respuesta()).isEqualTo("""
                Sub-paso 4.2: Verificar factura electrónica, del paso 4: RECEPCIÓN — Acta de Recibo. Está pendiente. \
                Factura electrónica validada en la DIAN. Responsable: Supervisor.

                Antes de él, en ese mismo paso, sigue pendiente:

                4.1 Verificar la entrega

                En SICOT: cuando lo haya hecho, márquelo como completado.

                Usted va en el paso 2: INICIO — Acta de Inicio.""");
        assertThat(r.accion().subpaso()).isEqualTo("4.2");
        // Un sub-paso que el contrato no tiene se dice, no se inventa.
        assertThat(respuesta("¿qué hay en el 6.9?").respuesta()).isEqualTo("Este contrato no tiene un sub-paso 6.9.");
    }

    /**
     * «¿Ya puedo firmar el acta de inicio?» tiene la forma del ejemplo de estilo
     * que los modelos pequeños copiaban («le falta 4.2»). Aquí sale del estado
     * real del 2.7, y no afirma que no pueda: SICOT no obliga a seguir el orden.
     */
    @Test
    @DisplayName("«¿ya puedo firmar el acta de inicio?» dice el estado del sub-paso donde se carga firmada")
    void yaPuedoFirmarElActaDeInicio() {
        List<EtapaResponse> etapas = List.of(
                etapa(2, "INICIO — Acta de Inicio y arranque (GCCON-F-018)", EstadoEtapa.EN_CURSO, 0, List.of(
                        new SubetapaResponse(21L, "2.1", "Firma y devolución del Acta de Inicio (GCCON-F-018)", null,
                                EstadoSubetapa.EN_CURSO, "Supervisor", "ACTA_FIRMADA_Y_ENVIO"),
                        sub("2.2", "Aviso a los profesionales SST y ambiental", null, EstadoSubetapa.PENDIENTE,
                                "Supervisor"))),
                etapa(4, "RECEPCIÓN — Acta de Recibo", EstadoEtapa.PENDIENTE, 0, List.of(
                        sub("4.3", "Firma del Acta de Recibo a Satisfacción (GIL-F-010)", null,
                                EstadoSubetapa.PENDIENTE, "Supervisor"))));
        String pregunta = "¿Ya puedo firmar el Acta de Inicio?";
        assertThat(guia.puedeResponder(pregunta)).isTrue();

        ChatResponse r = guia.responder(pregunta, etapas).orElseThrow();

        // Ya no dice que SICOT la arma en un 2.7 que no existe: es el 2.1, donde
        // se carga firmada.
        assertThat(r.respuesta())
                .startsWith("Sub-paso 2.1: Firma y devolución del Acta de Inicio (GCCON-F-018)")
                .contains("cargue en este sub-paso el acta firmada (PDF) y la evidencia del envío")
                .doesNotContain("Firmar documento")
                .doesNotContain("2.7");
        assertThat(r.accion().subpaso()).isEqualTo("2.1");
        assertThat(r.accion().documentoTipo()).isNull();
        // «El acta» a secas: la que le queda por delante, nombrada en la respuesta.
        assertThat(guia.responder("¿ya puedo firmar el acta?", etapas).orElseThrow().respuesta())
                .startsWith("Sub-paso 2.1:");
    }

    @Test
    @DisplayName("no toma las preguntas de plazo, de dinero, de causas o sobre dónde va otra cosa")
    void noTomaLasPreguntasDeOtroTema() {
        assertThat(guia.puedeResponder("¿cuánto me falta para que se venza?")).isFalse();
        assertThat(guia.puedeResponder("¿qué me falta para el pago?")).isFalse();
        assertThat(guia.puedeResponder("¿cuántos días me faltan?")).isFalse();
        assertThat(guia.puedeResponder("¿me toca firmar el oficio de pago?")).isFalse();
        assertThat(guia.puedeResponder("¿en qué paso se firma el informe?")).isFalse();
        assertThat(guia.puedeResponder("¿en qué etapa va el F-031?")).isFalse();
        assertThat(guia.puedeResponder("¿por qué no puedo firmar?")).isFalse();
        // Por dónde va el contrato sí es la pregunta de la guía.
        assertThat(guia.puedeResponder("¿en qué paso se encuentra el contrato?")).isTrue();
        assertThat(guia.puedeResponder("¿en qué etapa está el contrato?")).isTrue();
    }

    /**
     * Medido en la auditoría del 2-10-2026: escritas así en el teléfono, se
     * iban al modelo (hasta ~158 s) aunque con todas las letras se contestaban
     * al instante.
     */
    @Test
    @DisplayName("las abreviaturas del teléfono y el «sí» que afirma entran por el atajo")
    void lasAbreviaturasDelTelefonoEntranPorElAtajo() {
        assertThat(guia.puedeResponder("en q paso voy")).isTrue();
        assertThat(guia.puedeResponder("q sigue")).isTrue();
        assertThat(guia.puedeResponder("q documento sigue")).isTrue();
        assertThat(guia.puedeResponder("k me falta")).isTrue();
        assertThat(guia.puedeResponder("¿Qué documento sigue?")).isTrue();
        assertThat(guia.puedeResponder("sí, ¿y ahora qué?")).isTrue();
        assertThat(guia.puedeResponder("si, y ahora q")).isTrue();
        // El «si» condicional sigue dejando la pregunta al modelo.
        assertThat(guia.puedeResponder("que me falta si ya cargue la foto")).isFalse();
    }

    @Test
    @DisplayName("«¿… y cómo lo registro en SICOT?» ya lo contesta la guía")
    void cubreComoSeRegistra() {
        assertThat(guia.cubre("cómo lo registro en SICOT")).isTrue();
        assertThat(guia.cubre("cuánto vale el contrato")).isFalse();
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 20-10-2026: explicar un paso o un sub-paso es del motor, no del modelo
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Los nombres del proceso real (V20), como los tiene el contrato
     * CO1.PCCNTR.99015001 en el que se escapó «¿y el subpaso 2.3?»: paso 1
     * cerrado, el 2.1 cerrado y el resto del paso 2 pendiente.
     */
    private static List<EtapaResponse> contratoDelProcesoReal() {
        return List.of(
                etapa(1, "INICIO — Designación de la supervisión (GCCON-F-032)", EstadoEtapa.COMPLETADA, 100, List.of(
                        sub("1.1", "Suscripción y publicación del contrato en SECOP II", null,
                                EstadoSubetapa.COMPLETADA, "Unidad de Contratación"),
                        sub("1.2", "Designación del supervisor y del apoyo a la supervisión (GCCON-F-032)",
                                "El ordenador del gasto designa por escrito al supervisor y al apoyo a la supervisión.",
                                EstadoSubetapa.COMPLETADA, "Ordenador del gasto"))),
                etapa(2, "INICIO — Acta de Inicio y arranque (GCCON-F-018)", EstadoEtapa.EN_CURSO, 25, List.of(
                        new SubetapaResponse(21L, "2.1", "Firma y devolución del Acta de Inicio (GCCON-F-018)",
                                "Contratación le envía el Acta de Inicio por correo.", EstadoSubetapa.COMPLETADA,
                                "Supervisor", "ACTA_FIRMADA_Y_ENVIO"),
                        sub("2.2", "Aviso a los profesionales SST y ambiental", null, EstadoSubetapa.PENDIENTE,
                                "Supervisor"),
                        sub("2.3", "Verificación de especificaciones en SECOP II",
                                "Con el enlace del proceso, verifique en el SECOP II las cantidades, especificaciones "
                                        + "y valores del contrato.", EstadoSubetapa.PENDIENTE, "Supervisor"),
                        sub("2.4", "Contacto con el contratista y acuerdo de entregas", null, EstadoSubetapa.PENDIENTE,
                                "Supervisor"))),
                etapa(3, "INSPECCIÓN — Monitoreo y Ejecución", EstadoEtapa.PENDIENTE, 0, List.of(
                        sub("3.1", "Verificación física de la entrega en bodega", null, EstadoSubetapa.PENDIENTE,
                                "Supervisor"),
                        sub("3.2", "Carga de evidencia fotográfica georreferenciada", null, EstadoSubetapa.PENDIENTE,
                                "Supervisor"))),
                etapa(5, "CERTIFICACIÓN — Cumplimiento y Trámite de Pago", EstadoEtapa.PENDIENTE, 0, List.of(
                        sub("5.2", "Revisión de orden de pago y CRP", null, EstadoSubetapa.PENDIENTE, "Supervisor"))),
                etapa(6, "CIERRE — Informe Final y Archivo (GCCON-F-030)", EstadoEtapa.PENDIENTE, 0, List.of(
                        sub("6.2", "Evaluación de modificaciones o adiciones (si aplica)", null,
                                EstadoSubetapa.PENDIENTE, "Supervisor"))));
    }

    private ChatResponse delProcesoReal(String pregunta) {
        assertThat(guia.puedeResponder(pregunta)).as(pregunta).isTrue();
        return guia.responder(pregunta, contratoDelProcesoReal()).orElseThrow();
    }

    @Test
    @DisplayName("«¿y el subpaso 2.3?» se contesta al instante, con el texto exacto del sub-paso")
    void yElSubpaso23() {
        ChatResponse r = delProcesoReal("y el subpaso 2.3?");

        assertThat(r.respuesta()).isEqualTo("""
                Sub-paso 2.3: Verificación de especificaciones en SECOP II, del paso 2: INICIO — Acta de Inicio y \
                arranque (GCCON-F-018). Está pendiente. Con el enlace del proceso, verifique en el SECOP II las \
                cantidades, especificaciones y valores del contrato. Responsable: Supervisor.

                Antes de él, en ese mismo paso, sigue pendiente:

                2.2 Aviso a los profesionales SST y ambiental

                En SICOT: debajo de este sub-paso verá lo que el SECOP II publica del contrato y lo que no coincide \
                con lo registrado en SICOT. Las cantidades y las especificaciones no vienen en esos datos: abra el \
                proceso en el SECOP II con el enlace del sub-paso y revíselas en la oferta económica y el estudio \
                previo del expediente; cuando esté todo revisado, márquelo como completado.""");
        assertThat(r.accion().subpaso()).isEqualTo("2.3");
    }

    @Test
    @DisplayName("nombrar solo el paso o el sub-paso basta: «el 2.3», «¿y el 2.4?», «paso 3 por favor»")
    void nombrarSoloElPasoOElSubpaso() {
        assertThat(delProcesoReal("el 2.3").respuesta()).startsWith("Sub-paso 2.3:");
        assertThat(delProcesoReal("¿Y el sub-paso 2.4?").respuesta()).startsWith("Sub-paso 2.4:");
        assertThat(delProcesoReal("subpaso 3.2").respuesta()).startsWith("Sub-paso 3.2:");
        assertThat(delProcesoReal("¿y en el paso 3?").respuesta()).startsWith("Paso 3: INSPECCIÓN");
        assertThat(delProcesoReal("paso 3 por favor").respuesta()).startsWith("Paso 3: INSPECCIÓN");
        // El paso en el que va es la pregunta de siempre.
        assertThat(delProcesoReal("¿y el paso 2?").respuesta()).startsWith("Está en el paso 2");
    }

    @Test
    @DisplayName("pedir que le expliquen un paso o un sub-paso, dicho de cualquier forma corriente")
    void pedirQueLeExpliquen() {
        assertThat(delProcesoReal("¿Cómo hago el 2.4?").respuesta()).startsWith("Sub-paso 2.4:");
        assertThat(delProcesoReal("¿qué es el 3.2?").respuesta()).startsWith("Sub-paso 3.2:");
        assertThat(delProcesoReal("¿Para qué sirve el paso 5?").respuesta()).startsWith("Paso 5: CERTIFICACIÓN");
        assertThat(delProcesoReal("dime qué hay que hacer en el 2.2").respuesta()).startsWith("Sub-paso 2.2:");
        assertThat(delProcesoReal("háblame del 6.2").respuesta()).startsWith("Sub-paso 6.2:");
        assertThat(delProcesoReal("info del 3.1").respuesta()).startsWith("Sub-paso 3.1:");
        // Un sub-paso cerrado se explica igual, con quién lo hace.
        assertThat(delProcesoReal("¿quién hace el 1.2?").respuesta())
                .startsWith("Sub-paso 1.2: Designación del supervisor")
                .contains("Ya está completado. El ordenador del gasto designa por escrito")
                .endsWith("Responsable: Ordenador del gasto.");
    }

    @Test
    @DisplayName("el paso por su nombre y el sub-paso por lo que se hace en él")
    void elPasoYElSubpasoPorSuNombre() {
        assertThat(delProcesoReal("explícame la inspección").respuesta()).startsWith("Paso 3: INSPECCIÓN");
        assertThat(delProcesoReal("¿En qué consiste el cierre?").respuesta()).startsWith("Paso 6: CIERRE");
        assertThat(delProcesoReal("¿cómo tomo la foto?").respuesta())
                .startsWith("Sub-paso 3.2: Carga de evidencia fotográfica")
                .contains("«Tomar foto de la entrega»");
        assertThat(delProcesoReal("explícame lo del aviso a SST").respuesta()).startsWith("Sub-paso 2.2:");
        assertThat(delProcesoReal("¿y lo de la bodega?").respuesta()).startsWith("Sub-paso 3.1:");
        assertThat(delProcesoReal("¿qué es el CRP?").respuesta()).startsWith("Sub-paso 5.2:");
        assertThat(delProcesoReal("¿cómo contacto al contratista?").respuesta()).startsWith("Sub-paso 2.4:");
        // Un paso ya cerrado dice en qué consistió.
        assertThat(delProcesoReal("explícame la designación").respuesta())
                .startsWith("El paso 1: INICIO — Designación de la supervisión (GCCON-F-032) ya está completo")
                .contains("Sus sub-pasos:\n\n1.1 Suscripción y publicación del contrato en SECOP II\n1.2 Designación");
    }

    @Test
    @DisplayName("lo específico sigue yendo al modelo aunque nombre un sub-paso")
    void loEspecificoSigueYendoAlModelo() {
        assertThat(guia.puedeResponder("¿qué hago en el 2.3 si el SECOP no muestra el contrato?")).isFalse();
        assertThat(guia.puedeResponder("¿por qué el 2.3 no muestra las cantidades?")).isFalse();
        assertThat(guia.puedeResponder("¿puedo saltarme el 2.2?")).isFalse();
        assertThat(guia.puedeResponder("¿la foto debe ir con georreferenciación?")).isFalse();
        assertThat(guia.puedeResponder("¿y el 2.4 en cuántos días lo tengo que tener?")).isFalse();
        assertThat(guia.puedeResponder("¿Cómo le explico al contratista en el 2.4 que entregue en dos tandas porque "
                + "la bodega del centro está llena hasta diciembre?")).isFalse();
        // «¿Cómo verifico la factura?» es de FichaDelInsumo, que dice además dónde se consigue.
        assertThat(guia.puedeResponder("¿cómo verifico la factura del 4.2?")).isFalse();
    }

    @Test
    @DisplayName("un nombre que el contrato no tiene no se contesta con el paso en curso")
    void unNombreQueElContratoNoTiene() {
        // contratoEnElPaso2 es de antes del proceso real: no tiene sub-paso de fotos.
        assertThat(guia.puedeResponder("¿cómo tomo la foto?")).isTrue();
        assertThat(guia.responder("¿cómo tomo la foto?", contratoEnElPaso2())).isEmpty();
    }

    @Test
    @DisplayName("en la pregunta de siempre, un nombre de sub-paso no cambia de qué se habla")
    void enLaPreguntaDeSiempreUnNombreNoCambiaElTema() {
        assertThat(delProcesoReal("¿qué me falta? ya tomé las fotos").respuesta()).startsWith("Está en el paso 2");
    }
}
