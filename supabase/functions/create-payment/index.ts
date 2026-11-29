// Fresh Visuals — создание платежа ЮKassa на бета-тест (50 ₽).
// Секреты: YOOKASSA_SHOP_ID, YOOKASSA_SECRET_KEY.

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

const SITE_URL = 'https://freshvisuals.github.io/';
const PRODUCT = {
  code: 'beta_test',
  title: 'Бета-тест Fresh Visuals',
  value: '50.00',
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

function yooAuth(): string | null {
  const shopId = env('YOOKASSA_SHOP_ID');
  const secret = env('YOOKASSA_SECRET_KEY');
  if (!shopId || !secret || /^(your|paste|xxx|test_)/i.test(shopId + secret)) return null;
  return 'Basic ' + btoa(shopId + ':' + secret);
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
    headers: {
      apikey: env('SUPABASE_ANON_KEY'),
      Authorization: auth
    }
  });
  if (!res.ok) return null;
  return await res.json();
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

    const auth = yooAuth();
    if (!auth) {
      return json({ message: 'Оплата ещё не настроена: не заданы ключи ЮKassa.' }, 503);
    }

    const paymentRes = await fetch('https://api.yookassa.ru/v3/payments', {
      method: 'POST',
      headers: {
        Authorization: auth,
        'Content-Type': 'application/json',
        'Idempotence-Key': crypto.randomUUID()
      },
      body: JSON.stringify({
        amount: { value: PRODUCT.value, currency: PRODUCT.currency },
        payment_method_data: { type: 'bank_card' },
        confirmation: {
          type: 'redirect',
          return_url: SITE_URL + '?shop=' + PRODUCT.code
        },
        capture: true,
        description: PRODUCT.title,
        metadata: {
          product: PRODUCT.code,
          user_id: user.id,
          email: user.email || ''
        }
      })
    });

    const paymentText = await paymentRes.text();
    let payment: any = null;
    try { payment = JSON.parse(paymentText); } catch (_) {}
    if (!paymentRes.ok || !payment) {
      return json({
        message: 'ЮKassa не смогла создать платёж.',
        details: payment && (payment.message || payment.description) || paymentText.slice(0, 300)
      }, 502);
    }

    const confirmationUrl = payment.confirmation && payment.confirmation.confirmation_url;
    if (!confirmationUrl) {
      return json({ message: 'ЮKassa не вернула ссылку на оплату.' }, 502);
    }

    // Записываем платёж сразу; webhook или check-payment обновят статус.
    const saveRes = await fetch(env('SUPABASE_URL') + '/rest/v1/purchases', {
      method: 'POST',
      headers: {
        ...dbHeaders(),
        Prefer: 'resolution=merge-duplicates,return=minimal'
      },
      body: JSON.stringify({
        payment_id: payment.id,
        user_id: user.id,
        product: PRODUCT.code,
        amount: Number(PRODUCT.value),
        currency: PRODUCT.currency,
        status: payment.status || 'pending'
      })
    });
    if (!saveRes.ok) {
      return json({ message: 'Платёж создан, но не удалось сохранить его в аккаунте.' }, 500);
    }

    return json({
      paymentId: payment.id,
      confirmationUrl: confirmationUrl,
      amount: PRODUCT.value,
      currency: PRODUCT.currency
    });
  } catch (error) {
    return json({ message: 'Внутренняя ошибка сервера оплаты.', details: String(error) }, 500);
  }
});
