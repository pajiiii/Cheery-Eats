<script setup>
import { computed, ref, watch } from 'vue';
import { actionLabels, statusLabels } from '@cheery-eats/contracts';
import HelpTip from './HelpTip.vue';
import UiIcon from './UiIcon.vue';
import { currency } from './index.js';

const props = defineProps({ role: String, order: Object, busy: Boolean });
const emit = defineEmits(['act']);
const minutes = ref(15);
const code = ref('');
const reason = ref('');
const invalidCode = ref(false);
const fundLabels = { PAYMENT: '模拟支付', REFUND: '退款', COMPENSATION: '补偿', PENALTY: '罚款', SETTLEMENT: '结算收入' };
const fundStates = { SUCCESS: '成功', PENDING: '待处理', FAILED: '失败' };
const decisions = {
  'merchant-fault': '商家责任', 'merchant-emergency': '商家突发情况',
  'rider-fault': '骑手责任', 'rider-emergency': '骑手突发情况，已改派',
  delay: '等餐超时属实', deny: '已驳回', pending: '异常处理中'
};

const time = iso => new Date(iso).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const taskNames = { OPEN: '待认领', CLAIMED: '已认领', ARRIVED: '已到店', PICKED_UP: '已取餐' };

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

const action = computed(() => availableAction(props.order));
const codeName = computed(() => action.value === 'pickup' ? '取餐码' : '交接码');
const codeSource = computed(() => action.value === 'pickup' ? '商家' : '上一位骑手');
const needsCode = computed(() => ['pickup', 'handover'].includes(action.value));
const actionHelp = {
  pay: '这是模拟支付，不会实际扣款。支付后商家才能看到订单，超过支付期限将自动取消。',
  confirm: '确认已收到餐品后再点击。确认后订单完成，商家和配送骑手收到模拟结算款。',
  accept: '填写从现在到出餐所需的时间，范围为 1 至 120 分钟。接单后骑手就可以认领任务。',
  ready: '餐品打包完毕后确认出餐。骑手到店后，向对方提供本单的 6 位数字取餐码。',
  claim: '认领后才能看到配送地址。同一时间只能接一单，完成当前配送后才能继续接单。',
  arrive: '抵达商家后确认到店。商家出餐后，向商家索取 6 位数字取餐码，核对订单号后取餐。',
  deliver: '将餐品送到订单地址后再确认送达。食客确认收货或确认期限到期后，系统结算配送费。'
};
const waiting = computed(() => {
  const o = props.order;
  if (o.frozen || action.value || o.handoverPending) return '';
  if (props.role === 'rider' && o.isAssignee && o.taskStatus === 'ARRIVED') return '已到店，等商家出餐后再输入取餐码。';
  if (props.role === 'merchant' && o.status === 'READY') {
    return o.taskStatus === 'ARRIVED' ? '骑手已到店，核对订单号后请提供取餐码。' : '等骑手到店，核对订单号后提供取餐码。';
  }
  if (props.role === 'customer') {
    if (o.status === 'WAITING_ACCEPT') return '已付款，正在等待商家接单。';
    if (o.status === 'PREPARING') return '商家正在备餐，出餐后由骑手取餐。';
    if (o.status === 'READY') return '餐品已备好，等待骑手取餐。';
    if (o.status === 'DELIVERING') return '骑手正在配送，送达后请确认收货。';
  }
  return '';
});

watch(action, () => {
  code.value = '';
  invalidCode.value = false;
  reason.value = '';
});

function submit() {
  const extra = {};
  if (needsCode.value) extra.code = code.value;
  if (action.value === 'accept') extra.readyMinutes = minutes.value;
  emit('act', action.value, extra);
}
</script>

