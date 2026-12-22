// Activación explícita tras verificar el primer ajuste UND en la tienda de desarrollo.
const {chromium}=require('playwright');
const {readFile,writeFile}=require('node:fs/promises');
const assert=require('node:assert/strict');
process.loadEnvFile('../api/.env');
const {ShopifyCatalogClient}=require('../../api/dist/src/integrations/shopify/shopify-catalog.client');
const {ShopifyInventoryClient}=require('../../api/dist/src/integrations/shopify/shopify-inventory.client');
let stage='comprobar resultados';
async function main(){
  assert.ok(process.argv.includes('--enable-dev'));
  const run=JSON.parse(await readFile('artifacts/inventory-pilot-result.json','utf8'));
  assert.equal(run.state,'partial');assert.equal(run.settings.warehouse_group,'TOC');assert.equal(run.shop_domain,'tienda-prueba-pz4dum8x.myshopify.com');
  assert.ok(run.entries.filter(e=>e.mapping.unitCode==='UND').every(e=>['succeeded','unchanged'].includes(e.state)));
  const shop=new ShopifyInventoryClient(new ShopifyCatalogClient());assert.equal((await shop.catalog.inspect()).development,true);
  let cursor=0;
  await Promise.all([0,1,2].map(async()=>{while(cursor<run.entries.length){const entry=run.entries[cursor++];const current=await shop.level(entry.mapping,run.settings.location_id);assert.equal(current,entry.mapping.unitCode==='UND'?entry.desired:entry.expected);}}));
  const accounts=JSON.parse(await readFile('../api/.local-accounts.json','utf8')),ops=accounts.find(a=>a.email==='operacion@example.test');
  const browser=await chromium.launch({headless:true,...(process.platform==='win32'?{channel:'msedge'}:{})});
  try{
    const page=await browser.newPage(),origin='http://127.0.0.1:4210';stage='login';await page.goto(`${origin}/login`);await page.getByLabel('Correo electrónico').fill(ops.email);await page.getByLabel('Contraseña',{exact:true}).fill(ops.password);await page.getByRole('button',{name:'Iniciar sesión'}).click();await page.waitForURL('**/operations/orders');
    stage='activar frecuencia confirmada';await page.goto(`${origin}/operations/inventory`);await page.getByLabel('Grupo de bodegas Siesa').waitFor();
    const before=await(await page.request.get(`${origin}/api/operations/inventory`)).json();assert.equal(before.settings.und_confirmed,true);assert.equal(before.settings.missing_as_zero,true);assert.equal(before.settings.warehouse_group,'TOC');assert.equal(before.settings.location_id,run.settings.location_id);
    await page.getByLabel('Frecuencia en minutos').fill('15');await page.getByLabel('Activar sincronización periódica en la tienda de desarrollo').check();
    const saved=page.waitForResponse(r=>r.url().endsWith('/inventory/settings'));await page.getByRole('button',{name:'Guardar configuración',exact:true}).click();const response=await saved;assert.equal(response.status(),200);const overview=await response.json();assert.equal(overview.settings.enabled,true);
    const result={runId:run.id,group:overview.settings.warehouse_group,undVerified:run.entries.filter(e=>e.mapping.unitCode==='UND').length,mtUnchanged:run.entries.filter(e=>e.mapping.unitCode==='MT').length,enabled:true,intervalMinutes:overview.settings.interval_minutes,nextRunAt:overview.settings.next_run_at};
    await writeFile('artifacts/inventory-auto-result.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));
    await page.getByRole('button',{name:'Cerrar sesión'}).click();await page.waitForURL('**/login');
  }finally{await browser.close();}
}
main().catch(()=>{console.error(`No se confirmó la activación en: ${stage}. Revisar estado sin repetir ajustes.`);process.exitCode=1;});
