import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { ValidationPipe } from "@nestjs/common";
import { AppModule } from "./app.module";
import { assertLocalDemo } from "./config";
import { SafeErrorFilter } from "./common/safe-error.filter";

async function bootstrap(): Promise<void> {
  assertLocalDemo();
  const app = await NestFactory.create(AppModule, { rawBody: true, logger: ["log", "warn"] });
  try {
    app.setGlobalPrefix("api");
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        validationError: { target: false, value: false },
      }),
    );
    app.useGlobalFilters(new SafeErrorFilter());
    app.enableShutdownHooks();
    await app.listen(Number(process.env.PORT ?? 3010), "127.0.0.1");
  } catch (error) {
    await app.close();
    throw error;
  }
}

void bootstrap().catch(() => {
  console.error(
    "No se pudo iniciar la API local; comprobar configuración, migraciones y servicios.",
  );
  process.exitCode = 1;
});
