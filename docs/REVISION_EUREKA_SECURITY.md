# Revisión de eureka-security — 2026-11-08

## Alcance y conclusión

Se inspeccionó el proyecto hermano `../eureka-security`, añadido al workspace por el usuario. Revisión estática de código fuente y configuración; no se inició Spring, no se accedió a su base de datos ni se emitieron tokens o crearon usuarios. No se modificó su código.

**Es técnicamente viable reutilizar su identidad y sus usuarios**, porque sí implementa un servidor de autorización que emite JWT con firma RSA. No basta conectar el portal al servicio tal como está para habilitar sellers externos: requiere corregir controles de acceso y secretos, y acordar un flujo de autenticación actualizado.

Hay cambios locales previos en `ResourceServerConfig.java` y `application-local.yml`, además de `.vscode/` sin seguimiento. No se sobrescribieron. La regla permisiva POST descrita abajo también aparece en el HEAD revisado. No se ha verificado qué revisión/configuración está desplegada ni qué controles adicionales aplica un gateway.

## Funcionalidad observada

| Aspecto | Evidencia |
|---|---|
| Plataforma | `build.gradle`: Spring Boot `2.2.0.RELEASE`, Java 8; `spring-security-oauth2` `2.3.4.RELEASE` y `spring-security-jwt` `1.0.9.RELEASE`. Son versiones declaradas; no se resolvió el árbol efectivo. |
| Emisión de tokens | `AuthorizationServerConfig.java`: `@EnableAuthorizationServer`, `JwtTokenStore`, `JwtAccessTokenConverter` y firma/verificación RSA. |
| Cliente OAuth | Un cliente en memoria con secreto embebido, scopes `read`/`write` y grants `password`/`refresh_token`. No se copian identificadores ni secretos al integrador. |
| Vigencia | Access token y refresh token configurados a 86400 segundos (24 horas). No se verificaron revocación, rotación ni cierre de sesión efectivo. |
| Usuarios | `Users`: ID, email, contraseña, indicador enabled y roles. `UserDataProviderImpl` autentica por email. |
| Contraseñas | Uso de BCrypt en creación y actualización; `UserMapper` excluye password de la salida DTO. No se afirma que se devuelvan hashes por las lecturas revisadas. |
| Datos extra del token | `InfoToken.java` añade `id`, `email`, `first_name`, `last_name` y `code_vendor`. Estructura final de un token real PENDIENTE de validar en entorno aislado. |
| API de usuarios | `UserApi`: GET listado/detalle/búsqueda, POST alta y PUT modificación bajo `/v1/users`. |
| Roles | `RolesApi`: GET bajo `/v1/roles`; `Users.roles` es una asociación muchos-a-muchos. No se encontró separación de permisos por aplicación. |

No se encontró configuración de OpenID Connect, Authorization Code + PKCE ni publicación de JWKS en el código revisado. No se deben asumir endpoints discovery/JWKS o claims estándar concretos sin verificarlos. Los endpoints OAuth por defecto del framework y sus rutas efectivas detrás del gateway requieren prueba controlada.

## Hallazgos que afectan a la incorporación de sellers

### 1. Claves y credenciales en el código/configuración

`crosscutting/auth/JwtConfig.java` contiene material de clave privada RSA y está seguido por Git. `AuthorizationServerConfig.java` contiene un secreto de cliente, y los perfiles YAML contienen valores literales de credenciales de base de datos. No se reproducen sus valores aquí ni deben copiarse al portal/NestJS.

Si corresponden a servicios vigentes, planificar rotación de la clave de firma y credenciales con revisión del impacto sobre las aplicaciones y tokens existentes. Sacarlas del código por sí solo no elimina copias previas del historial. NestJS necesitaría únicamente material público para verificar firmas, nunca la clave privada del emisor.

### 2. Alta pública y roles recibidos del cliente

`ResourceServerConfig.java:32` permite POST a `/v1/users` y a `/v1/**`. `UserApi.java:55` recibe un `UserDTO`, y `UserUseCase.java:51` asigna directamente sus roles al nuevo usuario. No se encontraron restricciones administrativas mediante `@Secured`, `@PreAuthorize` o `@RolesAllowed` en las fuentes revisadas.

Esta combinación plantea un riesgo concreto de alta con roles elegidos por quien envía la solicitud. La explotabilidad efectiva debe comprobarse con pruebas aisladas de las cadenas de filtros, JPA y gateway; no se realizaron llamadas al servicio real. El alta de sellers debe ser administrativa o mediante invitación con roles fijados en servidor, sin aceptar privilegios arbitrarios del navegador.

### 3. El estado enabled no se aplica al login

`UserDataProviderImpl.java:50` construye el usuario Spring con los cuatro indicadores booleanos en `true`, incluido enabled, sin usar `Users.enabled`. Deshabilitar la fila podría no impedir nuevas autenticaciones. También debe definirse qué ocurre con tokens ya emitidos tras bloquear un usuario.

