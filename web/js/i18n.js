let activeMessages = {};

export async function loadLocale(locale = 'en') {
  try {
    const res = await fetch(`/i18n/${locale}.json`);
    if (res.ok) activeMessages = await res.json();
  } catch {
    activeMessages = {};
  }
}

export function t(key, fallback = key) {
  return activeMessages[key] || fallback;
}

export function formatIndianNumber(value) {
  return new Intl.NumberFormat('en-IN').format(Number(value || 0));
}

