// Consulta Shopify sin mutaciones externas; crea perfil/histórico/evidencia solo en el integrador.
const {chromium}=require('playwright');
const {readFile,writeFile}=require('node:fs/promises');
const assert=require('node:assert/strict');
process.loadEnvFile('../api/.env');
const {Database}=require('../../api/dist/src/database/database');
let stage='inicio';
async function main(){
  const db=new Database();let browser;
  const counts=async()=>(await db.pool.query('SELECT (SELECT count(*) FROM delivery_orders) AS orders,(SELECT count(*) FROM delivery_offers) AS offers,(SELECT count(*) FROM dispatch_tasks) AS tasks')).rows[0];
  try{
    const accounts=JSON.parse(await readFile('../api/.local-accounts.json','utf8')),ops=accounts.find(a=>a.email==='operacion@example.test');
    const parameters=JSON.parse(await readFile('../../tools/siesa-query-lab/.private/history-validation.parameters.json','utf8'));
    const customerNit=parameters.customerNit;
    browser=await chromium.launch({headless:true,...(process.platform==='win32'?{channel:'msedge'}:{})});
    const page=await browser.newPage({viewport:{width:1440,height:1080}}),origin='http://127.0.0.1:4210';const errors=[];page.on('pageerror',()=>errors.push('Error JavaScript'));
    stage='login';await page.goto(`${origin}/login`);await page.getByLabel('Correo electrónico').fill(ops.email);await page.getByLabel('Contraseña',{exact:true}).fill(ops.password);await page.getByRole('button',{name:'Iniciar sesión'}).click();await page.waitForURL('**/operations/orders');
    const session=await(await page.request.get(`${origin}/api/auth/session`)).json();
    stage='asociar seller de validación';let seller=(await db.pool.query('SELECT id FROM sellers WHERE siesa_customer_nit=$1',[customerNit])).rows[0];
    if(!seller){const created=await page.request.post(`${origin}/api/operations/sellers`,{headers:{Origin:origin,'X-CSRF-Token':session.csrfToken},data:{registrationId:crypto.randomUUID(),name:'Cacharrería Bombay',customerNit}});assert.equal(created.status(),201);seller=await created.json();}
    const before=await counts();
    stage='consultar pedido real';await page.getByRole('link',{name:'Pedidos Shopify',exact:false}).click();await page.getByRole('heading',{name:'Pedidos Shopify',exact:true}).waitFor();
    await page.getByRole('button',{name:'Consultar pedidos de prueba',exact:true}).click();await page.getByRole('button',{name:'#1001',exact:false}).waitFor();
    const captured=page.waitForResponse(r=>r.url().endsWith('/shopify-orders/capture'));await page.getByRole('button',{name:'#1001',exact:false}).click();const snapshot=await(await captured).json();assert.equal(snapshot.data.test,true);assert.equal(snapshot.data.lines.length,3);
    stage='importar histórico consolidado';await page.getByLabel('Seller del histórico').selectOption(seller.id);
    const imported=page.waitForResponse(r=>r.url().endsWith(`/simulation/histories/${seller.id}`));await page.getByLabel('JSON de histórico completo').setInputFiles('../../tools/siesa-query-lab/.private/results/purchase-history.json');assert.equal((await imported).status(),200);
    stage='comparar todas las referencias';const evaluated=page.waitForResponse(r=>r.url().endsWith(`/snapshots/${snapshot.id}/evaluate`));await page.getByRole('button',{name:'Validar compras de todos los sellers',exact:true}).click();const evaluationResponse=await evaluated;assert.equal(evaluationResponse.status(),201);const review=await evaluationResponse.json();
    assert.equal(review.assignmentChanged,false);const result=review.results.find(r=>r.seller.id===seller.id);assert.ok(result.history);assert.equal(result.lines.length,3);assert.ok(result.lines.every(line=>line.mapping?.itemId===884));
    assert.deepEqual(await counts(),before);assert.equal(JSON.stringify(review).includes(customerNit),false);
    await writeFile('artifacts/shopify-order-review-result.json',JSON.stringify(review,null,2));
    await page.getByRole('heading',{name:'Validación #1001',exact:true}).waitFor();await page.getByRole('heading',{name:'Validación #1001',exact:true}).scrollIntoViewIfNeeded();await page.screenshot({path:'artifacts/shopify-order-review-desktop.png'});await page.setViewportSize({width:390,height:844});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));await page.screenshot({path:'artifacts/shopify-order-review-mobile.png'});assert.deepEqual(errors,[]);
    stage='recargar evidencia';await page.reload();await page.getByRole('button',{name:'Actualizar lista',exact:true}).click();await page.getByRole('button',{name:'Validación #1001',exact:false}).first().click();await page.getByRole('heading',{name:'Validación #1001',exact:true}).waitFor();
    console.log(JSON.stringify({order:review.order.name,reviewId:review.id,historyVariants:result.history.variantCount,outcome:result.outcome,lines:result.lines.map(line=>({sku:line.sku,quantity:line.quantity,itemId:line.mapping.itemId,extension1Code:line.mapping.extension1Code,extension2Code:line.mapping.extension2Code,status:line.status})),otherSellers:review.results.filter(r=>r.seller.id!==seller.id).map(r=>({outcome:r.outcome,hasHistory:!!r.history})),dispatchUnchanged:true}));
    await page.getByRole('button',{name:'Cerrar sesión'}).click();await page.waitForURL('**/login');
  }finally{await browser?.close();await db.close();}
}
main().catch(()=>{console.error(`No se completó la revisión en: ${stage}. Sin datos personales ni credenciales.`);process.exitCode=1;});
