const BASE_URL = process.env.NODE_ENV === 'development' ? '' : 'http://n5fc2258.natappfree.cc';
const API_PREFIX = '/api';

async function request(path, options = {}, token) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) {
    const t = String(token).replace(/^Bearer\s+/i, '');
    headers.Authorization = `Bearer ${t}`;
  }
  const url = `${BASE_URL}${API_PREFIX}${path}`;
  const res = await fetch(url, { mode: 'cors', credentials: 'include', ...options, headers });
  const text = await res.text();
  let data;
  try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text }; }
  const hdrs = {};
  const keys = ['authorization','Authorization','x-auth-token','X-Auth-Token','access-token','Access-Token'];
  for (const k of keys) { try { hdrs[k] = res.headers.get(k) || ''; } catch {} }
  data._headers = hdrs;
  if (!res.ok) {
    const msg = (data && (data.message || data.error)) || `HTTP ${res.status}`;
    throw new Error(msg);
  }
  return data;
}

export async function apiRegister(username, password) {
  return request('/auth/register', {
    method: 'POST',
    body: JSON.stringify({ username, password })
  });
}

export async function apiLogin(username, password) {
  return request('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password })
  });
}

export async function apiCreateChatSession(token) {
  return request('/chat/sessions', { method: 'POST' }, token);
}

export async function apiSendMessage(sessionId, payload, token) {
  const path = `/chat/sessions/${encodeURIComponent(sessionId)}/message`;
  return request(path, { method: 'POST', body: JSON.stringify(payload) }, token);
}

export async function apiGetMessages(sessionId, token) {
  const path = `/chat/sessions/${encodeURIComponent(sessionId)}/messages`;
  return request(path, { method: 'GET' }, token);
}

export async function apiSubmitEvaluation(payload, token) {
  return request('/evaluation', {
    method: 'POST',
    body: JSON.stringify(payload)
  }, token);
}

export async function apiFetchKBList(limit = 50, token) {
  const paths = ['/kb', '/knowledge', '/knowledge_base', '/kb/list', '/knowledge/list'];
  for (const p of paths) {
    try {
      const q = `${p}?limit=${limit}`;
      const r = await request(q, { method: 'GET' }, token);
      return r;
    } catch {}
  }
  throw new Error('无法获取知识库数据');
}

export async function apiFetchLocalKB() {
  const res = await fetch('/kb-local', { credentials: 'include' });
  const text = await res.text();
  try {
    return text ? JSON.parse(text) : [];
  } catch {
    return [];
  }
}
