// Fresh Visuals — проверка счёта LAVA после возврата на сайт.

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

const LAVA_API = 'https://api.lava.ru/business';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });
}

function env(name: string): string {
  return (Deno.env.get(name) || '').trim();
}

function lavaCredentials(): { shopId: string; secret: string } | null {
  const shopId = env('LAVA_SHOP_ID');
  const secret = env('LAVA_SECRET_KEY');
  if (!shopId || !secret || /^(your|paste|xxx)/i.test(shopId + secret)) return null;
  return { shopId, secret };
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

function dbHeaders(): Record<string, string> {
  const key = env('SUPABASE_SERVICE_ROLE_KEY');
  return {
    apikey: key,
    Authorization: 'Bearer ' + key,
    'Content-Type': 'application/json'
  };
}

async function currentUser(req: Request): Promise<any | null> {
  const auth = req.headers.get('Authorization');
  if (!auth) return null;
  const res = await fetch(env('SUPABASE_URL') + '/auth/v1/user', {
    headers: { apikey: env('SUPABASE_ANON_KEY'), Authorization: auth }
  });
  if (!res.ok) return null;
  return await res.json();
}

async function lavaStatus(
  creds: { shopId: string; secret: string },
  orderId: string
): Promise<any | null> {
  // Передаём только один идентификатор — orderId, который вернул create-payment.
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

async function purchaseByOrder(orderId: string): Promise<any | null> {
  const res = await fetch(
    env('SUPABASE_URL') + '/rest/v1/purchases?payment_id=eq.' + encodeURIComponent(orderId) +
      '&select=payment_id,user_id,product,amount,status',
    { headers: dbHeaders() }
  );
  if (!res.ok) return null;
  const rows = await res.json().catch(() => []);
  return Array.isArray(rows) && rows.length ? rows[0] : null;
}

async function fulfill(orderId: string, invoice: any, purchase: any): Promise<boolean> {
  if (!invoice || invoice.status !== 'success') return false;
  if (invoice.shop_id && invoice.shop_id !== env('LAVA_SHOP_ID')) return false;
  if (!(Number(invoice.amount) >= 50)) return false;
  if (purchase.product !== 'beta_test') return false;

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
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ message: 'Method not allowed' }, 405);

  try {
    const user = await currentUser(req);
    if (!user || !user.id) return json({ message: 'Нужно войти в аккаунт.' }, 401);

    const creds = lavaCredentials();
    if (!creds) return json({ message: 'Оплата ещё не настроена.' }, 503);

    const body = await req.json().catch(() => ({}));
    const orderId = String((body && body.paymentId) || '').trim();
    if (!orderId) return json({ message: 'Не указан номер счёта.' }, 400);

    const purchase = await purchaseByOrder(orderId);
    if (!purchase || purchase.user_id !== user.id) {
      return json({ message: 'Счёт не относится к этому аккаунту.' }, 404);
    }

    const invoice = await lavaStatus(creds, orderId);
    if (!invoice) return json({ message: 'Счёт не найден.' }, 404);

    const paid = invoice.status === 'success';
    const granted = paid ? await fulfill(orderId, invoice, purchase) : false;

    return json({
      paid,
      status: invoice.status,
      granted,
      product: 'beta_test'
    });
  } catch (error) {
    return json({ message: 'Не удалось проверить оплату.', details: String(error) }, 500);
  }
});
