export const deliveryFeeCent = 400;
function seconds(name, fallback) {
  const value = Number(process.env[name] ?? fallback);
  if (!Number.isInteger(value) || value < 1 || value > 86400) throw new Error(name + ' 须为 1 至 86400 秒');
  return value * 1000;
}

export const timeouts = {
  pay: seconds('PAY_SECONDS', 60),
  accept: seconds('ACCEPT_SECONDS', 60),
  wait: seconds('WAIT_SECONDS', 90),
  confirm: seconds('CONFIRM_SECONDS', 60),
  claim: seconds('REASSIGN_SECONDS', 60)
};
export const sessionLifetimeMs = 12 * 60 * 60 * 1000;

export const allowedOrigins = new Set([
  ...[5173, 5174, 5175, 4173, 4174, 4175].flatMap(port => [
    'http://localhost:' + port, 'http://127.0.0.1:' + port
  ]),
  'https://localhost'
]);
