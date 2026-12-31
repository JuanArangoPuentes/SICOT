package co.sena.sicot.ia;

import co.sena.sicot.ia.ReconocedorDeDocumento.Reconocido;
import co.sena.sicot.ia.ReconocedorDeDocumento.Tipo;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Los encabezados son los de los documentos reales, tal como los devuelve
 * PDFBox, sin nombres ni identificaciones.
 */
class ReconocedorDeDocumentoTest {

    private final ReconocedorDeDocumento reconocedor = new ReconocedorDeDocumento();

    private Tipo tipo(String texto) {
        return reconocedor.reconocer(texto).tipo();
    }

    @Test
    @DisplayName("el código impreso dice qué documento es y en qué versión")
    void porCodigoImpreso() {
        assertThat(reconocedor.reconocer(" \nGCCON-F-018 V.06\nACTA DE INICIO\n"))
                .isEqualTo(new Reconocido(Tipo.ACTA_INICIO, "GCCON-F-018", "06"));
        assertThat(reconocedor.reconocer("Pública\n1 GCCON-F-032 V.03\nFORMATO DE DESIGNACIÓN DE SUPERVISOR\n"))
                .isEqualTo(new Reconocido(Tipo.DESIGNACION, "GCCON-F-032", "03"));
        assertThat(reconocedor.reconocer("NOMBRE DEL FORMATO\nINFORME DE SUPERVISIÓN\nGCCON-F-031 V04\n"))
                .isEqualTo(new Reconocido(Tipo.INFORME_SUPERVISION, "GCCON-F-031", "04"));
        assertThat(reconocedor.reconocer("GCCON-F-030 V05\nINFORME FINAL DE SUPERVISIÓN\n"))
                .isEqualTo(new Reconocido(Tipo.INFORME_FINAL, "GCCON-F-030", "05"));
        assertThat(reconocedor.reconocer("Versión: 08\nCódigo: GIL-F-010\nFORMATO ACTA DE RECIBO A SATISFACCIÓN\n"))
                .isEqualTo(new Reconocido(Tipo.ACTA_RECIBO, "GIL-F-010", "08"));
    }

    @Test
    @DisplayName("un documento que nombra a otro no se confunde con él")
    void unaMencionNoCuenta() {
        assertThat(tipo("""
                INFORME DE SUPERVISIÓN – CONTRATOS DE BIENES Y SERVICIOS
                Acta de inicio: 14 de octubre de 2026
                Se suscribió el formato GCCON-F-018 V.06 con el contratista.
                """)).isEqualTo(Tipo.INFORME_SUPERVISION);
        assertThat(tipo("Se anexan las actas de iniciación y el informe final de supervisión.\n"))
                .isEqualTo(Tipo.NO_RECONOCIDO);
    }

    @Test
    @DisplayName("un manual se queda sin reconocer aunque su índice nombre el acta de inicio")
    void unManualNoEsUnActa() {
        assertThat(reconocedor.reconocer("GCCON-M-002 V07\nMANUAL DE SUPERVISIÓN\nActa de inicio\n"))
                .isEqualTo(new Reconocido(Tipo.NO_RECONOCIDO, "GCCON-M-002", "07"));
    }

    @Test
    @DisplayName("sin código, por su título")
    void porTitulo() {
        assertThat(tipo("SERVICIO NACIONAL DE APRENDIZAJE\nFORMATO ACTA DE INICIO\n")).isEqualTo(Tipo.ACTA_INICIO);
        assertThat(tipo("Señor\nSupervisor\nASUNTO:  Recordatorio de obligaciones como supervisor(a) contractual\n"))
                .isEqualTo(Tipo.NOTIFICACION);
        assertThat(tipo("FACTURA ELECTRONICA \nDE VENTA\nCUFE: 0a1b\n")).isEqualTo(Tipo.FACTURA);
        assertThat(tipo("NOTA DE ENTRADA CONSUMO102Movimiento\n")).isEqualTo(Tipo.NOTA_ENTRADA);
        assertThat(tipo("Asunto: Solicitud de autorización de inicio de trámite de proceso contractual\n"))
                .isEqualTo(Tipo.ESTUDIO_PREVIO);
        assertThat(tipo("PLANILLA INTEGRADA DE AUTOLIQUIDACIÓN DE APORTES\n"))
                .isEqualTo(Tipo.PLANILLA_SEGURIDAD_SOCIAL);
        assertThat(tipo("SEGURO DE CUMPLIMIENTO EN FAVOR DE ENTIDADES ESTATALES\n")).isEqualTo(Tipo.POLIZA);
        assertThat(tipo("CONTRATO DE SUMINISTRO No. CO1.PCCNTR.7788991\n")).isEqualTo(Tipo.CONTRATO);
    }

    @Test
    @DisplayName("un contrato sin título se reconoce por sus cláusulas; la ficha de otro documento no")
    void elContratoPorSusClausulas() {
        assertThat(tipo("Entre los suscritos\nPRIMERA. OBJETO: x\nSEGUNDA. VALOR: y\nTERCERA. PLAZO: z\n"))
                .isEqualTo(Tipo.CONTRATO);
        // «CONTRATO NRO.» encabeza la tabla de casi todos los formatos.
        assertThat(tipo("CONTRATO NRO. CO1.PCCNTR.10057820 de 2026\nOBJETO x\n")).isEqualTo(Tipo.NO_RECONOCIDO);
    }

    @Test
    void sinTextoNoSeReconoceNada() {
        assertThat(reconocedor.reconocer(null)).isEqualTo(new Reconocido(Tipo.NO_RECONOCIDO, null, null));
        assertThat(tipo("  \n ")).isEqualTo(Tipo.NO_RECONOCIDO);
    }
}
