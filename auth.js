(function () {
  'use strict';

  const card = document.getElementById('authCard');
  if (!card) return;

  const cfg = window.FV_AUTH_CONFIG || {};
  const configured = Boolean(cfg.url && cfg.anonKey && !/YOUR_|PASTE_/i.test(cfg.url + cfg.anonKey));

  const el = {
    form: document.getElementById('authForm'),
    email: document.getElementById('authEmail'),
    password: document.getElementById('authPassword'),
    passwordField: document.getElementById('authPasswordField'),
    hint: document.getElementById('authHint'),
    submit: document.getElementById('authSubmit'),
    submitLabel: document.getElementById('authSubmitLabel'),
    reset: document.getElementById('authReset'),
    back: document.getElementById('authBack'),
    message: document.getElementById('authMessage'),
    unconfigured: document.getElementById('authUnconfigured'),
    logged: document.getElementById('authLogged'),
    loggedEmail: document.getElementById('authLoggedEmail'),
    plan: document.getElementById('authPlan'),
    logout: document.getElementById('authLogout'),
    navLink: document.getElementById('navAccountLink'),
    gate: document.getElementById('authGate'),
    unlocked: document.getElementById('downloadUnlocked'),
    sticky: document.getElementById('stickyLoader'),
    tabs: Array.prototype.slice.call(document.querySelectorAll('[data-auth-mode]'))
  };

  function showMessage(text, kind) {
    el.message.textContent = text || '';
    el.message.className = 'auth__message' + (text && kind ? ' is-' + kind : '');
  }

  if (!configured) {
    if (el.form) el.form.hidden = true;
    if (el.logged) el.logged.hidden = true;
    if (el.reset) el.reset.hidden = true;
    if (el.back) el.back.hidden = true;
    if (el.unconfigured) el.unconfigured.hidden = false;
    return;
  }

  if (!window.supabase || typeof window.supabase.createClient !== 'function') {
    showMessage('Не удалось загрузить систему входа. Обнови страницу позже.', 'error');
    if (el.form) el.form.querySelectorAll('input, button').forEach((node) => { node.disabled = true; });
    return;
  }

  const supabase = window.supabase.createClient(cfg.url, cfg.anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true
    }
  });

  const labels = {
    signup: { button: 'Создать аккаунт', hint: 'Пароль от 8 символов. Вход откроется сразу после регистрации.' },
    signin: { button: 'Войти', hint: 'Введи почту и пароль, с которыми регистрировался.' },
    reset: { button: 'Отправить ссылку', hint: 'Пришлём ссылку для сброса пароля на твою почту.' }
  };

  let mode = 'signup';

  function setBusy(busy) {
    if (!el.submit) return;
    el.submit.disabled = busy;
    if (el.submitLabel) el.submitLabel.textContent = busy ? 'Подожди…' : labels[mode].button;
  }

  function setMode(next, focus) {
    if (!labels[next]) return;
    mode = next;
    el.tabs.forEach((tab) => {
      const active = tab.dataset.authMode === mode;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', String(active));
    });
    if (el.passwordField) el.passwordField.hidden = mode === 'reset';
    if (el.password) {
      el.password.required = mode !== 'reset';
      el.password.autocomplete = mode === 'signup' ? 'new-password' : 'current-password';
    }
    if (el.hint) el.hint.textContent = labels[mode].hint;
    setBusy(false);
    showMessage('');
    const signedIn = Boolean(el.logged && !el.logged.hidden);
    if (el.reset) el.reset.hidden = signedIn || mode !== 'signin';
    if (el.back) el.back.hidden = signedIn || mode !== 'reset';
    if (focus && el.email) el.email.focus();
  }

  function friendlyError(error) {
    const raw = String((error && error.message) || error || '').toLowerCase();
    if (raw.includes('invalid login credentials')) return 'Неверная почта или пароль.';
    if (raw.includes('already registered') || raw.includes('user already exists')) return 'Этот адрес уже зарегистрирован. Войди или восстанови пароль.';
    if (raw.includes('email not confirmed')) return 'Подтверди почту по ссылке из письма.';
    if (raw.includes('password should be') || raw.includes('weak password')) return 'Пароль слишком простой — используй минимум 8 символов.';
    if (raw.includes('invalid format') || raw.includes('invalid email')) return 'Проверь формат почтового адреса.';
    if (raw.includes('too many requests') || raw.includes('for security purposes')) return 'Слишком много попыток. Подожди немного и попробуй снова.';
    if (raw.includes('failed to fetch') || raw.includes('network')) return 'Нет связи с сервером аккаунтов. Проверь интернет.';
    return String((error && error.message) || error || 'Не удалось выполнить действие.');
  }

  function redirectTo() {
    return window.location.origin + window.location.pathname;
  }

  async function loadPlan(userId) {
    if (!el.plan) return;
    el.plan.textContent = '…';
    const result = await supabase.from('profiles').select('plan').eq('id', userId).maybeSingle();
    if (result.error || !result.data) {
      el.plan.textContent = 'Free';
      return;
    }
    el.plan.textContent = result.data.plan === 'pro' ? 'Pro' : 'Free';
  }

  function renderUser(session) {
    const user = session && session.user;
    const signedIn = Boolean(user);
    if (el.form) el.form.hidden = signedIn;
    if (el.logged) el.logged.hidden = !signedIn;
    if (el.navLink) {
      el.navLink.textContent = signedIn ? 'Профиль' : 'Аккаунт';
      el.navLink.setAttribute('href', signedIn ? 'profile.html' : '#account');
    }
    if (el.gate) el.gate.hidden = signedIn;
    if (el.unlocked) el.unlocked.hidden = !signedIn;
    if (el.sticky) {
      el.sticky.hidden = !signedIn;
      if (signedIn) el.sticky.classList.remove('is-hidden');
    }
    if (signedIn) {
      if (el.loggedEmail) el.loggedEmail.textContent = user.email || '—';
      loadPlan(user.id);
    } else {
      if (el.plan) el.plan.textContent = 'Free';
      if (el.reset) el.reset.hidden = mode !== 'signin';
      if (el.back) el.back.hidden = mode !== 'reset';
    }
  }

  el.tabs.forEach((tab) => tab.addEventListener('click', () => setMode(tab.dataset.authMode, true)));
  if (el.reset) el.reset.addEventListener('click', () => setMode('reset', true));
  if (el.back) el.back.addEventListener('click', () => setMode('signin', true));

  if (el.form) {
    el.form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const email = (el.email && el.email.value || '').trim();
      const password = el.password && el.password.value || '';

      if (!email) return showMessage('Введи почту.', 'error');
      if (mode !== 'reset' && password.length < 8) return showMessage('Пароль должен быть не короче 8 символов.', 'error');

      setBusy(true);
      showMessage('');
      try {
        if (mode === 'signup') {
          const result = await supabase.auth.signUp({
            email: email,
            password: password,
            options: { emailRedirectTo: redirectTo() }
          });
          if (result.error) throw result.error;
          if (result.data && result.data.session) {
            showMessage('Аккаунт создан — ссылки на скачивание открыты.', 'success');
          } else {
            setMode('signin');
            showMessage('Проверь почту: отправили ссылку для подтверждения. После перехода по ней войди — тогда откроются ссылки на скачивание.', 'success');
          }
        } else if (mode === 'signin') {
          const result = await supabase.auth.signInWithPassword({ email: email, password: password });
          if (result.error) throw result.error;
          showMessage('Вы вошли — ссылки на скачивание открыты.', 'success');
        } else {
          const result = await supabase.auth.resetPasswordForEmail(email, { redirectTo: redirectTo() });
          if (result.error) throw result.error;
          showMessage('Если такой адрес зарегистрирован, на него отправлена ссылка для сброса пароля.', 'success');
        }
      } catch (error) {
        showMessage(friendlyError(error), 'error');
      } finally {
        setBusy(false);
      }
    });
  }

  if (el.logout) {
    el.logout.addEventListener('click', async () => {
      setBusy(true);
      const result = await supabase.auth.signOut();
      setBusy(false);
      if (result.error) {
        showMessage(friendlyError(result.error), 'error');
      } else {
        renderUser(null);
        setMode('signin');
        showMessage('Вы вышли из аккаунта.', 'success');
      }
    });
  }

  supabase.auth.onAuthStateChange((_event, session) => renderUser(session));
  supabase.auth.getSession()
    .then((result) => renderUser(result.data && result.data.session))
    .catch(() => renderUser(null));

  setMode('signup');
})();
