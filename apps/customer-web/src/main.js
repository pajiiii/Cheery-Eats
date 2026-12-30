import { createApp } from 'vue';
import '@cheery-eats/api-client/style.css';
import { createRouter, createWebHashHistory } from 'vue-router';
import App from './App.vue';

const routeOnly = { render: () => null };
const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', name: 'menu', component: routeOnly },
    { path: '/orders', name: 'orders', component: routeOnly },
    { path: '/:rest(.*)*', redirect: '/' }
  ]
});
createApp(App).use(router).mount('#app');
