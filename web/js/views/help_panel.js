import { escapeHtml } from '../utils.js';

let cachedHelp = null;

export async function renderHelpDrawerContent(sectionKey) {
  if (!cachedHelp) {
    try {
      const res = await fetch('/help/screens.json');
      cachedHelp = await res.json();
    } catch {
      cachedHelp = {};
    }
  }
  const entry = cachedHelp[sectionKey] || {
    title: sectionKey,
    summary: 'Use the filters and actions on this screen to manage records.',
    tips: ['Press Ctrl+K to jump between screens.', 'Press ? for keyboard shortcuts.'],
  };
  return `
    <h4>${escapeHtml(entry.title)}</h4>
    <p>${escapeHtml(entry.summary)}</p>
    <ul>${(entry.tips || []).map((t) => `<li>${escapeHtml(t)}</li>`).join('')}</ul>`;
}

