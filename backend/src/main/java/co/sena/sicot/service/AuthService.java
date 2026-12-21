package co.sena.sicot.service;

import co.sena.sicot.dto.auth.AuthResponse;
import co.sena.sicot.dto.auth.CambiarContrasenaRequest;
import co.sena.sicot.dto.auth.LoginRequest;
import co.sena.sicot.entity.Usuario;
import co.sena.sicot.exception.BusinessException;
import co.sena.sicot.exception.CredencialesInvalidasException;
import co.sena.sicot.entity.enums.TipoEventoDeSeguridad;
import co.sena.sicot.repository.UsuarioRepository;
import co.sena.sicot.vigilancia.AvisoDeSeguridad;
import co.sena.sicot.vigilancia.Dispositivo;
import co.sena.sicot.vigilancia.RastroDeIngresos;
import co.sena.sicot.security.JwtService;
import co.sena.sicot.security.LimiteDeBcrypt;
import co.sena.sicot.security.LoginAttemptService;
import co.sena.sicot.security.PoliticaDeContrasena;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

import java.util.UUID;

@Service
public class AuthService {

    private static final Logger log = LoggerFactory.getLogger(AuthService.class);

    /**
     * Hash BCrypt de una contraseña que no es la de nadie. Se compara contra
     * él cuando el correo no existe, para que el tiempo de respuesta sea el
     * mismo que el de un correo real con contraseña equivocada.
     *
     * <p>Sin esto hay un oráculo de tiempos: BCrypt tarda deliberadamente
     * ~100 ms, así que «este correo no existe» respondía casi al instante y
     * «existe pero la clave está mal» tardaba diez veces más. Esa diferencia
     * es medible desde fuera y convierte el login en un verificador de qué
     * correos institucionales tienen cuenta — precisamente lo que el mensaje
     * de error idéntico trataba de ocultar.
     *
     * <p>Se genera al arrancar con el mismo codificador que guarda las
     * contraseñas, y no como una constante: antes era un hash fijo de costo 10,
     * y si se subía {@code sicot.security.bcrypt-fuerza} las cuentas reales
     * tardaban más que el señuelo y la diferencia volvía a delatar los correos.
     * La contraseña de origen es aleatoria y no se guarda en ninguna parte.
     */
    private final String hashSeñuelo;

    private final UsuarioRepository usuarioRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final LoginAttemptService loginAttemptService;

    private final RastroDeIngresos rastro;
    private final AvisoDeSeguridad seguridad;

    public AuthService(UsuarioRepository usuarioRepository, PasswordEncoder passwordEncoder,
                       JwtService jwtService, LoginAttemptService loginAttemptService,
                       RastroDeIngresos rastro, AvisoDeSeguridad seguridad) {
        this.usuarioRepository = usuarioRepository;
        this.passwordEncoder = passwordEncoder;
        this.hashSeñuelo = passwordEncoder.encode(UUID.randomUUID().toString());
        this.jwtService = jwtService;
        this.loginAttemptService = loginAttemptService;
        this.rastro = rastro;
        this.seguridad = seguridad;
    }

    /**
     * <h2>Por qué no es {@code @Transactional}</h2>
     * BCrypt tarda deliberadamente unos 100 ms de CPU, y cada inicio de
     * sesión hace dos comparaciones (ver {@code coincide}). Con todo el método en una transacción, la
     * conexión de Hikari que tomó {@code findByEmail} quedaba retenida mientras
     * tanto: una ráfaga de logins sin autenticar ocupaba las diez conexiones del
     * pool esperando turno de CPU, y el resto de la API respondía con timeouts.
     * La consulta del usuario usa la conexión solo lo que dura; la comparación
     * de contraseñas ocurre sin ninguna.
     *
     * @param origen dirección de red desde la que llega el intento, para el
     *               límite por IP; {@code null} si no se pudo determinar
     */
    public AuthResponse login(LoginRequest request, String origen) {
        return login(request, origen, null);
    }

