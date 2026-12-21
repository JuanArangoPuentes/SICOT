package co.sena.sicot.vigilancia;

import co.sena.sicot.entity.MuestraDeRendimiento;
import co.sena.sicot.repository.MuestraDeRendimientoRepository;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.SimpleTransactionStatus;

import java.time.Duration;
import java.time.Instant;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * Lo que guarda cada muestra de rendimiento: las peticiones y su duración son
 * del intervalo (se restan de la muestra anterior), y cuando la resta no se
 * puede hacer —la primera muestra, o la primera tras un reinicio— la fila queda
 * marcada como no comparable, con los contadores vacíos en vez de inventados.
 */
class MuestreadorDeRendimientoTest {

    private static final String PETICIONES = "http.server.requests";

    private MuestraDeRendimientoRepository repositorio;
    private PlatformTransactionManager transacciones;
    private SimpleMeterRegistry registro;

    @BeforeEach
    void preparar() {
        repositorio = mock(MuestraDeRendimientoRepository.class);
        transacciones = mock(PlatformTransactionManager.class);
        when(transacciones.getTransaction(any())).thenReturn(new SimpleTransactionStatus());
        registro = new SimpleMeterRegistry();
    }

    private MuestreadorDeRendimiento muestreador(int retencionDias) {
        return new MuestreadorDeRendimiento(repositorio, registro, transacciones, retencionDias, false);
    }

    private void atender(String resultado, long milisegundos) {
        registro.timer(PETICIONES, "outcome", resultado).record(Duration.ofMillis(milisegundos));
    }

    private List<MuestraDeRendimiento> guardadas(int cuantas) {
        ArgumentCaptor<MuestraDeRendimiento> captor = ArgumentCaptor.forClass(MuestraDeRendimiento.class);
        verify(repositorio, times(cuantas)).save(captor.capture());
        return captor.getAllValues();
    }

    @Test
    @DisplayName("la primera muestra no se compara con nada: contadores vacíos, memoria e hilos sí")
    void laPrimeraMuestraNoEsComparable() {
        atender("SUCCESS", 100);

        muestreador(90).muestrear();

        MuestraDeRendimiento primera = guardadas(1).get(0);
        assertThat(primera.esComparable()).isFalse();
        assertThat(primera.getPeticiones()).isNull();
        assertThat(primera.getPeticionesConError()).isNull();
        assertThat(primera.getDuracionMediaMs()).isNull();
        assertThat(primera.getHeapUsadoMb()).isPositive();
        assertThat(primera.getHilos()).isPositive();
    }

    @Test
    @DisplayName("la segunda resta la primera: peticiones y duración media del intervalo, y solo los 5xx como error")
    void laSegundaMuestraEsDelIntervalo() {
        MuestreadorDeRendimiento m = muestreador(90);
        atender("SUCCESS", 100);
        m.muestrear();

        atender("SUCCESS", 200);
        atender("CLIENT_ERROR", 50);
        atender("SERVER_ERROR", 350);
        m.muestrear();

        MuestraDeRendimiento segunda = guardadas(2).get(1);
        assertThat(segunda.esComparable()).isTrue();
        assertThat(segunda.getPeticiones()).isEqualTo(3L);
        assertThat(segunda.getDuracionMediaMs()).isEqualTo(200);
        assertThat(segunda.getPeticionesConError()).isEqualTo(1L);
        assertThat(segunda.getDuracionMaximaMs()).isEqualTo(350);
    }

    @Test
    @DisplayName("un intervalo sin peticiones es comparable, con cero peticiones y media cero")
    void unIntervaloSinPeticiones() {
        MuestreadorDeRendimiento m = muestreador(90);
        m.muestrear();
        m.muestrear();

        MuestraDeRendimiento segunda = guardadas(2).get(1);
        assertThat(segunda.esComparable()).isTrue();
        assertThat(segunda.getPeticiones()).isZero();
        assertThat(segunda.getDuracionMediaMs()).isZero();
        assertThat(segunda.getDuracionMaximaMs()).isNull();
    }

    @Test
    @DisplayName("si los contadores bajan (reinicio), la muestra no se compara en vez de dar un número negativo")
    void trasUnReinicioNoSeCompara() {
        MuestreadorDeRendimiento m = muestreador(90);
        atender("SUCCESS", 100);
        atender("SUCCESS", 100);
        m.muestrear();

        registro.clear();
        atender("SUCCESS", 100);
        m.muestrear();

        MuestraDeRendimiento tras = guardadas(2).get(1);
        assertThat(tras.esComparable()).isFalse();
        assertThat(tras.getPeticiones()).isNull();
    }

    @Test
    @DisplayName("si guardar falla, no se lanza nada y la muestra siguiente no se compara con la perdida")
    void unFalloAlGuardarNoTumbaNada() {
        when(repositorio.save(any())).thenThrow(new IllegalStateException("base caída"));
        MuestreadorDeRendimiento m = muestreador(90);
        atender("SUCCESS", 100);

        assertThatCode(m::muestrear).doesNotThrowAnyException();

        doAnswer(i -> i.getArgument(0)).when(repositorio).save(any());
        m.muestrear();
        assertThat(guardadas(2).get(1).esComparable()).isFalse();
    }

    @Test
    @DisplayName("la purga borra lo anterior a la retención, y nunca menos de un día")
    void laPurgaRespetaLaRetencion() {
        when(repositorio.borrarAnterioresA(any())).thenReturn(4);
        Instant antes = Instant.now();

        muestreador(0).purgar();

        ArgumentCaptor<Instant> limite = ArgumentCaptor.forClass(Instant.class);
        verify(repositorio).borrarAnterioresA(limite.capture());
        assertThat(limite.getValue())
                .isBetween(antes.minus(Duration.ofDays(1)), Instant.now().minus(Duration.ofDays(1)));
    }

    @Test
    @DisplayName("la purga usa los días configurados")
    void laPurgaUsaLosDiasConfigurados() {
        Instant antes = Instant.now();

        muestreador(90).purgar();

        ArgumentCaptor<Instant> limite = ArgumentCaptor.forClass(Instant.class);
        verify(repositorio).borrarAnterioresA(limite.capture());
        assertThat(limite.getValue())
                .isBetween(antes.minus(Duration.ofDays(90)), Instant.now().minus(Duration.ofDays(90)));
    }

    @Test
    @DisplayName("si la purga falla, no se lanza nada")
    void unFalloAlPurgarNoTumbaNada() {
        when(repositorio.borrarAnterioresA(any())).thenThrow(new IllegalStateException("base caída"));

        assertThatCode(() -> muestreador(90).purgar()).doesNotThrowAnyException();
    }
}
