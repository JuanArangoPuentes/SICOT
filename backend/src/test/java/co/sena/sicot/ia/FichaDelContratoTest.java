package co.sena.sicot.ia;

import co.sena.sicot.dto.ia.ChatResponse;
import co.sena.sicot.entity.Contrato;
import co.sena.sicot.entity.EntregaAcordada;
import co.sena.sicot.entity.Usuario;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Supplier;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Lo que el contrato ya dice se contesta con el contrato: el valor exacto y en
 * letras, las fechas, los días que quedan contados desde «hoy» en la zona del
 * Centro, y el atraso tal como lo calcula {@code Cronograma}.
 */
class FichaDelContratoTest {

    private static final ZoneId BOGOTA = ZoneId.of("America/Bogota");

    /**
     * Las 21:30 del 1 de octubre en Bogotá son las 02:30 del 2 en UTC: el
     * «hoy» que cuenta es el del Centro, el 1 de octubre.
     */
    private final Clock reloj = Clock.fixed(LocalDate.of(2026, 10, 1).atTime(21, 30).atZone(BOGOTA).toInstant(), BOGOTA);

    private final FichaDelContrato ficha = new FichaDelContrato(reloj);
    private final AtomicInteger calculosDelCronograma = new AtomicInteger();
    private final Supplier<Optional<String>> cronograma = () -> {
        calculosDelCronograma.incrementAndGet();
        return Optional.of("Va con un atraso de 52 puntos.");
    };
    private Contrato contrato;

    @BeforeEach
    void contrato() {
        Usuario supervisor = new Usuario();
        supervisor.setNombre("Alex Zapata");
        contrato = new Contrato();
        contrato.setNumeroContrato("CO1.PCCNTR.7986334");
        contrato.setObjeto("Suministro de materiales para el lote 8.");
        contrato.setValor(new BigDecimal("450000000.00"));
        contrato.setFechaInicio(LocalDate.of(2026, 3, 2));
        contrato.setFechaFin(LocalDate.of(2026, 12, 15));
        contrato.setContratista("EVENTOS SUPERNOVA S.A.S.");
        contrato.setContratistaNit("900123456-7");
        contrato.setSupervisor(supervisor);
    }

    private ChatResponse responder(String pregunta) {
        return ficha.responder(pregunta, contrato, cronograma).orElseThrow();
    }

    @Test
    @DisplayName("el valor sale exacto, con separadores y en letras, como en los PDF")
    void elValorSaleExactoYEnLetras() {
        assertThat(responder("¿cuánto vale el contrato?").respuesta())
                .isEqualTo("Valor del contrato: $450.000.000,00 (CUATROCIENTOS CINCUENTA MILLONES DE PESOS M/CTE).");
        assertThat(calculosDelCronograma.get()).as("el valor no necesita el cronograma").isZero();
    }

    @Test
    @DisplayName("las fechas y los días que quedan, contados desde hoy en la zona del Centro")
    void lasFechasYLosDiasQueQuedan() {
        ChatResponse r = responder("cuando vence");

        assertThat(r.respuesta()).isEqualTo("""
                Fecha de inicio: 02/03/2026.
                Fecha de terminación: 15/12/2026.
                Hoy es 01/10/2026: quedan 75 días calendario hasta la fecha de terminación.""");
        assertThat(r.accion()).isNull();
    }

    @Test
    @DisplayName("«¿cuántos días me quedan?» y «¿voy atrasado?» repiten el cronograma y ofrecen Alertas")
    void elPlazoYElAtrasoRepitenElCronograma() {
        ChatResponse dias = responder("cuantos dias me quedan");
        assertThat(dias.respuesta()).contains("quedan 75 días calendario").endsWith("Cronograma: Va con un atraso de 52 puntos.");
        assertThat(dias.accion().tipo()).isEqualTo(ChatResponse.TipoAccion.MOSTRAR_ALERTAS);

        ChatResponse atraso = responder("voy atrasado?");
        assertThat(atraso.respuesta()).isEqualTo("""
                Hoy es 01/10/2026: quedan 75 días calendario hasta la fecha de terminación.
                Cronograma: Va con un atraso de 52 puntos.""");
        assertThat(atraso.accion().tipo()).isEqualTo(ChatResponse.TipoAccion.MOSTRAR_ALERTAS);
    }

