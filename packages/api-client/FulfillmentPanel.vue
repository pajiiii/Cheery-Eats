<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { createApi, currency } from './index.js';
import OrderList from './OrderList.vue';
import OrderCard from './OrderCard.vue';
import UiIcon from './UiIcon.vue';
import HelpTip from './HelpTip.vue';
import DeliveryScene from './DeliveryScene.vue';
import NewYearEmblem from './NewYearEmblem.vue';

const props = defineProps({
  role: { type: String, required: true },
  baseUrl: { type: String, required: true },
  mode: { type: String, default: 'orders' }
});
const emit = defineEmits(['show-orders']);
const roleName = { customer: '食客端', merchant: '商家端', rider: '骑手端' }[props.role];
const key = 'cheery-eats:' + props.role;
function storedSession() {
  try {
    const value = JSON.parse(sessionStorage.getItem(key));
    return value?.actor?.role === props.role && typeof value.token === 'string' ? value : null;
  } catch {
    return null;
  }
}
const session = ref(storedSession());
const username = ref({ customer: 'customer', merchant: 'merchant', rider: 'rider1' }[props.role]);
const password = ref('');
const products = ref([]);
const orders = ref([]);
const address = ref('');
const quantities = ref({});
let pendingCheckout;
const selectedStatus = ref('all');
const welcome = {
  customer: ['今天想吃点什么？', '选好餐品，随时查看备餐和配送进度。'],
  merchant: ['欢迎回到晴日食堂', '及时接单、安排出餐，与骑手核对取餐码。'],
  rider: ['准备好出发了吗？', '认领配送任务，到店取餐，把美味送到。']
}[props.role];
const busy = ref(false);
const error = ref('');
const syncError = ref('');
const request = createApi(props.baseUrl, () => session.value?.token);
let sequence = 0;
let timer;
const showMenu = computed(() => props.role === 'customer' && props.mode === 'menu');
const cart = computed(() => products.value.flatMap(product => {
  const quantity = Number(quantities.value[product.id]);
  return quantity > 0 ? [{ productId: product.id, quantity }] : [];
}));
const subtotal = computed(() => products.value.reduce((sum, p) =>
  sum + p.priceCent * (quantities.value[p.id] || 0), 0));

function adjust(id, delta) {
  quantities.value[id] = Math.max(0, Math.min(99, Math.trunc(quantities.value[id] || 0) + delta));
}

function saveSession(next) {
  sequence++;
  session.value = next;
  if (next) sessionStorage.setItem(key, JSON.stringify(next));
  else {
    sessionStorage.removeItem(key);
    orders.value = [];
    products.value = [];
    quantities.value = {};
    address.value = '';
    pendingCheckout = undefined;
    selectedStatus.value = 'all';
    syncError.value = '';
  }
}

function message(problem) {
  return problem.status ? problem.message : '连接失败，请确认本地后端已启动。';
}

async function refresh() {
  if (!session.value) return;
  const current = ++sequence;
  try {
    const [nextOrders, nextProducts] = await Promise.all([
      request('/orders'),
      props.role === 'customer' && !products.value.length ? request('/products') : products.value
    ]);
    if (current !== sequence) return;
    orders.value = nextOrders;
    products.value = nextProducts;
    syncError.value = '';
    // A response may have been lost after the server committed the order.
    if (pendingCheckout && nextOrders.some(order => order.requestId === pendingCheckout.requestId)) {
      if (pendingCheckout.draft === JSON.stringify(checkoutBody())) finishCheckout();
      else pendingCheckout = undefined;
    }
  } catch (problem) {
    if (current !== sequence) return;
    if (problem.status === 401) {
      saveSession(null);
      error.value = '会话已结束，请重新登录。';
    } else syncError.value = message(problem);
  }
}

async function submit(operation) {
  if (busy.value) return;
  busy.value = true;
  sequence++;
  error.value = '';
  try {
    await operation();
    await refresh();
  } catch (problem) {
    error.value = message(problem);
    if (session.value) await refresh();
  } finally {
    busy.value = false;
  }
}

