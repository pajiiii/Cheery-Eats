<script setup>
import { computed } from 'vue';
import { statusLabels } from '@cheery-eats/contracts';
import HelpTip from './HelpTip.vue';
import UiIcon from './UiIcon.vue';

const props = defineProps({
  role: { type: String, required: true },
  orders: { type: Array, required: true },
  busy: Boolean,
  offline: Boolean
});
defineEmits(['refresh']);
const selected = defineModel({ type: String, required: true });
const title = { customer: '我的订单', merchant: '店铺订单', rider: '配送任务' }[props.role];
const empty = {
  customer: '选好菜品后提交订单，就能在这里支付和跟踪配送。',
  merchant: '食客完成模拟支付后，新订单会自动出现在这里。',
  rider: '商家接单后，空闲骑手可以在这里认领配送。'
}[props.role];

// These filters only index the records that the server already authorized for this account.
const hidden = { customer: [], merchant: ['PENDING_PAYMENT'], rider: ['PENDING_PAYMENT', 'WAITING_ACCEPT'] };
const filters = [
  { key: 'all', label: '全部', matches: () => true },
  ...(props.role === 'rider' ? [
    { key: 'open', label: '待认领', matches: order => order.canClaim },
    { key: 'mine', label: '我负责的', matches: order => order.isAssignee },
    { key: 'relay', label: '待交接', matches: order => order.handoverPending }
  ] : []),
  ...Object.entries(statusLabels).filter(([key]) => !hidden[props.role].includes(key))
    .map(([key, label]) => ({ key, label, matches: order => order.status === key })),
  { key: 'frozen', label: '异常处理中', matches: order => order.frozen }
];
const options = computed(() => filters.map(filter => ({
  ...filter, count: props.orders.filter(filter.matches).length
})));
const current = computed(() => filters.find(item => item.key === selected.value) ?? filters[0]);
const visible = computed(() => props.orders.filter(current.value.matches));
</script>

<template>
  <section>
    <div class="section-title">
      <div class="with-help">
        <h1>{{ title }}</h1>
        <HelpTip :label="title">
          <template v-if="role === 'rider'">每人同时只能接一单。先认领并确认到店，商家出餐后输入取餐码，送到后再确认送达。</template>
          <template v-else-if="role === 'merchant'">食客付款后即可接单。填写预计出餐时间，餐品做好后确认出餐，再向到店骑手提供取餐码。</template>
          <template v-else>下单后先模拟支付。商家接单后可查看备餐和配送进度，拿到餐品后再确认收货。</template>
        </HelpTip>
      </div>
      <div class="sync">
        <span v-if="!offline">自动更新</span>
        <button class="quiet" :disabled="busy" @click="$emit('refresh')"><UiIcon name="refresh" />刷新</button>
      </div>
    </div>
    <div role="group" aria-label="订单状态筛选" class="order-filters">
      <button v-for="filter in options" :key="filter.key" type="button"
        :aria-pressed="selected === filter.key" @click="selected = filter.key">
        {{ filter.label }} <span>{{ filter.count }}</span>
      </button>
    </div>
    <div class="result-line">
      <div class="with-help">
        <UiIcon name="filter" />
        <span role="status">{{ current.label }} · {{ visible.length }} 单</span>
        <HelpTip label="状态筛选">点击状态查看匹配的订单。数量随订单进度更新，选“全部”取消筛选。异常处理期间会保留原订单状态。<template v-if="role === 'rider'">“待认领”只显示你现在能接的单，“我负责的”显示你正在配送的任务。</template></HelpTip>
      </div>
      <button v-if="selected !== 'all'" type="button" class="text-button" @click="selected = 'all'">查看全部</button>
    </div>
    <div v-if="!visible.length && !offline" class="card empty">
      <UiIcon name="list" />
      <h2>{{ selected === 'all' ? '暂无订单' : '暂无“' + current.label + '”订单' }}</h2>
      <p class="muted">{{ selected === 'all' ? empty : '可以切换其他状态，或等待订单进度更新。' }}</p>
    </div>
    <div v-else class="orders">
      <slot v-for="order in visible" :key="order.id" :order="order" />
    </div>
  </section>
</template>
