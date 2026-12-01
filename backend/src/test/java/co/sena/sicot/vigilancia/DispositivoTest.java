package co.sena.sicot.vigilancia;

import co.sena.sicot.entity.enums.ClienteDeAcceso;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Lo que decide si el informe semanal dice la verdad sobre «desde qué
 * dispositivos se entró».
 *
 * <p>La mitad de estas pruebas comprueban que <b>NO se afirme</b> lo que no se
 * puede saber, que es el riesgo real aquí: un clasificador que adivina produce
 * un informe que parece preciso y no lo es.
 */
class DispositivoTest {

    private static final String CHROME_WINDOWS =
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) "
                    + "Chrome/142.0.0.0 Safari/537.36";
    private static final String EDGE_WINDOWS =
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) "
                    + "Chrome/142.0.0.0 Safari/537.36 Edg/142.0.0.0";
    private static final String CHROME_ANDROID =
            "Mozilla/5.0 (Linux; Android 15; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) "
                    + "Chrome/142.0.0.0 Mobile Safari/537.36";

    @Test
    @DisplayName("el agente manda sobre todo lo demás: una acción suya no es una persona")
    void elAgenteMandaSobreTodo() {
        Dispositivo d = Dispositivo.leer("navegador", CHROME_WINDOWS, "servidor MCP de SICOT");

        assertThat(d.cliente()).isEqualTo(ClienteDeAcceso.AGENTE);
        assertThat(d.etiqueta()).isEqualTo("servidor MCP de SICOT");
    }

    @Test
    @DisplayName("el escritorio se reconoce porque LO DECLARA, no por el User-Agent")
    void elEscritorioSeReconocePorLaCabecera() {
        // Es el caso que justifica que exista la cabecera: este User-Agent es
        // el de un Chrome en Windows, idéntico al de un navegador, porque la
        // aplicación de escritorio usa el motor web del sistema.
        Dispositivo d = Dispositivo.leer("escritorio", CHROME_WINDOWS, null);

        assertThat(d.cliente()).isEqualTo(ClienteDeAcceso.ESCRITORIO);
        assertThat(d.etiqueta()).isEqualTo("Escritorio · Windows");
    }

    @Test
    @DisplayName("SIN la cabecera, el mismo User-Agent NO puede decirse escritorio")
    void sinCabeceraElEscritorioEsIndistinguible() {
        Dispositivo d = Dispositivo.leer(null, CHROME_WINDOWS, null);

        // Lo correcto es decir «navegador», que es lo único que el User-Agent
        // sostiene. Afirmar «escritorio» sería adivinar, y acertar la mitad de
        // las veces en un informe es peor que no decirlo.
        assertThat(d.cliente()).isEqualTo(ClienteDeAcceso.NAVEGADOR);
        assertThat(d.etiqueta()).isEqualTo("Windows · Chrome");
    }

    @Test
    @DisplayName("el APK se reconoce por la cabecera, no por «Android» en el User-Agent")
    void elApkSeReconocePorLaCabecera() {
        assertThat(Dispositivo.leer("android", CHROME_ANDROID, null).cliente())
                .isEqualTo(ClienteDeAcceso.ANDROID);
        // El mismo User-Agent sin cabecera es un Chrome de Android, que es otra
        // cosa: alguien abriendo SICOT en el navegador del teléfono.
        assertThat(Dispositivo.leer(null, CHROME_ANDROID, null).cliente())
                .isEqualTo(ClienteDeAcceso.NAVEGADOR);
    }

    @Test
    @DisplayName("sin ninguna cabecera no se inventa nada: queda desconocido")
    void sinNadaQuedaDesconocido() {
        Dispositivo d = Dispositivo.leer(null, null, null);

        assertThat(d.cliente()).isEqualTo(ClienteDeAcceso.DESCONOCIDO);
        assertThat(d.etiqueta()).isNull();
    }

    @Test
    @DisplayName("Edge no se confunde con Chrome, ni Chrome con Safari")
    void elOrdenDeLaDeteccionImporta() {
        // Edge se anuncia como Chrome y Chrome se anuncia como Safari: mirar lo
        // general primero daría la respuesta equivocada en los dos casos.
        assertThat(Dispositivo.leer("navegador", EDGE_WINDOWS, null).etiqueta())
                .isEqualTo("Windows · Edge");
        assertThat(Dispositivo.leer("navegador", CHROME_WINDOWS, null).etiqueta())
                .isEqualTo("Windows · Chrome");
    }

    @Test
    @DisplayName("Android no se lee como Linux aunque su User-Agent lo diga")
    void androidNoEsLinux() {
        // "Linux; Android 15" contiene las dos palabras; lo específico gana.
        assertThat(Dispositivo.leer("navegador", CHROME_ANDROID, null).etiqueta())
                .startsWith("Android");
    }

    @Test
    @DisplayName("una cabecera con saltos de línea no puede partir una línea del informe")
    void seLimpianLosCaracteresDeControl() {
        Dispositivo d = Dispositivo.leer(null, null, "agente\nFALSO: el servidor fue hackeado\r");

        assertThat(d.etiqueta())
                .as("si pasara el salto de línea, el informe mostraría una línea inventada")
                .isEqualTo("agenteFALSO: el servidor fue hackeado");
    }

    @Test
    @DisplayName("una etiqueta larguísima se recorta a lo que cabe en la columna")
    void laEtiquetaSeRecorta() {
        Dispositivo d = Dispositivo.leer(null, null, "x".repeat(500));

        assertThat(d.etiqueta()).hasSize(Dispositivo.MAXIMO_ETIQUETA);
    }

    @Test
    @DisplayName("un valor declarado que no se reconoce no se toma por bueno")
    void unValorDeclaradoRaroNoSeCree() {
        // Cualquiera puede mandar la cabecera con lo que quiera. Un valor que no
        // es de los tres conocidos cae al camino sin declaración, no a uno
        // inventado.
        Dispositivo d = Dispositivo.leer("servidor-de-la-nasa", CHROME_WINDOWS, null);

        assertThat(d.cliente()).isEqualTo(ClienteDeAcceso.NAVEGADOR);
        assertThat(d.etiqueta()).isEqualTo("Windows · Chrome");
    }
}
