import { openDatabase } from '../apps/api-server/src/db/open.js';
import { createOrderService } from '../apps/api-server/src/modules/orders/service.js';

export function runCommand(command) {
  let db;
  try {
    db = openDatabase(process.env.DELIVERY_DB_PATH || undefined);
    const orders = createOrderService(db);
    console.table(command(orders, ...process.argv.slice(2)));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    db?.close();
  }
}

export function parseId(value) {
  if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value))) throw new Error('请填写有效的正整数编号');
  return Number(value);
}
