// Consulta de lectura: no registra NIT, URL parametrizada ni respuestas del ERP.
const { ErpHistoryClient } = require('../dist/src/integrations/erp-history/erp-history.client');
async function main() {
  let customerNit = 'SOLO-PRUEBA-SIN-CLIENTE';
  const sellerId = process.env.ERP_HISTORY_SELLER_ID;
  if (sellerId) {
    const { assertLocalDemo } = require('../dist/src/config');
    const { Database } = require('../dist/src/database/database');
    assertLocalDemo();
    const db = new Database();
    try {
      const row = (await db.pool.query('SELECT siesa_customer_nit FROM sellers WHERE id=$1', [sellerId])).rows[0];
      if (!row?.siesa_customer_nit) throw new Error('ERP requiere un seller con NIT asociado en la base de datos.');
      customerNit = row.siesa_customer_nit;
    } finally { await db.close(); }
  }
  const itemId = Number(process.env.ERP_HISTORY_ITEM_ID || '1');
  const client = new ErpHistoryClient(process.env.ERP_HISTORY_BASE_URL || 'http://127.0.0.1:9001');
  const result = await client.topVariants(customerNit, itemId);
  console.log(JSON.stringify({
    ok: true,
    testData: !sellerId,
    variantCount: result.variants.length,
    limitReached: result.limitReached,
    coverage: result.coverage,
    scope: result.scope,
    assignmentUpdated: false,
  }));
}
main().catch(error => {
  // Solo errores redactados por nuestro adaptador; nunca imprimir el error original.
  console.error(error instanceof Error && /^(ERP |Parámetros de consulta ERP|Respuesta ERP|Consulta ERP)/.test(error.message)
    ? error.message : 'No se pudo comprobar el histórico ERP.');
  process.exitCode = 1;
});
