package co.sena.sicot.repository;

import co.sena.sicot.entity.MuestraDeRendimiento;
import org.springframework.data.domain.Limit;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;

public interface MuestraDeRendimientoRepository extends JpaRepository<MuestraDeRendimiento, Long> {

    /**
     * Las muestras de la ventana, solo las comparables: una no comparable tiene
     * los contadores en nulo a propósito (primera muestra, o primera tras un
     * reinicio) y promediarla con las demás sería contar un cero que no ocurrió.
     *
     * <p>Una semana a cinco minutos son unas 2 000 filas, así que caben; el tope
     * está para que un intervalo mal configurado no las convierta en 200 000.
     */
    @Query("""
           SELECT m FROM MuestraDeRendimiento m
           WHERE m.momento >= :desde AND m.momento < :hasta AND m.comparable = TRUE
           ORDER BY m.momento, m.id
           """)
    List<MuestraDeRendimiento> comparablesEntre(@Param("desde") Instant desde,
                                                @Param("hasta") Instant hasta, Limit tope);

    /**
     * Cuántas NO son comparables en la ventana. El informe lo dice, porque cada
     * una marca un arranque del backend: si hay cinco en una semana, el dato
     * interesante no es el rendimiento, es que el servidor se reinició cinco
     * veces.
     */
    @Query("""
           SELECT COUNT(m) FROM MuestraDeRendimiento m
           WHERE m.momento >= :desde AND m.momento < :hasta AND m.comparable = FALSE
           """)
    long reiniciosEntre(@Param("desde") Instant desde, @Param("hasta") Instant hasta);

    @Modifying
    @Query("DELETE FROM MuestraDeRendimiento m WHERE m.momento < :limite")
    int borrarAnterioresA(@Param("limite") Instant limite);
}
