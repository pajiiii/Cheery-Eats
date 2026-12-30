import { createApp } from 'vue';
import '@cheery-eats/api-client/style.css';
import FulfillmentPanel from '@cheery-eats/api-client/panel';

import { Capacitor } from '@capacitor/core';

const localApi = Capacitor.isNativePlatform() ? 'http://10.0.2.2:3000/api' : 'http://127.0.0.1:3000/api';
const baseUrl = import.meta.env.VITE_API_BASE_URL || localApi;
createApp(FulfillmentPanel, { role: 'rider', baseUrl }).mount('#app');
