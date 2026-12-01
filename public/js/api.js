// Cliente da API. Em modo demonstração (window.TARG_DEMO) usa um banco em memória.
export const DEMO = typeof window !== 'undefined' && !!window.TARG_DEMO;
let demo;

export async function api(method, path, body) {
  if (DEMO) {
    demo ||= await import('./demo.js');
    return demo.handle(method, path, body);
  }
  const isForm = body instanceof FormData;
  const res = await fetch(path, {
    method,
    credentials: 'same-origin',
    headers: body && !isForm ? { 'content-type': 'application/json' } : {},
    body: isForm ? body : body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || 'Algo deu errado. Tente de novo.');
    err.status = res.status;
    throw err;
  }
  return data;
}

export const approvalUrl = (token) => `${location.origin}/aprovar/${token}`;
