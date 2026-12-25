(function () {
  'use strict';
  const body = document.body;
  try {
    if (sessionStorage.getItem('voteguard.localPreview') === '1') {
      const notice = document.createElement('aside');
      notice.className = 'vb-local-preview-notice';
      notice.setAttribute('role', 'status');
      notice.textContent = 'Local preview only — identity is not verified. Voting, enrollment, and election results remain locked.';
      body.prepend(notice);
    }
  } catch { /* sessionStorage may be unavailable; API guards still apply. */ }
  const sidebar = document.querySelector('.vb-sidebar');
  const publicNav = document.querySelector('.vb-public-nav');
  const panel = sidebar || publicNav;
  const header = document.querySelector('.vb-topbar') || document.querySelector('.vb-public > header > div');
  const mobile = window.matchMedia('(max-width: 1023px)');
  if (/officer-booth-dashboard(?:\.html)?\/?$/.test(location.pathname)) body.classList.add('vb-officer');

  // Presentation follows the API policy; the server still authorizes every
  // request independently, including manually entered URLs and exports.
  const role = window.VoteGuard?.currentUser()?.role;
  const pageRoles = {
    'officer-booth-dashboard': ['BOOTH_OFFICER'],
    'vote-ballot': ['BOOTH_OFFICER'],
    'face-checkin': ['BOOTH_OFFICER'],
    'admin-control-center': ['ADMIN'],
    'face-enrollment': ['ADMIN', 'STATE_ADMIN_ELECTION_OFFICER'],
    'query-console': ['ADMIN', 'DISTRICT_ELECTION_OFFICER', 'STATE_ADMIN_ELECTION_OFFICER'],
    'live-results': ['DISTRICT_ELECTION_OFFICER', 'STATE_ADMIN_ELECTION_OFFICER'],
  };
  document.querySelectorAll('a[href]').forEach((link) => {
    const url = new URL(link.href);
    if (url.origin !== location.origin) return;
    const page = url.pathname.split('/').pop().replace(/\.html$/, '');
    if (pageRoles[page] && !pageRoles[page].includes(role)) link.hidden = true;
  });

  if (panel && header) {
    panel.id = panel.id || 'site-navigation';
    panel.setAttribute('aria-label', 'Main navigation');
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'vb-menu-toggle';
    toggle.setAttribute('aria-label', 'Open navigation');
    toggle.setAttribute('aria-controls', panel.id);
    toggle.setAttribute('aria-expanded', 'false');
    toggle.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg><span>Menu</span>';
    if (sidebar) header.firstElementChild.prepend(toggle);
    else header.lastElementChild.prepend(toggle);

    if (sidebar) {
      const title = document.createElement('div');
      title.className = 'vb-toolbar-title';
      title.textContent = ({
        'officer-booth-dashboard.html': 'Officer booth', 'admin-control-center.html': 'Election control',
        'query-console.html': 'Query console', 'live-results.html': 'Election results',
        'vote-ballot.html': 'Voter ballot', 'about-hardware.html': 'About & hardware',
      })[location.pathname.split('/').pop()] || 'Vision Ballot';
      header.firstElementChild.append(title);
    }

    const backdrop = document.createElement('div');
    backdrop.className = 'vb-nav-backdrop';
    backdrop.hidden = true;
    backdrop.setAttribute('aria-hidden', 'true');
    body.append(backdrop);
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'vb-nav-close';
    close.setAttribute('aria-label', 'Close navigation');
    close.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>';
    panel.append(close);
    let open = false;
    const background = sidebar ? document.querySelector('.vb-workspace') : document.querySelector('main');

    function setOpen(next, restoreFocus = true) {
      open = next && mobile.matches;
      body.classList.toggle('vb-nav-open', open);
      toggle.setAttribute('aria-expanded', String(open));
      toggle.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
      backdrop.hidden = !open;
      panel.inert = mobile.matches && !open;
      if (background) background.inert = open;
      if (open) close.focus();
      else if (restoreFocus && mobile.matches) toggle.focus();
    }
    toggle.addEventListener('click', () => setOpen(!open));
    close.addEventListener('click', () => setOpen(false));
    backdrop.addEventListener('click', () => setOpen(false));
    panel.addEventListener('click', (event) => { if (event.target.closest('a')) setOpen(false, false); });
    document.addEventListener('keydown', (event) => {
      if (!open) return;
      if (event.key === 'Escape') { event.preventDefault(); setOpen(false); }
      if (event.key === 'Tab') {
        const items = [...panel.querySelectorAll('a[href], button:not([disabled]), [tabindex="0"]')].filter((el) => el.getClientRects().length);
        const first = items[0], last = items[items.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    });
    mobile.addEventListener('change', () => setOpen(false, false));
    setOpen(false, false);
    panel.querySelectorAll('a[href]').forEach((link) => {
      const url = new URL(link.href);
      const canonical = (path) => path.replace(/\.html$/, '').replace(/\/$/, '') || '/home';
      if (canonical(url.pathname) === canonical(location.pathname) && !url.hash) link.setAttribute('aria-current', 'page');
    });
  }

  document.querySelectorAll('table').forEach((table) => {
    let wrapper = table.parentElement;
    if (!wrapper.classList.contains('overflow-x-auto') && !wrapper.style.overflowX) {
      wrapper = document.createElement('div');
      table.before(wrapper);
      wrapper.append(table);
    }
    wrapper.classList.add('vb-table-scroll');
    wrapper.tabIndex = 0;
    wrapper.setAttribute('role', 'region');
    wrapper.setAttribute('aria-label', 'Data table. Scroll horizontally for more columns.');
  });
  document.querySelectorAll('[id^="role-"][onclick]').forEach((role) => {
    role.tabIndex = 0;
    role.setAttribute('role', 'button');
    role.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); role.click(); }
    });
  });
  document.querySelectorAll('button[title]:not([aria-label])').forEach((button) => button.setAttribute('aria-label', button.title));
  document.querySelectorAll('input[placeholder]:not([aria-label])').forEach((input) => {
    if (!input.labels?.length) input.setAttribute('aria-label', input.placeholder);
  });
  document.querySelectorAll('img').forEach((image) => {
    image.decoding = 'async';
    if (image.getBoundingClientRect().top > window.innerHeight) image.loading = 'lazy';
  });

  // Language is a separate preference area, never part of account actions.
  function placeLanguageToggle() {
    const language = document.getElementById('vg-lang-toggle');
    if (!language) return;
    language.classList.add('vb-language-toggle');
    let region = document.querySelector('.vb-language-region');
    if (!region) {
      region = document.createElement('section');
      region.className = 'vb-language-region';
      region.setAttribute('aria-label', 'Language preferences');
      const label = document.createElement('span');
      label.className = 'vb-language-label';
      label.textContent = 'Language';
      region.append(label);
      if (sidebar) (sidebar.querySelector('nav') || sidebar.lastElementChild).after(region);
      else if (body.classList.contains('vb-auth')) document.querySelector('.vb-auth > main > div').prepend(region);
      else if (body.classList.contains('vb-public')) document.querySelector('main').prepend(region);
      else (document.querySelector('.vb-utility .top') || document.querySelector('main') || body.lastElementChild).after(region);
    }
    region.append(language);
  }
  document.addEventListener('DOMContentLoaded', placeLanguageToggle, { once: true });
  mobile.addEventListener('change', placeLanguageToggle);
  placeLanguageToggle();

  const checkBackend = document.getElementById('btn-check-backend');
  if (checkBackend) {
    async function check() {
      if (checkBackend.disabled || !window.VoteGuard?.ensureBackendReady) return;
      const label = document.getElementById('backend-readiness-label');
      const panel = checkBackend.closest('.vb-readiness');
      checkBackend.disabled = true;
      panel.dataset.state = 'checking';
      label.textContent = 'Connecting… a sleeping server can take about a minute.';
      const result = await window.VoteGuard.ensureBackendReady();
      panel.dataset.state = result.ok ? 'ready' : 'error';
      label.textContent = result.ok ? 'Election server is reachable. Sign-in also requires enrollment.' : result.data.message;
      checkBackend.textContent = result.ok ? 'Check again' : 'Retry connection';
      checkBackend.disabled = false;
    }
    checkBackend.addEventListener('click', check);
    check(); // Single page-load check, not a keep-alive or background monitor.
  }
})();
