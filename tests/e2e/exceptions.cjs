// Run from the project root with the optional Playwright install in data/browser-qa.
const { chromium } = require('../../data/browser-qa/node_modules/playwright');
const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const { once } = require('node:events');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { test } = require('node:test');

test('browser cancellation, merchant compensation and rider relay', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'cheery-browser-'));
  const env = { ...process.env, DELIVERY_DB_PATH: join(dir, 'test.db') };
  const dev = spawn(process.execPath, ['scripts/dev.mjs'], {
    stdio: ['ignore', 'inherit', 'inherit', 'ipc'], windowsHide: true, env
  });
  t.after(async () => {
    if (dev.connected) {
      const exit = once(dev, 'exit');
      dev.disconnect();
      await exit;
    }
    rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  });
  for (const port of [3000, 5173, 5174, 5175]) {
    const url = 'http://127.0.0.1:' + port + (port === 3000 ? '/api/health' : '/');
    for (let i = 0; i <= 50; i++) {
      assert.equal(dev.exitCode, null, '请先停止已有开发服务');
      if (i === 50) throw new Error('启动超时 ' + url);
      try { if ((await fetch(url)).ok) break; } catch {}
      await new Promise(resolve => setTimeout(resolve, 200));
    }
  }
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  t.after(() => browser.close());
  const errors = [];
  const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
  const login = async (port, user) => {
    const page = await browser.newPage({ viewport: { width: port === 5174 ? 1280 : 390, height: 844 } });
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
    login(5173, 'customer'), login(5174, 'merchant'), login(5175, 'rider1'), login(5175, 'rider2')
  ]);
  const card = (page, id) => page.locator('article').filter({ hasText: '订单 #' + id });
  const see = (page, id, text) => card(page, id).getByText(text).first().waitFor();
  async function start(id) {
    await customer.getByRole('link', { name: '菜单' }).click();
    await customer.getByLabel('照烧鸡腿饭数量').fill('1');
    await customer.getByLabel('配送地址').fill('学校东门');
    await click(customer, '提交订单');
    await click(card(customer, id), '模拟支付');
    await click(card(merchant, id), '接单');
    await click(card(first, id), '认领配送');
    await click(card(first, id), '确认到店');
    await see(merchant, id, '配送进度 已到店');
  }
  async function report(page, id, button, decision) {
    const order = card(page, id);
    await order.getByText('异常上报').click();
    await order.getByLabel('异常原因').fill('设备故障');
    await click(order, button);
    await see(customer, id, '异常处理中，订单已暂停');
    const event = (await order.getByText(/申请 #/).innerText()).match(/#(\d+)/)[1];
    execFileSync(process.execPath, ['scripts/review-exception.mjs', event, decision], { env, windowsHide: true });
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

  await start(2);
  await report(merchant, 2, '上报无法出餐', 'merchant-fault');
  await see(customer, 2, /退款成功.*30\.00/);
  await see(merchant, 2, /罚款成功.*5\.00/);
  await see(first, 2, /补偿成功.*3\.00/);

  await start(3);
  await click(card(merchant, 3), '确认出餐');
  const code = await card(merchant, 3).locator('.code strong').innerText();
  await card(first, 3).getByLabel('取餐码').fill(code);
  await click(card(first, 3), '确认取餐');
  await see(first, 3, '配送中');
  await report(first, 3, '上报配送异常', 'rider-emergency');
  const relay = await card(first, 3).getByText(/请向新骑手提供/).innerText();
  await click(card(second, 3), '认领配送');
  await card(second, 3).getByLabel('交接码').fill(relay.match(/\d{6}/)[0]);
  await click(card(second, 3), '确认交接');
  await click(card(second, 3), '确认送达');
  await click(card(customer, 3), '确认收货');
  await see(second, 3, /结算收入成功.*4\.00/);
  await see(merchant, 3, /结算收入成功.*26\.00/);
  assert.deepEqual(errors, []);
});
