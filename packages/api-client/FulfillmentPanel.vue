<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { actionLabels, statusLabels } from '@cheery-eats/contracts';
import { createApi } from './index.js';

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
const prepMinutes = ref({});
const codes = ref({});
const reasons = ref({});
const fundLabels = { PAYMENT: '模拟支付', REFUND: '退款', COMPENSATION: '补偿', PENALTY: '罚款', SETTLEMENT: '结算收入' };
const fundStates = { SUCCESS: '成功', PENDING: '待处理', FAILED: '失败' };
const decisions = {
  'merchant-fault': '商家责任', 'merchant-emergency': '商家突发情况',
  'rider-fault': '骑手责任', 'rider-emergency': '骑手突发情况，已改派',
  delay: '等餐超时属实', deny: '已驳回', pending: '异常处理中'
};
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
const currency = cent => '¥' + (cent / 100).toFixed(2);
const time = iso => new Date(iso).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const taskNames = { OPEN: '待认领', CLAIMED: '已认领', ARRIVED: '已到店', PICKED_UP: '已取餐' };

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
    codes.value = {};
    reasons.value = {};
    prepMinutes.value = {};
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

function availableAction(order) {
  if (order.frozen) return null;
  if (props.role === 'customer') {
    if (order.status === 'PENDING_PAYMENT') return 'pay';
    if (order.status === 'DELIVERED') return 'confirm';
  }
  if (props.role === 'merchant') {
    if (order.status === 'WAITING_ACCEPT') return 'accept';
    if (order.status === 'PREPARING') return 'ready';
  }
  if (props.role === 'rider') {
    if (order.canClaim) return 'claim';
    if (order.isAssignee && order.handoverPending) return 'handover';
    if (order.isAssignee && order.taskStatus === 'CLAIMED') return 'arrive';
    if (order.isAssignee && order.taskStatus === 'ARRIVED' && order.status === 'READY') return 'pickup';
    if (order.isAssignee && order.status === 'DELIVERING') return 'deliver';
  }
  return null;
}
const actionableOrders = computed(() => orders.value.map(order => ({ ...order, action: availableAction(order) })));

