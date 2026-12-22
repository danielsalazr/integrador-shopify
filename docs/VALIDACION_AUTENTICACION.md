# Validación de autenticación propia — 2026-11-08

## Resultados

- Compilación NestJS y compilación Angular de producción correctas.
- **15 pruebas backend** de lógica, criptografía y API con servicios simulados aprobadas.
- **21 pruebas de integración** con PostgreSQL/Redis aislados aprobadas, incluyendo 11 de autenticación y 10 de asignación.
- **18 pruebas frontend** aprobadas, incluyendo restauración de sesión, logout, CSRF y limpieza de datos al salir.
- Flujo Edge/Playwright aprobado: acceso protegido redirige al login, cuentas de operación/seller con menús distintos, aceptación persistente tras recargar, denegación de vista global al seller y logout efectivo. Revisión visual escritorio y móvil, sin desbordamiento ni excepciones JavaScript.
- Prueba Java aislada aprobada: BCrypt generado por Node validado por Spring Security Crypto `5.2.0.RELEASE`, y BCrypt generado por Spring validado por Node, con texto UTF-8. No se inició Eureka ni se accedió a sus sistemas.

## Casos de seguridad comprobados

- Contraseñas almacenadas mediante hash y salt, sin texto en claro en las tablas de credenciales. BCrypt admite formato directo y `{bcrypt}`; rechaza truncamiento superior a 72 bytes UTF-8.
- Upgrade del formato scrypt transitorio local a BCrypt después de un login válido, sin cambiar la contraseña.
- Token opaco de sesión almacenado solo como hash, cookie HttpOnly y respuestas sin caché.
- Sesión rotada al entrar, revocada al salir y rechazada tras vencer.
- Cuenta deshabilitada o membresía inactiva sin acceso, aunque ya existiera una cookie.
- Roles no modificables mediante body de login o headers de identidad. `X-Demo-Actor` sin cookie devuelve 401.
- Lectura y aceptación de ofertas aisladas por seller. Auditoría de aceptación registra el usuario autenticado.
- Escrituras sin CSRF, con CSRF de otra sesión o desde un origen no permitido rechazadas.
- Límite persistente de intentos, errores de login genéricos y ausencia de autorregistro público.
- Fallo de logout no elimina silenciosamente la identidad del frontend como si el servidor hubiera revocado la sesión.

## Ejecución

Backend:

```powershell
npm test
npm run test:integration
npm run test:spring-compat
```

Frontend:

```powershell
npm test
npm run build
npm run test:e2e
```

Los tests de integración exigen la base **local** `eka_integrator_test` y se ejecutan de forma secuencial para no interferir al reiniciar tablas. La prueba de navegador utiliza cuentas ficticias de `apps/api/.local-accounts.json`, genera pedidos de prueba y deja una oportunidad para revisar el portal; no limpia el histórico del piloto.

Capturas locales: `apps/portal/artifacts/login-desktop.png`, `login-mobile.png`, `persistent-operation-desktop.png` y `persistent-seller-mobile.png`. No se guardaron traces ni capturas de contraseñas en claro.

## Límites

Esta verificación no certifica el servicio Spring desplegado ni implementa SSO/OIDC. La compatibilidad de BCrypt no implica intercambio automático de sesiones o permisos. Administración de cuentas, recuperación de contraseña, MFA, HTTPS y preparación de producción siguen pendientes; ver `AUTENTICACION_LOCAL.md`.

Se conservó el estado previo de `../eureka-security` sin modificar sus fuentes/configuración. No se utilizaron sus claves o credenciales, ni se hicieron escrituras Shopify/Siesa.
