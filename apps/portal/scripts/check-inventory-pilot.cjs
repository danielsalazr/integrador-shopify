// Piloto explícito: configura origen/destino confirmados y consulta una captura real.
// UND=1 unidad y ausentes=cero confirmados por el usuario; MT permanece bloqueado.
const {chromium}=require('playwright');
const {readFile,writeFile}=require('node:fs/promises');
const assert=require('node:assert/strict');
let stage='inicio';
async function main(){
  const accounts=JSON.parse(await readFile('../api/.local-accounts.json','utf8'));
  const ops=accounts.find(value=>value.email==='operacion@example.test');
  const browser=await chromium.launch({headless:true,...(process.platform==='win32'?{channel:'msedge'}:{})});
  try{
    const page=await browser.newPage({viewport:{width:1440,height:1080}}),origin='http://127.0.0.1:4210';
    const errors=[];page.on('pageerror',()=>errors.push('Error JavaScript'));
    stage='login';await page.goto(`${origin}/login`);await page.getByLabel('Correo electrónico').fill(ops.email);await page.getByLabel('Contraseña',{exact:true}).fill(ops.password);await page.getByRole('button',{name:'Iniciar sesión'}).click();await page.waitForURL('**/operations/orders');
    stage='configurar grupo y ubicación confirmados';await page.getByRole('link',{name:'Inventario',exact:false}).click();await page.getByRole('heading',{name:'Inventario Shopify',exact:true}).waitFor();
    await page.getByRole('button',{name:'Consultar ubicaciones Shopify',exact:true}).click();
    await page.getByRole('option',{name:'Shop location',exact:true}).waitFor({state:'attached'});
    await page.getByLabel('Grupo de bodegas Siesa').fill('TOC');await page.getByLabel('Ubicación Shopify de destino').selectOption({label:'Shop location'});await page.getByLabel('Cantidad vendible').selectOption('stock_minus_committed');
    await page.getByLabel('Confirmo UND = una unidad vendida en Shopify.').check();
    await page.getByLabel('El reporte completo de este grupo omite los saldos cero:',{exact:false}).check();
    const saved=page.waitForResponse(response=>response.url().endsWith('/inventory/settings'));
    await page.getByRole('button',{name:'Guardar configuración',exact:true}).click();assert.equal((await saved).status(),200);
    stage='consulta real del inventario';const pending=page.waitForResponse(response=>response.url().endsWith('/inventory/preview'),{timeout:90000});await page.getByRole('button',{name:'Consultar y preparar vista previa',exact:true}).click();
    const response=await pending;assert.equal(response.status(),201);const run=await response.json();
    assert.equal(run.settings.warehouse_group,'TOC');assert.equal(run.settings.quantity_rule,'stock_minus_committed');assert.equal(run.settings.location_id,'gid://shopify/Location/95151849625');assert.equal(run.entries.length,81);assert.ok(run.source_rows>0);assert.ok(run.entries.every(row=>Number.isInteger(row.expected)));
    assert.ok(run.entries.filter(row=>row.mapping.unitCode==='MT').every(row=>row.state==='blocked' && row.desired===null));
    assert.ok(run.entries.filter(row=>row.state==='ready').every(row=>row.mapping.unitCode==='UND'));
    await writeFile('artifacts/inventory-pilot-preview.json',JSON.stringify(run,null,2));
    if(process.argv.includes('--publish-dev')){
      assert.equal(run.settings.und_confirmed,true,'Se requiere equivalencia de unidades confirmada previamente.');assert.equal(run.settings.enabled,false,'El primer ajuste requiere automatización desactivada.');
      stage='publicación explícita en desarrollo';await page.getByRole('button',{name:'Publicar referencias listas',exact:true}).click();const executed=page.waitForResponse(response=>response.url().endsWith(`/runs/${run.id}/execute`));await page.getByRole('button',{name:'Confirmar publicación de inventario',exact:true}).click();assert.equal((await executed).status(),200);
      for(let attempt=0;attempt<150;attempt++){
        const current=await(await page.request.get(`${origin}/api/operations/inventory/runs/${run.id}`)).json();await writeFile('artifacts/inventory-pilot-result.json',JSON.stringify(current,null,2));
        if(['failed','uncertain'].includes(current.state))throw new Error('Revisar o conciliar sin repetir.');
        if(['succeeded','partial'].includes(current.state)){assert.ok(current.entries.every(row=>!['conflict','ready','writing'].includes(row.state)));break;}
        await page.waitForTimeout(1000);if(attempt===149)throw new Error('Tiempo de verificación agotado.');
      }
      await page.getByRole('button',{name:'Consultar estado',exact:true}).click();
    }
    stage='comprobar interfaz';await page.screenshot({path:'artifacts/inventory-desktop.png'});await page.setViewportSize({width:390,height:844});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));await page.screenshot({path:'artifacts/inventory-mobile.png'});assert.deepEqual(errors,[]);
    console.log(JSON.stringify({runId:run.id,sourceRows:run.source_rows,warehouses:run.warehouses,linkedVariants:run.entries.length,ready:run.entries.filter(row=>row.state==='ready').length,blocked:run.entries.filter(row=>row.state==='blocked').length,undConfirmed:run.settings.und_confirmed,automatic:run.settings.enabled,publishRequested:process.argv.includes('--publish-dev')}));
    await page.getByRole('button',{name:'Cerrar sesión'}).click();await page.waitForURL('**/login');
  }finally{await browser.close();}
}
main().catch(()=>{console.error(`Falló comprobación de inventario en: ${stage}. Revisar el estado antes de repetir.`);process.exitCode=1;});
