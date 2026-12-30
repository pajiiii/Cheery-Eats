import { existsSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';
import { createInterface } from 'node:readline/promises';
import express from 'express';
import { createApp } from '../apps/api-server/src/app.js';
import { openDatabase } from '../apps/api-server/src/db/open.js';
import { createOrderService } from '../apps/api-server/src/modules/orders/service.js';
import { currentRun, newRun, runName } from './demo-data.mjs';
import { parseId } from './order-service.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const dir = join(root, 'data', 'demo');
const [command = 'start', arg, decision] = process.argv.slice(2);
const hosts = ['customer-web', 'merchant-web', 'rider-app'];
const servers = [];
let api;

function stop() {
  for (const server of servers.splice(0)) {
    server.close();
    server.closeAllConnections();
  }
  api?.close();
  api = undefined;
}

async function bind(port, handler) {
  const server = createServer(handler);
  server.listen(port, '127.0.0.1');
  await once(server, 'listening');
  servers.push(server);
}

async function startOrReset() {
  // Reserve the API port before touching the pointer, including during reset/restore.
  const proxy = express();
  proxy.use((req, res) => api ? api.app(req, res) : res.sendStatus(503));
  await bind(3000, proxy);
  const old = currentRun(dir);
  if (command !== 'start') {
    if (command === 'restore' && !arg) throw new Error('restore 需要指定 list 里的备份文件名');
    const name = await newRun(dir, command === 'restore' ? arg : undefined);
    if (old) console.log('已保留上次数据', old);
    console.log('下次启动使用', name);
    return stop();
  }
  for (const [index, app] of hosts.entries()) {
    const dist = join(root, 'apps', app, 'dist');
    if (!existsSync(join(dist, 'index.html'))) throw new Error('缺少网页构建结果，请先运行 npm run build');
    const web = express();
    if (!index) web.get('/guide', (_req, res) => res.sendFile(join(root, 'docs', 'guides', 'offline.html')));
    web.use(express.static(dist, { etag: false, maxAge: 0 }));
    await bind(5173 + index, web);
  }
  const name = old ?? await newRun(dir);
  api = createApp({ dbPath: join(dir, name) });
  console.log('Cheery Eats · 离线演示已就绪', name);
  console.log('演示指南 http://127.0.0.1:5173/guide');
  console.log('食客 5173 · 商家 5174 · 骑手 5175 · 保持窗口开启，按 Ctrl+C 停止');
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  if (process.connected) {
    process.once('disconnect', stop);
    process.send('ready');
  }
}

async function manage() {
  const name = currentRun(dir);
  if (command === 'list') {
    const files = existsSync(dir) ? readdirSync(dir).filter(f => runName.test(f)).sort() : [];
    for (const file of files) console.log(name === file ? '当前' : '备份', file);
    return;
  }
  if (!name) throw new Error('请先启动一次离线演示');
  const db = openDatabase(join(dir, name));
  try {
    const orders = createOrderService(db);
    if (command === 'fail') {
      orders.simulateFailure(parseId(arg));
      console.log('订单下次退款将模拟失败', arg);
    } else if (command === 'retry') {
      console.table([orders.retryRefund(parseId(arg))]);
    } else if (command === 'review') {
      let id = arg;
      let result = decision;
      if (!id) {
        const pending = orders.pending();
        if (!pending.length) return console.log('当前没有待处理申请。请先在商家或骑手页面上报。');
        console.table(pending);
        const input = createInterface({ input: process.stdin, output: process.stdout });
        try {
          id = (await input.question('输入申请编号 id（不是订单号）> ')).trim();
          const event = pending.find(entry => entry.id === parseId(id));
          if (!event) throw new Error('没有该待处理申请');
          const choices = {
            merchant: ['merchant-fault', 'merchant-emergency', 'deny'],
            rider: ['rider-emergency', 'rider-fault', 'deny'],
            delay: ['delay', 'deny']
          }[event.type];
          const labels = {
            'merchant-fault': '商家责任', 'merchant-emergency': '商家突发情况',
            'rider-emergency': '骑手突发情况改派', 'rider-fault': '骑手恶意退单',
            delay: '核实出餐过久', deny: '驳回'
          };
          choices.forEach((value, i) => console.log(i + 1, labels[value]));
          result = choices[Number(await input.question('输入决定序号 > ')) - 1];
          if (!result) throw new Error('决定序号无效');
        } finally {
          input.close();
        }
      }
      if (!result) throw new Error('缺少审核决定');
      console.table([orders.review(parseId(id), result)]);
    } else throw new Error('支持 start、review、fail、retry、list、reset、restore');
  } finally {
    db.close();
  }
}

try {
  if (['start', 'reset', 'restore'].includes(command)) await startOrReset();
  else await manage();
} catch (error) {
  stop();
  console.error(error.code === 'EADDRINUSE' ? '端口已占用，请先停止开发或演示服务。端口 ' + error.port : error.message);
  process.exitCode = 1;
}
