package co.sena.sicot.vigilancia;

import co.sena.sicot.entity.Ingreso;
import co.sena.sicot.entity.Usuario;
import co.sena.sicot.entity.enums.ClienteDeAcceso;
import co.sena.sicot.entity.enums.MotivoDeCierreDeIngreso;
import co.sena.sicot.repository.IngresoRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.SimpleTransactionStatus;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/**
 * El rastro de ingresos sin base de datos: qué escribe, cuándo se ahorra la
 * escritura y que ningún fallo al anotar tumbe la petición que lo provocó.
 * Lo que pasa con una base de verdad está en
 * {@code RastroDeIngresosIntegrationTest}.
 */
class RastroDeIngresosTest {

    private static final long VIDA_DEL_TOKEN_MS = Duration.ofHours(8).toMillis();

    private IngresoRepository repositorio;
    private PlatformTransactionManager transacciones;
    private RastroDeIngresos rastro;

    @BeforeEach
    void preparar() {
        repositorio = mock(IngresoRepository.class);
        transacciones = mock(PlatformTransactionManager.class);
        when(transacciones.getTransaction(any())).thenReturn(new SimpleTransactionStatus());
        rastro = new RastroDeIngresos(repositorio, transacciones, VIDA_DEL_TOKEN_MS, 0, false);
    }

    @Test
    @DisplayName("un ingreso guarda quién, desde dónde y con qué dispositivo; sin usuario no guarda nada")
    void abrirGuardaElIngreso() {
        Usuario usuario = mock(Usuario.class);

        rastro.abrir(null, "jti-0", "10.0.0.1", null);
        verifyNoInteractions(repositorio);

        rastro.abrir(usuario, "jti-1", "10.0.0.1", new Dispositivo(ClienteDeAcceso.NAVEGADOR, "Firefox en Windows"));
        rastro.abrir(usuario, null, "10.0.0.2", null);

        ArgumentCaptor<Ingreso> captor = ArgumentCaptor.forClass(Ingreso.class);
        verify(repositorio, times(2)).save(captor.capture());
        Ingreso conDispositivo = captor.getAllValues().get(0);
        assertThat(conDispositivo.getJti()).isEqualTo("jti-1");
        assertThat(conDispositivo.getOrigen()).isEqualTo("10.0.0.1");
        assertThat(conDispositivo.getCliente()).isEqualTo(ClienteDeAcceso.NAVEGADOR);
        assertThat(captor.getAllValues().get(1).getCliente()).isEqualTo(ClienteDeAcceso.DESCONOCIDO);
    }

    @Test
    @DisplayName("si guardar el ingreso falla, el inicio de sesión no se entera")
    void unFalloAlAbrirNoSePropaga() {
        when(repositorio.save(any())).thenThrow(new IllegalStateException("base caída"));

        assertThatCode(() -> rastro.abrir(mock(Usuario.class), "jti-1", "10.0.0.1", null))
                .doesNotThrowAnyException();
    }

    @Test
    @DisplayName("la actividad se anota una vez por ventana: la segunda petición seguida no toca la base")
    void laActividadSeAnotaUnaVezPorVentana() {
        rastro.huboActividad(null);
        rastro.huboActividad("  ");
        verifyNoInteractions(repositorio);

        rastro.huboActividad("jti-1");
        rastro.huboActividad("jti-1");
        rastro.huboActividad("jti-2");

        verify(repositorio, times(1)).anotarActividad(eq("jti-1"), any());
        verify(repositorio, times(1)).anotarActividad(eq("jti-2"), any());
    }

    @Test
    @DisplayName("un ingreso recién abierto ya cuenta como actividad reciente")
    void abrirYaCuentaComoActividad() {
        rastro.abrir(mock(Usuario.class), "jti-1", "10.0.0.1", null);

        rastro.huboActividad("jti-1");

        verify(repositorio, never()).anotarActividad(anyString(), any());
    }

    @Test
    @DisplayName("si anotar la actividad falla, no se reintenta en cada petición siguiente")
    void unFalloAlAnotarNoSeReintentaEnSeguida() {
        when(repositorio.anotarActividad(anyString(), any())).thenThrow(new IllegalStateException("base caída"));

        assertThatCode(() -> rastro.huboActividad("jti-1")).doesNotThrowAnyException();
        rastro.huboActividad("jti-1");

        verify(repositorio, times(1)).anotarActividad(eq("jti-1"), any());
    }

    @Test
    @DisplayName("cerrar sesión cierra su ingreso con el motivo y olvida su marca de actividad")
    void cerrarCierraYOlvida() {
        Ingreso ingreso = mock(Ingreso.class);
        when(repositorio.findByJti("jti-1")).thenReturn(Optional.of(ingreso));
        rastro.huboActividad("jti-1");

        rastro.cerrar(null, MotivoDeCierreDeIngreso.CIERRE);
        rastro.cerrar(" ", MotivoDeCierreDeIngreso.CIERRE);
        rastro.cerrar("jti-1", MotivoDeCierreDeIngreso.CIERRE);

        verify(ingreso).cerrar(any(), eq(MotivoDeCierreDeIngreso.CIERRE));
        verify(repositorio, times(1)).findByJti(anyString());
        // Olvidada la marca, la siguiente actividad vuelve a escribir.
        rastro.huboActividad("jti-1");
        verify(repositorio, times(2)).anotarActividad(eq("jti-1"), any());
    }

