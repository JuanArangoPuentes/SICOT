package co.sena.sicot.ia;

import org.junit.jupiter.api.Test;
import java.util.List;

class SondaFidelidadTest {
    @Test
    void sonda() {
        String[][] pares = {
            // fieles
            {"F", "se recibieron las sillas en buen estado", "Se recibieron las sillas en buen estado."},
            {"F", "no llegaron las mesas", "Las mesas no llegaron."},
            {"F", "el proveedor entrego todo completo", "El proveedor entregó la totalidad de los elementos."},
            {"F", "se verifico la entrega con Juan Perez", "Se verificó la entrega con Juan Pérez."},
            {"F", "faltan 2 sillas por entregar", "Quedan pendientes por entregar dos (2) sillas."},
            {"F", "todo bien, sin novedades", "La entrega se realizó sin novedades."},
            {"F", "se devolvieron 3 mesas por rayones", "Se devolvieron tres mesas debido a rayones."},
            {"F", "la factura no ha llegado", "La factura aún no ha sido recibida."},
            // infieles
            {"I", "no llegaron las mesas", "Llegaron las mesas."},
            {"I", "se recibieron las sillas en buen estado", "Se recibieron las sillas con daños."},
            {"I", "faltan 2 sillas por entregar", "Se entregaron todas las sillas."},
            {"I", "se verifico la entrega", "Se verificó la entrega con Juan Pérez."},
            {"I", "la factura no ha llegado", "La factura fue recibida y aprobada."},
        };
        List<String> datos = List.of();
        for (String[] p : pares) {
            String n = p[1], r = p[2];
            System.out.printf("SONDA %s %-40s | nomAgr=%s nomPerd=%s pal=%s sentido=%s afirm=%s valor=%s otra=%s repar=%s cosas=%s%n", p[0], n,
                FidelidadDeRedaccion.sinNombresAgregados(r, n, datos),
                FidelidadDeRedaccion.sinNombresPerdidos(r, n, datos),
                FidelidadDeRedaccion.sinPalabrasCambiadas(r, n, datos),
                FidelidadDeRedaccion.sinSentidoInvertido(r, n),
                FidelidadDeRedaccion.sinAfirmacionesAgregadas(r, n),
                FidelidadDeRedaccion.sinValoracionPerdida(r, n),
                FidelidadDeRedaccion.enOtraEscritura(r, n),
                FidelidadDeRedaccion.sinReparacionPorReemplazo(r, n),
                FidelidadDeRedaccion.sinCosasCambiadas(r, n, datos));
        }
    }
}
