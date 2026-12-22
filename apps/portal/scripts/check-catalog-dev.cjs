// Prueba explícita contra tienda Shopify de desarrollo: crea tres productos BORRADOR.
// Nunca ejecutar como parte del test ordinario. No imprime credenciales ni respuestas completas.
const { chromium } = require('playwright');
const { readFile, mkdir, writeFile } = require('node:fs/promises');
const assert = require('node:assert/strict');
let stage = 'comprobar modo';
async function main() {
  assert.ok(process.argv.includes('--write-dev'), 'Esta prueba requiere --write-dev.');
  const accounts = JSON.parse(await readFile('../api/.local-accounts.json', 'utf8'));
  const ops = accounts.find(account => account.email === 'operacion@example.test');
  const sample = JSON.parse(await readFile('../api/artifacts/catalog-sample.json', 'utf8'));
  assert.equal(sample.chosen.length, 3);
  const browser = await chromium.launch({ headless: true, ...(process.platform === 'win32' ? { channel: 'msedge' } : {}) });
  const origin = 'http://127.0.0.1:4210';
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1080 } });
    const errors = []; page.on('pageerror', () => errors.push('Error JavaScript'));
    stage = 'login'; await page.goto(`${origin}/login`);
    await page.getByLabel('Correo electrónico').fill(ops.email); await page.getByLabel('Contraseña', { exact: true }).fill(ops.password);
    await page.getByRole('button', { name: 'Iniciar sesión' }).click(); await page.waitForURL('**/operations/orders');
    stage = 'comprobar tienda desde portal'; await page.getByRole('link', { name: 'Catálogo Shopify', exact: false }).click();
    await page.getByRole('heading', { name: 'Catálogo Shopify', exact: true }).waitFor();
    await page.getByRole('button', { name: 'Comprobar conexión', exact: true }).click();
    await page.getByText('Tienda de desarrollo verificada', { exact: false }).waitFor();
    async function prepare(mode, ids) {
      await page.getByLabel('Modalidad de carga').selectOption(mode);
      await page.getByLabel('IDs de ítems Siesa').fill(ids.join(','));
      const responsePromise = page.waitForResponse(response => response.url().endsWith('/catalog/preview'));
      await page.getByRole('button', { name: 'Preparar vista previa', exact: true }).click();
      const response = await responsePromise; assert.equal(response.status(), 201);
      const batch = await response.json();
      await page.getByRole('heading', { name: 'Vista previa y resultados del lote', exact: true }).waitFor();
      return batch;
    }
    async function execute(batch, count) {
      await page.getByRole('button', { name: `Cargar seleccionados (${count})`, exact: true }).click();
      const responsePromise = page.waitForResponse(response => response.url().endsWith(`/batches/${batch.id}/execute`));
      await page.getByRole('button', { name: 'Confirmar carga de borradores', exact: true }).click();
      const response = await responsePromise; assert.equal(response.status(), 200);
      for (let attempt = 0; attempt < 60; attempt++) {
        const current = await (await page.request.get(`${origin}/api/operations/catalog/batches/${batch.id}`)).json();
        if (current.entries.some(entry => ['failed', 'conflict', 'uncertain'].includes(entry.state))) {
          await writeFile('artifacts/catalog-dev-status.json', JSON.stringify(current, null, 2));
          throw new Error('Carga pendiente de revisión.');
        }
        if (current.entries.filter(entry => entry.state === 'succeeded').length === count) {
          await page.getByRole('button', { name: 'Consultar lote', exact: true }).click();
          await page.locator('.catalog-entry .tag').filter({ hasText: 'Borrador verificado' }).first().waitFor();
          return current;
        }
        await page.waitForTimeout(1000);
      }
      throw new Error('Tiempo de comprobación agotado.');
    }
    await mkdir('artifacts', { recursive: true });
    stage = 'carga unitaria real'; const singlePreview = await prepare('single', [sample.chosen[0].itemId]);
    const single = await execute(singlePreview, 1);
    stage = 'carga masiva real';
    const rejected = sample.checked.find(item => !item.valid)?.itemId;
    const ids = sample.chosen.slice(1).map(item => item.itemId); if (rejected) ids.push(rejected);
    const bulkPreview = await prepare('bulk', ids);
    if (rejected) assert.equal(bulkPreview.entries.find(entry => entry.itemId === rejected).state, 'invalid');
    const bulk = await execute(bulkPreview, 2);
    stage = 'comprobar recarga y móvil';
    await page.screenshot({ path: 'artifacts/catalog-desktop.png', fullPage: true });
    await page.reload(); await page.getByRole('heading', { name: 'Lotes recientes', exact: true }).waitFor();
    const overview = await (await page.request.get(`${origin}/api/operations/catalog`)).json(); assert.ok(overview.batches.some(batch => batch.id === bulk.id));
    await page.getByRole('button').filter({ hasText: 'Lista 001' }).first().click();
    await page.getByRole('heading', { name: 'Vista previa y resultados del lote', exact: true }).waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await page.screenshot({ path: 'artifacts/catalog-mobile.png', fullPage: true });
    assert.deepEqual(errors, []);
    const result = { domain: overview.domain, singleBatch: single.id, bulkBatch: bulk.id, products: [...single.entries, ...bulk.entries].filter(entry => entry.state === 'succeeded').map(entry => ({ itemId: entry.itemId, productId: entry.productId, variants: entry.plan.variants.length })), blockedItems: bulk.entries.filter(entry => entry.state === 'invalid').map(entry => entry.itemId) };
    await writeFile('artifacts/catalog-dev-result.json', JSON.stringify(result, null, 2));
    await page.getByRole('button', { name: 'Cerrar sesión' }).click(); await page.waitForURL('**/login');
    console.log(JSON.stringify(result));
  } finally { await browser.close(); }
}
main().catch(() => { console.error(`Falló prueba Shopify de desarrollo en: ${stage}. Se omiten credenciales; revisar el lote antes de repetir.`); process.exitCode = 1; });