function login() {
  return submit(async () => {
    const result = await request('/login', { body: { username: username.value, password: password.value } });
    if (result.actor.role !== props.role) {
      await createApi(props.baseUrl, () => result.token)('/logout', { body: {} });
      throw Object.assign(new Error('请使用' + roleName + '的账号登录。'), { status: 403 });
    }
    saveSession(result);
    password.value = '';
  });
}

async function logout() {
  if (busy.value) return;
  await submit(async () => {
    try {
      await request('/logout', { body: {} });
    } finally {
      saveSession(null);
    }
  });
}

function finishCheckout() {
  pendingCheckout = undefined;
  error.value = '';
  quantities.value = {};
  address.value = '';
  selectedStatus.value = 'all';
  emit('show-orders');
}

function checkoutBody() {
  return { address: address.value, items: cart.value };
}

function createOrder() {
  return submit(async () => {
    const body = checkoutBody();
    const draft = JSON.stringify(body);
    if (pendingCheckout?.draft !== draft) {
      pendingCheckout = { draft, requestId: crypto.randomUUID() };
    }
    await request('/orders', { body: { ...body, requestId: pendingCheckout.requestId } });
    finishCheckout();
  });
}

function act(order, action, extra = {}) {
  if (action === 'cancel') {
    const { materialCent, deliveryCent, refundCent } = order.cancellation;
    const preview = order.paidAt
      ? '扣餐料费 ' + currency(materialCent) + '，配送费 ' + currency(deliveryCent) + '，应退 ' + currency(refundCent)
      : '尚未付款，无需退款';
    if (!window.confirm(preview + '。确认取消订单 #' + order.id + '？')) return;
  }
  if (action === 'reject' && !window.confirm('确认拒绝订单 #' + order.id + ' 并全额退款？')) return;
  return submit(async () => {
    const body = { version: order.version, ...extra };
    if (action === 'cancel') body.refundCent = order.cancellation.refundCent;
    await request('/orders/' + order.id + '/actions/' + action, { body });
  });
}

function refreshVisible() {
  if (!document.hidden && !busy.value) void refresh();
}
onMounted(() => {
  refreshVisible();
  timer = setInterval(refreshVisible, 2000);
  document.addEventListener('visibilitychange', refreshVisible);
});
onUnmounted(() => {
  sequence++;
  clearInterval(timer);
  document.removeEventListener('visibilitychange', refreshVisible);
});
</script>

