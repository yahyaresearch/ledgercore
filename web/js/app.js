import { ENTITY_CONFIGS, renderCrudWorkspace } from './crud_views.js';

const state = {
  activeEntity: 'accounts',
  itemsByEntity: {
    accounts: [],
    journals: [],
    contacts: [],
    profiles: [],
    templates: [],
  },
  editingId: null,
};

const root = document.getElementById('crud-root');
const statusBanner = document.getElementById('status-banner');

function showStatus(message, isError = false) {
  if (!statusBanner) return;
  statusBanner.textContent = message;
  statusBanner.classList.toggle('error', isError);
  statusBanner.classList.add('visible');
}

async function apiJson(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

async function loadEntity(entityKey) {
  const cfg = ENTITY_CONFIGS[entityKey];
  const data = await apiJson(cfg.endpoint);
  state.itemsByEntity[entityKey] = data[cfg.listKey] || [];
}

function updateKpis() {
  const map = {
    'kpi-accounts': state.itemsByEntity.accounts.length,
    'kpi-journals': state.itemsByEntity.journals.length,
    'kpi-contacts': state.itemsByEntity.contacts.length,
    'kpi-templates': state.itemsByEntity.templates.length,
  };
  for (const [id, count] of Object.entries(map)) {
    const el = document.getElementById(id);
    if (el) el.textContent = String(count);
  }
}

function render() {
  const entityKey = state.activeEntity;
  const items = state.itemsByEntity[entityKey] || [];
  const editingItem = state.editingId ? items.find((i) => i.id === state.editingId) || null : null;

  renderCrudWorkspace(root, entityKey, items, editingItem, {
    onSubmit: async (payload) => {
      const cfg = ENTITY_CONFIGS[entityKey];
      try {
        if (state.editingId) {
          await apiJson(`${cfg.endpoint}/${encodeURIComponent(state.editingId)}`, {
            method: 'PUT',
            body: JSON.stringify(payload),
          });
          showStatus(`Updated ${cfg.itemKey} successfully.`);
          state.editingId = null;
        } else {
          await apiJson(cfg.endpoint, {
            method: 'POST',
            body: JSON.stringify(payload),
          });
          showStatus(`Created ${cfg.itemKey} successfully.`);
        }
        await loadEntity(entityKey);
        updateKpis();
        render();
      } catch (err) {
        showStatus(err.message || 'Operation failed', true);
      }
    },
    onEdit: (id) => {
      state.editingId = id;
      render();
    },
    onCancelEdit: () => {
      state.editingId = null;
      render();
    },
    onDelete: async (id) => {
      const cfg = ENTITY_CONFIGS[entityKey];
      try {
        await apiJson(`${cfg.endpoint}/${encodeURIComponent(id)}`, { method: 'DELETE' });
        if (state.editingId === id) state.editingId = null;
        showStatus(`Deleted ${cfg.itemKey} ${id}.`);
        await loadEntity(entityKey);
        updateKpis();
        render();
      } catch (err) {
        showStatus(err.message || 'Delete failed', true);
      }
    },
    onRefresh: async () => {
      await loadEntity(entityKey);
      updateKpis();
      render();
    },
  });
}

document.querySelectorAll('.nav-tab').forEach((tab) => {
  tab.addEventListener('click', async () => {
    const entityKey = tab.getAttribute('data-entity');
    if (!entityKey || !ENTITY_CONFIGS[entityKey]) return;
    state.activeEntity = entityKey;
    state.editingId = null;
    document.querySelectorAll('.nav-tab').forEach((t) => t.classList.toggle('active', t === tab));
    await loadEntity(entityKey);
    updateKpis();
    render();
  });
});

async function bootstrap() {
  await Promise.all(Object.keys(ENTITY_CONFIGS).map((key) => loadEntity(key)));
  updateKpis();
  render();
}

bootstrap().catch((err) => showStatus(err.message || 'Failed to load data', true));