    @Test
    @DisplayName("un plazo vencido se dice como vencido")
    void unPlazoVencido() {
        contrato.setFechaFin(LocalDate.of(2026, 9, 21));

        assertThat(responder("ya se venció el contrato?").respuesta())
                .contains("Hoy es 01/10/2026: el plazo terminó hace 10 días.");
    }

    @Test
    @DisplayName("lo que el contrato no trae se dice «no registrado», nunca se rellena")
    void loQueNoTraeSeDiceNoRegistrado() {
        contrato.setValor(null);
        contrato.setFechaFin(null);
        contrato.setRepresentanteLegal(null);

        assertThat(responder("cuanto vale el contrato").respuesta()).isEqualTo("Valor del contrato: no registrado.");
        assertThat(responder("cuantos dias le quedan").respuesta())
                .contains("Fecha de terminación: no registrada.")
                .contains("sin fecha de terminación registrada no puedo calcular cuántos días quedan");
        assertThat(responder("quien es el contratista").respuesta())
                .isEqualTo("Contratista: EVENTOS SUPERNOVA S.A.S. NIT: 900123456-7. Representante legal: no registrado.\n"
                        + "Correo del contratista: no registrado. Teléfono: no registrado (en el sub-paso 2.4 se trae "
                        + "del registro de proveedores del SECOP II).");
    }

    @Test
    @DisplayName("«resume el contrato» da los datos fijos y el cronograma")
    void resumeElContrato() {
        String r = responder("resume el contrato").respuesta();

        assertThat(r).startsWith("Contrato Nro.: CO1.PCCNTR.7986334.\nObjeto: Suministro de materiales para el lote 8.\n")
                .contains("Valor del contrato: $450.000.000,00")
                .contains("Supervisor: Alex Zapata.")
                .endsWith("Cronograma: Va con un atraso de 52 puntos.");
    }

    @Test
    @DisplayName("no contesta lo que es de otro documento, lo condicional ni lo que no pregunta por el contrato")
    void noContestaLoQueNoEsSuyo() {
        assertThat(ficha.reconocer("¿cuándo vence la póliza?")).isEmpty();
        assertThat(ficha.reconocer("¿cuánto vale la factura?")).isEmpty();
        assertThat(ficha.reconocer("¿qué pasa si se vence el contrato?")).isEmpty();
        assertThat(ficha.reconocer("¿cómo voy a firmar el acta?")).isEmpty();
        assertThat(ficha.reconocer("el contratista no ha entregado")).isEmpty();
        assertThat(ficha.reconocer("hola")).isEmpty();
        assertThat(ficha.responder("hola", contrato, cronograma)).isEmpty();
    }

    @Test
    @DisplayName("si pregunta dos cosas del contrato, contesta las dos")
    void dosCosasDelContrato() {
        assertThat(responder("cuanto vale y cuando vence el contrato").respuesta())
                .startsWith("Valor del contrato: $450.000.000,00")
                .contains("Fecha de terminación: 15/12/2026.");
    }

    // ── 22-10-2026: el contacto del contratista y las entregas acordadas ──

    @Test
    @DisplayName("el teléfono y el correo del contratista salen del contrato (paso 5 de la hoja de Alex)")
    void elContactoDelContratista() {
        contrato.setCorreoContratista("maybesuministros@gmail.com");
        contrato.setTelefonoContratista("4489948");

        assertThat(responder("¿cuál es el teléfono del contratista?").respuesta())
                .contains("Correo del contratista: maybesuministros@gmail.com. Teléfono: 4489948.");
    }

