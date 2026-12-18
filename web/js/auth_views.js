import { escapeHtml } from './utils.js';

export function renderLoginScreen(container, { api, onSuccess }) {
  container.innerHTML = `
    <div class="auth-overlay">
      <div class="auth-card">
        <div class="auth-brand">
          <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="#1d5fb4" stroke-width="1.75" aria-hidden="true">
            <rect x="3" y="3" width="18" height="18" rx="3" />
            <path d="M8 15V9" /><path d="M12 15V7" /><path d="M16 15v-4" />
          </svg>
          <div>
            <h2 style="margin:0;">LedgerCore</h2>
            <p class="muted" style="margin:0;">Sign in to your accounting workspace</p>
          </div>
        </div>
        <form id="loginForm" class="stack-form">
          <label>Email <input type="email" name="email" required /></label>
          <label>Password <input type="password" name="password" required /></label>
          <button type="submit" class="btn btn-primary">Sign In</button>
        </form>
        <div id="loginError" class="error-text" hidden></div>
      </div>
    </div>`;

  const form = container.querySelector('#loginForm');
  const errEl = container.querySelector('#loginError');
  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    try {
      await api('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          email: String(fd.get('email') || '').trim(),
          password: String(fd.get('password') || ''),
        }),
      });
      await onSuccess();
    } catch (err) {
      if (errEl) {
        errEl.textContent = escapeHtml(err.message);
        errEl.hidden = false;
      }
    }
  });
}

export async function renderUsersPanel(container, { api, toast }) {
  const data = await api('/api/auth/users');
  const users = data.users || [];

  container.innerHTML = `
    <div class="card">
      <h3>User Management (Admin)</h3>
      <form id="createUserForm" class="inline-form">
        <input name="fullName" placeholder="Full Name" required />
        <input type="email" name="email" placeholder="Email" required />
        <input type="password" name="password" placeholder="Password (min 8)" required minlength="8" />
        <select name="role">
          <option value="ACCOUNTANT">ACCOUNTANT</option>
          <option value="SALES">SALES</option>
          <option value="VIEWER">VIEWER</option>
          <option value="ADMIN">ADMIN</option>
        </select>
        <button type="submit" class="btn btn-primary">Create User</button>
      </form>
      <table class="data-table">
        <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Action</th></tr></thead>
        <tbody>
          ${users
            .map(
              (u) => `<tr>
                <td>${escapeHtml(u.fullName)}</td>
                <td>${escapeHtml(u.email)}</td>
                <td>${escapeHtml(u.role)}</td>
                <td>${u.isActive ? 'Active' : 'Disabled'}</td>
                <td><button class="btn btn-secondary btn-toggle-user" data-id="${escapeHtml(u.id)}" data-active="${u.isActive ? '1' : '0'}">${u.isActive ? 'Disable' : 'Enable'}</button></td>
              </tr>`,
            )
            .join('')}
        </tbody>
      </table>
    </div>`;

  container.querySelector('#createUserForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await api('/api/auth/users', {
      method: 'POST',
      body: JSON.stringify({
        fullName: String(fd.get('fullName') || ''),
        email: String(fd.get('email') || ''),
        password: String(fd.get('password') || ''),
        role: String(fd.get('role') || 'VIEWER'),
      }),
    });
    toast?.('User created');
    await renderUsersPanel(container, { api, toast });
  });

  container.querySelectorAll('.btn-toggle-user').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-id');
      const currentlyActive = btn.getAttribute('data-active') === '1';
      await api(`/api/auth/users/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !currentlyActive }),
      });
      await renderUsersPanel(container, { api, toast });
    });
  });
}

