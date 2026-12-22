export function assertLocalDemo(): void {
  if (
    process.env.LOCAL_DEMO_MODE !== "true" ||
    process.env.NODE_ENV === "production"
  ) {
    throw new Error(
      "Esta fase requiere LOCAL_DEMO_MODE=true y no admite producción.",
    );
  }
  for (const key of ["DATABASE_URL", "REDIS_HOST"]) {
    if (!process.env[key]) throw new Error(`Falta configuración: ${key}`);
  }
  const database = new URL(process.env.DATABASE_URL!);
  if (
    !["127.0.0.1", "localhost", "[::1]"].includes(database.hostname) ||
    !["127.0.0.1", "localhost", "::1"].includes(process.env.REDIS_HOST!)
  ) {
    throw new Error(
      "El piloto solo admite PostgreSQL y Redis en el equipo local.",
    );
  }
}
