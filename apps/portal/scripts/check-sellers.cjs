// Crea únicamente un seller ficticio y comprueba lectura HTTP local de ERP.
const { chromium } = require('playwright');
const { readFile, mkdir } = require('node:fs/promises');
const assert = require('node:assert/strict');
let stage = 'preparar';
async function main() {
  const accounts = JSON.parse(await readFile('../api/.local-accounts.json', 'utf8'));
  const ops = accounts.find(account => account.email === 'operacion@example.test');
  const browser = await chromium.launch({ headless: true, ...(process.platform === 'win32' ? { channel: 'msedge' } : {}) });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1080 } });
    const errors = []; page.on('pageerror', () => errors.push('Error JavaScript'));
    stage = 'login';
    await page.goto('http://127.0.0.1:4210/login');
    await page.getByLabel('Correo electrónico').fill(ops.email);
    await page.getByLabel('Contraseña', { exact: true }).fill(ops.password);
    await page.getByRole('button', { name: 'Iniciar sesión' }).click();
    await page.waitForURL('**/operations/orders');
    stage = 'abrir sellers';
    await page.getByRole('link', { name: 'Sellers', exact: false }).click();
    await page.getByRole('heading', { name: 'Sellers mayoristas', exact: true }).waitFor();
    const name = `Mayorista ficticio navegador ${Date.now()}`;
    const nit = `TEST-${Date.now()}`;
    stage = 'crear seller con identidad';
    await page.getByLabel('Nombre del mayorista').fill(name);
    await page.getByLabel('NIT del seller', { exact: true }).fill(nit);
    await page.getByRole('button', { name: 'Crear seller', exact: true }).click();
    await page.getByRole('status').filter({ hasText: 'Seller creado' }).waitFor();
    assert.equal(await page.getByLabel('NIT del seller', { exact: true }).inputValue(), '');
    const card = page.getByRole('button').filter({ hasText: name });
    await card.click();
    assert.ok(!(await card.textContent()).includes(nit));
    stage = 'consultar compras con NIT guardado';
    await page.getByLabel('ID del ítem Siesa').fill('1');
    const responsePromise = page.waitForResponse(response => response.url().endsWith('/history-check'));
    await page.getByRole('button', { name: 'Consultar compras del ítem' }).click();
    const response = await responsePromise;
    assert.equal(response.status(), 200);
    assert.deepEqual(response.request().postDataJSON(), { itemId: 1 });
    const result = await response.json();
    assert.equal(result.coverage, 'partial');
    assert.equal(JSON.stringify(result).includes(nit), false);
    await page.getByText('0 variantes encontradas', { exact: true }).waitFor();
    await page.getByText('Una variante ausente no demuestra', { exact: false }).waitFor();
    await mkdir('artifacts', { recursive: true });
    await page.screenshot({ path: 'artifacts/sellers-desktop.png', fullPage: true });
    stage = 'comprobar persistencia y móvil';
    await page.reload();
    await page.getByRole('button').filter({ hasText: name }).waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await page.screenshot({ path: 'artifacts/sellers-mobile.png', fullPage: true });
    await page.getByRole('button', { name: 'Cerrar sesión' }).click();
    await page.waitForURL('**/login');
    assert.deepEqual(errors, []);
    console.log('Correcto: alta de seller con NIT, identidad enmascarada, consulta HTTP desde identidad persistida, recarga y móvil. Solo datos ficticios.');
  } finally { await browser.close(); }
}
main().catch(() => { console.error(`Falló la comprobación de sellers en: ${stage}. Se omiten datos y credenciales.`); process.exitCode = 1; });