    @Test
    @DisplayName("las fechas de entrega acordadas y cuál es la próxima, contada desde hoy en el Centro")
    void lasEntregasAcordadasYLaProxima() {
        contrato.setId(7L);
        FichaDelContrato conEntregas = new FichaDelContrato(reloj, id -> List.of(
                new EntregaAcordada(contrato, 1, LocalDate.of(2026, 9, 20), "Ítems 1 a 20"),
                new EntregaAcordada(contrato, 2, LocalDate.of(2026, 10, 9), "Ítems 21 a 35")));

        assertThat(conEntregas.preguntaPorUnDatoDeUnSubpaso("¿cuándo es la próxima entrega?")).isTrue();
        String r = conEntregas.responder("¿cuándo es la próxima entrega?", contrato, cronograma)
                .orElseThrow().respuesta();

        assertThat(r).isEqualTo("""
                Fechas de entrega acordadas con el contratista:
                1) 20/09/2026 — Ítems 1 a 20
                2) 09/10/2026 — Ítems 21 a 35
                La próxima es la n.º 2, el 09/10/2026 (en 8 días).""");
        assertThat(calculosDelCronograma.get()).as("las entregas no necesitan el cronograma").isZero();
    }

    @Test
    @DisplayName("sin entregas registradas lo dice y dónde se registran, en vez de calcular una")
    void sinEntregasLoDice() {
        assertThat(responder("¿cuáles son las fechas de entrega?").respuesta())
                .startsWith("Todavía no hay fechas de entrega acordadas registradas.")
                .contains("sub-paso 2.4");
    }