    /**
     * Igual que {@link #login(LoginRequest, String)}, y además deja constancia
     * de CON QUÉ se entró.
     *
     * <p>El dispositivo llega desde el controlador porque solo él ve las
     * cabeceras. Puede ser {@code null} —un cliente que no las manda— y
     * entonces el ingreso queda anotado como de origen no identificado, que es
     * la verdad y no una suposición.
     */
    public AuthResponse login(LoginRequest request, String origen, Dispositivo dispositivo) {
        String email = request.email().trim().toLowerCase();
        loginAttemptService.reservarIntento(email, origen);

        Usuario usuario;
        boolean passwordCorrecta;
        try {
            usuario = usuarioRepository.findByEmail(email).orElse(null);
            // Se compara siempre, exista el usuario o no: contra su hash real o
            // contra el señuelo. Es lo que iguala los tiempos de respuesta.
            String hash = usuario != null ? usuario.getPassword() : hashSeñuelo;
            passwordCorrecta = coincide(request.password(), hash);
        } catch (RuntimeException e) {
            // No se llegó a saber si las credenciales eran buenas (la base no
            // respondió, por ejemplo): ese intento no puede contar como fallo.
            loginAttemptService.liberarIntento(email, origen);
            throw e;
        }

        // En los dos rechazos la reserva se queda: ya es el fallo contado.
        if (usuario == null || !passwordCorrecta) {
            log.warn("Login fallido para el correo {}", email);
            // El detalle distingue los dos casos, y eso NO se filtra al
            // cliente: la respuesta sigue siendo la misma «Credenciales
            // inválidas» para los dos. Queda solo en la tabla, porque es lo que
            // separa a alguien que se equivocó de tecla de un rociado de
            // contraseñas contra correos inventados.
            seguridad.anotar(TipoEventoDeSeguridad.INTENTO_FALLIDO, origen, email,
                    usuario == null
                            ? "El correo no corresponde a ninguna cuenta de SICOT."
                            : "La cuenta existe y la contraseña no coincide.");
            throw new CredencialesInvalidasException("Credenciales inválidas.");
        }
        if (!usuario.isActivo()) {
            // También cuenta como fallo: si no, una cuenta desactivada sería un
            // objetivo con intentos ilimitados para adivinar su contraseña, que
            // seguirá siendo válida el día que se reactive.
            //
            // Y responde lo mismo que una contraseña equivocada: este mensaje
            // solo se ve cuando la contraseña es la correcta, así que uno propio
            // («la cuenta está inactiva») le confirmaba la contraseña a quien la
            // estuviera adivinando. El motivo real queda en el registro y en la
            // vigilancia, que es donde el administrador lo busca.
            log.warn("Login rechazado: la cuenta {} está inactiva.", email);
            seguridad.anotar(TipoEventoDeSeguridad.CUENTA_INACTIVA, origen, email,
                    "Alguien conoce esta cuenta e intentó entrar después de desactivarla.");
            throw new CredencialesInvalidasException("Credenciales inválidas.");
        }
        loginAttemptService.registrarExito(email, origen);
        String token = jwtService.generateToken(usuario);
        // Después de generar el token, porque el rastro se identifica por su
        // `jti`: es lo que permite cerrar esta misma sesión cuando la persona
        // pulse «cerrar sesión», en vez de dejarla abierta hasta que caduque.
        rastro.abrir(usuario, jwtService.extraerJti(token), origen, dispositivo);
        return new AuthResponse(token, usuario.getId(), usuario.getNombre(),
                usuario.getEmail(), usuario.getRol(), usuario.isContrasenaTemporal());
    }

    /**
     * Cambia la contraseña de la cuenta que hace la petición, sea cual sea su
     * rol, y le devuelve una sesión nueva.
     *
     * <h2>Por qué exige la actual y cuenta los fallos</h2>
     * La sesión sola no basta: con un equipo del Centro que quedó con la sesión
     * abierta, o con un token copiado, cualquiera podría cambiar la contraseña
     * y dejar fuera a su dueño. Y un fallo con la actual se cuenta en el mismo
     * {@link LoginAttemptService} que el inicio de sesión: si no, este endpoint
     * sería una forma de adivinar la contraseña de la cuenta sin el límite de
     * cinco intentos.
     *
     * <h2>Por qué devuelve un token</h2>
     * El cambio cierra todas las sesiones de la cuenta
     * ({@link Usuario#revocarSesiones()}): las de otros equipos tienen que
     * dejar de valer ya, igual que cuando el administrador restablece la
     * contraseña. Eso incluye la del propio equipo, así que la respuesta trae
     * un token emitido con la versión nueva y la persona sigue trabajando sin
     * volver a entrar.
     *
     * <p>Sin {@code @Transactional}, por el mismo motivo que {@link #login}: las
     * comparaciones y la codificación con BCrypt no retienen una conexión del
     * pool.
     *
     * @param origen dirección de red de la petición, para el límite por IP
     */
    public AuthResponse cambiarContrasena(Long usuarioId, CambiarContrasenaRequest request, String origen) {
        Usuario usuario = usuarioRepository.findById(usuarioId)
                .filter(Usuario::isActivo)
                .orElseThrow(() -> new CredencialesInvalidasException("Sesión no válida."));
        String nueva = request.contrasenaNueva();
        if (!LimiteDeBcrypt.cabe(nueva)) {
            throw new BusinessException(LimiteDeBcrypt.MENSAJE);
        }
        // La parte de la política que necesita el correo de la cuenta, que una
        // anotación de campo no ve. El resto lo aplicó ya @ContrasenaSegura
        // sobre el cuerpo de la petición. Ver PoliticaDeContrasena.
        PoliticaDeContrasena.porQueNoSirve(nueva, usuario.getEmail()).ifPresent(motivo -> {
            throw new BusinessException(motivo);
        });

        String correo = usuario.getEmail();
        loginAttemptService.reservarIntento(correo, origen);
        boolean actualCorrecta;
        try {
            actualCorrecta = coincide(request.contrasenaActual(), usuario.getPassword());
        } catch (RuntimeException e) {
            loginAttemptService.liberarIntento(correo, origen);
            throw e;
        }
        // 400 y no 401: la sesión es válida, lo que falla es un dato del
        // formulario. Un 401 haría que la aplicación cerrara la sesión.
        if (!actualCorrecta) {
            log.warn("Cambio de contraseña rechazado para {}: la actual no coincide.", correo);
            throw new BusinessException("La contraseña actual no es correcta.");
        }
        loginAttemptService.registrarExito(correo, origen);

        if (passwordEncoder.matches(nueva, usuario.getPassword())) {
            throw new BusinessException("La contraseña nueva tiene que ser distinta de la actual.");
        }
        usuario.setPassword(passwordEncoder.encode(nueva));
        usuario.setContrasenaTemporal(false);
        usuario.revocarSesiones();
        Usuario guardado = usuarioRepository.save(usuario);
        log.info("La cuenta {} cambió su contraseña; sus demás sesiones quedaron cerradas.", correo);
        return new AuthResponse(jwtService.generateToken(guardado), guardado.getId(), guardado.getNombre(),
                guardado.getEmail(), guardado.getRol(), guardado.isContrasenaTemporal());
    }

