// Fresh Visuals — проверка платежа ЮKassa после возврата на сайт.

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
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
    headers: { apikey: env('SUPABASE_ANON_KEY'), Authorization: auth }
  });
  if (!res.ok) return null;
  return await res.json();
}

async function grantTester(payment: any): Promise<boolean> {
  const userId = payment.metadata && payment.metadata.user_id;
  if (!userId) return false;

  const existingRes = await fetch(
    env('SUPABASE_URL') + '/rest/v1/purchases?payment_id=eq.' + encodeURIComponent(payment.id) + '&select=payment_id',
    { headers: dbHeaders() }
  );
  const existing = await existingRes.json().catch(() => []);
  const wasNew = Array.isArray(existing) && existing.length === 0;

  if (wasNew) {
    await fetch(env('SUPABASE_URL') + '/rest/v1/purchases', {
      method: 'POST',
      headers: { ...dbHeaders(), Prefer: 'resolution=ignore-duplicates,return=minimal' },
      body: JSON.stringify({
        payment_id: payment.id,
        user_id: userId,
        product: payment.metadata.product,
        amount: Number(payment.amount && payment.amount.value),
        currency: payment.amount && payment.amount.currency,
        status: payment.status
      })
    });
  }

  await fetch(
    env('SUPABASE_URL') + '/rest/v1/profiles?id=eq.' + encodeURIComponent(userId) + '&status=eq.free',
    {
      method: 'PATCH',
      headers: { ...dbHeaders(), Prefer: 'return=minimal' },
      body: JSON.stringify({ status: 'tester' })
    }
  );

  await fetch(
    env('SUPABASE_URL') + '/rest/v1/purchases?payment_id=eq.' + encodeURIComponent(payment.id),
    {
      method: 'PATCH',
      headers: { ...dbHeaders(), Prefer: 'return=minimal' },
      body: JSON.stringify({ status: payment.status })
    }
  );

  return wasNew;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ message: 'Method not allowed' }, 405);

  try {
    const user = await currentUser(req);
    if (!user || !user.id) return json({ message: 'Нужно войти в аккаунт.' }, 401);

    const auth = yooAuth();
    if (!auth) return json({ message: 'Оплата ещё не настроена.' }, 503);

    const body = await req.json().catch(() => ({}));
    const paymentId = String((body && body.paymentId) || '').trim();
    if (!paymentId) return json({ message: 'Не указан номер платежа.' }, 400);

    const res = await fetch('https://api.yookassa.ru/v3/payments/' + encodeURIComponent(paymentId), {
      headers: { Authorization: auth }
    });
    if (!res.ok) return json({ message: 'Платёж не найден.' }, 404);
    const payment = await res.json();

    const meta = payment.metadata || {};
    if (meta.user_id !== user.id || meta.product !== 'beta_test') {
      return json({ message: 'Платёж не относится к этому аккаунту.' }, 404);
    }

    const paid = payment.status === 'succeeded' && payment.paid === true;
    let granted = false;
    if (paid) granted = await grantTester(payment);

    return json({
      paid: paid,
      status: payment.status,
      granted: granted,
      product: meta.product
    });
  } catch (error) {
    return json({ message: 'Не удалось проверить оплату.', details: String(error) }, 500);
  }
});
