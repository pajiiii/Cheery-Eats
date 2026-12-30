import { createApp } from 'vue';
import '@cheery-eats/api-client/style.css';
import FulfillmentPanel from '@cheery-eats/api-client/panel';

const baseUrl = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:3000/api';
createApp(FulfillmentPanel, { role: 'merchant', baseUrl }).mount('#app');