<template>
  <header class="topbar">
    <div class="bar-inner">
      <div class="brand">
        <NewYearEmblem />
        <span class="brand-mark"><UiIcon name="bowl" /></span>
        <strong>Cheery Eats<span class="spring-caption" aria-hidden="true">羊年大吉</span></strong>
        <span class="role-name">{{ roleName }}</span>
      </div>
      <div v-if="session" class="user">
        <span>{{ session.actor.name }}</span>
        <button type="button" class="text-button" :disabled="busy" @click="logout"><UiIcon name="exit" />退出登录</button>
      </div>
    </div>
  </header>
  <main class="container" :class="[role, { 'login-page': !session }]">
    <p v-if="error" class="notice error" role="alert">{{ error }}</p>
    <div v-if="!session" class="card login">
      <div class="welcome">
        <h2>{{ welcome[0] }}</h2>
        <p>{{ welcome[1] }}</p>
        <DeliveryScene class="scene" />
      </div>
      <form class="login-form" @submit.prevent="login">
        <h1>{{ roleName }}登录</h1>
        <div class="field">
          <div class="with-help">
            <label for="user-account">账号</label>
            <HelpTip label="登录">
              <template v-if="role === 'rider'">用 rider1 或 rider2 登录。演示初始订单已由一号骑手配送，新单可由二号骑手认领。</template>
              <template v-else>使用预置的{{ roleName }}账号 {{ role === 'customer' ? 'customer' : 'merchant' }} 登录。</template>
              演示密码见离线演示指南。
            </HelpTip>
          </div>
          <div class="with-icon"><UiIcon name="person" /><input id="user-account" v-model.trim="username" autocomplete="username" required maxlength="60"></div>
        </div>
        <div class="field">
          <label for="user-password">密码</label>
          <div class="with-icon"><UiIcon name="lock" /><input id="user-password" v-model="password" type="password" autocomplete="current-password" placeholder="请输入密码" required maxlength="128"></div>
        </div>
        <button class="primary" :disabled="busy">登录<UiIcon name="arrow" /></button>
        <small>悬停或轻点页面上的问号，查看操作说明。</small>
      </form>
    </div>
    <template v-else>
      <slot name="navigation"></slot>
      <p v-if="syncError" class="notice" role="status">{{ syncError }} <button class="quiet" :disabled="busy" @click="refresh">重试</button></p>
      <form v-if="showMenu" class="menu" @submit.prevent="createOrder">
        <div class="card menu-card">
          <div class="menu-title">
            <div>
              <h1>{{ products[0]?.merchant || '菜单' }}</h1>
              <div class="with-help">
                选择菜品和份数
                <HelpTip label="点餐">点击加减按钮或直接填写数量，每道菜最多 99 份。提交后请在“我的订单”里完成模拟支付。</HelpTip>
              </div>
            </div>
            <DeliveryScene class="menu-scene" />
          </div>
          <p v-if="!products.length" class="muted" role="status">暂无可选菜品。</p>
          <div v-for="product in products" :key="product.id" class="menu-row" :class="{ chosen: quantities[product.id] > 0 }">
            <div><strong>{{ product.name }}</strong><span class="price">{{ currency(product.priceCent) }}</span></div>
            <div class="stepper">
              <button type="button" :disabled="busy || !quantities[product.id]" :aria-label="'减少' + product.name" @click="adjust(product.id, -1)">−</button>
              <input v-model.number="quantities[product.id]" :disabled="busy" type="number" inputmode="numeric" :aria-label="product.name + '数量'" min="0" max="99" step="1" placeholder="0">
              <button type="button" :disabled="busy || quantities[product.id] >= 99" :aria-label="'增加' + product.name" @click="adjust(product.id, 1)">+</button>
            </div>
          </div>
        </div>
        <aside class="card cart">
          <h2><UiIcon name="bag" />确认订单</h2>
          <p v-if="!cart.length" class="muted">请先选择菜品。</p>
          <template v-for="p in products" :key="p.id">
            <p v-if="quantities[p.id] > 0" class="cart-row">
              {{ p.name }} × {{ quantities[p.id] }}<span>{{ currency(p.priceCent * quantities[p.id]) }}</span>
            </p>
          </template>
          <div class="cart-row cart-total">菜品小计<strong>{{ currency(subtotal) }}</strong></div>
          <small>配送费另计，付款前可查看总额。</small>
          <div class="field">
            <div class="with-help">
              <label for="address">配送地址</label>
              <HelpTip label="收餐地点">填写清楚的收餐位置，例如“学校东门门卫室”，最多 200 字。骑手认领配送后才能看到地址。</HelpTip>
            </div>
            <input id="address" v-model.trim="address" :disabled="busy" required maxlength="200" placeholder="例如 学校东门">
          </div>
          <button class="primary" :disabled="busy || !cart.length || !address">提交订单<UiIcon name="arrow" /></button>
        </aside>
      </form>
      <OrderList v-else v-model="selectedStatus" :role="role" :orders="orders" :busy="busy"
        :offline="!!syncError" @refresh="refresh" v-slot="{ order }">
        <OrderCard :key="order.id" :role="role" :order="order" :busy="busy" @act="(action, extra) => act(order, action, extra)" />
      </OrderList>
    </template>
  </main>
</template>
