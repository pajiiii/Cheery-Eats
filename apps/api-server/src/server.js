import { createApp } from './app.js';

const { app, close } = createApp({ dbPath: process.env.DELIVERY_DB_PATH || undefined });
const port = Number(process.env.PORT || '3000');
const server = app.listen(port, '127.0.0.1', () => console.log('Cheery Eats API http://127.0.0.1:' + port + '/api'));
server.on('error', error => {
  close();
  console.error(error.message);
  process.exitCode = 1;
});
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => server.close(() => close()));
}
