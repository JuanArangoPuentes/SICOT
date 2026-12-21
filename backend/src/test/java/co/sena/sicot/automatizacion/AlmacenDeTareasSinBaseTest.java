package co.sena.sicot.automatizacion;

import co.sena.sicot.dto.automatizacion.TareaAutomatizadaResponse;
import co.sena.sicot.entity.Contrato;
import co.sena.sicot.entity.TareaAutomatizada;
import co.sena.sicot.entity.enums.EstadoTareaAutomatizada;
import co.sena.sicot.entity.enums.TipoTareaAutomatizada;
import co.sena.sicot.repository.ContratoRepository;
import co.sena.sicot.repository.TareaAutomatizadaRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Pageable;
import tools.jackson.databind.ObjectMapper;

import java.time.Duration;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * Las ramas de {@link AlmacenDeTareas} que una base de verdad no produce a
 * voluntad: la carrera entre dos hilos que encolan la misma clave, la reserva
 * que otro trabajador ganó, y un fallo que llega sin mensaje.
 *
 * <p>{@code AlmacenDeTareasTest} cubre el mantenimiento de la cola contra H2;
 * estas tres ramas no se pueden forzar ahí sin hilos y temporizadores, que es
 * como se escriben las pruebas que fallan en la máquina lenta de otra persona.
 * Con el repositorio como doble, cada carrera se reproduce de forma exacta.
 */
class AlmacenDeTareasSinBaseTest {

    private static final AutomatizacionProperties PROPIEDADES = new AutomatizacionProperties(
            false, Duration.ofSeconds(30), 10, 2, 5,
            Duration.ofSeconds(30), Duration.ofMinutes(15), Duration.ofDays(30),
            List.of(30, 15, 7), new AutomatizacionProperties.Resumen(7));

    private final TareaAutomatizadaRepository repositorio = mock(TareaAutomatizadaRepository.class);
    private final ContratoRepository contratos = mock(ContratoRepository.class);
    private final AlmacenDeTareas almacen = new AlmacenDeTareas(
            repositorio, contratos, new PayloadJson(new ObjectMapper()), PROPIEDADES);

    private static TareaSolicitada solicitud(Long contratoId) {
        return TareaSolicitada.ahora("vencimiento", "vencimiento:1:30", contratoId,
                new PayloadDeTarea.RedactarResumen(7));
    }

    @Test
    @DisplayName("si otro hilo inserta la misma clave entre la consulta y el INSERT, no es un error: ya está encolada")
    void laCarreraDeLaClaveLaGanaLaBase() {
        when(repositorio.existsByClaveIdempotencia(anyString())).thenReturn(false);
        when(repositorio.saveAndFlush(any())).thenThrow(new DataIntegrityViolationException("uk_clave"));

        Optional<TareaAutomatizada> resultado = almacen.encolar(solicitud(null));

        assertThat(resultado)
                .as("la segunda inserción la rechaza la base; para quien encola es un duplicado más")
                .isEmpty();
    }

    @Test
    @DisplayName("una tarea con contrato se enlaza por referencia, sin cargar el contrato entero")
    void unaTareaConContratoSeEnlazaPorReferencia() {
        Contrato referencia = new Contrato();
        when(repositorio.existsByClaveIdempotencia(anyString())).thenReturn(false);
        when(contratos.getReferenceById(42L)).thenReturn(referencia);
        when(repositorio.saveAndFlush(any())).thenAnswer(i -> i.getArgument(0));

        TareaAutomatizada tarea = almacen.encolar(solicitud(42L)).orElseThrow();

        assertThat(tarea.getContrato()).isSameAs(referencia);
        assertThat(tarea.getTipo()).isEqualTo(TipoTareaAutomatizada.REDACTAR_RESUMEN);
        verify(contratos, never()).findById(anyLong());
    }

    @Test
    @DisplayName("una clave ya encolada no llega a intentar el INSERT")
    void unaClaveYaEncoladaNoSeInserta() {
        when(repositorio.existsByClaveIdempotencia("vencimiento:1:30")).thenReturn(true);

        assertThat(almacen.encolar(solicitud(null))).isEmpty();
        verify(repositorio, never()).saveAndFlush(any());
    }

    @Test
    @DisplayName("si otro trabajador reservó la tarea primero, no se lee ni se devuelve")
    void laReservaQueOtroGanoNoSeLee() {
        when(repositorio.reclamar(9L)).thenReturn(0);

        assertThat(almacen.reclamar(9L)).isEmpty();
        verify(repositorio, never()).findById(anyLong());
    }

    @Test
    @DisplayName("un fallo sin mensaje se guarda sin mensaje, no como el texto «null»")
    void unFalloSinMensajeNoInventaTexto() {
        TareaAutomatizada tarea = new TareaAutomatizada();
        tarea.setEstado(EstadoTareaAutomatizada.EN_PROCESO);
        when(repositorio.findById(3L)).thenReturn(Optional.of(tarea));

        assertThat(almacen.registrarFallo(3L, null)).isTrue();
        assertThat(tarea.getUltimoError()).isNull();
        assertThat(tarea.getEstado()).isEqualTo(EstadoTareaAutomatizada.PENDIENTE);
    }

    @Test
    @DisplayName("el listado de operación lleva el id del contrato de cada tarea, o ninguno si no tiene")
    void elListadoLlevaElContrato() {
        Contrato contrato = new Contrato();
        contrato.setId(42L);
        TareaAutomatizada conContrato = new TareaAutomatizada();
        conContrato.setContrato(contrato);
        TareaAutomatizada sinContrato = new TareaAutomatizada();
        when(repositorio.findByEstadoOrderByFechaCreacionDesc(any(), any(Pageable.class)))
                .thenReturn(List.of(conContrato, sinContrato));

        List<TareaAutomatizadaResponse> listado = almacen.listar(EstadoTareaAutomatizada.PENDIENTE);

        assertThat(listado).extracting(TareaAutomatizadaResponse::contratoId).containsExactly(42L, null);
    }

    @Test
    @DisplayName("purgar y liberar sin nada que hacer devuelven cero y no tocan nada más")
    void sinNadaQueHacerDevuelveCero() {
        when(repositorio.purgarResueltasAnterioresA(any())).thenReturn(0);
        when(repositorio.liberarTareasAbandonadas(any())).thenReturn(0);

        assertThat(almacen.purgarResueltas()).isZero();
        assertThat(almacen.liberarAbandonadas()).isZero();
    }
}
