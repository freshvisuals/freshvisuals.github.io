// Fresh Visuals — webhook ЮKassa. Выдаёт статус «тестер» после payment.succeeded.
// Это единственная функция, у которой выключена проверка JWT.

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

async function fulfill(payment: any): Promise<boolean> {
  const meta = payment.metadata || {};
  const userId = meta.user_id;
  if (!userId || meta.product !== 'beta_test') return false;

  const amount = Number(payment.amount && payment.amount.value);
  if (!(amount >= 50) || payment.amount.currency !== 'RUB') return false;

  if (payment.status !== 'succeeded' || payment.paid !== true) return false;

  const existingRes = await fetch(
    env('SUPABASE_URL') + '/rest/v1/purchases?payment_id=eq.' + encodeURIComponent(payment.id) + '&select=payment_id',
    { headers: dbHeaders() }
  );
  const existing = await existingRes.json().catch(() => []);
  const wasNew = Array.isArray(existing) && existing.length === 0;

  if (wasNew) {
    const insertRes = await fetch(env('SUPABASE_URL') + '/rest/v1/purchases', {
      method: 'POST',
      headers: { ...dbHeaders(), Prefer: 'resolution=ignore-duplicates,return=minimal' },
      body: JSON.stringify({
        payment_id: payment.id,
        user_id: userId,
        product: 'beta_test',
        amount: amount,
        currency: 'RUB',
        status: payment.status
      })
    });
    if (!insertRes.ok && insertRes.status !== 409) return false;
  } else {
    await fetch(
      env('SUPABASE_URL') + '/rest/v1/purchases?payment_id=eq.' + encodeURIComponent(payment.id),
      {
        method: 'PATCH',
        headers: { ...dbHeaders(), Prefer: 'return=minimal' },
        body: JSON.stringify({ status: payment.status })
      }
    );
  }

  // Не понижаем уже существующие особые статусы: owner, coder, subscription.
  await fetch(
    env('SUPABASE_URL') + '/rest/v1/profiles?id=eq.' + encodeURIComponent(userId) + '&status=eq.free',
    {
      method: 'PATCH',
      headers: { ...dbHeaders(), Prefer: 'return=minimal' },
      body: JSON.stringify({ status: 'tester' })
    }
  );

  return true;
}

Deno.serve(async (req) => {
  // ЮKassa требует ответ 200; ошибки логируем, но не ретраем вечно.
  if (req.method !== 'POST') return new Response('ok', { status: 200 });

  try {
    const auth = yooAuth();
    if (!auth) {
      console.error('YOOKASSA secrets are not configured');
      return new Response('ok', { status: 200 });
    }

    const notification = await req.json().catch(() => ({}));
    if (notification.event !== 'payment.succeeded') {
      return new Response('ok', { status: 200 });
    }

    const paymentId = notification.object && notification.object.id;
    if (!paymentId) return new Response('ok', { status: 200 });

    // Подлинность подтверждаем запросом к API ЮKassa, а не данными из уведомления.
    const res = await fetch('https://api.yookassa.ru/v3/payments/' + encodeURIComponent(paymentId), {
      headers: { Authorization: auth }
    });
    if (!res.ok) return new Response('ok', { status: 200 });
    const payment = await res.json();

    const granted = await fulfill(payment);
    console.info('yookassa webhook', payment.id, payment.status, 'granted:', granted);
  } catch (error) {
    console.error('yookassa webhook error', String(error));
  }

  return new Response('ok', { status: 200 });
});
