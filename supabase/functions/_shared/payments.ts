export function secret(name: string) {
  const value = Deno.env.get(name);
  if (!value) throw new Error('Missing server configuration');
  return value;
}

export async function json(url: string, init: RequestInit) {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw new Error('Upstream request failed: ' + response.status);
  return response.status === 204 ? null : response.json();
}

export function service(path: string, body: object, method = 'POST') {
  const key = secret('SUPABASE_SERVICE_ROLE_KEY');
  return json(secret('SUPABASE_URL') + '/rest/v1/' + path, {
    method, headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
}
