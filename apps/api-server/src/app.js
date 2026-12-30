import { randomBytes } from 'node:crypto';
import express from 'express';
import { HttpError } from './common/http-error.js';
import { allowedOrigins, sessionLifetimeMs } from './config/demo.js';
import { openDatabase } from './db/open.js';
import { verifyPassword } from './modules/accounts/passwords.js';
import { createOrderService } from './modules/orders/service.js';

export function createApp({ dbPath, clock } = {}) {
  const db = openDatabase(dbPath);
  const orders = createOrderService(db, clock);
  orders.scan();
  const timer = setInterval(() => {
    try { orders.scan(); } catch (error) { console.error('订单超时扫描失败', error); }
  }, 1000).unref();
  const sessions = new Map();
  const app = express();
  app.disable('x-powered-by');
  app.use('/api', (req, res, next) => {
    const origin = req.get('Origin');
    res.vary('Origin').set('Cache-Control', 'no-store');
    if (origin) {
      if (!allowedOrigins.has(origin)) throw new HttpError(403, '此来源不能访问接口');
      res.set('Access-Control-Allow-Origin', origin);
      res.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    }
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });
  app.use(express.json({ limit: '32kb' }));

  app.get('/api/health', (_req, res) => {
    db.prepare('SELECT 1').get();
    res.json({ status: 'ok' });
  });

  app.post('/api/login', (req, res) => {
    const { username, password } = req.body ?? {};
    if (typeof username !== 'string' || username.length > 60 ||
        typeof password !== 'string' || password.length > 128) {
      throw new HttpError(400, '请输入有效的账号和密码');
    }
    const account = db.prepare('SELECT * FROM accounts WHERE username = ?').get(username.trim());
    if (!account || !verifyPassword(password, account.password_hash)) throw new HttpError(401, '账号或密码错误');
    const now = Date.now();
    for (const [key, session] of sessions) if (session.expires <= now) sessions.delete(key);
    const token = randomBytes(32).toString('base64url');
    const actor = { id: account.id, role: account.role, name: account.display_name };
    sessions.set(token, { actor, expires: now + sessionLifetimeMs });
    res.json({ token, actor });
  });

  app.use('/api', (req, _res, next) => {
    const token = req.get('Authorization')?.match(/^Bearer ([A-Za-z0-9_-]+)$/i)?.[1];
    const session = sessions.get(token);
    if (!session || session.expires <= Date.now()) throw new HttpError(401, '请重新登录');
    req.actor = session.actor;
    req.token = token;
    next();
  });
  app.post('/api/logout', (req, res) => {
    sessions.delete(req.token);
    res.json({ status: 'ok' });
  });
  app.get('/api/products', (_req, res) => {
    res.json(db.prepare(`
      SELECT p.id, p.name, p.price_cent AS priceCent, m.display_name AS merchant
      FROM products p JOIN accounts m ON m.id = p.merchant_id
      WHERE p.active = 1 ORDER BY p.id
    `).all());
  });
  app.get('/api/orders', (req, res) => res.json(orders.list(req.actor)));
  app.post('/api/orders', (req, res) => res.status(201).json(orders.create(req.actor, req.body)));
  app.get('/api/orders/:id', (req, res) => res.json(orders.detail(orderId(req), req.actor)));
  app.post('/api/orders/:id/actions/:action', (req, res) => {
    res.json(orders.applyAction(orderId(req), req.actor, req.params.action, req.body));
  });
  app.use((_req, res) => res.status(404).json({ message: '接口不存在' }));
  app.use((error, _req, res, _next) => {
    if (error instanceof HttpError) return res.status(error.status).json({ message: error.message });
    if (error.type === 'entity.parse.failed') return res.status(400).json({ message: '请求不是有效的 JSON' });
    if (error.type === 'entity.too.large') return res.status(413).json({ message: '请求内容太大' });
    console.error(error);
    return res.status(500).json({ message: '服务处理失败' });
  });
  return { app, close: () => { clearInterval(timer); db.close(); } };
}

function orderId(req) {
  const id = Number(req.params.id);
  if (!/^\d+$/.test(req.params.id) || !Number.isSafeInteger(id) || id < 1) {
    throw new HttpError(400, '订单编号无效');
  }
  return id;
}
