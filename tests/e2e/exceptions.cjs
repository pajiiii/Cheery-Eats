// Run from the project root with the optional Playwright install in data/browser-qa.
const { chromium } = require('../../data/browser-qa/node_modules/playwright');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { once } = require('node:events');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { test } = require('node:test');

test('three-client acceptance with two independent rider sessions', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'cheery-browser-'));
  Object.assign(process.env, {
    DELIVERY_DB_PATH: join(dir, 'test.db'),
    PAY_SECONDS: '60', ACCEPT_SECONDS: '60', WAIT_SECONDS: '3', CONFIRM_SECONDS: '60', REASSIGN_SECONDS: '60'
  });
  const { createApp } = await import('../../apps/api-server/src/app.js');
  const { createServer } = await import('vite');
  const api = createApp({ dbPath: process.env.DELIVERY_DB_PATH });
  const server = api.app.listen(0, '127.0.0.1');
  const clientsToClose = [];
  t.after(async () => {
    await Promise.all(clientsToClose.map(client => client.close()));
    await new Promise(resolve => server.close(resolve));
    api.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  });
  await once(server, 'listening');
  // Never fall back to an existing dev server or a developer's database.
  const base = 'http://127.0.0.1:' + server.address().port + '/api';
  for (const [i, app] of ['customer-web', 'merchant-web', 'rider-app'].entries()) {
    const client = await createServer({
      root: join(process.cwd(), 'apps', app),
      define: { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify(base) },
      server: { port: 4173 + i, strictPort: true, hmr: false }
    });
    clientsToClose.push(client);
    await client.listen();
  }
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  t.after(() => browser.close());
  const errors = [];
  const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
  const login = async (port, user) => {
    const page = await browser.newPage({ viewport: { width: port === 4174 ? 1280 : 390, height: 844 } });
    page.setDefaultTimeout(10000);
    page.on('pageerror', error => errors.push(error.message));
    page.on('response', res => {
      if (res.url().includes('/api/') && res.status() >= 400) errors.push(res.url() + ' ' + res.status());
    });
    await page.goto('http://127.0.0.1:' + port);
    await page.getByLabel('账号').fill(user);
    await page.getByLabel('密码').fill('demo1234');
    await click(page, '登录');
    await page.getByText('退出登录').waitFor();
    return page;
  };
  const [customer, merchant, first, second] = await Promise.all([
    login(4173, 'customer'), login(4174, 'merchant'), login(4175, 'rider1'), login(4175, 'rider2')
  ]);
  const card = (page, id) => page.locator('article').filter({
    has: page.getByRole('heading', { name: '订单 #' + id, exact: true })
  });
  const see = (page, id, text) => card(page, id).getByText(text).first().waitFor();
  const status = (page, id, name) => card(page, id).locator('.pill').getByText(name, { exact: true }).waitFor();
  const clients = [customer, merchant, first];
  const consistent = (id, name, pages = clients) => Promise.all(pages.map(page => status(page, id, name)));
  const refund = (mode, id) => execFileSync(process.execPath, ['scripts/retry-refund.mjs', mode, String(id)],
    { windowsHide: true });
  const delays = [];
  async function start(id) {
    await customer.getByRole('link', { name: '菜单' }).click();
    await customer.getByLabel('照烧鸡腿饭数量').fill('1');
    await customer.getByLabel('配送地址').fill('学校东门');
    await click(customer, '提交订单');
    await click(card(customer, id), '模拟支付');
    const paid = performance.now();
    await status(merchant, id, '等待接单');
    delays.push(Math.round(performance.now() - paid));
    await click(card(merchant, id), '接单');
    await click(card(first, id), '认领配送');
    await click(card(first, id), '确认到店');
    await see(merchant, id, '配送进度 已到店');
  }
  async function pickup(id, rider) {
    await click(card(merchant, id), '确认出餐');
    const code = await card(merchant, id).locator('.code strong').innerText();
    await card(rider, id).getByRole('textbox', { name: '取餐码', exact: true }).fill(code);
    await click(card(rider, id), '确认取餐');
    await see(rider, id, '配送中');
  }

  async function complete(id, rider) {
    await click(card(rider, id), '确认送达');
    await click(card(customer, id), '确认收货');
    await consistent(id, '已完成', [...new Set([...clients, rider])]);
    await see(rider, id, /结算收入成功.*4\.00/);
    await see(merchant, id, /结算收入成功.*26\.00/);
    await see(customer, id, /模拟支付成功.*30\.00/);
  }
  async function report(page, id, button, decision) {
    const order = card(page, id);
    await order.getByText('异常上报').click();
    await order.getByRole('textbox', { name: '异常原因', exact: true }).fill('设备故障');
    await click(order, button);
    await see(customer, id, '异常处理中，订单已暂停');
    const event = (await order.getByText(/申请 #/).innerText()).match(/#(\d+)/)[1];
    execFileSync(process.execPath, ['scripts/review-exception.mjs', event, decision], { windowsHide: true });
  }

  await start(1);
  await click(card(merchant, 1), '确认出餐');
  await see(customer, 1, '待取餐');
  let preview;
  customer.once('dialog', dialog => { preview = dialog.message(); return dialog.accept(); });
  await click(card(customer, 1), '取消订单');
  assert.match(preview, /应退 ¥22\.20/);
  await see(customer, 1, /退款成功.*22\.20/);
  await see(merchant, 1, /结算收入成功.*7\.80/);
  await consistent(1, '已取消');

  await start(2);
  refund('fail', 2);
  await report(merchant, 2, '上报无法出餐', 'merchant-fault');
  await consistent(2, '已取消');
  const failure = await card(customer, 2).getByText(/退款记录 #/).innerText();
  const record = failure.match(/退款记录 #(\d+)/)[1];
  refund('retry', record);
  refund('retry', record);
  await see(customer, 2, /退款成功.*30\.00/);
  await see(merchant, 2, /罚款成功.*5\.00/);
  await see(first, 2, /补偿成功.*3\.00/);
  for (const [page, size] of [[customer, 2], [merchant, 1], [first, 1]]) {
    assert.equal(await card(page, 2).locator('.ledger p:not(.muted)').count(), size);
  }

  await start(3);
  await pickup(3, first);
  await report(first, 3, '上报配送异常', 'rider-emergency');
  const relay = await card(first, 3).getByText(/请向新骑手提供/).innerText();
  await click(card(second, 3), '认领配送');
  await card(second, 3).getByRole('textbox', { name: '交接码', exact: true }).fill(relay.match(/\d{6}/)[0]);
  await click(card(second, 3), '确认交接');
  await complete(3, second);
  assert.equal(await card(first, 3).locator('.ledger').count(), 0);

  // Deliver the request to the real server, but lose its response before the UI sees it.
  let committed;
  const loseResponse = async route => {
    if (route.request().method() !== 'POST') return route.continue();
    const response = await route.fetch();
    committed = (await response.json()).id;
    await route.abort('failed');
  };
  await customer.route('**/api/orders', loseResponse);
  await start(4);
  await customer.unroute('**/api/orders', loseResponse);
  assert.equal(committed, 4);
  assert.equal(await customer.locator('article').count(), 4);
  await pickup(4, first);
  await complete(4, first);
  await customer.reload();
  await status(customer, 4, '已完成');

  await start(5);
  await report(first, 5, '上报配送异常', 'rider-emergency');
  await see(merchant, 5, '配送进度 待认领');
  await click(card(second, 5), '认领配送');
  await click(card(second, 5), '确认到店');
  await see(merchant, 5, '配送进度 已到店');
  await pickup(5, second);
  await complete(5, second);

  await start(6);
  await report(first, 6, '上报等餐超时', 'delay');
  await consistent(6, '已取消');
  await see(customer, 6, /退款成功.*30\.00/);
  await see(first, 6, /补偿成功.*3\.00/);
  await see(merchant, 6, /罚款成功.*5\.00/);

  await start(7);
  await report(first, 7, '上报配送异常', 'rider-fault');
  await consistent(7, '已取消');
  await see(customer, 7, /退款成功.*30\.00/);
  await see(first, 7, /罚款成功.*5\.00/);
  assert.equal(await customer.locator('article').count(), 7);
  t.diagnostic('Payment click to waiting on merchant (ms): ' + delays.join(', '));
  assert.deepEqual(errors, []);
});
