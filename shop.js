(function () {
  'use strict';

  const section = document.getElementById('store');
  if (!section) return;

  const cfg = window.FV_AUTH_CONFIG || {};
  const configured = Boolean(cfg.url && cfg.anonKey && !/YOUR_|PASTE_/i.test(cfg.url + cfg.anonKey));

  const el = {
    signedOut: document.getElementById('shopSignedOut'),
    signedIn: document.getElementById('shopSignedIn'),
    email: document.getElementById('shopEmail'),
    status: document.getElementById('shopStatus'),
    buy: document.getElementById('shopBuy'),
    message: document.getElementById('shopMessage'),
    history: document.getElementById('shopHistory'),
    historyRows: document.getElementById('shopHistoryRows')
  };

  function message(text, kind) {
    if (!el.message) return;
    el.message.textContent = text || '';
    el.message.className = 'shop__message' + (text && kind ? ' is-' + kind : '');
  }

  function setBusy(busy) {
    if (!el.buy) return;
    el.buy.disabled = busy;
    const label = el.buy.querySelector('[data-shop-buy-label]');
    if (label) label.textContent = busy ? 'Подожди…' : 'Купить за 50 ₽';
  }

  if (!configured) {
    if (el.buy) el.buy.disabled = true;
    message('Магазин будет доступен после подключения аккаунтов.', 'error');
    return;
  }

  if (!window.supabase || typeof window.supabase.createClient !== 'function') {
    if (el.buy) el.buy.disabled = true;
    message('Не удалось загрузить магазин. Обнови страницу позже.', 'error');
    return;
  }

  const supabase = window.supabase.createClient(cfg.url, cfg.anonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });

  let currentUser = null;

  function friendlyError(error) {
    const raw = String((error && error.message) || error || '').toLowerCase();
    if (raw.includes('not configured') || raw.includes('yookassa')) return 'Оплата ещё не настроена. Напиши в Discord, как только магазин будет готов.';
    if (raw.includes('unauthorized') || raw.includes('jwt') || raw.includes('authorization')) return 'Войди в аккаунт и попробуй снова.';
    if (raw.includes('network') || raw.includes('failed to fetch')) return 'Нет связи с сервером оплаты. Проверь интернет.';
    return String((error && error.message) || error || 'Не удалось начать оплату.');
  }

  async function errorText(error) {
    let details = error;
    if (error && error.context && typeof error.context.json === 'function') {
      try { details = await error.context.json(); } catch (_) {}
    }
    if (details && details.error) details = details.error;
    if (details && details.message) return friendlyError(details);
    return friendlyError(error);
  }

  async function loadPurchases(user) {
    if (!el.history || !el.historyRows) return;
    const result = await supabase
      .from('purchases')
      .select('payment_id, product, amount, currency, status, created_at')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(5);

    if (result.error) {
      el.history.hidden = true;
      return;
    }
    const rows = result.data || [];
    if (!rows.length) {
      el.history.hidden = true;
      return;
    }
    el.history.hidden = false;
    el.historyRows.innerHTML = rows.map((row) => {
      const date = new Date(row.created_at);
      const dateText = Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('ru-RU');
      const paid = row.status === 'succeeded';
      return '<li><span>Бета-тест · ' + Number(row.amount).toFixed(0) + ' ' + escapeHtml(row.currency) +
        '</span><small>' + escapeHtml(dateText) + ' · ' + (paid ? 'оплачено' : 'ожидание оплаты') + '</small></li>';
    }).join('');
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  async function refreshProfileStatus(user) {
    if (!el.status) return;
    const result = await supabase.from('profiles').select('status').eq('id', user.id).maybeSingle();
    const labels = { owner: 'Овнер', tester: 'тестер', coder: 'кодер', free: 'free', subscription: 'Подписка' };
    const status = result.data && result.data.status;
    el.status.textContent = labels[status] || status || 'free';
  }

  function renderUser(session) {
    const user = session && session.user;
    currentUser = user || null;
    if (el.signedOut) el.signedOut.hidden = Boolean(user);
    if (el.signedIn) el.signedIn.hidden = !user;
    if (!user) {
      if (el.status) el.status.textContent = '—';
      if (el.history) el.history.hidden = true;
      return;
    }
    if (el.email) el.email.textContent = user.email || '—';
    refreshProfileStatus(user);
    loadPurchases(user);
  }

  async function buy() {
    if (!currentUser) {
      message('Сначала войди в аккаунт.', 'error');
      const account = document.getElementById('account');
      if (account) account.scrollIntoView({ behavior: 'smooth' });
      return;
    }

    setBusy(true);
    message('Создаём платёж…');
    try {
      const result = await supabase.functions.invoke('create-payment', {
        body: { product: 'beta_test' }
      });
      if (result.error) throw result.error;
      const url = result.data && (result.data.confirmationUrl || result.data.confirmation_url);
      if (!url) throw new Error('Сервер оплаты не вернул ссылку.');
      message('Переправляем на страницу оплаты ЮKassa…', 'success');
      window.location.assign(url);
    } catch (error) {
      message(await errorText(error), 'error');
    } finally {
      setBusy(false);
    }
  }

  if (el.buy) el.buy.addEventListener('click', buy);

  async function handleReturn() {
    const params = new URLSearchParams(window.location.search);
    if (!params.has('shop') && !params.has('payment_id')) return;

    const paymentId = params.get('payment_id');
    try {
      window.history.replaceState({}, document.title, window.location.pathname + '#store');
    } catch (_) {}

    const store = document.getElementById('store');
    if (store) window.setTimeout(() => store.scrollIntoView({ behavior: 'smooth' }), 300);

    if (!paymentId || !currentUser) {
      message('Если оплата прошла, статус «тестер» появится в профиле в течение нескольких секунд.', 'success');
      return;
    }

    message('Проверяем оплату…');
    try {
      const result = await supabase.functions.invoke('check-payment', {
        body: { paymentId: paymentId }
      });
      if (result.error) throw result.error;
      if (result.data && result.data.paid) {
        message('Оплата подтверждена. Статус «тестер» уже в твоём профиле.', 'success');
      } else {
        message('Платёж ещё обрабатывается. Обнови страницу «Профиль» чуть позже.', 'success');
      }
      if (currentUser) {
        refreshProfileStatus(currentUser);
        loadPurchases(currentUser);
      }
    } catch (error) {
      message('Платёж принят. Если статус не обновился сразу, обнови страницу позже.', 'success');
    }
  }

  supabase.auth.onAuthStateChange((_event, session) => renderUser(session));
  supabase.auth.getSession()
    .then((result) => {
      renderUser(result.data && result.data.session);
      return handleReturn();
    })
    .catch(() => {
      renderUser(null);
      return handleReturn();
    });
})();
