const { chromium } = require('../../data/browser-qa/node_modules/playwright');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { test } = require('node:test');

test('order filters follow polling and pickup help works on a narrow screen', async t => {
  const { createApp } = await import('../../apps/api-server/src/app.js');
  const { allowedOrigins } = await import('../../apps/api-server/src/config/demo.js');
  const { createServer } = await import('vite');
  const dir = mkdtempSync(join(tmpdir(), 'cheery-order-ui-'));
  const api = createApp({ dbPath: join(dir, 'test.db') });
  const server = api.app.listen(0, '127.0.0.1');
  const clients = [];
  let browser;
  t.after(async () => {
    await browser?.close();
    await Promise.all(clients.map(client => client.close()));
    await new Promise(resolve => server.close(resolve));
    api.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  });
  await once(server, 'listening');
  const origin = port => 'http://127.0.0.1:' + port;
  const base = origin(server.address().port) + '/api';
  for (const [i, app] of ['customer-web', 'merchant-web', 'rider-app'].entries()) {
    const port = 4183 + i;
    // Only this isolated backend accepts the test clients' origins.
    allowedOrigins.add(origin(port));
    const client = await createServer({
      root: join(process.cwd(), 'apps', app),
      define: { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify(base) },
      server: { port, strictPort: true, hmr: false }
    });
    clients.push(client);
    await client.listen();
  }

  browser = await chromium.launch({ channel: 'msedge', headless: true });
  const errors = [];
  const button = (scope, name) => scope.getByRole('button', { name, exact: true });
  async function login(port, user, width) {
    const page = await browser.newPage({ viewport: { width, height: 844 }, hasTouch: width < 600 });
    page.setDefaultTimeout(10000);
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/api/**', route => route.request().url().startsWith(base + '/') ? route.continue() : route.abort());
    await page.goto(origin(port));
    await page.getByLabel('账号').fill(user);
    await page.getByLabel('密码').fill('demo1234');
    await button(page, '登录').click();
    await button(page, '退出登录').waitFor();
    return page;
  }
  const [customer, merchant, rider] = await Promise.all([
    login(4183, 'customer', 390), login(4184, 'merchant', 1280), login(4185, 'rider1', 360)
  ]);
  const filter = (page, name) => page.locator('.order-filters').getByRole('button', { name: new RegExp('^' + name) });
  async function checkFilter(page, name, count) {
    const option = filter(page, name);
    await option.filter({ hasText: new RegExp('\\b' + count + '\\b') }).waitFor();
    assert.equal(await option.getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('article').count(), count);
    if (!count) await button(page, '查看全部').waitFor();
  }
  async function checkout(count) {
    await customer.getByRole('link', { name: '菜单' }).click();
    await customer.getByLabel('照烧鸡腿饭数量').fill('1');
    await customer.getByLabel('配送地址').fill('东门');
    await button(customer, '提交订单').click();
    await checkFilter(customer, '全部', count);
  }

  await checkout(1);
  await filter(customer, '待取餐').click();
  await checkFilter(customer, '待取餐', 0);
  await checkout(2);
  await button(customer.locator('article').filter({ hasText: '订单 #2' }), '模拟支付').click();
  await filter(customer, '待取餐').click();
  await button(merchant, '接单').waitFor();
  await filter(merchant, '待取餐').click();
  await checkFilter(merchant, '待取餐', 0);
  await button(merchant, '查看全部').click();
  await checkFilter(merchant, '全部', 1);
  await button(merchant, '接单').click();
  await button(rider, '认领配送').waitFor();
  await filter(rider, '待认领').click();
  await checkFilter(rider, '待认领', 1);
  await button(rider, '认领配送').click();
  await checkFilter(rider, '待认领', 0);
  await button(rider, '查看全部').click();
  await button(rider, '确认到店').click();
  await merchant.getByText('配送进度 已到店').waitFor();
  await button(merchant, '确认出餐').click();
  await checkFilter(customer, '待取餐', 1);
  await customer.getByRole('heading', { name: '订单 #2' }).waitFor();

  const help = button(rider, '取餐码说明');
  const tip = rider.getByRole('tooltip');
  const input = rider.getByRole('textbox', { name: '取餐码', exact: true });
  await input.waitFor();
  await help.hover();
  await tip.waitFor();
  assert.match(await tip.innerText(), /6 位数字/);
  assert.match(await tip.innerText(), /商家/);
  await rider.keyboard.press('Escape');
  await tip.waitFor({ state: 'hidden' });
  await rider.mouse.move(0, 0);
  await help.tap();
  await tip.waitFor();
  const box = await tip.boundingBox();
  assert.ok(box.x >= 0 && box.x + box.width <= rider.viewportSize().width);
  for (const page of [customer, rider]) {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  }
  await rider.keyboard.press('Escape');
  await tip.waitFor({ state: 'hidden' });
  await input.fill('12a');
  await button(rider, '确认取餐').click();
  await rider.getByText(/完整的 6 位数字/).waitFor();
  assert.equal(await input.getAttribute('aria-invalid'), 'true');
  await input.fill('001234');
  assert.equal(await input.inputValue(), '001234');
  assert.equal(await input.getAttribute('aria-invalid'), 'false');
  await input.fill(await merchant.locator('.code strong').innerText());
  await button(rider, '确认取餐').click();
  await button(rider, '确认送达').waitFor();
  await checkFilter(customer, '待取餐', 0);
  await filter(customer, '配送中').click();
  await checkFilter(customer, '配送中', 1);
  assert.deepEqual(errors, []);
});
