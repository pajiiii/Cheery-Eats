<script setup>
defineProps({ name: { type: String, required: true } });
const paths = {
  bowl: 'M2 11h20a10 10 0 0 1-20 0Zm6 10h8M8 7c2-2-2-3 0-5m5 5c2-2-2-3 0-5m4 9 5-7',
  refresh: 'M20 10a8 8 0 1 0-2 8M20 4v6h-6',
  clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 6v6l4 2',
  pin: 'M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Zm-5 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  ride: 'M7 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0Zm15 0a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0Zm-15 0h6l4-8m2 6-3-10h-3M2 11h7l1 6M3 7h5',
  bag: 'M4 7h16l1 14H3L4 7Zm4 3V6a4 4 0 1 1 8 0v4',
  list: 'M6 3h12v18l-3-2-3 2-3-2-3 2V3Zm3 5h6m-6 4h4',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  exit: 'M10 4H4v16h6m-1-8h12m-5-5 5 5-5 5',
  person: 'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1',
  lock: 'M5 10h14v11H5V10Zm3 0V7a4 4 0 0 1 8 0v3m-4 5v2',
  filter: 'M3 5h18M6 12h12m-9 7h6'
};
</script>

<template>
  <svg aria-hidden="true" class="icon" width="18" height="18" viewBox="0 0 24 24"
    fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
    <path :d="paths[name]" />
  </svg>
</template>
