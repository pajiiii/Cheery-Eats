const { chromium } = require('../../data/browser-qa/node_modules/playwright');
const { fork, execFileSync, spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { once } = require('node:events');
const { mkdtempSync, readdirSync, readFileSync, rmSync } = require('node:fs');
const { join, resolve } = require('node:path');
const { tmpdir } = require('node:os');
const assert = require('node:assert/strict');
const { test } = require('node:test');

test('extracted Windows release: four offline orders, restart, reset and restore', async t => {
  const name = readdirSync('artifacts').filter(n => /^Cheery-Eats-Offline-Win-x64-\d+\.zip$/.test(n)).sort().at(-1);
  assert.ok(name, '请先运行 npm run demo:package');
  const archive = resolve('artifacts', name);
  const hash = createHash('sha256').update(readFileSync(archive)).digest('hex');
  assert.equal(hash, readFileSync(archive + '.sha256', 'utf8').split(' ')[0]);
  t.diagnostic(name + ' SHA256 ' + hash);
  const dir = mkdtempSync(join(tmpdir(), '外卖 彩排-'));
  const cwd = join(dir, 'Cheery-Eats');
  const execPath = join(cwd, 'runtime', 'node.exe');
  const script = join(cwd, 'scripts', 'demo.mjs');
  const env = { ...process.env, NODE_PATH: '', NODE_OPTIONS: '', PATH: join(process.env.SystemRoot, 'System32') };
  const options = { cwd, windowsHide: true, env };
  let server, browser;
  const index = () => readFileSync(join(cwd, 'data/demo/current.txt'), 'utf8').trim();
  const cli = (...args) => execFileSync(execPath, [script, ...args], { ...options, encoding: 'utf8' });
  async function start() {
    server = fork(script, ['start'], { ...options, execPath, execArgv: [] });
    const message = await Promise.race([
      once(server, 'message').then(([value]) => value),
      once(server, 'exit').then(([code]) => '启动进程提前退出 ' + code)
    ]);
    assert.equal(message, 'ready');
  }
  async function stop() {
    if (!server?.connected) return;
    const exit = once(server, 'exit');
    server.disconnect();
    assert.equal((await exit)[0], 0);
  }
  t.after(async () => {
    await browser?.close();
    await stop();
    rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  });
  execFileSync('tar.exe', ['-xf', archive, '-C', dir], { windowsHide: true });
  await start();
  const original = index();
  assert.equal(spawnSync(execPath, [script, 'reset'], options).status, 1);
  assert.equal(index(), original);
  browser = await chromium.launch({ channel: 'msedge', headless: true });
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const errors = [];
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.hostname === '127.0.0.1' && ['3000','5173','5174','5175'].includes(url.port)) return route.continue();
    errors.push('非本机请求 ' + url.origin);
    return route.abort();
  });
  context.on('page', page => {
    page.setDefaultTimeout(10000);
    page.on('pageerror', err => errors.push(err.message));
    page.on('response', res => {
      if (res.status() >= 400) errors.push(res.status() + ' ' + res.url());
    });
  });
  const guide = await context.newPage();
  await guide.goto('http://127.0.0.1:5173/guide');
  const click = (scope, name) => scope.getByRole('button', { name, exact: true }).click();
  async function login(i, user) {
    const open = context.waitForEvent('page');
    await guide.getByRole('link').nth(i).click();
    const page = await open;
    await page.getByLabel('账号').fill(user);
    await page.getByLabel('密码').fill('demo1234');
    await click(page, '登录');
    await page.getByText('退出登录').waitFor();
    return page;
  }
  const customer = await login(0, 'customer');
  const merchant = await login(1, 'merchant');
  const rider1 = await login(2, 'rider1');
  const rider2 = await login(3, 'rider2');
  const card = (page, id) => page.locator('article').filter({ hasText: '订单 #' + id });
  const see = (page, id, text) => card(page, id).getByText(text).first().waitFor();
  const act = (page, id, label) => click(card(page, id), label);
  const status = (page, id, label) => card(page, id).locator('.pill').getByText(label, { exact: true }).waitFor();
  const confirm = async id => {
    await act(rider2, id, '确认送达');
    await act(customer, id, '确认收货');
    for (const page of [customer, merchant, rider2]) await status(page, id, '已完成');
    await see(merchant, id, /结算收入成功.*26\.00/);
    await see(rider2, id, /结算收入成功.*4\.00/);
  };
  await customer.getByRole('link', { name: '我的订单' }).click();
  for (const [i, label] of ['待取餐', '备餐中', '配送中'].entries()) await status(customer, i + 1, label);
  await customer.getByRole('link', { name: '菜单' }).click();
  await customer.getByLabel('照烧鸡腿饭数量').fill('1');
  await customer.getByLabel('配送地址').fill('校门');
  await click(customer, '提交订单');
  await act(customer, 4, '模拟支付');
  await act(merchant, 4, '接单');
  await act(rider2, 4, '认领配送');
  await act(rider2, 4, '确认到店');
  await see(merchant, 4, '配送进度 已到店');
  await act(merchant, 4, '确认出餐');
  const code = await card(merchant, 4).locator('.code strong').innerText();
  await card(rider2, 4).getByRole('textbox', { name: '取餐码', exact: true }).fill(code);
  await act(rider2, 4, '确认取餐');
  await confirm(4);
  customer.once('dialog', dialog => dialog.accept());
  await act(customer, 1, '取消订单');
  await see(customer, 1, /退款成功.*22\.20/);
  await see(merchant, 1, /结算收入成功.*7\.80/);

  async function report(page, id, label, result) {
    const order = card(page, id);
    await order.getByText('异常上报').click();
    await order.getByRole('textbox', { name: '异常原因', exact: true }).fill('临时故障');
    await click(order, label);
    await see(customer, id, '异常处理中，订单已暂停');
    const event = (await order.getByText(/申请 #/).innerText()).match(/#(\d+)/)[1];
    cli('review', event, result);
  }
  await act(rider2, 2, '认领配送');
  await see(merchant, 2, '配送进度 已认领');
  await report(merchant, 2, '上报无法出餐', 'merchant-fault');
  await see(customer, 2, /退款成功.*30\.00/);
  await see(merchant, 2, /罚款成功.*5\.00/);
  await see(rider2, 2, /补偿成功.*3\.00/);
  await report(rider1, 3, '上报配送异常', 'rider-emergency');
  const relay = await card(rider1, 3).getByText(/请向新骑手提供/).innerText();
  await act(rider2, 3, '认领配送');
  await card(rider2, 3).getByRole('textbox', { name: '交接码', exact: true }).fill(relay.match(/\d{6}/)[0]);
  await act(rider2, 3, '确认交接');
  await confirm(3);
  assert.deepEqual(errors, []);
  await context.close();
  await stop();

  async function states() {
    const base = 'http://127.0.0.1:3000/api';
    const login = await fetch(base + '/login', {
      headers: { 'Content-Type': 'application/json' }, method: 'POST',
      body: JSON.stringify({ username: 'customer', password: 'demo1234' })
    });
    const { token } = await login.json();
    const orders = await fetch(base + '/orders', { headers: { Authorization: 'Bearer ' + token } });
    return (await orders.json()).map(order => order.status);
  }
  const final = ['COMPLETED', 'COMPLETED', 'CANCELLED', 'CANCELLED'];
  await start();
  assert.deepEqual(await states(), final);
  await stop();
  cli('reset');
  assert.notEqual(index(), original);
  await start();
  assert.deepEqual(await states(), ['DELIVERING', 'PREPARING', 'READY']);
  await stop();
  cli('restore', original);
  assert.notEqual(index(), original);
  await start();
  assert.deepEqual(await states(), final);
  t.diagnostic('Local requests only. Four orders, two reviews, persistence, reset and restore passed.');
});
