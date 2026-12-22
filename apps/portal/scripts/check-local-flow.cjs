// Flujo completo local. No imprime credenciales ni contenido de sesiones.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { readFile, mkdir } = require('node:fs/promises');
const sharp = require('../../api/node_modules/sharp');
let stage = 'preparar servicios';
async function main() {
  const accounts = JSON.parse(await readFile('../api/.local-accounts.json', 'utf8'));
  const seller = accounts.find((account) => account.email === 'seller-a@example.test');
  const ops = accounts.find((account) => account.email === 'operacion@example.test');
  assert.ok(seller && ops, 'Preparar las cuentas locales con auth:bootstrap.');
  const origin = 'http://127.0.0.1:4210';
  const run = Date.now();
  let nextId = 0;
  const browser = await chromium.launch({
    headless: true,
    ...(process.platform === 'win32' ? { channel: 'msedge' } : {}),
  });
  try {
    const opsPage = await browser.newPage({ viewport: { width: 1440, height: 1080 } });
    const sellerPage = await browser.newPage({ viewport: { width: 1440, height: 1080 } });
    const errors = [];
    for (const page of [opsPage, sellerPage])
      page.on('pageerror', () => errors.push('Error de JavaScript'));
    await mkdir('artifacts', { recursive: true });
    async function login(page, account) {
      await page.getByLabel('Correo electrónico').fill(account.email);
      await page.getByLabel('Contraseña', { exact: true }).fill(account.password);
      await page.getByRole('button', { name: 'Iniciar sesión' }).click();
      await page.waitForURL(
        `**/${account.role === 'operations' ? 'operations/orders' : 'seller/opportunities'}`,
      );
    }
    await sellerPage.goto(`${origin}/seller/orders`);
    await sellerPage.waitForURL('**/login');
    await sellerPage.screenshot({ path: 'artifacts/login-desktop.png', fullPage: true });
    await opsPage.goto(`${origin}/login`);
    stage = 'login de operación';
    await login(opsPage, ops);
    assert.equal(await opsPage.getByRole('link', { name: 'Mis pedidos', exact: true }).count(), 0);
    const authResponse = await opsPage.request.get(`${origin}/api/auth/session`);
    assert.equal(authResponse.status(), 200);
    const { csrfToken } = await authResponse.json();
    const headers = { Origin: origin, 'X-CSRF-Token': csrfToken };
    async function offerToSeller() {
      for (let i = 0; i < 3; i++) {
        const number = `DEMO-BROWSER-${run}-${nextId++}`;
        const created = await opsPage.request.post(`${origin}/api/demo/orders`, {
          headers,
          data: {
            externalId: number,
            number,
            city: 'Ciudad de prueba',
            totalCop: 96000,
            lines: [{ sku: 'DEMO-001', name: 'Referencia ficticia', quantity: 2 }],
          },
        });
        assert.equal(created.status(), 201);
        const { orderId } = await created.json();
        const list = await opsPage.request.get(`${origin}/api/operations/orders`);
        const snapshot = await list.json();
        if (snapshot.orders.find((order) => order.id === orderId)?.sellerId === 'seller-demo')
          return number;
      }
      throw new Error('Revisar sellers de prueba.');
    }
    const number = await offerToSeller();
    stage = 'login del seller';
    await login(sellerPage, seller);
    assert.equal(
      await sellerPage.getByRole('link', { name: 'Vista global', exact: true }).count(),
      0,
    );
    const cookie = (await sellerPage.context().cookies()).find(
      (cookie) => cookie.name === 'eka_session',
    );
    assert.ok(cookie?.httpOnly);
    const card = sellerPage.locator('.order-card').filter({ hasText: number });
    stage = 'aceptar oportunidad';
    await card.getByRole('button', { name: 'Revisar y aceptar' }).click();
    const accepted = sellerPage.waitForResponse(
      (response) => response.url().includes('/accept') && response.request().method() === 'POST',
    );
    await card.getByRole('button', { name: 'Confirmar disponibilidad y aceptar' }).click();
    assert.equal((await accepted).status(), 200);
    await sellerPage.locator('.feedback').filter({ hasText: 'quedó guardada' }).waitFor();
    await sellerPage.getByRole('link', { name: 'Mis pedidos', exact: true }).click();
    await sellerPage.locator('.order-card').filter({ hasText: number }).waitFor();
    await sellerPage.reload();
    await sellerPage.locator('.order-card').filter({ hasText: number }).waitFor();
    assert.equal(
      (
        await sellerPage.request.get(`${origin}/api/operations/orders`, {
          headers: { 'X-Demo-Actor': 'operations' },
        })
      ).status(),
      403,
    );
    await opsPage.reload();
    stage = 'consultar vista global';
    const row = opsPage.locator('tbody tr').filter({ hasText: number });
    await row.waitFor();
    assert.ok((await row.textContent()).includes('Por despachar'));
    stage = 'abrir detalle de despacho';
    await sellerPage
      .locator('.order-card')
      .filter({ hasText: number })
      .getByRole('link', { name: 'Gestionar despacho' })
      .click();
    await sellerPage.getByRole('heading', { name: number, exact: true }).waitFor();
    stage = 'rellenar borrador';
    const quantities = sellerPage.getByRole('spinbutton');
    await quantities.first().waitFor();
    for (const field of await quantities.all()) await field.fill(await field.getAttribute('max'));
    stage = 'guardar borrador';
    await sellerPage.getByRole('button', { name: 'Guardar borrador', exact: true }).click();
    await sellerPage.getByRole('status').filter({ hasText: 'Borrador guardado' }).waitFor();
    const image = await sharp({
      create: { width: 64, height: 32, channels: 3, background: '#004a8e' },
    })
      .png()
      .toBuffer();
    stage = 'confirmar despacho con evidencias pendientes';
    await sellerPage.getByText('Información del despacho incompleta', { exact: true }).waitFor();
    stage = 'abrir confirmación con advertencia';
    await sellerPage.getByRole('button', { name: 'Confirmar despacho', exact: true }).click();
    stage = 'verificar advertencia de confirmación';
    await sellerPage.locator('.confirm-panel .shipment-warning').waitFor();
    stage = 'enviar confirmación incompleta';
    const confirmResponse = sellerPage.waitForResponse((response) => response.url().endsWith('/shipment/confirm') && response.request().method() === 'POST');
    await sellerPage
      .getByRole('button', { name: 'Registrar despacho completo', exact: true })
      .click();
    stage = 'esperar confirmación incompleta';
    const confirmed = await confirmResponse;
    assert.equal(confirmed.status(), 200, `Confirmación HTTP ${confirmed.status()}`);
    await sellerPage.getByRole('status').filter({ hasText: 'Despacho registrado' }).waitFor();
    stage = 'recargar despacho confirmado';
    await sellerPage.reload();
    await sellerPage.getByRole('button', { name: 'Actualizar información', exact: true }).waitFor();
    assert.equal(await sellerPage.getByRole('spinbutton').first().isDisabled(), true);
    await sellerPage.getByText('Información del despacho incompleta', { exact: true }).waitFor();
    stage = 'completar registro desde el histórico';
    await sellerPage.getByRole('link', { name: 'Histórico', exact: true }).click();
    await sellerPage.locator('.order-card').filter({ hasText: number }).getByRole('link', { name: 'Ver relación y evidencias' }).click();
    await sellerPage.getByLabel('Transportista', { exact: false }).fill('Transportista de prueba');
    await sellerPage.getByLabel('Número de guía', { exact: false }).fill('GUIA-FICTICIA-E2E');
    await sellerPage.getByRole('button', { name: 'Actualizar información', exact: true }).click();
    await sellerPage.getByRole('status').filter({ hasText: 'Información del despacho actualizada' }).waitFor();
    stage = 'subir fotografía después de confirmar';
    await sellerPage.locator('#shipment-photo').setInputFiles({ name: 'foto-ficticia.png', mimeType: 'image/png', buffer: image });
    await sellerPage.getByRole('button', { name: 'Subir fotografía', exact: true }).click();
    await sellerPage.getByRole('status').filter({ hasText: 'Fotografía guardada' }).waitFor();
    await sellerPage.getByAltText('Fotografía del despacho de este pedido').evaluate((image) => image.decode());
    assert.equal(await sellerPage.getByText('Información del despacho incompleta', { exact: true }).count(), 0);
    await sellerPage.reload();
    await sellerPage.getByAltText('Fotografía del despacho de este pedido').waitFor();
    assert.equal(
      await sellerPage.getByRole('button', { name: 'Guardar borrador', exact: true }).count(),
      0,
    );
    await sellerPage.setViewportSize({ width: 390, height: 844 });
    assert.ok(
      await sellerPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    );
    await sellerPage.screenshot({ path: 'artifacts/shipment-seller-mobile.png', fullPage: true });
    await sellerPage.setViewportSize({ width: 1440, height: 1080 });
    stage = 'consultar histórico y evidencias';
    await sellerPage.getByRole('link', { name: 'Histórico', exact: true }).click();
    await sellerPage.locator('.order-card').filter({ hasText: number }).waitFor();
    await opsPage.reload();
    await row.waitFor();
    assert.ok((await row.textContent()).includes('Despachado'));
    await opsPage.screenshot({
      path: 'artifacts/persistent-operation-desktop.png',
      fullPage: true,
    });
    await row.getByRole('link', { name: 'Ver evidencias', exact: true }).click();
    await opsPage.getByAltText('Fotografía del despacho de este pedido').waitFor();
    await opsPage
      .getByAltText('Fotografía del despacho de este pedido')
      .evaluate((image) => image.decode());
    assert.equal(
      await opsPage.getByRole('button', { name: 'Confirmar despacho', exact: true }).count(),
      0,
    );
    await opsPage.screenshot({ path: 'artifacts/shipment-operation-desktop.png', fullPage: true });
    await opsPage.goto(`${origin}/operations/orders`);
    await offerToSeller(); // Deja una oportunidad ficticia vigente para revisar el portal.
    await sellerPage.goto(`${origin}/seller/opportunities`);
    await sellerPage.locator('.alert-orb').waitFor();
    await sellerPage.setViewportSize({ width: 390, height: 844 });
    assert.ok(
      await sellerPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    );
    await sellerPage.screenshot({ path: 'artifacts/persistent-seller-mobile.png', fullPage: true });
    await sellerPage.getByRole('button', { name: 'Cerrar sesión' }).click();
    await sellerPage.waitForURL('**/login');
    assert.equal((await sellerPage.request.get(`${origin}/api/seller/orders`)).status(), 401);
    await sellerPage.screenshot({ path: 'artifacts/login-mobile.png', fullPage: true });
    await opsPage.getByRole('button', { name: 'Cerrar sesión' }).click();
    await opsPage.waitForURL('**/login');
    assert.deepEqual(errors, []);
    console.log(
      'Correcto: login, aceptación, confirmación incompleta con advertencia, actualización desde histórico, foto privada, operación, recarga y móvil.',
    );
  } catch (error) {
    if (!stage.includes('login')) {
      const pages = browser.contexts().flatMap(context => context.pages());
      await pages.at(-1)?.screenshot({ path: 'artifacts/shipment-flow-diagnostic.png', fullPage: true });
    }
    throw error;
  } finally {
    await browser.close();
  }
}
main().catch(() => {
  console.error(`Etapa de prueba: ${stage}`);
  console.error(
    'Falló la comprobación local. Revisar servicios, cuentas de prueba y flujo de autenticación; no se muestran credenciales.',
  );
  process.exitCode = 1;
});
