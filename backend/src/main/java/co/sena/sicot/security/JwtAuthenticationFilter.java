package co.sena.sicot.security;

import co.sena.sicot.entity.Usuario;
import co.sena.sicot.entity.enums.TipoEventoDeSeguridad;
import co.sena.sicot.repository.UsuarioRepository;
import co.sena.sicot.vigilancia.AvisoDeSeguridad;
import co.sena.sicot.vigilancia.RastroDeIngresos;
import io.jsonwebtoken.JwtException;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.authentication.WebAuthenticationDetailsSource;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.List;

@Component
public class JwtAuthenticationFilter extends OncePerRequestFilter {

    private static final Logger log = LoggerFactory.getLogger(JwtAuthenticationFilter.class);
    private static final String BEARER_PREFIX = "Bearer ";

    private final JwtService jwtService;
    private final UsuarioRepository usuarioRepository;

    /**
     * Los tokens cuya sesión se cerró. Ver {@link SesionesCerradas}: sin esta
     * comprobación, «cerrar sesión» solo borraba el token en el cliente y
     * seguía valiendo en el servidor hasta ocho horas más.
     */
    private final SesionesCerradas sesionesCerradas;

    private final RastroDeIngresos rastro;
    private final AvisoDeSeguridad seguridad;

    public JwtAuthenticationFilter(JwtService jwtService, UsuarioRepository usuarioRepository,
                                   SesionesCerradas sesionesCerradas, RastroDeIngresos rastro,
                                   AvisoDeSeguridad seguridad) {
        this.jwtService = jwtService;
        this.usuarioRepository = usuarioRepository;
        this.sesionesCerradas = sesionesCerradas;
        this.rastro = rastro;
        this.seguridad = seguridad;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain filterChain) throws ServletException, IOException {
        String header = request.getHeader("Authorization");
        if (header == null || !header.startsWith(BEARER_PREFIX)) {
            filterChain.doFilter(request, response);
            return;
        }

        String token = header.substring(BEARER_PREFIX.length());
        try {
            String email = jwtService.extractEmail(token);
            // La lista de sesiones cerradas se mira ANTES de cargar la cuenta:
            // un token cerrado no merece una consulta más, y así el orden de las
            // comprobaciones va de la más barata a la más cara.
            String jti = jwtService.extraerJti(token);
            if (sesionesCerradas.estaCerrada(jti)) {
                log.debug("Token de una sesión ya cerrada en {} {}", request.getMethod(), request.getRequestURI());
                seguridad.anotar(TipoEventoDeSeguridad.TOKEN_RECHAZADO, request.getRemoteAddr(), null,
                        "Token de una sesión que ya se había cerrado.");
                SecurityContextHolder.clearContext();
                filterChain.doFilter(request, response);
                return;
            }
            Usuario usuario = usuarioRepository.findByEmail(email)
                    .filter(Usuario::isActivo)
                    .orElse(null);
            if (usuario != null
                    && jwtService.isTokenValid(token, usuario)
                    && SecurityContextHolder.getContext().getAuthentication() == null) {
                var authorities = List.of(new SimpleGrantedAuthority("ROLE_" + usuario.getRol().name()));
                var authentication = new UsernamePasswordAuthenticationToken(
                        usuario, null, authorities);
                authentication.setDetails(new WebAuthenticationDetailsSource().buildDetails(request));
                SecurityContextHolder.getContext().setAuthentication(authentication);
                // La petición llegó y era buena: mueve la marca de actividad de
                // esa sesión. Casi nunca toca la base —como mucho una vez cada
                // cinco minutos por sesión— y es lo que hace que el «cuánto
                // tiempo» del informe sea tiempo real de uso y no la caducidad
                // del token. Ver RastroDeIngresos.
                rastro.huboActividad(jti);
            }
        } catch (JwtException | IllegalArgumentException ex) {
            log.warn("Token JWT inválido o expirado en {} {}: {}",
                    request.getMethod(), request.getRequestURI(), ex.getMessage());
            // Informativo a propósito: uno es una pestaña abierta desde ayer.
            // Lo que interesa es el NÚMERO, y por eso estos se cuentan
            // agrupados en vez de escribir una fila por cada uno —cualquiera
            // puede provocarlos sin autenticarse. Ver VigilanciaDeSeguridad.
            seguridad.anotar(TipoEventoDeSeguridad.TOKEN_RECHAZADO, request.getRemoteAddr(), null,
                    "Token no válido o caducado.");
            SecurityContextHolder.clearContext();
        }

        filterChain.doFilter(request, response);
    }
}
