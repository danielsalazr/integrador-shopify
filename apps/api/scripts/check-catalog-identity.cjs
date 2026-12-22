// Comprobación explícita de los tres borradores del piloto; nunca forma parte del test ordinario.
const { chromium } = require('../../portal/node_modules/playwright');
const { readFile, writeFile } = require('node:fs/promises');
const assert = require('node:assert/strict');
const { Database } = require('../dist/src/database/database');
const { ShopifyCatalogClient } = require('../dist/src/integrations/shopify/shopify-catalog.client');
const { identityIdsPreserved } = require('../dist/src/modules/catalog/catalog.identity');
let stage = 'inicio';
async function main() {
  assert.ok(process.argv.includes('--write-dev'), 'Se requiere --write-dev.');
  const db = new Database(), shopify = new ShopifyCatalogClient();
  let browser;
  try {
    const shop = await shopify.inspect();
    assert.equal(shop.development, true);
    assert.equal(shop.domain, 'tienda-prueba-pz4dum8x.myshopify.com');
    const ids = [842, 870, 884];
    const before = [];
    stage = 'respaldo de identidades';
    for (const itemId of ids) {
      const row = (await db.pool.query('SELECT * FROM catalog_products WHERE shop_domain=$1 AND item_id=$2', [shop.domain, itemId])).rows[0];
      assert.ok(row);
      const product = await shopify.find(`eka-siesa-1-${itemId}`);
      assert.equal(product.id, row.product_id);
      assert.ok(['DRAFT','ACTIVE'].includes(product.status));
      before.push({ itemId, mapping: row, product });
    }
    await writeFile('artifacts/catalog-identity-before.json', JSON.stringify(before, null, 2), { flag: 'wx' }).catch(error => { if (error.code !== 'EEXIST') throw error; });
    const accounts = JSON.parse(await readFile('.local-accounts.json', 'utf8'));
    const ops = accounts.find(account => account.email === 'operacion@example.test');
    browser = await chromium.launch({ headless: true, ...(process.platform === 'win32' ? { channel: 'msedge' } : {}) });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1080 } });
    const errors = []; page.on('pageerror', () => errors.push('Error JavaScript'));
    const origin = 'http://127.0.0.1:4210';
    stage = 'login y vista previa';
    await page.goto(`${origin}/login`);
    await page.getByLabel('Correo electrónico').fill(ops.email);
    await page.getByLabel('Contraseña', { exact: true }).fill(ops.password);
    await page.getByRole('button', { name: 'Iniciar sesión' }).click();
    await page.waitForURL('**/operations/orders');
    await page.goto(`${origin}/operations/catalog`);
    await page.getByLabel('Modalidad de carga').selectOption('bulk');
    await page.locator('#catalog-operation').selectOption('identity_upgrade');
    await page.getByLabel('IDs de ítems Siesa').fill(ids.join(','));
    const previewResponse = page.waitForResponse(response => response.url().endsWith('/catalog/preview'));
    await page.getByRole('button', { name: 'Preparar vista previa', exact: true }).click();
    const previewHttp = await previewResponse;
    assert.equal(previewHttp.status(), 201);
    const preview = await previewHttp.json();
    await writeFile('artifacts/catalog-identity-preview.json', JSON.stringify(preview, null, 2));
    assert.equal(preview.entries.length, 3);
    assert.ok(preview.entries.every(entry => entry.state === 'preview' && entry.operation === 'identity_upgrade'));
    assert.equal(preview.entries.reduce((sum, entry) => sum + entry.plan.variants.length, 0), 81);
    stage = 'ejecución desde portal';
    await page.getByRole('button', { name: 'Cargar seleccionados (3)', exact: true }).click();
    const executeResponse = page.waitForResponse(response => response.url().endsWith(`/batches/${preview.id}/execute`));
    await page.getByRole('button', { name: 'Confirmar carga de borradores', exact: true }).click();
    assert.equal((await executeResponse).status(), 200);
    let current;
    for (let attempt = 0; attempt < 60; attempt++) {
      current = await (await page.request.get(`${origin}/api/operations/catalog/batches/${preview.id}`)).json();
      await writeFile('artifacts/catalog-identity-status.json', JSON.stringify(current, null, 2));
      if (current.entries.some(entry => ['failed','conflict','uncertain'].includes(entry.state))) throw new Error('Revisar lote antes de repetir.');
      if (current.entries.every(entry => entry.state === 'succeeded')) break;
      await page.waitForTimeout(1000);
    }
    assert.ok(current.entries.every(entry => entry.state === 'succeeded'));
    stage = 'verificación de IDs, precios, SKU y colores';
    const result = { batchId: preview.id, products: [] };
    for (const old of before) {
      const entry = current.entries.find(value => value.itemId === old.itemId);
      const product = await shopify.find(entry.plan.handle);
      const mappings = shopify.verify(entry.plan, product, old.product.status);
      assert.ok(mappings);
      assert.equal(product.id, old.product.id);
      assert.equal(product.status, old.product.status);
      assert.ok(identityIdsPreserved({ mappings: old.mapping.variants }, mappings));
      for (const row of product.variants.nodes) {
        const previous = old.product.variants.nodes.find(value => value.id === row.id);
        assert.ok(previous);
        assert.equal(row.price, previous.price);
        assert.equal(row.barcode, previous.barcode);
        assert.equal(row.sku, row.barcode);
        assert.match(row.selectedOptions.find(option => option.name === 'Color').value, / \(\d{5}\)$/);
      }
      result.products.push({ itemId: old.itemId, productId: product.id, variants: mappings.length, idsPreserved: true, pricesPreserved: true });
    }
    await page.getByRole('button', { name: 'Consultar lote', exact: true }).click();
    await page.locator('details').first().locator('summary').click();
    await page.screenshot({ path: '../portal/artifacts/catalog-identity-desktop.png', fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await page.screenshot({ path: '../portal/artifacts/catalog-identity-mobile.png', fullPage: true });
    assert.deepEqual(errors, []);
    await writeFile('artifacts/catalog-identity-result.json', JSON.stringify(result, null, 2));
    await page.getByRole('button', { name: 'Cerrar sesión' }).click();
    await page.waitForURL('**/login');
    console.log(JSON.stringify(result));
  } finally { await browser?.close(); await db.close(); }
}
main().catch(() => { console.error(`Falló comprobación en: ${stage}. Revisar artefactos privados y conciliar antes de repetir.`); process.exitCode = 1; });
