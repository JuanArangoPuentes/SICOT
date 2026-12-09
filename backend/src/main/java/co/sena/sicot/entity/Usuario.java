package co.sena.sicot.entity;

import co.sena.sicot.entity.enums.Rol;
import jakarta.persistence.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.Instant;

@Entity
@Table(name = "usuarios")
public class Usuario {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** Bloqueo optimista gestionado por Hibernate — ver {@code V12__bloqueo_optimista.sql}. */
    @Version
    @Column(name = "lock_version", nullable = false)
    private Long lockVersion;

    @Column(nullable = false, length = 150)
    private String nombre;

    @Column(nullable = false, unique = true, length = 150)
    private String email;

    @Column(nullable = false, length = 100)
    private String password;

    @Column(length = 20)
    private String telefono;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private Rol rol;

    @Column(nullable = false)
    private boolean activo = true;

    /**
     * Viaja en cada JWT; un token con otra versión ya no autentica. Ver
     * {@code V19__version_de_credenciales.sql} y {@link #revocarSesiones()}.
     */
    @Column(name = "version_credenciales", nullable = false)
    private long versionCredenciales;

    /**
     * La contraseña la puso otra persona (el Administrador, o la invitación de
     * Gestión) y todavía no se ha cambiado. Mientras sea verdadero, la sesión
     * solo sirve para cambiarla: ver {@code ContrasenaTemporalFilter} y
     * {@code V28__contrasena_temporal.sql}.
     */
    @Column(name = "contrasena_temporal", nullable = false)
    private boolean contrasenaTemporal;

    @CreationTimestamp
    @Column(name = "fecha_creacion", nullable = false, updatable = false)
    private Instant fechaCreacion;

    @UpdateTimestamp
    @Column(name = "fecha_actualizacion", nullable = false)
    private Instant fechaActualizacion;

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public String getNombre() { return nombre; }
    public void setNombre(String nombre) { this.nombre = nombre; }

    public String getEmail() { return email; }
    public void setEmail(String email) { this.email = email; }

    public String getPassword() { return password; }
    public void setPassword(String password) { this.password = password; }

    public String getTelefono() { return telefono; }
    public void setTelefono(String telefono) { this.telefono = telefono; }

    public Rol getRol() { return rol; }
    public void setRol(Rol rol) { this.rol = rol; }

    public boolean isActivo() { return activo; }
    public void setActivo(boolean activo) { this.activo = activo; }

    public long getVersionCredenciales() { return versionCredenciales; }

    /**
     * Invalida todos los tokens emitidos hasta ahora para esta cuenta: el
     * filtro JWT los rechaza en la siguiente petición. Se llama al cambiar la
     * contraseña y al desactivar la cuenta.
     */
    public void revocarSesiones() { this.versionCredenciales++; }

    public boolean isContrasenaTemporal() { return contrasenaTemporal; }
    public void setContrasenaTemporal(boolean contrasenaTemporal) { this.contrasenaTemporal = contrasenaTemporal; }

    public Instant getFechaCreacion() { return fechaCreacion; }
    public Instant getFechaActualizacion() { return fechaActualizacion; }
}
