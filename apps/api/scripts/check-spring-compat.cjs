const { mkdir, access, writeFile } = require("node:fs/promises");
const { resolve, delimiter } = require("node:path");
const { execFileSync } = require("node:child_process");
const assert = require("node:assert/strict");
const {
  hashPassword,
  verifyPassword,
} = require("../dist/src/modules/auth/password");
async function main() {
  const folder = resolve("artifacts/spring-compat");
  await mkdir(folder, { recursive: true });
  const modules = [
    [
      "org/springframework/security/spring-security-crypto/5.2.0.RELEASE",
      "spring-security-crypto-5.2.0.RELEASE.jar",
    ],
    [
      "org/springframework/spring-jcl/5.2.0.RELEASE",
      "spring-jcl-5.2.0.RELEASE.jar",
    ],
  ];
  const files = [];
  for (const [module, name] of modules) {
    const file = resolve(folder, name);
    files.push(file);
    try {
      await access(file);
    } catch {
      const response = await fetch(
        `https://repo.maven.apache.org/maven2/${module}/${name}`,
      );
      if (!response.ok)
        throw new Error("No fue posible preparar las librerías de prueba.");
      await writeFile(file, Buffer.from(await response.arrayBuffer()));
    }
  }
  const password = "Compatibilidad-ficticia-é-2026";
  const local = await hashPassword(password);
  const input =
    [password, local]
      .map((value) => Buffer.from(value, "utf8").toString("base64"))
      .join("\n") + "\n";
  const output = execFileSync(
    "java",
    [
      "--class-path",
      files.join(delimiter),
      "test/compatibility/SpringPasswordCompatibility.java",
    ],
    { input, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] },
  );
  const spring = Buffer.from(output.trim(), "base64").toString("utf8");
  assert.equal(await verifyPassword(password, spring), true);
  assert.equal(await verifyPassword(password, `{bcrypt}${spring}`), true);
  console.log(
    "Correcto: BCrypt Node → Spring Security Crypto 5.2.0 y Spring → Node, incluido UTF-8.",
  );
}
main().catch(() => {
  console.error(
    "Falló la compatibilidad aislada. Verificar Java 11+ y acceso a Maven Central. No se muestran contraseñas ni hashes.",
  );
  process.exitCode = 1;
});
