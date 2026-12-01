package co.sena.sicot.vigilancia;

import co.sena.sicot.repository.MuestraDeRendimientoRepository;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.SimpleTransactionStatus;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * Que el interruptor de las tareas de fondo esté donde tiene que estar: en el
 * DISPARO programado, no dentro del trabajo.
 *
 * <h2>Por qué existe esta prueba</h2>
 * Por un fallo real. Estas tareas escriben en la base cada pocos minutos, y la
 * clase base de las pruebas de integración vacía TODAS las tablas antes de cada
 * prueba. Un proceso de fondo insertando filas mientras el arnés trunca tablas
 * produce fallos intermitentes que no se parecen a su causa: el síntoma fue una
 * prueba de red del Copiloto cayéndose en el CI una de cada dos veces, a
 * doscientos archivos de distancia del culpable.
 *
 * <p>Y el interruptor tiene que estar en el disparo. Si estuviera dentro de
 * {@code muestrear()}, las pruebas que llaman a ese método a mano se volverían
 * no-ops que pasan sin comprobar nada — que es peor que el fallo original,
 * porque no se nota.
 */
class TareasDeFondoApagadasTest {

    @Test
    @DisplayName("apagado, el horario no escribe nada; el método a mano sigue funcionando")
    void elInterruptorEstaEnElDisparoYNoEnElTrabajo() {
        MuestraDeRendimientoRepository repositorio = mock(MuestraDeRendimientoRepository.class);
        PlatformTransactionManager transacciones = mock(PlatformTransactionManager.class);
        when(transacciones.getTransaction(any())).thenReturn(new SimpleTransactionStatus());

        MuestreadorDeRendimiento apagado = new MuestreadorDeRendimiento(
                repositorio, new SimpleMeterRegistry(), transacciones, 90, false);

        apagado.muestrearPorHorario();
        verify(repositorio, never()).save(any());

        // Y lo que las pruebas llaman a mano sigue haciendo su trabajo: si el
        // interruptor estuviera dentro del método, esto no guardaría nada y
        // media docena de pruebas pasarían sin comprobar nada.
        apagado.muestrear();
        verify(repositorio).save(any());
    }

    @Test
    @DisplayName("encendido, el horario sí hace el trabajo")
    void encendidoElHorarioTrabaja() {
        MuestraDeRendimientoRepository repositorio = mock(MuestraDeRendimientoRepository.class);
        PlatformTransactionManager transacciones = mock(PlatformTransactionManager.class);
        when(transacciones.getTransaction(any())).thenReturn(new SimpleTransactionStatus());

        new MuestreadorDeRendimiento(repositorio, new SimpleMeterRegistry(), transacciones, 90, true)
                .muestrearPorHorario();

        verify(repositorio).save(any());
    }
}