    /**
     * Confirma que esa contraseña es la de esa cuenta, sin cambiar nada.
     *
     * <p>Es la reautenticación que exige firmar un documento (revisión del
     * 16-12-2026, a pedido de Juan): la sesión abierta demuestra quién entró
     * hace hasta 8 horas, no quién está frente al teclado en este instante. Un
     * equipo con la sesión abierta y sin bloquear dejaba firmar a cualquiera a
     * nombre del supervisor, sin que nada lo distinguiera de una firma
     * legítima.
     *
     * <p>Mismo límite de intentos que el login y el cambio de contraseña
     * ({@link LoginAttemptService}): sin él, «firmar» sería una forma más de
     * adivinar la contraseña sin que nada la frene.
     *
     * @param origen dirección de red de la petición, para el límite por IP
     * @throws BusinessException si la contraseña no es correcta. 400 y no 401:
     *         la sesión sigue siendo válida, lo que falla es un dato del
     *         formulario, y un 401 haría que la aplicación cerrara la sesión.
     */
    public void confirmarContrasena(Usuario usuario, String contrasena, String origen) {
        String correo = usuario.getEmail();
        loginAttemptService.reservarIntento(correo, origen);
        boolean correcta;
        try {
            correcta = coincide(contrasena, usuario.getPassword());
        } catch (RuntimeException e) {
            loginAttemptService.liberarIntento(correo, origen);
            throw e;
        }
        if (!correcta) {
            log.warn("Reautenticación para firmar rechazada para {}: la contraseña no coincide.", correo);
            throw new BusinessException("La contraseña no es correcta: no se firmó.");
        }
        loginAttemptService.registrarExito(correo, origen);
    }

    private boolean coincide(String password, String hash) {
        // Una contraseña pegada desde el correo de credenciales (o desde un
        // chat) suele arrastrar un espacio al final, que no se ve en el campo.
        // El 25-09-2026 eso dejó fuera al supervisor de prueba en el escritorio
        // y en Android con la contraseña correcta: el campo tenía 17 caracteres
        // y la contraseña 16. Desde entonces ninguna contraseña nueva puede
        // empezar ni terminar en espacio (ver CrearUsuarioRequest), así que
        // quitarlos solo puede recuperar lo que la persona quiso escribir.
        // Se prueba primero tal cual, por si una cuenta anterior tuviera uno de
        // verdad.
        //
        // Se hacen SIEMPRE dos comparaciones, haya espacios o no y acierte o no
        // la primera: antes la segunda solo corría a veces, y el tiempo de
        // respuesta (una o dos veces BCrypt) contaba qué había pasado. Cuando no
        // hay nada que recortar, la segunda va contra el señuelo y no cuenta.
        boolean talCual = passwordEncoder.matches(password, hash);
        String sinEspacios = password.strip();
        boolean hayQueRecortar = !sinEspacios.isEmpty() && !sinEspacios.equals(password);
        boolean recortada = passwordEncoder.matches(hayQueRecortar ? sinEspacios : password,
                hayQueRecortar ? hash : hashSeñuelo);
        return talCual || (hayQueRecortar && recortada);
    }
}