    @Test
    @DisplayName("cómo se acuerdan las entregas no es un dato: no lo toma la ficha")
    void comoSeAcuerdanNoEsUnDato() {
        assertThat(ficha.preguntaPorUnDatoDeUnSubpaso("¿cómo acuerdo las fechas con el contratista?")).isFalse();
        assertThat(ficha.preguntaPorUnDatoDeUnSubpaso("¿cuándo vence el contrato?")).isFalse();
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Cada dato suelto y los bordes de las fechas (MDL-149)
    // ─────────────────────────────────────────────────────────────────────────

    @Test
    @DisplayName("el objeto, el supervisor y el número, cada uno por su lado")
    void elObjetoElSupervisorYElNumero() {
        assertThat(responder("¿cuál es el objeto?").respuesta())
                .isEqualTo("Objeto: Suministro de materiales para el lote 8.");
        assertThat(responder("¿quién es el supervisor?").respuesta()).isEqualTo("Supervisor: Alex Zapata.");
        assertThat(responder("¿cuál es el número del contrato?").respuesta())
                .isEqualTo("Contrato Nro.: CO1.PCCNTR.7986334.");

        contrato.setSupervisor(null);
        assertThat(responder("quien supervisa").respuesta()).isEqualTo("Supervisor: sin asignar.");
    }

    @Test
    @DisplayName("preguntar por las alertas da el cronograma y el botón, sin decir cuántas hay")
    void lasAlertas() {
        ChatResponse r = responder("¿tengo alertas?");

        assertThat(r.respuesta()).isEqualTo("""
                Cronograma: Va con un atraso de 52 puntos.
                Las alertas de este contrato están en la pestaña Alertas; con el botón de abajo la abre.""");
        assertThat(r.accion()).isNotNull();
    }

    @Test
    @DisplayName("lo que no es de la ficha (pólizas, «si…», más de 200 letras) sigue de largo")
    void loQueNoEsDeLaFichaSigueDeLargo() {
        assertThat(ficha.responder("¿cuál es el valor de la póliza?", contrato, cronograma)).isEmpty();
        assertThat(ficha.responder("cuanto vale el contrato si lo prorrogan", contrato, cronograma)).isEmpty();
        assertThat(ficha.responder("cuanto vale el contrato " + "x".repeat(200), contrato, cronograma)).isEmpty();
        assertThat(ficha.responder("cuanto vale el contrato", null, cronograma)).isEmpty();
        assertThat(ficha.cubre("¿cuál es el objeto?")).isTrue();
        assertThat(ficha.cubre("¿qué opina del contratista?")).isFalse();
    }

    @Test
    @DisplayName("los días que quedan: hoy, uno, vencido hace un día y un contrato que aún no inicia")
    void losBordesDeLosDiasQueQuedan() {
        LocalDate hoy = LocalDate.of(2026, 10, 1);
        assertThat(FichaDelContrato.diasRestantes(null, hoy, hoy)).isEqualTo("Hoy es 01/10/2026: el plazo termina hoy.");
        assertThat(FichaDelContrato.diasRestantes(null, hoy.plusDays(1), hoy))
                .isEqualTo("Hoy es 01/10/2026: queda 1 día calendario hasta la fecha de terminación.");
        assertThat(FichaDelContrato.diasRestantes(null, hoy.minusDays(1), hoy))
                .isEqualTo("Hoy es 01/10/2026: el plazo terminó hace 1 día.");
        assertThat(FichaDelContrato.diasRestantes(hoy.plusDays(5), hoy.plusDays(90), hoy))
                .isEqualTo("Hoy es 01/10/2026: quedan 90 días calendario hasta la fecha de terminación. El contrato "
                        + "todavía no ha iniciado: empieza en 5 días.");
    }

    @Test
    @DisplayName("las entregas: hoy es una, o ya pasaron todas")
    void losBordesDeLasEntregas() {
        LocalDate hoy = LocalDate.of(2026, 10, 1);
        List<EntregaAcordada> dos = List.of(
                new EntregaAcordada(contrato, 1, LocalDate.of(2026, 9, 1), "Ítems 1 a 20"),
                new EntregaAcordada(contrato, 2, hoy, "Ítems 21 a 35"));

        assertThat(FichaDelContrato.entregas(dos, hoy)).endsWith("\nHoy es la entrega n.º 2.");
        assertThat(FichaDelContrato.entregas(dos, hoy.plusDays(3)))
                .endsWith("\nTodas ya pasaron: la última fue el 01/10/2026.");
        assertThat(FichaDelContrato.entregas(List.of(dos.get(1)), hoy.minusDays(1)))
                .endsWith("\nLa próxima es la n.º 2, el 01/10/2026 (en 1 día).");
    }

    @Test
    @DisplayName("el teléfono del contratista sale cuando está registrado")
    void elTelefonoDelContratista() {
        contrato.setTelefonoContratista(" 3001234567 ");
        contrato.setCorreoContratista("ventas@supernova.example");

        assertThat(responder("datos del contratista").respuesta())
                .endsWith("Correo del contratista: ventas@supernova.example. Teléfono: 3001234567.");
    }

    /** Estaban en el contrato y se le preguntaban al modelo, que no los recibe (31-12-2026). */
    @Test
    @DisplayName("el apoyo, el lugar, el registro presupuestal y el enlace salen del contrato")
    void losDatosQueYaTieneElContrato() {
        contrato.setApoyoSupervision("Persona de Apoyo");
        contrato.setLugarEjecucion("Itagüí, Centro Tecnológico del Mobiliario");
        contrato.setNumeroRegistroPresupuestal("123726");
        contrato.setFechaRegistroPresupuestal(LocalDate.of(2026, 10, 14));
        contrato.setEnlaceSecop("https://www.secop.gov.co/proceso");

        assertThat(responder("¿Quién es el apoyo a la supervisión?").respuesta())
                .isEqualTo("Apoyo a la supervisión: Persona de Apoyo.");
        assertThat(responder("¿dónde es la entrega?").respuesta())
                .isEqualTo("Lugar de ejecución y entrega: Itagüí, Centro Tecnológico del Mobiliario.");
        assertThat(responder("¿Cuál es el registro presupuestal?").respuesta())
                .isEqualTo("Registro presupuestal (CRP): 123726. Fecha: 14/10/2026.");
        assertThat(responder("deme el enlace del SECOP").respuesta())
                .contains("https://www.secop.gov.co/proceso").contains("aviso público del proceso");
    }

    @Test
    void loQueNoSeRegistroSeDiceYNoSeRellena() {
        assertThat(responder("¿quién es el apoyo a la supervisión?").respuesta())
                .isEqualTo("Apoyo a la supervisión: no registrado.");
        assertThat(responder("¿cuál es el registro presupuestal?").respuesta())
                .isEqualTo("Registro presupuestal (CRP): no registrado. Fecha: no registrada.");
    }

    @Test
    void unaPreguntaDeConceptoNoPideElDato() {
        assertThat(ficha.preguntaPorUnDatoDeUnSubpaso("¿qué es el CRP?")).isFalse();
        assertThat(ficha.preguntaPorUnDatoDeUnSubpaso("¿cuál es el registro presupuestal?")).isTrue();
        assertThat(ficha.reconocer("¿qué hace el apoyo a la supervisión?")).isEmpty();
    }
}
