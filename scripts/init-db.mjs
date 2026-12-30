import { defaultDbPath, openDatabase } from '../apps/api-server/src/db/open.js';

const dbPath = process.env.DELIVERY_DB_PATH || defaultDbPath;
const db = openDatabase(dbPath);
db.close();
console.log('SQLite 已就绪 ' + dbPath);