<template>
  <article class="card order" :data-status="order.status">
    <div class="order-header">
      <div>
        <h2>订单 #{{ order.id }}</h2>
        <time :datetime="order.createdAt">{{ new Date(order.createdAt).toLocaleDateString('zh-CN') }} {{ time(order.createdAt) }}</time>
      </div>
      <strong class="pill">{{ statusLabels[order.status] }}</strong>
    </div>
    <div class="order-content">
      <div class="order-summary">
        <ul class="items">
          <li v-for="item in order.items" :key="item.productId">{{ item.name }} <span>× {{ item.quantity }}</span></li>
        </ul>
        <div class="total"><strong>{{ currency(order.totalCent) }}</strong><small>含配送费 {{ currency(order.deliveryFeeCent) }}</small></div>
      </div>
      <div class="info-lines">
        <p v-if="order.address"><UiIcon name="pin" />配送地址 {{ order.address }}</p>
        <p v-if="order.estimatedReadyAt"><UiIcon name="clock" />预计出餐 {{ time(order.estimatedReadyAt) }}</p>
        <p v-if="taskNames[order.taskStatus]"><UiIcon name="ride" />配送进度 {{ taskNames[order.taskStatus] }}</p>
      </div>
      <div v-if="order.pickupCode" class="code">
        <div class="with-help">取餐码<HelpTip label="取餐码">这是本单的 6 位数字取餐码。确认出餐后，核对到店骑手的订单号，再把完整号码告知骑手，开头的 0 也要读出。</HelpTip></div>
        <strong>{{ order.pickupCode }}</strong>
      </div>
      <p v-if="order.claimDeadline" class="notice">已改派，请在 {{ time(order.claimDeadline) }} 前认领</p>
      <p v-if="order.handoverPending" class="notice">配送接力待交接
        <strong v-if="order.handoverCode"> · 请向新骑手提供交接码 {{ order.handoverCode }}</strong>
      </p>
      <p v-if="order.frozen" class="notice">异常处理中，订单已暂停</p>
      <p v-for="event in order.exceptions" :key="event.id" class="event">
        申请 #{{ event.id }} · {{ decisions[event.decision || 'pending'] }} · {{ event.reason }}
      </p>
      <div v-if="order.funds.length" class="ledger">
        <p v-if="order.deductions" class="muted">
          已扣餐料费 {{ currency(order.deductions.materialCent) }} · 配送费 {{ currency(order.deductions.deliveryCent) }}
        </p>
        <p v-for="entry in order.funds" :key="entry.id" :class="{ failed: entry.status === 'FAILED' }">
          {{ fundLabels[entry.kind] }}{{ fundStates[entry.status] }}
          <strong>{{ currency(entry.amountCent) }}</strong>
          <span v-if="entry.failureReason"> · 退款记录 #{{ entry.id }} · {{ entry.failureReason }}</span>
        </p>
      </div>
      <p v-if="waiting" class="waiting">{{ waiting }}</p>
      <form v-if="action" class="actions" @submit.prevent="submit">
        <div v-if="action === 'accept'" class="field">
          <div class="with-help">
            <label :for="'minutes-' + order.id">预计出餐时间</label>
            <HelpTip label="预计出餐时间">{{ actionHelp.accept }}</HelpTip>
          </div>
          <div class="input-unit">
            <input :id="'minutes-' + order.id" v-model.number="minutes" type="number" min="1" max="120" step="1" required>
            <span>分钟</span>
          </div>
        </div>
        <div v-if="needsCode" class="field">
          <div class="with-help">
            <label :for="'code-' + order.id">{{ codeName }}</label>
            <HelpTip :label="codeName">
              <template v-if="action === 'pickup'">取餐码是商家订单卡上的 6 位数字。到店并等商家确认出餐后，向商家索取本单号码。保留开头的 0，不要填订单号或交接码。</template>
              <template v-else>交接码是上一位骑手提供的 6 位数字，仅用于配送接力。接到餐品后输入完整号码，保留开头的 0。确认交接后才能送达。</template>
            </HelpTip>
          </div>
          <input :id="'code-' + order.id" v-model="code" type="text" inputmode="numeric"
            autocomplete="off" placeholder="请输入 6 位数字" pattern="[0-9]{6}" required
            :aria-describedby="'code-note-' + order.id" :aria-invalid="invalidCode"
            @invalid.prevent="invalidCode = true; $event.target.focus()" @input="invalidCode = false">
          <small :id="'code-note-' + order.id" aria-live="polite" :class="{ failed: invalidCode }">
            {{ invalidCode ? '请输入完整的 6 位数字，不含空格或字母。' : '由' + codeSource + '提供，开头的 0 也要输入。' }}
          </small>
        </div>
        <div class="primary-action">
          <button class="primary" :disabled="busy">{{ actionLabels[action] }}<UiIcon name="arrow" /></button>
          <HelpTip v-if="!needsCode && action !== 'accept'" :label="actionLabels[action]">{{ actionHelp[action] }}</HelpTip>
        </div>
      </form>
      <div v-if="order.cancellation" class="secondary-action">
        <button type="button" class="text-button" :disabled="busy" @click="emit('act', 'cancel')">取消订单</button>
        <HelpTip label="取消订单">未付款直接取消。已付款时，出餐前全退，出餐后扣餐料费，配送中还会扣部分配送费。请先核对弹窗中的应退金额，再确认取消。</HelpTip>
      </div>
      <div v-if="action === 'accept'" class="secondary-action">
        <button type="button" class="text-button" :disabled="busy" @click="emit('act', 'reject')">拒单并全额退款</button>
        <HelpTip label="拒单">接单前可拒单，确认后会取消订单并全额退款。接单后如无法出餐，请上报异常。</HelpTip>
      </div>
    </div>
    <details v-if="!order.frozen && (action === 'ready' || (order.isAssignee && !order.handoverPending))">
      <summary>异常上报</summary>
      <div class="report-form">
        <div class="with-help">
          <label :for="'reason-' + order.id">异常原因</label>
          <HelpTip label="异常原因">用 1 至 200 字说明原因。上报后订单将暂停，演示人员可在离线目录打开 Review.cmd，按申请编号审核。<template v-if="role === 'rider'">等餐达到规定时间后，才可上报等餐超时。</template></HelpTip>
        </div>
        <input :id="'reason-' + order.id" v-model.trim="reason" maxlength="200" placeholder="请说明发生了什么">
        <button v-if="role === 'merchant'" :disabled="busy || !reason" @click="emit('act', 'unavailable', { reason })">上报无法出餐</button>
        <template v-else>
          <button :disabled="busy || !reason" @click="emit('act', 'incident', { reason })">上报配送异常</button>
          <button v-if="order.canReportDelay" :disabled="busy || !reason" @click="emit('act', 'delay', { reason })">上报等餐超时</button>
          <p v-else-if="order.waitUntil" class="muted">{{ time(order.waitUntil) }} 后可上报等餐超时</p>
        </template>
      </div>
    </details>
    <details v-if="order.history?.length">
      <summary>操作记录</summary>
      <ol class="history">
        <li v-for="(entry, index) in order.history" :key="index"><time>{{ time(entry.createdAt) }}</time>{{ actionLabels[entry.action] }}</li>
      </ol>
    </details>
  </article>
</template>
