// Simulación completa con referencias, histórico y cliente ficticios. No imprime identidades.
const { chromium } = require('playwright');
const { readFile, mkdir } = require('node:fs/promises');
const { createHash, randomUUID } = require('node:crypto');
const assert = require('node:assert/strict');
let stage = 'preparar';
async function main() {
  const accounts = JSON.parse(await readFile('../api/.local-accounts.json', 'utf8'));
  const ops = accounts.find(account => account.email === 'operacion@example.test');
  const origin = 'http://127.0.0.1:4210';
  const browser = await chromium.launch({ headless: true, ...(process.platform === 'win32' ? { channel: 'msedge' } : {}) });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1080 } });
    const errors = []; page.on('pageerror', () => errors.push('Error JavaScript'));
    stage = 'login'; await page.goto(`${origin}/login`);
    await page.getByLabel('Correo electrónico').fill(ops.email);
    await page.getByLabel('Contraseña', { exact: true }).fill(ops.password);
    await page.getByRole('button', { name: 'Iniciar sesión' }).click(); await page.waitForURL('**/operations/orders');
    const { csrfToken } = await (await page.request.get(`${origin}/api/auth/session`)).json();
    const headers = { Origin: origin, 'X-CSRF-Token': csrfToken };
    const stamp = Date.now(), skuA = `SIM-${stamp}-A`, skuB = `SIM-${stamp}-B`, sellerId = randomUUID(), nit = `NIT-${randomUUID().replaceAll('-', '').slice(0, 16)}`;
    stage = 'preparar datos ficticios';
    const createdSeller = await page.request.post(`${origin}/api/operations/sellers`, { headers, data: { registrationId: sellerId, name: `Mayorista simulación ${stamp}`, customerNit: nit } });
    assert.equal(createdSeller.status(), 201);
    const createdOrder = await page.request.post(`${origin}/api/demo/orders`, { headers, data: { externalId: `SIM-${stamp}`, number: `DEMO-SIM-${stamp}`, city: 'Ciudad ficticia', totalCop: 100, lines: [{ sku: skuA, name: 'Referencia ficticia A', quantity: 10 }, { sku: skuB, name: 'Referencia ficticia B', quantity: 1 }] } });
    assert.equal(createdOrder.status(), 201); const { orderId } = await createdOrder.json();
    const orderState = async () => (await (await page.request.get(`${origin}/api/operations/orders`)).json()).orders.find(order => order.id === orderId);
    const before = await orderState();
    const queryHash = createHash('sha256').update(await readFile('../../tools/siesa-query-lab/queries/purchase-history.sql')).digest('hex');
    const data = { truncated: false, source: { query: 'purchase-history', queryHash, capturedAt: new Date().toISOString(), company: '1', operationCenter: '001', months: 6 }, rows: [{ customerNit: nit, itemId: 101, idExt1: '01', idExt2: '', quantityClass511: '1', quantityClass517: '0', lastDateClass511: '2026-11-01' }] };
    stage = 'abrir simulación'; await page.getByRole('link', { name: 'Simulación', exact: false }).click();
    await page.getByLabel('Pedido', { exact: true }).selectOption(orderId);
    await page.getByLabel('Seller', { exact: true }).selectOption(sellerId);
    async function upload() {
      await page.getByLabel('JSON del histórico').setInputFiles({ name: 'historico-ficticio.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)) });
      await page.getByRole('button', { name: 'Importar histórico', exact: true }).click();
      await page.getByRole('status').filter({ hasText: 'Histórico validado' }).waitFor();
    }
    async function evaluate(outcome) {
      const responsePromise = page.waitForResponse(response => response.url().endsWith('/simulation/evaluate'));
      await page.getByRole('button', { name: 'Simular pedido', exact: true }).click();
      const response = await responsePromise; assert.equal(response.status(), 200);
      const result = await response.json(); assert.equal(result.outcome, outcome); assert.equal(result.assignmentChanged, false);
      assert.equal(JSON.stringify(result).includes(nit), false);
      return result;
    }
    stage = 'importar histórico y detectar falta de equivalencias'; await upload(); await evaluate('incomplete');
    async function map(sku, item, ext) {
      await page.getByLabel('SKU Shopify').fill(sku); await page.getByLabel('ID del ítem Siesa').fill(String(item));
      await page.getByLabel('Código extensión 1').fill(ext);
      await page.getByRole('button', { name: 'Guardar equivalencia', exact: true }).click();
      await page.getByRole('status').filter({ hasText: 'Equivalencia guardada' }).waitFor();
    }
    stage = 'mapear referencias y detectar variante ausente'; await map(skuA, 101, '01'); await map(skuB, 202, '02');
    await evaluate('missing_references'); await page.getByRole('heading', { name: 'Referencias faltantes en la muestra', exact: true }).waitFor();
    stage = 'completar muestra y simular candidato'; data.rows.push({ ...data.rows[0], itemId: 202, idExt1: '02' }); data.source.capturedAt = new Date().toISOString();
    await upload(); const candidate = await evaluate('candidate');
    await page.getByRole('heading', { name: 'Candidato simulado', exact: true }).waitFor();
    await mkdir('artifacts', { recursive: true });
    await page.screenshot({ path: 'artifacts/simulation-desktop.png', fullPage: true });
    stage = 'recuperar evidencia tras recargar'; await page.reload();
    const stored = await page.request.get(`${origin}/api/operations/simulation/evaluations/${candidate.id}`); assert.equal(stored.status(), 200);
    const recent = page.getByRole('button').filter({ hasText: `DEMO-SIM-${stamp}` }).filter({ hasText: 'Candidato simulado' });
    await recent.click(); await page.getByRole('heading', { name: 'Candidato simulado', exact: true }).waitFor();
    assert.deepEqual(await orderState(), before);
    await page.setViewportSize({ width: 390, height: 844 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await page.screenshot({ path: 'artifacts/simulation-mobile.png', fullPage: true });
    assert.deepEqual(errors, []);
    await page.getByRole('button', { name: 'Cerrar sesión' }).click(); await page.waitForURL('**/login');
    console.log('Correcto: equivalencias, importación de histórico, tres resultados, evidencia persistida, sin modificar asignación, escritorio y móvil. Datos ficticios.');
  } finally { await browser.close(); }
}
main().catch(() => { console.error(`Falló simulación en: ${stage}. Se omiten datos y credenciales.`); process.exitCode = 1; });