    @Test
    @DisplayName("si cerrar falla, el cierre de sesión no se entera")
    void unFalloAlCerrarNoSePropaga() {
        when(repositorio.findByJti(anyString())).thenThrow(new IllegalStateException("base caída"));

        assertThatCode(() -> rastro.cerrar("jti-1", MotivoDeCierreDeIngreso.CIERRE)).doesNotThrowAnyException();
    }

    @Test
    @DisplayName("revocar la cuenta cierra todas sus sesiones abiertas y olvida sus marcas")
    void cerrarTodasDeUnaCuenta() {
        Ingreso a = mock(Ingreso.class);
        Ingreso b = mock(Ingreso.class);
        when(a.getJti()).thenReturn("jti-a");
        when(b.getJti()).thenReturn(null);
        when(repositorio.abiertasDe(7L)).thenReturn(List.of(a, b));
        rastro.huboActividad("jti-a");

        rastro.cerrarTodasDe(null, MotivoDeCierreDeIngreso.CIERRE);
        rastro.cerrarTodasDe(7L, MotivoDeCierreDeIngreso.CIERRE);

        verify(a).cerrar(any(), eq(MotivoDeCierreDeIngreso.CIERRE));
        verify(b).cerrar(any(), eq(MotivoDeCierreDeIngreso.CIERRE));
        verify(repositorio, times(1)).abiertasDe(any());
        rastro.huboActividad("jti-a");
        verify(repositorio, times(2)).anotarActividad(eq("jti-a"), any());
    }

    @Test
    @DisplayName("si revocar la cuenta falla al cerrar el rastro, no se lanza nada")
    void unFalloAlCerrarTodasNoSePropaga() {
        when(repositorio.abiertasDe(any())).thenThrow(new IllegalStateException("base caída"));

        assertThatCode(() -> rastro.cerrarTodasDe(7L, MotivoDeCierreDeIngreso.CIERRE)).doesNotThrowAnyException();
    }

    @Test
    @DisplayName("las abandonadas se cierran por caducidad en su última actividad, no en el momento de la pasada")
    void lasAbandonadasSeCierranEnSuUltimaActividad() {
        Ingreso abandonada = mock(Ingreso.class);
        Instant ultima = Instant.parse("2026-12-20T15:00:00Z");
        when(abandonada.getUltimaActividad()).thenReturn(ultima);
        when(repositorio.abiertasSinActividadDesde(any(), any())).thenReturn(List.of(abandonada));
        Instant antes = Instant.now();

        rastro.cerrarAbandonadas();

        verify(abandonada).cerrar(ultima, MotivoDeCierreDeIngreso.CADUCIDAD);
        ArgumentCaptor<Instant> limite = ArgumentCaptor.forClass(Instant.class);
        verify(repositorio).abiertasSinActividadDesde(limite.capture(), any());
        assertThat(limite.getValue()).isBetween(
                antes.minusMillis(VIDA_DEL_TOKEN_MS), Instant.now().minusMillis(VIDA_DEL_TOKEN_MS));
    }

    @Test
    @DisplayName("si cerrar las abandonadas falla, no se lanza nada; apagado, el horario no hace nada")
    void cerrarAbandonadasSinRuido() {
        when(repositorio.abiertasSinActividadDesde(any(), any())).thenThrow(new IllegalStateException("base caída"));
        assertThatCode(rastro::cerrarAbandonadas).doesNotThrowAnyException();

        rastro.cerrarAbandonadasPorHorario();
        verify(repositorio, times(1)).abiertasSinActividadDesde(any(), any());
    }

    @Test
    @DisplayName("la purga borra lo anterior a la retención, nunca menos de un día, y un fallo no se propaga")
    void laPurgaRespetaLaRetencion() {
        when(repositorio.borrarAnterioresA(any())).thenReturn(3);
        Instant antes = Instant.now();

        rastro.purgar();

        ArgumentCaptor<Instant> limite = ArgumentCaptor.forClass(Instant.class);
        verify(repositorio).borrarAnterioresA(limite.capture());
        assertThat(limite.getValue())
                .isBetween(antes.minus(Duration.ofDays(1)), Instant.now().minus(Duration.ofDays(1)));

        when(repositorio.borrarAnterioresA(any())).thenThrow(new IllegalStateException("base caída"));
        assertThatCode(rastro::purgar).doesNotThrowAnyException();
    }

    @Test
    @DisplayName("con la memoria de marcas llena, se vacía en vez de crecer sin tope")
    void laMemoriaDeMarcasTieneTope() {
        for (int i = 0; i < 10_000; i++) {
            rastro.huboActividad("jti-" + i);
        }
        // La primera marca sigue recordada: no vuelve a escribir.
        rastro.huboActividad("jti-0");
        verify(repositorio, times(1)).anotarActividad(eq("jti-0"), any());

        // La que desborda el tope vacía la memoria (ninguna marca está caducada),
        // así que jti-0 vuelve a escribir.
        rastro.huboActividad("jti-nueva");
        rastro.huboActividad("jti-0");
        verify(repositorio, times(2)).anotarActividad(eq("jti-0"), any());
    }
}