### 4. Autenticación general sin autorización suficiente por operación

`SpringSecurityConfig` y `ResourceServerConfig` usan reglas generales de usuario autenticado. `UserApi.updateUser` permite cambiar roles, enabled y contraseña sin un control de administrador o propietario visible en esos métodos. También deben restringirse las lecturas de usuarios: autenticarse no debe permitir enumerar personas ajenas al seller o modificar cuentas de otros.

No se declara esto como comportamiento confirmado del entorno desplegado: controles externos de gateway y el orden efectivo de filtros todavía están PENDIENTES de verificar.

### 5. Flujo OAuth heredado y cliente de navegador

El servicio utiliza el grant `password` y un secreto de cliente estático. No se debe incorporar ese secreto en Angular. Para la integración nueva se recomienda evaluar login central mediante Authorization Code + PKCE, idealmente con OpenID Connect, en un servidor compatible; no está configurado actualmente en esta fuente.

La recomendación vigente OAuth descarta el grant password: [RFC 9700, sección 2.4](https://www.rfc-editor.org/rfc/rfc9700.html#section-2.4). El proyecto heredado Spring Security OAuth terminó su soporte; no confundirlo con todo Spring Security: [anuncio oficial de Spring](https://spring.io/blog/2022/06/01/spring-security-oauth-reaches-end-of-life/).

La modernización debe planificarse para conservar compatibilidad con consumidores actuales; esta revisión no autoriza ni ejecuta una migración.

### 6. Configuración y pruebas pendientes

- La allowlist CORS revisada no incluye el portal en el puerto 4210. También existen anotaciones `@CrossOrigin("*")`; verificar configuración efectiva y acotarla. Un proxy/BFF puede cambiar las necesidades de CORS, no reemplaza autenticación ni autorización.
- Los perfiles revisados tienen `ddl-auto: update` y conexiones configuradas. Por ello no se arrancó el servicio para una revisión de lectura.
- El token enhancer no configura issuer/audience propios para esta plataforma. Comprobar el JWT efectivo y fijar algoritmo permitido, emisor esperado, destinatario/aplicación, expiración y política de claves antes de que NestJS confíe en él.
- Hay logs que incorporan email y respuestas que incluyen mensajes de excepciones de persistencia. Revisar redacción de PII y respuestas seguras.
- No se encontraron fuentes Java en `src/test`. No se ejecutaron build, pruebas de login ni operaciones de administración de usuarios.

## Propuesta de responsabilidades — pendiente de decisión

- **eureka-security:** identidad central, credenciales, bloqueo y ciclo de vida del usuario. Si admite usuarios externos, allí se registrarían las cuentas de las personas de cada seller, con acceso restringido a esta aplicación.
- **Integrador:** entidad comercial seller, relación con tercero/sucursal Siesa, estado operativo, ofertas, pedidos y pertenencia de usuarios al seller. No almacenar contraseñas duplicadas.
- **NestJS:** verificar autenticación y resolver la pertenencia/permisos en servidor para cada consulta o aceptación. No confiar en `X-Demo-Actor`, en un seller ID enviado desde Angular ni en cualquier rol administrativo de otra aplicación.
- **Angular:** iniciar login con el proveedor elegido y mostrar las vistas permitidas. Flujo exacto de sesión/tokens pendiente; no se ha implementado todavía.

Propuesta de vinculación: identificador externo estable de usuario + proveedor/emisor configurado → membresía local de usuario → seller. El claim adicional `id` es candidato a identificador estable, sujeto a confirmar su contrato. No usar email como única clave ni asumir que `code_vendor` representa un cliente mayorista.

Un seller puede tener varios usuarios. Un usuario existente podría recibir acceso al nuevo portal sin recibir acceso administrativo a Eureka; las reglas de las aplicaciones actuales deben auditarse antes de admitir cuentas externas.

## Siguiente paso concreto

1. Identificar revisión desplegada, gateway y aplicaciones consumidoras; confirmar que la administración de usuarios permite separar externos de personal interno.
2. Preparar un ambiente aislado con base ficticia, claves de prueba, sin registro a servicios productivos y sin conexiones reales heredadas.
3. Probar bloqueo de altas/ediciones indebidas, respeto de enabled, aislamiento entre roles/aplicaciones y ausencia de secretos/PII en respuestas.
4. Decidir el plan del proveedor: modernización compatible o servicio de identidad ya disponible. Acordar cliente exclusivo para el portal y contrato de identidad/verificación.
5. Implementar la membresía usuario–seller y sustituir las identidades demo de NestJS, con pruebas de aceptación/lectura entre sellers distintos y operaciones.

**Estado:** revisión completada; reutilización viable con ajustes. Integración, cambios al servicio y acceso externo PENDIENTES, sin modificar el funcionamiento del piloto existente.