function act(order, action = order.action) {
  if (action === 'cancel') {
    const { materialCent, deliveryCent, refundCent } = order.cancellation;
    const preview = order.paidAt
      ? '扣餐料费 ' + currency(materialCent) + '，配送费 ' + currency(deliveryCent) + '，应退 ' + currency(refundCent)
      : '尚未付款，无需退款';
    if (!window.confirm(preview + '。确认取消订单 #' + order.id + '？')) return;
  }
  if (action === 'reject' && !window.confirm('确认拒绝订单 #' + order.id + ' 并全额退款？')) return;
  return submit(async () => {
    const body = { version: order.version };
    if (action === 'accept') body.readyMinutes = Number(prepMinutes.value[order.id] ?? 15);
    if (['pickup', 'handover'].includes(action)) body.code = (codes.value[order.id] ?? '').trim();
    if (action === 'cancel') body.refundCent = order.cancellation.refundCent;
    if (['incident', 'delay', 'unavailable'].includes(action)) body.reason = reasons.value[order.id];
    await request('/orders/' + order.id + '/actions/' + action, { body });
    delete codes.value[order.id];
    delete reasons.value[order.id];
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
    <div class="brand"><strong>Cheery Eats</strong><span>{{ roleName }}</span></div>
    <div v-if="session" class="user">
      {{ session.actor.name }}
      <button type="button" class="quiet" :disabled="busy" @click="logout">退出登录</button>
    </div>
  </header>
  <main class="container" :class="{ narrow: role !== 'merchant' }">
    <p v-if="error" class="notice" role="alert">{{ error }}</p>
    <form v-if="!session" class="card login" @submit.prevent="login">
      <h1>{{ roleName }}登录</h1>
      <label>账号 <input v-model.trim="username" autocomplete="username" required maxlength="60"></label>
      <label>密码 <input v-model="password" type="password" autocomplete="current-password" required maxlength="128"></label>
      <button :disabled="busy">登录</button>
    </form>
    <template v-else>
      <slot name="navigation"></slot>
      <p v-if="syncError" class="notice" role="status">{{ syncError }} <button class="quiet" :disabled="busy" @click="refresh">重试</button></p>
      <form v-if="showMenu" class="card" @submit.prevent="createOrder">
        <h1>菜单</h1>
        <p v-if="!products.length" role="status">暂无可选菜品。</p>
        <div v-for="product in products" :key="product.id" class="menu-row">
          <div><strong>{{ product.name }}</strong><span class="muted">{{ currency(product.priceCent) }}</span></div>
          <input v-model.number="quantities[product.id]" :disabled="busy" type="number" :aria-label="product.name + '数量'" min="0" max="99" step="1" placeholder="0">
        </div>
        <label>配送地址 <input v-model.trim="address" :disabled="busy" required maxlength="200" placeholder="例如 学校东门"></label>
        <button :disabled="busy || !cart.length || !address">提交订单</button>
      </form>
      <section v-else>
        <div class="section-title">
          <h1>{{ role === 'rider' ? '配送任务' : role === 'merchant' ? '店铺订单' : '我的订单' }}</h1>
          <button class="quiet" :disabled="busy" @click="refresh">刷新</button>
        </div>
        <p v-if="!actionableOrders.length" class="card muted">暂无订单。</p>
        <div class="orders">
          <article v-for="order in actionableOrders" :key="order.id" class="card order">
            <div class="order-header">
              <h2>订单 #{{ order.id }}</h2>
              <strong class="pill">{{ statusLabels[order.status] }}</strong>
            </div>
            <ul class="items">
              <li v-for="item in order.items" :key="item.productId">{{ item.name }} × {{ item.quantity }}</li>
            </ul>
            <p><strong>{{ currency(order.totalCent) }}</strong> <span class="muted">含配送费 {{ currency(order.deliveryFeeCent) }}</span></p>
            <p v-if="order.address">配送地址 {{ order.address }}</p>
            <p v-if="order.estimatedReadyAt">预计出餐 {{ time(order.estimatedReadyAt) }}</p>
            <p v-if="taskNames[order.taskStatus]">配送进度 {{ taskNames[order.taskStatus] }}</p>
            <p v-if="order.pickupCode" class="code">取餐码 <strong>{{ order.pickupCode }}</strong></p>
            <p v-if="order.claimDeadline" class="notice">已改派，请在 {{ time(order.claimDeadline) }} 前认领</p>
            <p v-if="order.handoverPending" class="notice">配送接力待交接
              <strong v-if="order.handoverCode"> · 请向新骑手提供交接码 {{ order.handoverCode }}</strong>
            </p>
            <p v-if="order.frozen" class="notice">异常处理中，订单已暂停</p>
            <p v-for="event in order.exceptions" :key="event.id" class="muted">
              申请 #{{ event.id }} · {{ decisions[event.decision || 'pending'] }} · {{ event.reason }}
            </p>
            <div v-if="order.funds.length" class="ledger">
              <p v-if="order.deductions" class="muted">
                已扣餐料费 {{ currency(order.deductions.materialCent) }} · 配送费 {{ currency(order.deductions.deliveryCent) }}
              </p>
              <p v-for="entry in order.funds" :key="entry.id">
                {{ fundLabels[entry.kind] }}{{ fundStates[entry.status] }}
                <strong>{{ currency(entry.amountCent) }}</strong>
                <span v-if="entry.failureReason"> · 退款记录 #{{ entry.id }} · {{ entry.failureReason }}</span>
              </p>
            </div>
            <details v-if="order.history?.length">
              <summary>操作记录</summary>
              <ol><li v-for="(entry, index) in order.history" :key="index">{{ time(entry.createdAt) }} {{ actionLabels[entry.action] }}</li></ol>
            </details>
            <form v-if="order.action" class="actions" @submit.prevent="act(order)">
              <label v-if="order.action === 'accept'">预计分钟
                <input type="number" :value="prepMinutes[order.id] ?? 15" @input="prepMinutes[order.id] = $event.target.value" min="1" max="120" step="1" required>
              </label>
              <label v-if="['pickup','handover'].includes(order.action)">{{ order.action === 'pickup' ? '取餐码' : '交接码' }} <input v-model.trim="codes[order.id]" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required></label>
              <button :disabled="busy">{{ actionLabels[order.action] }}</button>
            </form>
            <button v-if="order.cancellation" class="quiet actions" :disabled="busy" @click="act(order, 'cancel')">取消订单</button>
            <button v-if="order.action === 'accept'" class="quiet actions" :disabled="busy" @click="act(order, 'reject')">拒单并全额退款</button>
            <details v-if="!order.frozen && (order.action === 'ready' || (order.isAssignee && !order.handoverPending))">
              <summary>异常上报</summary>
              <label>异常原因<input v-model.trim="reasons[order.id]" maxlength="200" placeholder="请说明发生了什么"></label>
              <button v-if="role === 'merchant'" :disabled="busy || !reasons[order.id]" @click="act(order, 'unavailable')">上报无法出餐</button>
              <template v-else>
                <button :disabled="busy || !reasons[order.id]" @click="act(order, 'incident')">上报配送异常</button>
                <button v-if="order.canReportDelay" :disabled="busy || !reasons[order.id]" @click="act(order, 'delay')">上报等餐超时</button>
                <p v-else-if="order.waitUntil" class="muted">{{ time(order.waitUntil) }} 后可上报等餐超时</p>
              </template>
            </details>
          </article>
        </div>
      </section>
    </template>
  </main>
</template>
