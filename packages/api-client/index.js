export const currency = cent => '¥' + (cent / 100).toFixed(2);

export function createApi(baseUrl, getToken) {
  return async function request(path, { body, signal } = {}) {
    const headers = {};
    const token = getToken();
    if (token) headers.Authorization = 'Bearer ' + token;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const response = await fetch(baseUrl + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal
    });
    const payload = await response.json();
    if (!response.ok) {
      throw Object.assign(new Error(payload.message || '请求失败'), { status: response.status });
    }
    return payload;
  };
}
