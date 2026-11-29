// Fresh Visuals — webhook LAVA. Выдаёт статус «тестер» после успешной оплаты счёта.
// У этой функции выключена проверка JWT: LAVA не присылает токен Supabase.
// Подлинность подтверждаем подписью webhook и повторным запросом статуса счёта к API LAVA.

const LAVA_API = 'https://api.lava.ru/business';

function env(name: string): string {
  return (Deno.env.get(name) || '').trim();
}

function credentials(): { shopId: string; secret: string; webhookKey: string } | null {
  const shopId = env('LAVA_SHOP_ID');
  const secret = env('LAVA_SECRET_KEY');
  const webhookKey = env('LAVA_ADDITIONAL_KEY');
  if (!shopId || !secret || !webhookKey) return null;
  if (/^(your|paste|xxx)/i.test(shopId + secret + webhookKey)) return null;
  return { shopId, secret, webhookKey };
}

async function hmacHex(body: string, secret: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(body));
  return Array.from(new Uint8Array(signature))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

function normalizeSignature(value: string): string {
  return value.trim().toLowerCase().replace(/^sha256=/, '');
}

function signatureMatches(received: string, expected: string): boolean {
  const a = normalizeSignature(received);
  const b = normalizeSignature(expected);
  if (!a || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function dbHeaders(): Record<string, string> {
  const key = env('SUPABASE_SERVICE_ROLE_KEY');
  return {
    apikey: key,
    Authorization: 'Bearer ' + key,
    'Content-Type': 'application/json'
  };
}

function findOrderId(value: unknown, depth = 0): string | null {
  if (!value || typeof value !== 'object' || depth > 6) return null;
  const obj = value as Record<string, unknown>;
  for (const key of ['orderId', 'order_id', 'order']) {
    if (typeof obj[key] === 'string' && obj[key]) return obj[key] as string;
  }
  for (const nested of Object.values(obj)) {
    const found = findOrderId(nested, depth + 1);
    if (found) return found;
  }
  return null;
}

async function invoiceStatus(
  creds: { shopId: string; secret: string },
  orderId: string
): Promise<any | null> {
  const payload = { shopId: creds.shopId, orderId };
  const raw = JSON.stringify(payload);
  const signature = await hmacHex(raw, creds.secret);
  const res = await fetch(LAVA_API + '/invoice/status', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Signature: signature
    },
    body: raw
  });
  const text = await res.text();
  let parsed: any = null;
  try { parsed = JSON.parse(text); } catch (_) {}
  if (!res.ok || !parsed || !parsed.data) return null;
  return parsed.data;
}

async function fulfill(orderId: string, invoice: any): Promise<boolean> {
  if (!invoice || invoice.status !== 'success') return false;
  if (invoice.shop_id && invoice.shop_id !== env('LAVA_SHOP_ID')) return false;
  if (!(Number(invoice.amount) >= 50)) return false;

  const res = await fetch(
    env('SUPABASE_URL') + '/rest/v1/purchases?payment_id=eq.' + encodeURIComponent(orderId) +
      '&select=payment_id,user_id,product,status',
    { headers: dbHeaders() }
  );
  if (!res.ok) return false;
  const rows = await res.json().catch(() => []);
  const purchase = Array.isArray(rows) && rows.length ? rows[0] : null;
  if (!purchase || purchase.product !== 'beta_test') return false;

  await fetch(
    env('SUPABASE_URL') + '/rest/v1/purchases?payment_id=eq.' + encodeURIComponent(orderId),
    {
      method: 'PATCH',
      headers: { ...dbHeaders(), Prefer: 'return=minimal' },
      body: JSON.stringify({ status: 'success' })
    }
  );

  // Не понижаем уже существующие особые статусы: owner, coder, subscription.
  await fetch(
    env('SUPABASE_URL') + '/rest/v1/profiles?id=eq.' + encodeURIComponent(purchase.user_id) +
      '&status=eq.free',
    {
      method: 'PATCH',
      headers: { ...dbHeaders(), Prefer: 'return=minimal' },
      body: JSON.stringify({ status: 'tester' })
    }
  );

  return true;
}

Deno.serve(async (req) => {
  // LAVA требует ответ 200; ошибки логируем, но не ретраем вечно.
  if (req.method !== 'POST') return new Response('ok', { status: 200 });

  try {
    const creds = credentials();
    if (!creds) {
      console.error('LAVA secrets are not configured');
      return new Response('ok', { status: 200 });
    }

    const raw = await req.text();
    const received =
      req.headers.get('Signature') || req.headers.get('X-Signature') || '';
    const expected = await hmacHex(raw, creds.webhookKey);
    if (!signatureMatches(received, expected)) {
      console.warn('LAVA webhook signature mismatch');
      return new Response('ok', { status: 200 });
    }

    const notification = JSON.parse(raw);
    const orderId = findOrderId(notification);
    if (!orderId) {
      console.warn('LAVA webhook without orderId');
      return new Response('ok', { status: 200 });
    }

    // Не доверяем телу уведомления: запрашиваем реальный статус у LAVA.
    const invoice = await invoiceStatus(creds, orderId);
    const granted = await fulfill(orderId, invoice);
    console.info('lava webhook', orderId, invoice && invoice.status, 'granted:', granted);
  } catch (error) {
    console.error('lava webhook error', String(error));
  }

  return new Response('ok', { status: 200 });
});
