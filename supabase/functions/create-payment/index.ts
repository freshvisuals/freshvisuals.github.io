// Fresh Visuals — создание счёта LAVA на бета-тест (50 ₽).
// Секреты: LAVA_SHOP_ID, LAVA_SECRET_KEY.

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

const SITE_URL = 'https://freshvisuals.github.io/';
const LAVA_API = 'https://api.lava.ru/business';
const WEBHOOK_URL = 'https://nkdkyuabnmzzvkmcnvfv.supabase.co/functions/v1/lava-webhook';
const PRODUCT = {
  code: 'beta_test',
  title: 'Бета-тест Fresh Visuals',
  sum: 50,
  currency: 'RUB'
};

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

async function currentUser(req: Request): Promise<any | null> {
  const auth = req.headers.get('Authorization');
  if (!auth) return null;
  const res = await fetch(env('SUPABASE_URL') + '/auth/v1/user', {
    headers: {
      apikey: env('SUPABASE_ANON_KEY'),
      Authorization: auth
    }
  });
  if (!res.ok) return null;
  return await res.json();
}

function dbHeaders(): Record<string, string> {
  const key = env('SUPABASE_SERVICE_ROLE_KEY');
  return {
    apikey: key,
    Authorization: 'Bearer ' + key,
    'Content-Type': 'application/json'
  };
}

function makeOrderId(userId: string): string {
  const clean = userId.replace(/-/g, '').slice(0, 12);
  return 'fv_' + clean + '_' + Date.now().toString(36) + '_' + crypto.randomUUID().slice(0, 8);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ message: 'Method not allowed' }, 405);

  try {
    const user = await currentUser(req);
    if (!user || !user.id) return json({ message: 'Нужно войти в аккаунт.' }, 401);

    const body = await req.json().catch(() => ({}));
    if (body && body.product && body.product !== PRODUCT.code) {
      return json({ message: 'Неизвестный товар.' }, 400);
    }

    const creds = lavaCredentials();
    if (!creds) {
      return json({ message: 'Оплата ещё не настроена: не заданы ключи LAVA.' }, 503);
    }

    const orderId = makeOrderId(user.id);
    const successUrl = SITE_URL + '?shop=' + PRODUCT.code + '&payment_id=' + encodeURIComponent(orderId);
    const failUrl = SITE_URL + '?shop=' + PRODUCT.code + '&fail=1';

    // Порядок полей важен: подписываем ровно ту строку, которую отправляем.
    const payload = {
      sum: PRODUCT.sum,
      orderId,
      shopId: creds.shopId,
      hookUrl: WEBHOOK_URL,
      customFields: JSON.stringify({
        user_id: user.id,
        product: PRODUCT.code,
        email: user.email || ''
      }),
      comment: PRODUCT.title,
      failUrl,
      successUrl,
      expire: 180
    };
    const raw = JSON.stringify(payload);
    const signature = await hmacHex(raw, creds.secret);

    const invoiceRes = await fetch(LAVA_API + '/invoice/create', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Signature: signature
      },
      body: raw
    });

    const invoiceText = await invoiceRes.text();
    let invoice: any = null;
    try { invoice = JSON.parse(invoiceText); } catch (_) {}
    const data = invoice && invoice.data;

    if (!invoiceRes.ok || !data || !data.url) {
      return json({
        message: 'LAVA не смогла создать счёт.',
        details: (invoice && invoice.error) || String(invoiceText).slice(0, 300)
      }, 502);
    }

    const saveRes = await fetch(env('SUPABASE_URL') + '/rest/v1/purchases', {
      method: 'POST',
      headers: {
        ...dbHeaders(),
        Prefer: 'resolution=ignore-duplicates,return=minimal'
      },
      body: JSON.stringify({
        payment_id: orderId,
        user_id: user.id,
        product: PRODUCT.code,
        amount: PRODUCT.sum,
        currency: PRODUCT.currency,
        status: data.status || 'created'
      })
    });
    if (!saveRes.ok && saveRes.status !== 409) {
      return json({ message: 'Счёт создан, но не удалось сохранить его в аккаунте.' }, 500);
    }

    return json({
      paymentId: orderId,
      confirmationUrl: data.url,
      amount: '50.00',
      currency: PRODUCT.currency
    });
  } catch (error) {
    return json({ message: 'Внутренняя ошибка сервера оплаты.', details: String(error) }, 500);
  }
});
