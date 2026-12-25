/**
 * Vision Ballot frontend <-> backend wiring.
 * Shared by every page in frontend/stitch-pages/. Talks to the real
 * Vision Ballot Express API (backend/README.md has the full route list).
 *
 * Design choices, deliberate and documented (see docs/CHANGELOG.md):
 * - No frontend framework yet — these are still the raw Stitch mockups,
 *   just wired for real. Vanilla fetch + sessionStorage only.
 * - No SSE wiring yet (EventSource can't send the Authorization header
 *   this API requires) — dashboards/results poll every few seconds
 *   instead. Fine for a demo; a real SSE client is a good next step.
 * - Never let a bad response crash the page: every call goes through
 *   apiFetch(), which always resolves to {ok, status, data} and never
 *   throws on a network hiccup or a non-2xx response.
 */
(function (global) {
  // Deployed sites set window.VOTEGUARD_API_BASE in config.js (loaded
  // before this script — see that file). The local static server provides
  // the configured backend port; the fallback matches the ESP32 demo.
  const API_BASE =
    global.VOTEGUARD_API_BASE?.replace(/\/$/, "") ||
    (location.port === "3000"
      ? `${location.protocol}//${location.hostname}:5050/api`
      : "http://localhost:5050/api");

  const STORAGE_KEY = "voteguard.session";

  function getSession() {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function setSession(session) {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    } catch {
      /* sessionStorage unavailable (private mode, etc.) — session just won't persist */
    }
  }

  function clearSession() {
    try {
      sessionStorage.removeItem(STORAGE_KEY);
      sessionStorage.removeItem("voteguard.localPreview");
    } catch {
      /* ignore */
    }
  }

  function updateToken(token) {
    const session = getSession();
    if (session) {
      session.token = token;
      setSession(session);
    }
  }

  let backendReadyAt = 0;
  let backendReadiness = null;
  // One shared, safe health GET can wait through a cold start. POSTs are
  // never replayed automatically, especially hardware-vote submissions.
  function ensureBackendReady() {
    if (backendReadyAt && Date.now() - backendReadyAt < 30000) return Promise.resolve({ ok: true });
    if (backendReadiness) return backendReadiness;
    backendReadiness = (async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 75000);
      try {
        const response = await fetch(`${API_BASE.replace(/\/api$/, '')}/health`, { signal: controller.signal, cache: 'no-store' });
        const data = await response.json();
        if (!response.ok || data.service !== 'vision-ballot' || data.status !== 'ok') {
          return { ok: false, data: { message: 'The election server is not ready. Please try Check connection again.' } };
        }
        backendReadyAt = Date.now();
        return { ok: true };
      } catch (err) {
        return { ok: false, data: { message: err.name === 'AbortError'
          ? 'The server is taking longer than usual to start. Please check again; no sign-in was submitted.'
          : 'Cannot connect to the election server. Check your network or try again shortly.' } };
      } finally { clearTimeout(timer); }
    })().finally(() => { backendReadiness = null; });
    return backendReadiness;
  }

  // Every call funnels through here. Never throws — a network failure or a
  // 500 comes back as {ok:false, status, data:{message}} just like a clean
  // 4xx would, so callers never need a try/catch just to render an error.
  async function apiFetch(path, { method = "GET", body, auth = true, raw = false } = {}) {
    const headers = {};
    const session = getSession();
    if (auth) {
      if (!session || !session.token) {
        return { ok: false, status: 401, data: { message: "Not signed in. Please log in again." } };
      }
      headers["Authorization"] = `Bearer ${session.token}`;
    }
    if (body !== undefined) headers["Content-Type"] = "application/json";

    let res;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      res = await fetch(`${API_BASE}${path}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
    } catch (networkErr) {
      backendReadyAt = 0;
      return {
        ok: false,
        status: 0,
        data: { code: networkErr.name === 'AbortError' ? 'REQUEST_TIMEOUT' : 'NETWORK_ERROR',
          message: networkErr.name === 'AbortError'
            ? 'The server did not respond in time. Check the current status before repeating an action.'
            : 'Cannot reach the election server. Check your connection or try again shortly.' },
      };
    } finally {
      clearTimeout(timeout);
    }

    if (raw) {
      // Caller wants the raw Response (file downloads: CSV/PDF export).
      return { ok: res.ok, status: res.status, response: res };
    }

    let json;
    try {
      json = await res.json();
    } catch {
      return { ok: false, status: res.status, data: { message: "Server returned an unreadable response." } };
    }

    if (!res.ok || json.success === false) {
      // A 401 on a call that carried a session token means the token is
      // no longer good for anything — invalid, expired, or (the common
      // case on this demo's free-tier backend) it refers to a user/booth/
      // constituency/district row that a DB reset wiped out from under it.
      // Rather than leave the page showing a cryptic error the officer has
      // to puzzle over, drop the dead session and send them back to sign
      // in, with a plain-English reason waiting on the login screen.
      if (res.status === 401 && auth) {
        clearSession();
        try {
          sessionStorage.setItem(
            "voteguard.sessionExpiredMessage",
            json.message || "Your session has ended. Please sign in again."
          );
        } catch {
          /* ignore */
        }
        if (!/officer-auth(?:\.html)?\/?$/.test(location.pathname)) {
          location.href = "officer-auth.html";
        }
      }
      return { ok: false, status: res.status, data: { message: json.message || "Something went wrong.", code: json.code } };
    }
    return { ok: true, status: res.status, data: json.data };
  }

  // ---- Auth ----

  async function login(username, password) {
    const readiness = await ensureBackendReady();
    if (!readiness.ok) return { ...readiness, status: 0 };
    const result = await apiFetch("/auth/login", { method: "POST", body: { username, password }, auth: false });
    if (result.ok) {
      setSession({ token: result.data.token, user: result.data.user });
    }
    return result;
  }

  // `descriptor` is the 128-float face-api.js descriptor from a real camera
  // capture (see officer-auth.html) — omitted entirely when no camera is
  // attached, which keeps the old simulated verification working exactly
  // as before.
  async function faceVerify(attempt, descriptor, consent = {}) {
    const body = {};
    if (attempt) body.attempt = attempt;
    if (descriptor) body.descriptor = descriptor;
    if (consent.consent) body.consent = true;
    if (consent.presenceDetected) body.presenceDetected = true;
    const result = await apiFetch("/auth/face-verify", { method: "POST", body });
    if (result.ok && result.data.verified && result.data.token) {
      updateToken(result.data.token);
    }
    return result;
  }

  function logout() {
    clearSession();
  }

  function currentUser() {
    const session = getSession();
    return session ? session.user : null;
  }

  // Guard a page: redirect to sign-in if not logged in, or if logged in
  // under the wrong role. Call at the top of every protected page.
  function requireRole(role, redirectTo) {
    const user = currentUser();
    if (!user || user.role !== role) {
      window.location.href = redirectTo || "officer-auth.html";
      return null;
    }
    return user;
  }

  // Same as requireRole, but for a page shared by more than one role (e.g.
  // query-console.html is used by ADMIN, DISTRICT_ELECTION_OFFICER, and
  // STATE_ADMIN_ELECTION_OFFICER alike).
  function requireAnyRole(roles, redirectTo) {
    const user = currentUser();
    if (!user || !roles.includes(user.role)) {
      window.location.href = redirectTo || "officer-auth.html";
      return null;
    }
    return user;
  }

  // ---- Election ----
  const getElectionStatus = () => apiFetch("/election/status");
  const startElection = (name) => apiFetch("/election/start", { method: "POST", body: { name } });
  const closeElection = () => apiFetch("/election/close", { method: "POST" });
  const getElectionControl = () => apiFetch("/election/control");
  const stopElection = (electionId) => apiFetch("/election/control/stop", { method: "POST", body: { electionId } });
  const startElectionForConstituency = (constituencyId, name) =>
    apiFetch("/election/control/start", { method: "POST", body: { constituencyId, name } });

  // ---- Voters / Votes ----
  // `descriptor` is an optional 128-float face capture from the booth camera
  // (see face/face-core.js). Omitting it keeps the old ID-only behaviour;
  // a backend running FACE_MODE=strict requires it and will refuse the
  // verification without one.
  const verifyVoter = (voterId, descriptor, useRecentVerification = false) =>
    apiFetch("/voters/verify", {
      method: "POST",
      body: { voterId, ...(descriptor ? { descriptor } : {}), ...(useRecentVerification ? { useRecentVerification: true } : {}) },
    });
  const castVote = (electionId, voterId, candidateId) =>
    apiFetch("/votes", { method: "POST", body: { electionId, voterId, candidateId } });

  // The signed-in officer's own booth roll — who may vote at this booth.
  // Scoped server-side by the token; there is no way to ask for someone
  // else's booth.
  const getBoothRoll = (q, limit) => {
    const params = [];
    if (q) params.push("q=" + encodeURIComponent(q));
    if (limit) params.push("limit=" + encodeURIComponent(limit));
    return apiFetch("/voters/roll" + (params.length ? "?" + params.join("&") : ""));
  };

  // ---- Hardware EVM (physical ESP32, wired to 4 buttons over WiFi) ----
  // The officer's browser never talks to the ESP32 directly — the device
  // calls the backend on its own over WiFi. These three calls are the
  // officer-side half of that handshake: arm a voter, poll for the result,
  // or cancel. See backend docs/HARDWARE_EVM.md for the full wire contract.
  const armEvmVote = (voterId) => apiFetch("/evm/arm", { method: "POST", body: { voterId } });
  const getEvmStatus = () => apiFetch("/evm/status");
  const cancelEvmVote = () => apiFetch("/evm/cancel", { method: "POST" });

  // ---- Face enrollment (ADMIN only — see backend faceEnrollment.service.ts) ----
  // Descriptors are computed in the browser from reference photos; the photos
  // themselves are never uploaded, and the server stores only the numbers.
  const getEnrollmentStatus = () => apiFetch("/enrollment/status");
  const enrollOfficerFace = (username, descriptors) =>
    apiFetch("/enrollment/officer", { method: "POST", body: { username, descriptors } });
  const enrollVoterFace = (voterId, descriptors) =>
    apiFetch("/enrollment/voter", { method: "POST", body: { voterId, descriptors } });
  const resetEnrollment = (kind, label) =>
    apiFetch("/enrollment/reset", { method: "POST", body: { kind, label } });
  // Dry run — "would this capture match what's on file?" — with no token
  // issued and nothing stored, so an enrollment can be proven before
  // polling day instead of at the booth.
  const testEnrollment = (kind, label, descriptor) =>
    apiFetch("/enrollment/test", { method: "POST", body: { kind, label, descriptor } });

  // ---- Candidates ----
  const listCandidates = () => apiFetch("/candidates");

  // ---- Dashboards ----
  const getAdminDashboard = () => apiFetch("/dashboard/admin");
  const getBoothDashboard = () => apiFetch("/dashboard/booth");

  // ---- Queries (4-level escalation hierarchy: Booth Officer -> Admin ->
  // District Election Officer -> State Administrative Election Officer ->
  // Technical Team). The server always derives who/where a query is
  // addressed to from the caller's JWT — the client never picks a level. ----
  const listQueries = () => apiFetch("/queries");
  const getQuery = (id) => apiFetch(`/queries/${encodeURIComponent(id)}`);
  const raiseQuery = (issue, description, voterId) =>
    apiFetch("/queries", { method: "POST", body: { issue, description, voterId } });
  const forwardQuery = (id, note) =>
    apiFetch(`/queries/${encodeURIComponent(id)}/forward`, { method: "POST", body: { note } });
  const resolveQuery = (id, resolutionNote) =>
    apiFetch(`/queries/${encodeURIComponent(id)}/resolve`, { method: "POST", body: { resolutionNote } });

  // ---- Results ----
  const getResults = (constituencyId) => apiFetch("/results" + (constituencyId ? "?constituencyId=" + encodeURIComponent(constituencyId) : ""));
  const getResultsScope = () => apiFetch("/results/scope");

  async function downloadExport(kind, constituencyId) {
    // kind: "csv" | "pdf". Custom auth header means a plain <a href> can't
    // do this — fetch as a blob and click a throwaway link instead.
    const basePath = kind === "pdf" ? "/results/export/pdf" : "/results/export/csv";
    const path = basePath + (constituencyId ? "?constituencyId=" + encodeURIComponent(constituencyId) : "");
    const result = await apiFetch(path, { raw: true });
    if (!result.ok || !result.response) {
      return { ok: false, data: { message: "Export failed. Results may not be available yet." } };
    }
    const blob = await result.response.blob();
    const contentType = result.response.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      // Backend returns {available:false,...} as JSON with a 200 when results aren't ready yet.
      const text = await blob.text();
      try {
        const parsed = JSON.parse(text);
        return { ok: false, data: { message: parsed?.data?.message || "Results not available yet." } };
      } catch {
        return { ok: false, data: { message: "Results not available yet." } };
      }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const filename = result.response.headers.get("content-disposition")?.match(/filename="?([^";]+)"?/i)?.[1];
    a.download = filename || (kind === "pdf" ? "vision-ballot-results.pdf" : "vision-ballot-results.csv");
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    return { ok: true };
  }

  // ---- Dev-only helpers (backend refuses these outside NODE_ENV=development) ----
  const devResetElection = () => apiFetch("/dev/election/reset", { method: "POST" });

  // Escapes text before it's interpolated into an innerHTML template
  // string. Every page that builds a row via `innerHTML = \`...${x}...\`}`
  // must run untrusted fields (officer/admin free-text like a query's
  // issue/description) through this first — otherwise a query raised with
  // issue: "<img src=x onerror=alert(document.cookie)>" runs as real HTML
  // for whoever's dashboard renders it, including reading their sessionStorage
  // token. Escaping DB-sourced display fields (booth/candidate names) too,
  // even though nothing in this app lets a client set them today — cheap
  // insurance if that ever changes.
  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }[ch]));
  }

  // ---- Query hierarchy labels (mirrors backend src/constants/roleLevel.ts
  // — display-only, never used to decide authorization; the server is the
  // only source of truth for who can act on what). ----
  const LEVEL_BY_ROLE = {
    BOOTH_OFFICER: 4,
    ADMIN: 3,
    DISTRICT_ELECTION_OFFICER: 2,
    STATE_ADMIN_ELECTION_OFFICER: 1,
  };
  const ROLE_LABELS = {
    BOOTH_OFFICER: "Booth Officer",
    ADMIN: "Station Administrator",
    DISTRICT_ELECTION_OFFICER: "District Election Officer",
    STATE_ADMIN_ELECTION_OFFICER: "State Administrative Election Officer",
  };
  function roleLabel(role) {
    return ROLE_LABELS[role] || role;
  }
  function levelForRole(role) {
    return LEVEL_BY_ROLE[role] ?? null;
  }
  function levelLabel(level) {
    const role = Object.keys(LEVEL_BY_ROLE).find((r) => LEVEL_BY_ROLE[r] === level);
    return role ? roleLabel(role) : `Level ${level}`;
  }
  // What forwarding this role's own inbox item goes to next — "Technical
  // Team" for Level 1, otherwise the role one level below it.
  function nextEscalationLabel(role) {
    const level = levelForRole(role);
    if (level === 1) return "Technical Team";
    if (!level) return null;
    return levelLabel(level - 1);
  }

  // ---- Tiny UI helper: an in-page modal instead of prompt()/confirm().
  // Native dialogs block the whole tab (including automated testing tools,
  // which is how this one got caught) and can't validate input or show a
  // multi-line field. This renders a small centered card, wired the same
  // way for every caller: resolves to {fieldName: value, ...} on submit,
  // or null on Cancel/Escape/backdrop click. ----
  function trapDialogFocus(event, card) {
    if (event.key !== 'Tab') return;
    const controls = [...card.querySelectorAll('button:not([disabled]), input, textarea, select, a[href]')];
    const first = controls[0], last = controls[controls.length - 1];
    if (!first) return;
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }

  function showFormModal({ title, fields, submitLabel = 'Submit', cancelLabel = 'Cancel', danger = false }) {
    return new Promise((resolve) => {
      const previousFocus = document.activeElement;
      const overlay = document.createElement('div');
      overlay.className = 'vb-modal-overlay fixed inset-0 z-[100] flex items-center justify-center bg-black/40 px-space-lg';

      const card = document.createElement('div');
      card.className = 'vb-modal-card w-full max-w-md bg-surface-container-lowest rounded-xl shadow-lg p-space-xl flex flex-col gap-space-md';
      card.setAttribute('role', 'dialog');
      card.setAttribute('aria-modal', 'true');
      card.setAttribute('aria-label', title);

      const heading = document.createElement('h3');
      heading.className = 'font-headline-md text-headline-md font-bold text-on-surface';
      heading.textContent = title;
      card.appendChild(heading);

      const inputs = {};
      fields.forEach((f) => {
        const wrap = document.createElement('label');
        wrap.className = 'flex flex-col gap-space-xs';

        const labelSpan = document.createElement('span');
        labelSpan.className = 'font-label-sm text-label-sm font-bold text-secondary uppercase tracking-wide';
        labelSpan.textContent = f.label + (f.required ? ' *' : ' (optional)');
        wrap.appendChild(labelSpan);

        const input = document.createElement(f.multiline ? 'textarea' : 'input');
        input.className =
          'w-full rounded-lg border border-outline-variant px-space-md py-space-sm font-body-md text-body-md text-on-surface bg-surface-container focus:outline-none focus:ring-2 focus:ring-primary';
        if (f.multiline) input.rows = 3;
        else input.type = 'text';
        if (f.placeholder) input.placeholder = f.placeholder;
        if (f.maxLength) input.maxLength = f.maxLength;
        wrap.appendChild(input);

        const errorSpan = document.createElement('span');
        errorSpan.className = 'font-label-sm text-label-sm text-error hidden';
        wrap.appendChild(errorSpan);

        inputs[f.name] = { input, errorSpan, required: Boolean(f.required) };
        card.appendChild(wrap);
      });

      const actions = document.createElement('div');
      actions.className = 'flex items-center justify-end gap-space-sm mt-space-sm';

      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className =
        'px-space-lg py-space-sm rounded-lg font-body-md-bold text-body-md-bold text-on-surface-variant hover:bg-surface-container';
      cancelBtn.textContent = cancelLabel;

      const submitBtn = document.createElement('button');
      submitBtn.type = 'button';
      submitBtn.className = `px-space-lg py-space-sm rounded-lg font-body-md-bold text-body-md-bold hover:opacity-90 ${
        danger ? 'bg-error text-on-error' : 'bg-primary text-on-primary'
      }`;
      submitBtn.textContent = submitLabel;

      actions.appendChild(cancelBtn);
      actions.appendChild(submitBtn);
      card.appendChild(actions);
      overlay.appendChild(card);
      document.body.appendChild(overlay);
      document.body.classList.add('vb-modal-open');

      function cleanup(result) {
        document.removeEventListener('keydown', onKeydown);
        overlay.remove();
        document.body.classList.remove('vb-modal-open');
        if (previousFocus?.isConnected) previousFocus.focus();
        resolve(result);
      }
      function onKeydown(e) {
        if (e.key === 'Escape') cleanup(null);
        trapDialogFocus(e, card);
      }
      document.addEventListener('keydown', onKeydown);
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) cleanup(null);
      });
      cancelBtn.addEventListener('click', () => cleanup(null));

      submitBtn.addEventListener('click', () => {
        const values = {};
        let hasError = false;
        Object.entries(inputs).forEach(([name, { input, errorSpan, required }]) => {
          const value = input.value.trim();
          if (required && !value) {
            errorSpan.textContent = 'This field is required.';
            errorSpan.classList.remove('hidden');
            hasError = true;
          } else {
            errorSpan.classList.add('hidden');
          }
          values[name] = value;
        });
        if (hasError) {
          Object.values(inputs).find(({ errorSpan }) => !errorSpan.classList.contains('hidden'))?.input.focus();
          return;
        }
        cleanup(values);
      });

      const firstField = fields[0] && inputs[fields[0].name];
      if (firstField) firstField.input.focus();
    });
  }

  // A lighter Yes/No version of the same modal, for confirmations that used
  // to be a native confirm().
  function showConfirmModal({ title, message, confirmLabel = 'Confirm', cancelLabel = 'Cancel', danger = false }) {
    return new Promise((resolve) => {
      const previousFocus = document.activeElement;
      const overlay = document.createElement('div');
      overlay.className = 'vb-modal-overlay fixed inset-0 z-[100] flex items-center justify-center bg-black/40 px-space-lg';

      const card = document.createElement('div');
      card.className = 'vb-modal-card w-full max-w-sm bg-surface-container-lowest rounded-xl shadow-lg p-space-xl flex flex-col gap-space-md';
      card.setAttribute('role', 'dialog');
      card.setAttribute('aria-modal', 'true');
      card.setAttribute('aria-label', title);

      const heading = document.createElement('h3');
      heading.className = 'font-headline-md text-headline-md font-bold text-on-surface';
      heading.textContent = title;
      card.appendChild(heading);

      if (message) {
        const body = document.createElement('p');
        body.className = 'font-body-md text-body-md text-secondary';
        body.textContent = message;
        card.appendChild(body);
      }

      const actions = document.createElement('div');
      actions.className = 'flex items-center justify-end gap-space-sm mt-space-sm';

      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className =
        'px-space-lg py-space-sm rounded-lg font-body-md-bold text-body-md-bold text-on-surface-variant hover:bg-surface-container';
      cancelBtn.textContent = cancelLabel;

      const confirmBtn = document.createElement('button');
      confirmBtn.type = 'button';
      confirmBtn.className = `px-space-lg py-space-sm rounded-lg font-body-md-bold text-body-md-bold hover:opacity-90 ${
        danger ? 'bg-error text-on-error' : 'bg-primary text-on-primary'
      }`;
      confirmBtn.textContent = confirmLabel;

      actions.appendChild(cancelBtn);
      actions.appendChild(confirmBtn);
      card.appendChild(actions);
      overlay.appendChild(card);
      document.body.appendChild(overlay);
      document.body.classList.add('vb-modal-open');

      function cleanup(result) {
        document.removeEventListener('keydown', onKeydown);
        overlay.remove();
        document.body.classList.remove('vb-modal-open');
        if (previousFocus?.isConnected) previousFocus.focus();
        resolve(result);
      }
      function onKeydown(e) {
        if (e.key === 'Escape') cleanup(false);
        trapDialogFocus(e, card);
      }
      document.addEventListener('keydown', onKeydown);
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) cleanup(false);
      });
      cancelBtn.addEventListener('click', () => cleanup(false));
      confirmBtn.addEventListener('click', () => cleanup(true));
      confirmBtn.focus();
    });
  }

  // ---- Tiny UI helper: inline banner instead of alert(), so a failed
  // call never interrupts the page with a blocking dialog. ----
  function showBanner(container, message, tone) {
    if (!container) return;
    container.textContent = message;
    container.classList.remove("hidden");
    container.dataset.tone = tone || "info";
    const toneClasses = {
      error: ["bg-error-container", "text-on-error-container"],
      success: ["bg-tertiary-container", "text-on-tertiary-container"],
      info: ["bg-surface-container", "text-on-surface"],
    };
    container.className =
      "rounded-lg px-space-md py-space-sm font-body-md-medium text-body-md-medium " +
      (toneClasses[tone] || toneClasses.info).join(" ");
  }

  global.VoteGuard = {
    apiBase: API_BASE,
    ensureBackendReady,
    login,
    faceVerify,
    logout,
    currentUser,
    requireRole,
    requireAnyRole,
    getElectionStatus,
    startElection,
    closeElection,
    getElectionControl,
    stopElection,
    startElectionForConstituency,
    verifyVoter,
    castVote,
    armEvmVote,
    getEvmStatus,
    cancelEvmVote,
    getBoothRoll,
    getEnrollmentStatus,
    enrollOfficerFace,
    enrollVoterFace,
    resetEnrollment,
    testEnrollment,
    listCandidates,
    getAdminDashboard,
    getBoothDashboard,
    listQueries,
    getQuery,
    raiseQuery,
    forwardQuery,
    resolveQuery,
    getResults,
    getResultsScope,
    downloadExport,
    devResetElection,
    showBanner,
    showFormModal,
    showConfirmModal,
    escapeHtml,
    roleLabel,
    levelForRole,
    levelLabel,
    nextEscalationLabel,
  };
})(window);
