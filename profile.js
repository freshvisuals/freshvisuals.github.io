(function () {
  'use strict';

  const cfg = window.FV_AUTH_CONFIG || {};
  const configured = Boolean(cfg.url && cfg.anonKey && !/YOUR_|PASTE_/i.test(cfg.url + cfg.anonKey));

  const el = {
    signedOut: document.getElementById('profileSignedOut'),
    signedIn: document.getElementById('profileSignedIn'),
    unconfigured: document.getElementById('profileUnconfigured'),
    email: document.getElementById('profileEmail'),
    nickname: document.getElementById('profileNickname'),
    playWhere: document.getElementById('profilePlayWhere'),
    plan: document.getElementById('profilePlan'),
    status: document.getElementById('profileStatus'),
    message: document.getElementById('profileMessage'),
    save: document.getElementById('profileSave'),
    logout: document.getElementById('profileLogout'),
    admin: document.getElementById('adminPanel'),
    adminRows: document.getElementById('adminRows'),
    adminRefresh: document.getElementById('adminRefresh'),
    adminMessage: document.getElementById('adminMessage')
  };

  const STATUS_LABELS = {
    owner: 'Овнер',
    tester: 'тестер',
    coder: 'кодер',
    free: 'free',
    subscription: 'Подписка'
  };
  const STATUS_VALUES = Object.keys(STATUS_LABELS);

  function profileMessage(text, kind) {
    if (!el.message) return;
    el.message.textContent = text || '';
    el.message.className = 'auth__message' + (text && kind ? ' is-' + kind : '');
  }

  function adminMessage(text, kind) {
    if (!el.adminMessage) return;
    el.adminMessage.textContent = text || '';
    el.adminMessage.className = 'auth__message' + (text && kind ? ' is-' + kind : '');
  }

  function statusLabel(value) {
    return STATUS_LABELS[value] || value || 'free';
  }

  if (!configured) {
    if (el.signedIn) el.signedIn.hidden = true;
    if (el.unconfigured) el.unconfigured.hidden = false;
    return;
  }

  if (!window.supabase || typeof window.supabase.createClient !== 'function') {
    if (el.signedIn) el.signedIn.hidden = true;
    if (el.unconfigured) {
      el.unconfigured.textContent = 'Не удалось загрузить профиль. Обнови страницу позже.';
      el.unconfigured.hidden = false;
    }
    return;
  }

  const supabase = window.supabase.createClient(cfg.url, cfg.anonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });

  let currentUser = null;
  let currentProfile = null;
  let ownerMode = false;

  function resetAdmin() {
    ownerMode = false;
    if (el.admin) el.admin.hidden = true;
    if (el.adminRows) el.adminRows.innerHTML = '';
  }

  function renderProfile(data) {
    currentProfile = data || null;
    if (el.nickname) el.nickname.value = (data && data.nickname) || '';
    if (el.playWhere) el.playWhere.value = (data && data.play_where) || '';
    if (el.plan) el.plan.textContent = (data && data.plan === 'pro') ? 'Pro' : 'Free';
    if (el.status) el.status.textContent = statusLabel(data && data.status);
    ownerMode = Boolean(data && data.status === 'owner');
    if (el.admin) el.admin.hidden = !ownerMode;
    if (ownerMode) loadAdmin();
  }

  async function loadProfile(user) {
    profileMessage('');
    const result = await supabase
      .from('profiles')
      .select('id, email, nickname, play_where, status, plan')
      .eq('id', user.id)
      .maybeSingle();

    if (result.error || !result.data) {
      profileMessage('Не удалось загрузить профиль.', 'error');
      renderProfile({ id: user.id, email: user.email, status: 'free', plan: 'free' });
      return;
    }
    renderProfile(result.data);
  }

  function renderUser(session) {
    const user = session && session.user;
    currentUser = user || null;
    if (el.signedOut) el.signedOut.hidden = Boolean(user);
    if (el.signedIn) el.signedIn.hidden = !user;
    if (!user) {
      profileMessage('');
      resetAdmin();
      return;
    }
    if (el.email) el.email.textContent = user.email || '—';
    loadProfile(user);
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function options(values, labels, selected) {
    return values.map((value) =>
      '<option value="' + escapeHtml(value) + '"' + (value === selected ? ' selected' : '') + '>' +
      escapeHtml(labels[value] || value) + '</option>'
    ).join('');
  }

  async function loadAdmin() {
    if (!ownerMode || !el.adminRows) return;
    adminMessage('Загружаем список…');
    const result = await supabase
      .from('profiles')
      .select('id, email, nickname, play_where, status, plan')
      .order('email', { ascending: true });

    if (result.error) {
      adminMessage('Не удалось загрузить аккаунты: ' + result.error.message, 'error');
      return;
    }

    el.adminRows.innerHTML = (result.data || []).map((row) =>
      '<tr data-id="' + escapeHtml(row.id) + '">' +
        '<td class="admin-email">' + escapeHtml(row.email) + '</td>' +
        '<td>' + escapeHtml(row.nickname || '—') + '</td>' +
        '<td>' + escapeHtml(row.play_where || '—') + '</td>' +
        '<td><select data-field="status">' +
          options(STATUS_VALUES, STATUS_LABELS, row.status) +
        '</select></td>' +
        '<td><select data-field="plan">' +
          options(['free', 'pro'], { free: 'Free', pro: 'Pro' }, row.plan) +
        '</select></td>' +
        '<td><button class="btn btn--ghost btn--small" type="button" data-admin-save>Сохранить</button></td>' +
      '</tr>'
    ).join('');
    adminMessage('');
  }

  if (el.save) {
    el.save.addEventListener('click', async () => {
      if (!currentUser) return;
      const nickname = (el.nickname && el.nickname.value || '').trim();
      const playWhere = (el.playWhere && el.playWhere.value || '').trim();
      el.save.disabled = true;
      profileMessage('Сохраняем…');
      const result = await supabase
        .from('profiles')
        .update({ nickname: nickname, play_where: playWhere })
        .eq('id', currentUser.id);
      el.save.disabled = false;
      if (result.error) {
        profileMessage('Не удалось сохранить: ' + result.error.message, 'error');
        return;
      }
      profileMessage('Профиль сохранён.', 'success');
      loadProfile(currentUser);
    });
  }

  if (el.logout) {
    el.logout.addEventListener('click', async () => {
      const result = await supabase.auth.signOut();
      if (result.error) {
        profileMessage('Не удалось выйти: ' + result.error.message, 'error');
        return;
      }
      renderUser(null);
    });
  }

  if (el.adminRefresh) {
    el.adminRefresh.addEventListener('click', loadAdmin);
  }

  if (el.adminRows) {
    el.adminRows.addEventListener('click', async (event) => {
      const button = event.target.closest('[data-admin-save]');
      if (!button || !ownerMode) return;
      const row = button.closest('tr');
      if (!row) return;
      const id = row.dataset.id;
      const status = row.querySelector('[data-field="status"]').value;
      const plan = row.querySelector('[data-field="plan"]').value;
      button.disabled = true;
      adminMessage('Сохраняем…');
      const result = await supabase
        .from('profiles')
        .update({ status: status, plan: plan })
        .eq('id', id);
      button.disabled = false;
      if (result.error) {
        adminMessage('Ошибка: ' + result.error.message, 'error');
        return;
      }
      adminMessage('Статус обновлён.', 'success');
      if (currentProfile && currentProfile.id === id) loadProfile(currentUser);
      loadAdmin();
    });
  }

  supabase.auth.onAuthStateChange((_event, session) => renderUser(session));
  supabase.auth.getSession()
    .then((result) => renderUser(result.data && result.data.session))
    .catch(() => renderUser(null));
})();
