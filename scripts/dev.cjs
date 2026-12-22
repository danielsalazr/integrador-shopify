/* Arranque local sin dependencias del paquete raíz ni escrituras de prueba en Siesa. */
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const { parseEnv } = require('node:util');

const root = path.resolve(__dirname, '..');
const api = path.join(root, 'apps', 'api');
const portal = path.join(root, 'apps', 'portal');
const children = new Set();
const checking = process.argv.includes('--check');
let stopping = false;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const say = message => console.log(`[EKA] ${message}`);

function run(command, args, cwd = root, quiet = false) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, stdio: quiet ? 'ignore' : 'inherit', windowsHide: true });
    children.add(child);
    child.once('error', () => { children.delete(child); reject(new Error('No se pudo ejecutar un requisito del arranque. Comprueba Node, npm y Docker Desktop.')); });
    child.once('exit', code => {
      children.delete(child);
      if (code === 0) resolve();
      else reject(new Error('Un paso del arranque falló. Revisa el mensaje anterior; no se iniciarán más servicios.'));
    });
  });
}

async function stop(code = 0, graceful = false) {
  if (stopping) return;
  stopping = true;
  say('Deteniendo API y portal. PostgreSQL, Redis y sus datos se conservan.');
  if (graceful && children.size) {
    // Ctrl+C llega también a los procesos de consola: dar tiempo a los hooks de NestJS.
    await Promise.race([
      Promise.all([...children].map(child => child.exitCode !== null || child.signalCode !== null ? Promise.resolve() : new Promise(resolve => child.once('exit', resolve)))),
      sleep(10000),
    ]);
  }
  await Promise.all([...children].map(child => new Promise(resolve => {
    if (!child.pid || child.exitCode !== null || child.signalCode !== null) return resolve();
    if (process.platform === 'win32') {
      // Solo terminar los árboles de procesos iniciados por este comando.
      const killer = spawn('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
      killer.once('error', resolve); killer.once('exit', resolve);
    } else { child.kill('SIGTERM'); resolve(); }
  })));
  process.exit(code);
}
process.on('SIGINT', () => void stop(0, true));
process.on('SIGTERM', () => void stop(0, true));

async function assertPortFree(port) {
  await new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', () => reject(new Error(`El puerto ${port} está ocupado. Detén la instancia anterior antes de ejecutar npm run dev.`)));
    server.listen(port, '127.0.0.1', () => server.close(resolve));
  });
}

function localConfiguration() {
  const [major, minor] = process.versions.node.split('.').map(Number);
  if (!((major === 22 && minor >= 12) || major === 24)) throw new Error('Usa Node 22.12 o superior de la rama 22, o Node 24.');
  const filename = path.join(api, '.env');
  if (!fs.existsSync(filename)) {
    if (checking) { say('Falta apps/api/.env; el arranque lo creará desde .env.example.'); return; }
    fs.copyFileSync(path.join(api, '.env.example'), filename, fs.constants.COPYFILE_EXCL);
    say('Creado apps/api/.env para desarrollo local. No se sobrescriben configuraciones existentes.');
  }
  let settings;
  try { settings = { ...parseEnv(fs.readFileSync(filename, 'utf8')), ...process.env }; }
  catch { throw new Error('No se pudo leer la configuración privada de apps/api/.env.'); }
  if (settings.LOCAL_DEMO_MODE !== 'true' || settings.NODE_ENV === 'production') throw new Error('Este comando requiere LOCAL_DEMO_MODE=true y entorno de desarrollo.');
  if (String(settings.PORT || '3010') !== '3010') throw new Error('El proxy del portal requiere la API local en PORT=3010.');
  let database;
  try { database = new URL(settings.DATABASE_URL); } catch { throw new Error('Configura DATABASE_URL local en apps/api/.env.'); }
  if (!['localhost', '127.0.0.1', '[::1]'].includes(database.hostname) || !['localhost', '127.0.0.1', '::1'].includes(settings.REDIS_HOST))
    throw new Error('El arranque solo permite PostgreSQL y Redis locales.');
}

