package co.sena.sicot.security;

import co.sena.sicot.entity.Usuario;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;

/**
 * Con una contraseña temporal, la sesión solo sirve para cambiarla.
 *
 * <p>La contraseña que asigna el Administrador (o la invitación de Gestión)
 * viaja por correo y la conoce otra persona. Pedir el cambio solo en la
 * pantalla no bastaría: quien llame a la API con esa contraseña entraría igual.
 *
 * <p>Queda abierto {@code /api/cuenta/**} —cambiar la contraseña y cerrar la
 * sesión— y todo lo que no exige sesión. Responde 403 y no 401: un 401 haría
 * que la aplicación cerrara la sesión antes de poder cambiarla.
 *
 * <p>No es un {@code @Component} a propósito: Spring Boot lo registraría además
 * fuera de la cadena de seguridad, donde todavía no se sabe quién llama.
 */
class ContrasenaTemporalFilter extends OncePerRequestFilter {

    /** Para que el cliente distinga este 403 de una falta de permiso. */
    static final String CODIGO = "CONTRASENA_TEMPORAL";

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain filterChain) throws ServletException, IOException {
        Usuario actual = SecurityUtils.currentUsuario();
        if (actual == null || !actual.isContrasenaTemporal() || estaPermitida(request)) {
            filterChain.doFilter(request, response);
            return;
        }
        response.setStatus(HttpStatus.FORBIDDEN.value());
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        response.getWriter().write("""
                {"status":403,"error":"Forbidden","codigo":"%s","message":"Su contraseña es temporal. \
                Cámbiela desde el menú de su usuario para seguir."}
                """.formatted(CODIGO));
    }

    private static boolean estaPermitida(HttpServletRequest request) {
        String ruta = request.getRequestURI().substring(request.getContextPath().length());
        return ruta.startsWith("/api/cuenta/") || ruta.startsWith("/api/auth/");
    }
}
