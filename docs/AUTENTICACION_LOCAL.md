# Autenticación propia y compatibilidad futura — 2026-11-08

## Decisiones confirmadas

El usuario prefiere implementar autenticación propia porque otras aplicaciones dependen de `eureka-security`. Solicita mantener compatibilidad para una migración o combinación posterior. No se modificó el proyecto Spring, sus usuarios, claves, bases ni consumidores.

Se implementa login local en NestJS y Angular, conservando el stack confirmado. El esquema separa cuenta, credencial, identidad de acceso y pertenencia a seller. La federación real con Spring sigue PENDIENTE; no se aceptan JWT externos ni se replica el grant OAuth password heredado.

## Compatibilidad concreta

- **Contraseñas nuevas:** BCrypt `$2b$`, coste 12, sin prefijo para ser verificables con el `BCryptPasswordEncoder` directo observado en Eureka. La verificación admite `$2a$`, `$2b$`, `$2y$` y el prefijo `{bcrypt}` de `DelegatingPasswordEncoder`. Para exportar a un encoder delegante deberá añadirse el prefijo adecuado; no confundir ambos formatos de almacenamiento.
- **Límite de BCrypt:** altas locales con al menos 15 caracteres y un máximo de 72 bytes UTF-8, sin truncamiento silencioso. No se prehashea la contraseña, para conservar el formato estándar. El login no modifica mayúsculas, espacios ni normalización Unicode de contraseñas.
- **Formato transitorio:** se conserva lectura del scrypt propio usado al principio de esta implementación. Tras login correcto se rehasha a BCrypt, si cabe en su límite, sin cambiar la contraseña. Este formato scrypt transitorio no se presenta como formato Spring. No se puede convertir un hash sin conocer/verificar la contraseña.
- **Identidad:** `auth_users.id` es el identificador interno estable; `auth_identities(provider, subject)` permite asociar en el futuro una identidad externa al mismo usuario. No hay vinculación automática por email ni confianza en roles externos. Proveedor/emisor y enlace de cuentas deberán validarse expresamente.
- **Seller:** `auth_seller_memberships` relaciona el usuario interno con el seller; admite varias personas en un seller y, en esta fase, un seller por usuario. La asignación de pedidos no depende del proveedor de identidad.
- **Portal:** consume `/api/auth/login`, `/session` y `/logout`. Una integración futura podría establecer la misma sesión tras verificar el proveedor externo, conservando el resto del portal.

No se afirma que las cookies locales sean intercambiables con los JWT de Eureka ni que exista SSO. Migrar contraseñas compatibles no migra IDs, clientes OAuth, políticas de bloqueo, permisos o revocación. Esos contratos se deben acordar antes de activar el modo híbrido.

## Comprobación con Spring

`npm run test:spring-compat` ejecuta una prueba Java aislada con `spring-security-crypto 5.2.0.RELEASE` y `spring-jcl 5.2.0.RELEASE`, descargados desde Maven Central a `apps/api/artifacts/spring-compat` si no existen.

Se comprobó que Java verifica un hash BCrypt generado en Node y Node verifica uno generado por Java, incluida una contraseña ficticia UTF-8. También se verifica un vector público de la documentación de Spring con y sin `{bcrypt}`. No se inicia Spring Boot ni se resuelven credenciales, configuración o BD de Eureka. La versión efectivamente desplegada de Eureka y el login completo externo no se han probado.

Referencias: [BCryptPasswordEncoder](https://docs.spring.io/spring-security/reference/api/java/org/springframework/security/crypto/bcrypt/BCryptPasswordEncoder.html), [formatos PasswordEncoder](https://docs.spring.io/spring-security/reference/features/authentication/password-storage.html), [límite UTF-8 de bcrypt.js](https://github.com/dcodeIO/bcrypt.js).

## Sesiones y controles implementados

- Sesiones opacas de 256 bits; PostgreSQL guarda solo SHA-256 del identificador, no su valor en claro.
- Cookie `eka_session`, HttpOnly, SameSite=Lax, Path=/api y sin Domain; vigencia absoluta de 8 horas definida en PostgreSQL. No se guardan tokens de sesión ni contraseñas en localStorage/sessionStorage.
- La cookie cambia al hacer login y se invalida la sesión anterior presentada por ese navegador. Logout elimina la sesión del servidor y la cookie. Recargar o reiniciar API no reinicia su vigencia.
- GET `/api/auth/session` restaura el usuario y un token CSRF ligado criptográficamente a la sesión. Las escrituras autenticadas exigen `X-CSRF-Token` y origen permitido. Login exige origen permitido; no hay autorregistro público.
- Rol, estado enabled, membresía activa y seller activo se consultan en servidor para cada petición autenticada. El cliente no puede seleccionar su seller o elevar privilegios mediante headers/body.
- `X-Demo-Actor` deja de ser un mecanismo de acceso y no se usa en Angular. Permisos de operación y seller se comprueban en NestJS, además de navegación y menús en Angular.
- Límite persistente de 10 intentos por cuenta y 60 por dirección en una ventana de 15 minutos; incluye intentos exitosos. Los buckets se guardan como hashes, sin email o IP en claro en esa tabla. Con el proxy local todas las conexiones comparten dirección; política de proxy/producción PENDIENTE.
- Error genérico para cuenta desconocida, contraseña incorrecta o acceso deshabilitado; no se imprimen credenciales ni cookies. Respuestas protegidas y de sesión con `Cache-Control: no-store`.
- Auditoría de creación/aceptación de pedidos incluye el ID interno del usuario que realizó la acción. El sistema limpia datos de pedidos en memoria al terminar/cambiar sesión y descarta respuestas antiguas.

Referencias de diseño: [sesiones OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html), [CSRF OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html).

## Alcance local y pendientes

La API mantiene las restricciones del piloto: loopback, servicios PostgreSQL/Redis locales y rechazo de `NODE_ENV=production`. Por utilizar HTTP únicamente en loopback, la cookie actual no lleva Secure. Antes de desplegar se requieren HTTPS, cookie Secure, configuración de orígenes/proxy, revisión de prefijos/nombres de cookie y controles operativos. No se presenta esta fase como despliegue de producción.

No hay aún panel de altas/invitaciones, recuperación/cambio de contraseña, MFA ni integración con identidad externa. Las altas actuales se preparan por CLI con usuarios ficticios. Bloquear usuario/membresía impide peticiones mientras esté deshabilitado; un flujo administrativo de bloqueo/reset deberá revocar también sus sesiones antes de habilitar altas reales. Políticas de reactivación, sesiones simultáneas y auditoría de seguridad detallada quedan PENDIENTES.

La cuenta local no concede permisos en Eureka y no se importaron cuentas reales. No se han realizado operaciones en Shopify o Siesa.

## Acceso al piloto

Tras migrar y cargar sellers ficticios:

```powershell
cd apps/api
npm run build
npm run db:migrate
npm run auth:bootstrap
npm start
```

El bootstrap crea cuentas ficticias de operación y sellers A/B/C. Genera contraseñas aleatorias y las guarda únicamente en `apps/api/.local-accounts.json`, excluido de Git. No las imprime. El comando no cambia contraseñas de cuentas ya existentes. Ese archivo contiene accesos locales y no debe compartirse ni incluirse en ejemplos/logs; guardarlos en un gestor y eliminar el archivo cuando ya no se necesite para el piloto.

Abrir `http://127.0.0.1:4210/login`. No usar una contraseña de Eureka ni introducir cuentas reales para esta prueba. El navegador mantiene separadas las cookies de `localhost` y `127.0.0.1`; usar siempre la misma dirección.