async function ensureDocker() {
  try { await run('docker', ['compose', 'version'], root, true); }
  catch { throw new Error('Instala Docker Desktop con Docker Compose antes de iniciar el proyecto.'); }
  try { await run('docker', ['info', '--format', '{{.ServerVersion}}'], root, true); return; }
  catch { /* Intentar iniciar Docker Desktop en Windows sin abrir otra terminal. */ }
  const desktop = path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Docker', 'Docker', 'Docker Desktop.exe');
  if (checking || process.platform !== 'win32' || !fs.existsSync(desktop)) throw new Error('Docker no está disponible. Inicia Docker Desktop y vuelve a ejecutar el comando.');
  say('Iniciando Docker Desktop; esperando el motor de contenedores...');
  const launcher = spawn(desktop, [], { stdio: 'ignore', windowsHide: true, detached: true });
  launcher.on('error', () => {}); launcher.unref();
  for (let attempt = 0; attempt < 45; attempt++) {
    await sleep(2000);
    try { await run('docker', ['info', '--format', '{{.ServerVersion}}'], root, true); return; }
    catch { if (attempt % 10 === 9) say('Docker todavía está iniciando...'); }
  }
  throw new Error('Docker no quedó disponible. Revisa Docker Desktop y vuelve a ejecutar npm run dev.');
}

async function dependencies(folder, entry) {
  if (fs.existsSync(path.join(folder, entry))) return;
  const npmCli = process.env.npm_execpath;
  if (!npmCli || !fs.existsSync(npmCli)) throw new Error('Inicia desde la raíz con npm run dev para instalar las dependencias faltantes.');
  const npxCli = path.join(path.dirname(npmCli), 'npx-cli.js');
  if (!fs.existsSync(npxCli)) throw new Error('La instalación de npm no incluye npx; repara Node/npm antes de continuar.');
  say(`Instalando dependencias de ${path.relative(root, folder)} con npm 11.6.2...`);
  // Se conserva la versión de npm validada para los lockfiles de ambas aplicaciones.
  await run(process.execPath, [npxCli, '--yes', 'npm@11.6.2', 'ci'], folder);
}

function start(name, args, cwd) {
  const child = spawn(process.execPath, args, { cwd, stdio: 'inherit', windowsHide: true });
  children.add(child);
  child.once('error', () => { console.error(`[EKA] No se pudo iniciar ${name}.`); void stop(1); });
  child.once('exit', code => {
    children.delete(child);
    if (!stopping) { console.error(`[EKA] ${name} terminó (${code ?? 'señal'}). Se detendrá el otro proceso.`); void stop(code || 1); }
  });
  return child;
}

async function waitHttp(url, accept, timeout = 90000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline && !stopping) {
    try {
      const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(2000) });
      await response.body?.cancel();
      if (accept(response.status)) return;
    } catch { /* El servicio puede seguir compilando o iniciando. */ }
    await sleep(500);
  }
  throw new Error('Los servicios no quedaron disponibles. Revisa los mensajes de API y Angular.');
}

async function main() {
  if (process.argv.slice(2).some(arg => arg !== '--check')) throw new Error('Argumento no reconocido. Usa npm run dev o npm run dev:check.');
  localConfiguration();
  await Promise.all([assertPortFree(3010), assertPortFree(4210)]);
  await ensureDocker();
  if (checking) { say('Requisitos listos: Node, Docker y puertos 3010/4210 disponibles.'); return; }
  await dependencies(api, 'node_modules/typescript/bin/tsc');
  await dependencies(portal, 'node_modules/@angular/cli/bin/ng.js');
  say('Levantando PostgreSQL y Redis, sin borrar volúmenes...');
  await run('docker', ['compose', 'up', '-d', '--wait', '--wait-timeout', '120', 'postgres', 'redis']);
  say('Compilando API y aplicando migraciones locales...');
  await run(process.execPath, ['node_modules/typescript/bin/tsc', '-p', 'tsconfig.json'], api);
  await run(process.execPath, ['--env-file=.env', 'dist/src/database/migrate.js'], api);
  say('Iniciando API en 3010...');
  start('API', ['--env-file=.env', 'dist/src/main.js'], api);
  await waitHttp('http://127.0.0.1:3010/api/auth/session', status => status === 401 || status === 200);
  say('Iniciando Angular en 4210...');
  start('Portal', ['node_modules/@angular/cli/bin/ng.js', 'serve', '--host=127.0.0.1', '--port=4210'], portal);
  await waitHttp('http://127.0.0.1:4210/', status => status === 200);
  say('Proyecto listo: http://127.0.0.1:4210/login');
  say('API: http://127.0.0.1:3010/api | Detener aplicación: Ctrl+C');
  say('Se respetan las programaciones guardadas. Los adaptadores ERP configurados se ejecutan por separado.');
}
main().catch(error => { if (!stopping) { console.error(`[EKA] ${error.message}`); void stop(1); } });
