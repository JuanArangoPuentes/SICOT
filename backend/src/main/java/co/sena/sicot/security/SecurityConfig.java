package co.sena.sicot.security;

import co.sena.sicot.config.HechoSinConexionInterceptor;
import jakarta.servlet.DispatcherType;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.HttpStatusEntryPoint;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.security.web.access.AccessDeniedHandler;
import org.springframework.security.web.header.writers.DelegatingRequestMatcherHeaderWriter;
import org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter;
import org.springframework.security.web.header.writers.StaticHeadersWriter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.List;
import java.util.stream.Stream;

@Configuration
@EnableWebSecurity
@EnableMethodSecurity
public class SecurityConfig {

    private final JwtAuthenticationFilter jwtAuthenticationFilter;

    public SecurityConfig(JwtAuthenticationFilter jwtAuthenticationFilter) {
        this.jwtAuthenticationFilter = jwtAuthenticationFilter;
    }

    @Bean
    public SecurityFilterChain securityFilterChain(HttpSecurity http,
                                                   CorsConfigurationSource corsConfigurationSource,
                                                   @Value("${sicot.swagger.public:true}") boolean swaggerPublico)
            throws Exception {
        http
                .csrf(csrf -> csrf.disable())
                .cors(cors -> cors.configurationSource(corsConfigurationSource))
                .sessionManagement(sm -> sm.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(auth -> {
                    // La respuesta en vivo del Copiloto termina con un segundo
                    // despacho asíncrono de la MISMA petición, que ya se autorizó
                    // al entrar. El filtro del JWT no corre en ese despacho, así
                    // que sin esta línea se rechazaba como anónimo al cerrar.
                    auth.dispatcherTypeMatchers(DispatcherType.ASYNC).permitAll();
                    auth.requestMatchers("/api/auth/**").permitAll();
                    // Swagger queda público solo en desarrollo (sicot.swagger.public=true, el
                    // default). En "prod" (application-prod.properties lo fija en false) exigir
                    // JWT válido para verla — no se apaga del todo porque sigue siendo útil para
                    // depurar en el servidor real, pero no se expone el contrato completo de la
                    // API a cualquiera en internet.
                    if (swaggerPublico) {
                        auth.requestMatchers("/swagger-ui.html", "/swagger-ui/**", "/v3/api-docs/**").permitAll();
                    }
                    auth.requestMatchers("/actuator/health").permitAll();
                    // El resto del actuator (metrics, prometheus, info) es del
                    // ADMINISTRADOR. Hasta la salida a producción (01-12-2026)
                    // bastaba cualquier sesión: un supervisor podía leer la
                    // latencia por ruta, la memoria y el pool de la base, que
                    // no le sirven de nada y le cuentan a quien no debe cómo
                    // está hecho el servidor. Va después de /actuator/health,
                    // que sigue libre para el healthcheck del contenedor.
                    auth.requestMatchers(HttpMethod.OPTIONS, "/**").permitAll();
                    auth.requestMatchers("/actuator/**").hasRole("ADMINISTRADOR");

                    // ── Pre-filtro de rol por ruta ──────────────────────────
                    // Spring MVC resuelve y valida los argumentos del método
                    // (@Valid @RequestBody) ANTES de invocarlo, y por tanto
                    // antes de que actúe @PreAuthorize. El efecto es que un
                    // usuario sin permiso para una ruta recibía 400 con el
                    // mapa completo de campos obligatorios en vez de 403: se
                    // le filtraba el contrato de la API de un endpoint que
                    // tiene prohibido, y el código de estado además mentía
                    // sobre el motivo del rechazo.
                    //
                    // Estas reglas corren en la cadena de filtros, mucho antes
                    // de que exista un cuerpo que validar, así que el 403 llega
                    // primero. Son un PRE-FILTRO, no un reemplazo: los
                    // @PreAuthorize de los controladores siguen siendo la
                    // autoridad y se siguen evaluando. Por eso cada regla de
                    // aquí es deliberadamente igual o MÁS PERMISIVA que la del
                    // método correspondiente — si alguna vez divergen, la del
                    // método sigue cerrando el paso y no se abre nada.
                    auth.requestMatchers(HttpMethod.GET, "/api/firmas/mia").authenticated();
                    auth.requestMatchers("/api/firmas/**").hasRole("ADMINISTRADOR");
                    // El listado amplía a GESTION; todo lo demás bajo
                    // /api/usuarios es solo ADMINISTRADOR (@PreAuthorize de
                    // clase). Se separan por método en vez de poner la unión de
                    // ambos: una regla única y más laxa dejaría pasar a GESTION
                    // hasta la validación del cuerpo, que es justo lo que estas
                    // reglas existen para evitar.
                    auth.requestMatchers(HttpMethod.GET, "/api/usuarios")
                            .hasAnyRole("ADMINISTRADOR", "GESTION");
                    auth.requestMatchers("/api/usuarios/**").hasRole("ADMINISTRADOR");
                    auth.requestMatchers(HttpMethod.GET, "/api/registros").hasRole("ADMINISTRADOR");
                    auth.requestMatchers(HttpMethod.GET, "/api/alertas").hasAnyRole("GESTION", "ADMINISTRADOR");
                    auth.requestMatchers(HttpMethod.PATCH, "/api/alertas/*/leida")
                            .hasAnyRole("SUPERVISOR", "GESTION", "ADMINISTRADOR");
                    auth.requestMatchers(HttpMethod.PATCH, "/api/subetapas/*/estado")
                            .hasAnyRole("SUPERVISOR", "GESTION", "ADMINISTRADOR");
                    auth.requestMatchers(HttpMethod.POST, "/api/formatos").hasRole("ADMINISTRADOR");
                    auth.requestMatchers(HttpMethod.DELETE, "/api/formatos/*").hasRole("ADMINISTRADOR");
                    auth.requestMatchers(HttpMethod.POST, "/api/ia/**").hasAnyRole("GESTION", "ADMINISTRADOR");
                    auth.requestMatchers(HttpMethod.GET, "/api/ia/datos-secop").hasAnyRole("GESTION", "ADMINISTRADOR");
                    auth.requestMatchers(HttpMethod.POST, "/api/contratos").hasAnyRole("GESTION", "ADMINISTRADOR");
                    auth.requestMatchers(HttpMethod.PUT, "/api/contratos/*").hasAnyRole("GESTION", "ADMINISTRADOR");
                    auth.requestMatchers(HttpMethod.PATCH, "/api/contratos/*/supervisor")
                            .hasAnyRole("GESTION", "ADMINISTRADOR");
                    auth.requestMatchers(HttpMethod.PATCH, "/api/contratos/*/estado")
                            .hasAnyRole("GESTION", "ADMINISTRADOR");
                    // La invitación lleva cuerpo validado (correo y nombre del
                    // supervisor). Sin esta regla, un SUPERVISOR recibía 400 con
                    // los campos que espera en vez de 403 (lo encontró la matriz
                    // de autorización el 29-12-2026).
                    auth.requestMatchers(HttpMethod.POST, "/api/contratos/*/supervisor/invitacion")
                            .hasAnyRole("GESTION", "ADMINISTRADOR");
                    // El SUPERVISOR también carga: la evidencia de la entrega en
                    // bodega (subetapas 3.1 y 3.2) la toma él con el teléfono.
                    // Hasta el 23-09-2026 esta regla lo dejaba fuera y la cámara
                    // de la app terminaba en un 403. Qué contrato puede tocar lo
                    // decide DocumentoService.subir (ContratoService.buscar →
                    // verificarAccesoAlContrato): solo el que tiene asignado.
                    auth.requestMatchers(HttpMethod.POST, "/api/contratos/*/documentos")
                            .hasAnyRole("SUPERVISOR", "GESTION", "ADMINISTRADOR");
                    auth.requestMatchers(HttpMethod.POST, "/api/contratos/*/documentos/generar",
                                    "/api/contratos/*/documentos/borrador-word")
                            .hasAnyRole("SUPERVISOR", "ADMINISTRADOR");
                    // Firmar es solo del SUPERVISOR: los documentos de un contrato
                    // los firma su supervisor asignado (DocumentoService.firmar lo
                    // comprueba contra el contrato). Hasta la auditoría del
                    // 02-10-2026 entraba también el ADMINISTRADOR, y podía firmar
                    // un acta cargada de cualquier contrato.
                    auth.requestMatchers(HttpMethod.POST, "/api/contratos/*/documentos/*/firmar")
                            .hasRole("SUPERVISOR");
                    auth.requestMatchers(HttpMethod.PATCH, "/api/contratos/*/documentos/*/subetapa")
                            .hasRole("SUPERVISOR");
                    // Todo el Copiloto (chat, chat en vivo y precalentar). Hasta
                    // el 29-12-2026 la regla nombraba solo /chat y GESTION
                    // recibía 400 con los campos de /chat/en-vivo en vez de 403.
                    auth.requestMatchers(HttpMethod.POST, "/api/contratos/*/copiloto/**")
                            .hasAnyRole("SUPERVISOR", "ADMINISTRADOR");

                    // Pantalla de operación del motor de automatizaciones
                    // (ADR-008). Solo ADMINISTRADOR: la cola expone mensajes de
                    // error internos y direcciones de correo de otras personas,
                    // que no le corresponde ver ni a GESTION ni a un supervisor.
                    auth.requestMatchers("/api/automatizaciones/**").hasRole("ADMINISTRADOR");

                    auth.anyRequest().authenticated();
                })
                // Spring Security ya añade por defecto nosniff, X-Frame-Options
                // y no-cache. Se completan aquí las que no trae y que sí
                // corresponden a una API: HSTS para que un cliente que llegue
                // una vez por HTTPS no vuelva a intentarlo en claro, y una
                // política de referente que impide filtrar la ruta consultada
                // a un tercero.
                .headers(headers -> headers
                        .httpStrictTransportSecurity(hsts -> hsts
                                .includeSubDomains(true)
                                .maxAgeInSeconds(31_536_000))
                        .referrerPolicy(referrer -> referrer.policy(
                                ReferrerPolicyHeaderWriter.ReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN))
                        // CSP máximamente restrictiva, pero SOLO en /api/**.
                        // Esas rutas devuelven JSON y archivos que siempre bajan
                        // con Content-Disposition: attachment, así que nada de
                        // lo que sirven necesita ejecutar scripts ni ser
                        // embebido. Aplicarla a todo el backend rompería
                        // Swagger UI, que es una página real servida desde este
                        // mismo origen y que necesita cargar su propio
                        // JavaScript — de ahí el writer delegado en vez de
                        // .contentSecurityPolicy(), que la pondría en todas
                        // las respuestas.
                        .addHeaderWriter(new DelegatingRequestMatcherHeaderWriter(
                                request -> request.getRequestURI().startsWith("/api/"),
                                new StaticHeadersWriter("Content-Security-Policy",
                                        "default-src 'none'; frame-ancestors 'none'; sandbox"))))
                .exceptionHandling(ex -> ex
                        .authenticationEntryPoint(new HttpStatusEntryPoint(HttpStatus.UNAUTHORIZED))
                        .accessDeniedHandler(accessDeniedHandler()))
                .addFilterBefore(jwtAuthenticationFilter, UsernamePasswordAuthenticationFilter.class)
                // Después del JWT: necesita saber de quién es la sesión.
                .addFilterAfter(new ContrasenaTemporalFilter(), JwtAuthenticationFilter.class);
        return http.build();
    }

    private AccessDeniedHandler accessDeniedHandler() {
        return (request, response, ex) -> {
            response.setStatus(HttpStatus.FORBIDDEN.value());
            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
            response.setCharacterEncoding(StandardCharsets.UTF_8.name());
            response.getWriter().write("""
                    {"status":403,"error":"Forbidden","message":"No tiene permisos para realizar esta operación."}
                    """);
        };
    }

    /**
     * Coste de BCrypt. El valor por defecto es <b>10</b>, que es exactamente el
     * que aplicaba {@code new BCryptPasswordEncoder()}: ningún despliegue real
     * cambia de comportamiento por hacerlo configurable.
     *
     * <p>Se expone como propiedad para que el perfil de pruebas pueda bajarlo.
     * BCrypt es lento <i>a propósito</i> —es su defensa— y esa lentitud, que en
     * producción se paga una vez por inicio de sesión, en la suite se paga
     * cientos de veces: cada prueba de integración vuelve a sembrar las cuentas
     * y a iniciar sesión con ellas. Bajarlo ahí no debilita nada que las pruebas
     * estén comprobando; lo que verifican es que la contraseña correcta entra y
     * la incorrecta no, y eso es idéntico con cualquier coste.
     *
     * <p><b>No bajarlo fuera de pruebas.</b> El coste va escrito dentro del
     * propio hash, así que una contraseña guardada con un valor bajo se seguiría
     * verificando —sin avisar— aunque después se subiera la configuración.
     */
    @Bean
    public PasswordEncoder passwordEncoder(
            @Value("${sicot.security.bcrypt-fuerza:10}") int fuerza) {
        return new BCryptPasswordEncoder(fuerza);
    }

    /**
     * Orígenes de las aplicaciones empaquetadas con Tauri: el APK y el
     * instalador de escritorio no se sirven desde un puerto, sino desde un
     * origen propio del webview —{@code http://tauri.localhost} en Android y
     * Windows, {@code tauri://localhost} en macOS y Linux—.
     *
     * <p>Se añaden siempre, y no desde CORS_ALLOWED_ORIGINS, porque no dependen
     * del despliegue. Antes sólo estaban en el valor por defecto de esa
     * variable, y el .env de producción, que pide «la dirección real», los
     * pisaba: el navegador seguía funcionando (allí la SPA y la API comparten
     * origen) y el APK recibía un rechazo en el preflight que la pantalla de
     * acceso sólo podía explicar como un certificado sin instalar. Aceptarlos no
     * abre nada a un sitio web: la sesión viaja en la cabecera Authorization, que
     * una página de otro origen no tiene.
     */
    private static final List<String> ORIGENES_DE_LAS_APLICACIONES = List.of("http://tauri.localhost", "tauri://localhost");

    @Bean
    public CorsConfigurationSource corsConfigurationSource(
            @Value("${sicot.cors.allowed-origins}") String allowedOrigins) {
        CorsConfiguration config = new CorsConfiguration();
        // trim() y filtrado de vacíos: la comparación de orígenes es exacta,
        // así que un espacio después de una coma en CORS_ALLOWED_ORIGINS
        // ("http://a, http://b") producía el origen literal " http://b", que no
        // coincide con ninguno y deja el navegador bloqueando peticiones sin
        // ningún error en el servidor. Era el fallo más difícil de diagnosticar
        // de toda la configuración: todo parece bien puesto y nada funciona.
        List<String> origenes = Arrays.stream(allowedOrigins.split(","))
                .map(String::trim)
                .filter(origen -> !origen.isEmpty())
                .toList();
        if (origenes.isEmpty()) {
            throw new IllegalStateException(
                    "sicot.cors.allowed-origins quedó vacío: el frontend no podría hablar con esta API. "
                            + "Defina CORS_ALLOWED_ORIGINS con la URL real del frontend.");
        }
        config.setAllowedOrigins(Stream.concat(origenes.stream(), ORIGENES_DE_LAS_APLICACIONES.stream())
                .distinct()
                .toList());
        config.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
        // X-SICOT-Hecho-Sin-Conexion: la cola de cambios de ADR-015 la manda
        // desde la app de escritorio y el APK, que siempre llaman entre
        // orígenes; sin permitirla aquí, el navegador cortaba el reenvío en la
        // comprobación previa y los cambios guardados sin red no salían nunca.
        // Lista BLANCA: una cabecera que no esté aquí la bloquea el navegador en
        // el preflight, y el síntoma es una petición que nunca llega sin ningún
        // error en el servidor. `X-SICOT-Cliente` es con la que el frontend
        // declara si es navegador, escritorio o Android, y sin ella el informe
        // semanal no podría distinguirlos (ver Dispositivo).
        config.setAllowedHeaders(List.of("Authorization", "Content-Type",
                HechoSinConexionInterceptor.CABECERA,
                co.sena.sicot.vigilancia.Dispositivo.CABECERA));
        // Retry-After también: la app de escritorio siempre llama entre orígenes
        // (tauri.localhost → servidor) y sin exponerla no podía decir cuántos
        // minutos esperar tras un 429 en el inicio de sesión.
        // Content-Disposition y X-SICOT-Integridad expuestas: la app de
        // escritorio, el APK y el entorno de desarrollo llaman a la API desde
        // otro origen, y sin esto el navegador le ocultaba al frontend el
        // nombre real del archivo y el estado de integridad de la descarga.
        // X-SICOT-Listado-Truncado y -Tope: avisan de que un listado llegó a su
        // techo y puede faltar algo (ver ListadoTruncado). Sin exponerlas, la
        // app de escritorio y el APK —que siempre llaman entre orígenes— no las
        // verían, y justo ahí el aviso importa más: son los clientes que no se
        // actualizan a la vez que el servidor.
        config.setExposedHeaders(List.of("Authorization", "Retry-After", "Content-Disposition", "X-SICOT-Integridad",
                "X-SICOT-Firma", "X-SICOT-Sello",
                co.sena.sicot.controller.ListadoTruncado.CABECERA_TRUNCADO,
                co.sena.sicot.controller.ListadoTruncado.CABECERA_TOPE));
        config.setAllowCredentials(true);
        config.setMaxAge(3600L);

        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", config);
        return source;
    }
}
