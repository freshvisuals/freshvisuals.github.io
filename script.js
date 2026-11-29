document.documentElement.classList.add('js');

const revealItems = document.querySelectorAll('.reveal');
const revealAll = () => revealItems.forEach((item) => item.classList.add('is-visible'));

// Safety net: content must never stay hidden if a later script error occurs.
window.addEventListener('error', revealAll, { once: true });
window.setTimeout(revealAll, 8000);

const toggle = document.getElementById('navToggle');
const menu = document.getElementById('navMenu');
const header = document.querySelector('.header');
const toast = document.getElementById('toast');

const setMenu = (open) => {
  if (!toggle || !menu) return;
  menu.classList.toggle('is-open', open);
  toggle.setAttribute('aria-expanded', String(open));
  toggle.setAttribute('aria-label', open ? 'Закрыть меню' : 'Открыть меню');
};

if (toggle && menu) {
  toggle.addEventListener('click', () => {
    setMenu(!menu.classList.contains('is-open'));
  });

  menu.querySelectorAll('a').forEach((link) => {
    link.addEventListener('click', () => setMenu(false));
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && menu.classList.contains('is-open')) {
      setMenu(false);
      toggle.focus();
    }
  });

  document.addEventListener('click', (event) => {
    if (!menu.classList.contains('is-open')) return;
    if (!menu.contains(event.target) && !toggle.contains(event.target)) setMenu(false);
  });

  window.addEventListener('resize', () => {
    if (window.innerWidth > 920 && menu.classList.contains('is-open')) setMenu(false);
  }, { passive: true });
}

if (header) {
  const onScroll = () => header.classList.toggle('is-scrolled', window.scrollY > 12);
  onScroll();
  window.addEventListener('scroll', onScroll, { passive: true });
}

if ('IntersectionObserver' in window) {
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -40px' });

  revealItems.forEach((item) => observer.observe(item));
} else {
  revealAll();
}

document.querySelectorAll('.faq details').forEach((details) => {
  details.addEventListener('toggle', () => {
    if (!details.open) return;
    document.querySelectorAll('.faq details').forEach((other) => {
      if (other !== details) other.open = false;
    });
  });
});

function showToast(message) {
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add('is-shown');
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => toast.classList.remove('is-shown'), 2200);
}

document.querySelectorAll('[data-copy]').forEach((button) => {
  button.addEventListener('click', async () => {
    const value = button.dataset.copy || '';
    try {
      await navigator.clipboard.writeText(value);
      showToast('Путь скопирован');
    } catch {
      const input = document.createElement('textarea');
      input.value = value;
      input.style.position = 'fixed';
      input.style.opacity = '0';
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      input.remove();
      showToast('Путь скопирован');
    }
  });
});

const stickyLoader = document.getElementById('stickyLoader');
const stickyLoaderClose = document.getElementById('stickyLoaderClose');
if (stickyLoader) {
  let stickyHidden = false;
  try { stickyHidden = localStorage.getItem('fvStickyLoaderHidden') === '1'; } catch (_) {}
  if (stickyHidden) {
    stickyLoader.classList.add('is-hidden');
  } else {
    window.setTimeout(() => stickyLoader.classList.add('is-visible'), 900);
  }
  if (stickyLoaderClose) {
    stickyLoaderClose.addEventListener('click', () => {
      stickyLoader.classList.remove('is-visible');
      stickyLoader.classList.add('is-hidden');
      try { localStorage.setItem('fvStickyLoaderHidden', '1'); } catch (_) {}
    });
  }
}

const year = document.getElementById('year');
if (year) year.textContent = String(new Date().getFullYear());
