# Comprobación HTTP de histórico ERP — 2026-11-09

## Autorización y aislamiento

El usuario agregó `../eureka-erp-integration` y autorizó intentar ejecutarlo y consumir su consulta existente. Se conserva su código intacto. Cualquier cambio futuro debe hacerse en **una rama nueva creada desde `AIIntegration`**, nunca directamente sobre esa rama. No se creó rama porque no se requirieron cambios de código/configuración en ERP.

Esta prueba es una excepción explícita de evaluación respecto a la vía Conecta prevista: el integrador consume HTTP del servicio ERP existente, cuyo código ya realiza la consulta SQL. NestJS no incorpora conexión, credenciales ni driver SQL Server. No se sustituye todavía Conecta ni se conecta este diagnóstico a candidaturas.

## Interfaz encontrada

`GET http://127.0.0.1:9001/v1/items/top-variants`

Parámetros: `customerNit`, `itemId`, `top` (predeterminado 5; el caso de uso limita a 1–20).

Respuesta: lista con `customerNit`, `itemId`, `idExt1`, `extension1`, `idExt2`, `extension2`. La clave de variante debe usar **códigos** `idExt1`/`idExt2`; las descripciones no sustituyen esos identificadores.

Archivos inspeccionados en ERP: `ItemsApi`, `ItemsUseCase`, `ItemsProviderImpl`, `ItemActiveRepository`, `CustomerTopItemVariantProjection`, configuración de datasource y arranque. No se añaden endpoints.

## Límites de negocio de la consulta actual

- Compañía 1 y centro de operación `001`, últimos seis meses, hasta el día actual del servidor SQL.
- Estados 4/5 y clases documentales 511/517: su significado y tratamiento de devoluciones requieren validación comercial.
- El `HAVING` exige suma positiva de cantidad de clase 511; no resta explícitamente la clase 517. El orden usa suma de todas las filas filtradas. No asumir que representa compra neta después de devoluciones.
- Máximo 20 variantes por cliente e ítem, sin paginación ni desempate único. Una variante que no aparece **no demuestra ausencia de compras**.
- No informa unidad ni sucursal ni fecha/documento de respaldo. No equivale al histórico completo ni a inventario actual.

Los seis meses, centro y tope son condiciones observadas del endpoint, **no nuevas reglas aprobadas para los sellers**. El diagnóstico devuelve `coverage: partial` incluso con lista vacía o menos de 20 resultados. Antes de usarlo para asignar pedidos faltan alcance acordado, completitud y homologaciones SKU/ítem/extensiones/unidad.

## Arranque sin editar ERP

El JAR existente era anterior al endpoint: se comprobó que no contenía `top-variants`. Se generó uno nuevo con Gradle Wrapper 4.10.3 y Java 8 instalado. La propiedad local `org.gradle.java.home` apuntaba a un JDK ausente; se sobreescribió solo por argumento:

```powershell
# Desde la raíz de integrador shopify
& 'C:/Program Files/Eclipse Adoptium/jdk-8.0.462.8-hotspot/bin/java.exe' `
  '-Dorg.gradle.java.home=C:/Program Files/Eclipse Adoptium/jdk-8.0.462.8-hotspot' `
  -cp '../eureka-erp-integration/gradle/wrapper/gradle-wrapper.jar' `
  org.gradle.wrapper.GradleWrapperMain -p '../eureka-erp-integration' bootJar --no-daemon --console=plain
```

Arranque del JAR compilado con perfil local existente, usando sus credenciales sin copiarlas al integrador:

```powershell
& 'C:/Program Files/Eclipse Adoptium/jdk-8.0.462.8-hotspot/bin/java.exe' `
  -jar '../eureka-erp-integration/build/libs/eureka-erp-integration-1.0-local-SNAPSHOT.jar' `
  '--server.address=127.0.0.1' '--server.port=9001' `
  '--eureka.client.enabled=false' '--unoee.soap.import.enabled=false' `
  '--spring.jpa.hibernate.ddl-auto=none' '--spring.datasource.db-ebusiness.read-only=true' `
  '--spring.datasource.db-ebusiness.maximum-pool-size=2' '--spring.datasource.db-ebusiness.minimum-idle=0' `
  '--logging.level.org.hibernate.SQL=OFF' '--logging.level.org.hibernate.type.descriptor.sql=OFF'
```

No se registró en Eureka, no se invocó SOAP ni endpoints de escritura. El modo read-only del pool es una indicación al driver, no reemplaza permisos de base de datos. El servicio se mantiene en loopback; no exponer este diagnóstico sin autenticación/controles adicionales.

## Consumidor del integrador

`apps/api/src/integrations/erp-history/erp-history.client.ts` valida parámetros, respuesta y pertenencia cliente/ítem; conserva códigos de extensiones y descarta NIT del resultado normalizado. GET con timeout 15 s, sin reintentos ni redirecciones. Solo permite URL HTTP de loopback. Errores redactados: no propaga URL con NIT ni respuesta del ERP a consola.

Desde `apps/api`:

```powershell
npm run check:erp-history
```

Sin variables privadas usa cliente ficticio e ítem 1. Tras la aclaración del usuario, el NIT pertenece al seller y se persiste al registrarlo; no se usa un NIT global. Para consultar uno guardado, establecer `ERP_HISTORY_SELLER_ID` y `ERP_HISTORY_ITEM_ID` en `apps/api/.env` ignorado, o usar Operación → Sellers. URL opcional `ERP_HISTORY_BASE_URL`, predeterminada `http://127.0.0.1:9001`. No poner datos reales en ejemplos, argumentos del terminal ni documentos versionados. Ver `REGISTRO_SELLERS.md`.

La salida muestra solo éxito, cantidad de variantes, alcance parcial y si se alcanzó el tope. No imprime cliente, guía, extensiones ni respuesta íntegra. No escribe en tablas del integrador ni cambia elegibilidad de sellers.

## Resultado de ejecución

- Compilación ERP correcta; JAR actualizado contiene endpoint y consulta.
- Servicio iniciado en loopback, puerto 9001.
- GET con cliente ficticio e ítem 1: **HTTP 200, lista vacía**. Comprueba ejecución de la consulta, no un caso positivo con compras conocidas.
- GET sin parámetro obligatorio devuelve **HTTP 500** en el manejo actual de errores de ERP; se documenta el comportamiento y no se modifica el proyecto. El consumidor valida parámetros antes de solicitar.
- Pruebas del adaptador con respuestas simuladas: codificación de parámetros, pertenencia cliente/ítem, variantes, alcance parcial, top, hosts permitidos y errores sin datos sensibles.
- Caso positivo conocido pendiente de cliente/ítem proporcionados mediante configuración privada.
