package co.sena.sicot.config;

import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Contact;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.security.SecurityRequirement;
import io.swagger.v3.oas.models.security.SecurityScheme;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.info.BuildProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class OpenApiConfig {

    /**
     * La versión que anuncia Swagger sale del pom (META-INF/build-info.properties,
     * que escribe el objetivo {@code build-info} del plugin de Spring Boot).
     * Estuvo escrita a mano como «0.1.0» y se quedó ahí mientras el producto
     * pasaba por diez versiones. Si el JAR se arrancó desde el IDE sin pasar por
     * Maven, ese archivo no existe y se dice que es una compilación de desarrollo
     * en vez de inventar un número.
     */
    @Bean
    public OpenAPI sicotOpenAPI(ObjectProvider<BuildProperties> construccion) {
        final String schemeName = "bearerAuth";
        BuildProperties propiedades = construccion.getIfAvailable();
        String version = propiedades != null ? propiedades.getVersion() : "desarrollo";
        return new OpenAPI()
                .info(new Info()
                        .title("SICOT API")
                        .description("""
                                API del Sistema Inteligente para la Gestión y Acompañamiento de Contratos \
                                (SENA — Centro Tecnológico del Mobiliario).

                                Autenticación: obtenga un token en `POST /api/auth/login` y envíelo en el \
                                encabezado `Authorization: Bearer <token>`.""")
                        .version(version)
                        .contact(new Contact()
                                .name("Juan Santiago Arango Puentes — autor de SICOT")
                                .email("jarangop8@soy.sena.edu.co")))
                .addSecurityItem(new SecurityRequirement().addList(schemeName))
                .components(new Components().addSecuritySchemes(schemeName,
                        new SecurityScheme()
                                .name(schemeName)
                                .type(SecurityScheme.Type.HTTP)
                                .scheme("bearer")
                                .bearerFormat("JWT")));
    }
}
