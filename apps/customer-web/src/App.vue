<script setup>
import { useRoute, useRouter } from 'vue-router';
import FulfillmentPanel from '@cheery-eats/api-client/panel';

const route = useRoute();
const router = useRouter();
const apiBaseUrl = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:3000/api';
</script>

<template>
  <FulfillmentPanel role="customer" :base-url="apiBaseUrl" :mode="String(route.name || 'menu')" @show-orders="router.push('/orders')">
    <template #navigation>
      <nav aria-label="食客端导航"><RouterLink to="/">菜单</RouterLink><RouterLink to="/orders">我的订单</RouterLink></nav>
    </template>
  </FulfillmentPanel>
</template>
