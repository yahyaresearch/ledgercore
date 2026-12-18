import { escapeHtml } from '../utils.js';

export function renderBarChart(series, { width = 560, height = 220, color = '#1d5fb4' } = {}) {
  if (!series || series.length === 0) {
    return '<div class="muted">No chart data available.</div>';
  }
  const maxVal = Math.max(1, ...series.map((s) => Math.abs(Number(s.value || 0))));
  const pad = 32;
  const barW = Math.max(14, Math.floor((width - pad * 2) / series.length) - 8);
  const chartH = height - pad * 2;

  const bars = series.map((s, i) => {
    const val = Math.abs(Number(s.value || 0));
    const h = Math.round((val / maxVal) * chartH);
    const x = pad + i * (barW + 8);
    const y = pad + (chartH - h);
    return `
      <g>
        <rect x="${x}" y="${y}" width="${barW}" height="${h}" rx="3" fill="${escapeHtml(s.color || color)}">
          <title>${escapeHtml(s.label)}: ${val}</title>
        </rect>
        <text x="${x + barW / 2}" y="${height - 10}" text-anchor="middle" font-size="10" fill="#4b5563">${escapeHtml(String(s.label).slice(0, 8))}</text>
      </g>`;
  }).join('');

  return `<svg viewBox="0 0 ${width} ${height}" width="100%" height="${height}" role="img" aria-label="Bar chart"><line x1="${pad}" y1="${height - pad}" x2="${width - pad}" y2="${height - pad}" stroke="#e5e7eb"/>${bars}</svg>`;
}

export function renderLineChart(series, { width = 560, height = 200, color = '#1d5fb4' } = {}) {
  if (!series || series.length === 0) return '<div class="muted">No chart data available.</div>';
  const maxVal = Math.max(1, ...series.map((s) => Number(s.value || 0)));
  const pad = 28;
  const stepX = series.length > 1 ? (width - pad * 2) / (series.length - 1) : 0;
  const chartH = height - pad * 2;
  const pts = series.map((s, i) => {
    const x = Math.round(pad + i * stepX);
    const y = Math.round(pad + chartH - (Number(s.value || 0) / maxVal) * chartH);
    return `${x},${y}`;
  }).join(' ');
  return `<svg viewBox="0 0 ${width} ${height}" width="100%" height="${height}" role="img" aria-label="Line chart"><polyline fill="none" stroke="${escapeHtml(color)}" stroke-width="2" points="${pts}"/></svg>`;
}

export function renderDonutChart(slices, { size = 180 } = {}) {
  const total = (slices || []).reduce((s, x) => s + Math.max(0, Number(x.value || 0)), 0);
  if (total === 0) return '<div class="muted">No distribution data.</div>';
  const r = 64;
  const c = 2 * Math.PI * r;
  let offset = 0;
  const palette = ['#1d5fb4', '#15803d', '#b45309', '#4b5563', '#0a1a33'];
  const arcs = slices.map((sl, i) => {
    const frac = Math.max(0, Number(sl.value || 0)) / total;
    const len = frac * c;
    const el = `<circle cx="90" cy="90" r="${r}" fill="none" stroke="${palette[i % palette.length]}" stroke-width="20" stroke-dasharray="${len.toFixed(1)} ${(c - len).toFixed(1)}" stroke-dashoffset="${(-offset).toFixed(1)}"><title>${escapeHtml(sl.label)}: ${sl.value}</title></circle>`;
    offset += len;
    return el;
  }).join('');
  return `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="Donut chart">${arcs}</svg>`;
}

export function renderSparkline(values = [], { width = 120, height = 32, color = '#1d5fb4' } = {}) {
  if (!values.length) return '';
  const max = Math.max(1, ...values);
  const min = Math.min(0, ...values);
  const span = Math.max(1, max - min);
  const pts = values.map((v, i) => {
    const x = values.length > 1 ? (i / (values.length - 1)) * width : width / 2;
    const y = height - ((v - min) / span) * (height - 4) - 2;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
  return `<svg viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"><polyline fill="none" stroke="${color}" stroke-width="1.75" points="${pts}"/></svg>`;
}

