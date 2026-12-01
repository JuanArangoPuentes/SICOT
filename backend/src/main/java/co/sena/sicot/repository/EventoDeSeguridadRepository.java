package co.sena.sicot.repository;

import co.sena.sicot.entity.EventoDeSeguridad;
import co.sena.sicot.entity.enums.GravedadDeEvento;
import org.springframework.data.domain.Limit;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;

public interface EventoDeSeguridadRepository extends JpaRepository<EventoDeSeguridad, Long> {

    /**
     * Cuántos de cada tipo en la ventana. Agrupado en la base y no en Java
     * porque es la única consulta del informe que puede tocar muchas filas: el
     * sondeo automático de internet produce peticiones mal formadas a un ritmo
     * que no depende de cuánta gente use SICOT.
     *
     * <p>Suma {@code veces} y NO cuenta filas: una fila informativa representa
     * muchas ocurrencias agrupadas (ver V27). Contar filas daría «3 peticiones
     * mal formadas» donde hubo tres mil, que es exactamente el tipo de número
     * tranquilizador y falso que este informe no debe producir.
     *
     * <p>Devuelve {@code [tipo, cuantos]} en lugar de una proyección con nombre
     * porque son dos columnas y la consumen tres líneas de código.
     */
    @Query("""
           SELECT e.tipo, SUM(e.veces) FROM EventoDeSeguridad e
           WHERE e.fecha >= :desde AND e.fecha < :hasta
           GROUP BY e.tipo
           ORDER BY SUM(e.veces) DESC
           """)
    List<Object[]> conteoPorTipo(@Param("desde") Instant desde, @Param("hasta") Instant hasta);

    /**
     * Las direcciones que más veces aparecen. Es la pregunta que de verdad
     * distingue un error de tecleo de un ataque: cinco intentos fallidos
     * repartidos entre cinco personas no son lo mismo que cuarenta desde una
     * sola dirección.
     */
    @Query("""
           SELECT e.origen, SUM(e.veces) FROM EventoDeSeguridad e
           WHERE e.fecha >= :desde AND e.fecha < :hasta AND e.origen IS NOT NULL
             AND e.gravedad <> co.sena.sicot.entity.enums.GravedadDeEvento.INFORMATIVA
           GROUP BY e.origen
           ORDER BY SUM(e.veces) DESC
           """)
    List<Object[]> origenesMasInsistentes(@Param("desde") Instant desde, @Param("hasta") Instant hasta,
                                          Limit tope);

    /** Los graves, uno por uno: son pocos y el informe los nombra. */
    @Query("""
           SELECT e FROM EventoDeSeguridad e
           WHERE e.fecha >= :desde AND e.fecha < :hasta AND e.gravedad = :gravedad
           ORDER BY e.fecha DESC
           """)
    List<EventoDeSeguridad> porGravedad(@Param("desde") Instant desde, @Param("hasta") Instant hasta,
                                        @Param("gravedad") GravedadDeEvento gravedad, Limit tope);

    @Modifying
    @Query("DELETE FROM EventoDeSeguridad e WHERE e.fecha < :limite")
    int borrarAnterioresA(@Param("limite") Instant limite);
}
