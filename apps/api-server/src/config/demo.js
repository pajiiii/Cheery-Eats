export const deliveryFeeCent = 400;
export const sessionLifetimeMs = 12 * 60 * 60 * 1000;

export const allowedOrigins = new Set([
  ...[5173, 5174, 5175, 4173, 4174, 4175].flatMap(port => [
    'http://localhost:' + port, 'http://127.0.0.1:' + port
  ]),
  'https://localhost'
]);
