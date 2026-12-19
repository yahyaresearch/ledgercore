import { escapeHtml } from '../utils.js';

export const CHART_PALETTE = [
  '#1d5fb4',
  '#15803d',
  '#b45309',
  '#0a1a33',
  '#6366f1',
  '#0d9488',
  '#b91c1c',
  '#4b5563',
];

export function formatIndianCompact(value, { currency = false } = {}) {
  const num = Number(value || 0);
  const abs = Math.abs(num);
  const sign = num < 0 ? '-' : '';
  const prefix = currency ? 'Rs. ' : '';
  if (abs >= 10_000_000) return `${sign}${prefix}${(abs / 10_000_000).toFixed(2)} Cr`;
  if (abs >= 100_000) return `${sign}${prefix}${(abs / 100_000).toFixed(2)} L`;
  return `${sign}${prefix}${new Intl.NumberFormat('en-IN').format(Math.round(abs))}`;
}

export function formatIndianFull(value) {
  return new Intl.NumberFormat('en-IN').format(Number(value || 0));
}

export function computeNiceTicks(minVal, maxVal, tickCount = 5) {
  let lo = Number.isFinite(minVal) ? minVal : 0;
  let hi = Number.isFinite(maxVal) ? maxVal : 1;
  if (lo > 0) lo = 0;
  if (hi < 0) hi = 0;
  if (lo === hi) hi = lo + 10;

  const rawRange = hi - lo;
  const roughStep = rawRange / Math.max(1, tickCount - 1);
  const mag = Math.pow(10, Math.floor(Math.log10(roughStep)));
  const residual = roughStep / mag;

  let niceFactor = 10;
  if (residual <= 1.5) niceFactor = 1;
  else if (residual <= 3) niceFactor = 2;
  else if (residual <= 5) niceFactor = 5;

  const step = niceFactor * mag;
  const niceMin = Math.floor(lo / step) * step;
  const niceMax = Math.ceil(hi / step) * step;

  const ticks = [];
  for (let v = niceMin; v <= niceMax + step * 0.0001; v += step) {
    ticks.push(Math.round(v * 1000) / 1000);
  }
  return { min: niceMin, max: niceMax, step, ticks };
}

function renderEmptyChart(width, height, message) {
  return `
    <div class="empty-state" style="min-height:${height}px; display:flex; align-items:center; justify-content:center;">
      <span class="muted">${escapeHtml(message || 'No data available for chart')}</span>
    </div>`;
}

function renderLegendHtml(items) {
  if (!items || items.length === 0) return '';
  return `
    <div class="actions-row" style="gap:12px; margin-top:8px; font-size:12px; color:#4b5563;">
      ${items
        .map(
          (it) => `
          <span style="display:inline-flex; align-items:center; gap:5px;">
            <span style="width:10px; height:10px; border-radius:2px; background:${escapeHtml(it.color)}; display:inline-block;"></span>
            <span>${escapeHtml(it.label)}</span>
          </span>`,
        )
        .join('')}
    </div>`;
}

function buildSvgAxes({ width, height, padLeft, padRight, padTop, padBottom, ticksObj, xLabels, zeroY, currency }) {
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const span = Math.max(1e-6, ticksObj.max - ticksObj.min);

  const yLines = ticksObj.ticks
    .map((tickVal) => {
      const ratio = (tickVal - ticksObj.min) / span;
      const y = padTop + plotH - ratio * plotH;
      const isZero = Math.abs(tickVal) < 1e-6;
      return `
        <line x1="${padLeft}" y1="${y.toFixed(1)}" x2="${width - padRight}" y2="${y.toFixed(1)}"
          stroke="${isZero ? '#9ca3af' : '#e5e7eb'}" stroke-width="${isZero ? 1.2 : 1}" />
        <text x="${padLeft - 6}" y="${(y + 3).toFixed(1)}" text-anchor="end" font-size="10" fill="#4b5563">
          ${escapeHtml(formatIndianCompact(tickVal, { currency }))}
        </text>`;
    })
    .join('');

  const xAxisLine = `<line x1="${padLeft}" y1="${zeroY.toFixed(1)}" x2="${width - padRight}" y2="${zeroY.toFixed(1)}" stroke="#9ca3af" stroke-width="1" />`;

  const labelStep = xLabels.length > 10 ? Math.ceil(xLabels.length / 8) : 1;
  const xTicks = xLabels
    .map((lbl, idx) => {
      if (idx % labelStep !== 0 && idx !== xLabels.length - 1) return '';
      const x = xLabels.length === 1 ? padLeft + plotW / 2 : padLeft + (idx * plotW) / Math.max(1, xLabels.length - 1);
      return `
        <text x="${x.toFixed(1)}" y="${height - 8}" text-anchor="middle" font-size="10" fill="#4b5563">
          ${escapeHtml(String(lbl).slice(0, 10))}
        </text>`;
    })
    .join('');

  return `${yLines}${xAxisLine}${xTicks}`;
}

export function buildBarChartSvg(series, options = {}) {
  const width = options.width ?? 620;
  const height = options.height ?? 240;
  if (!series || series.length === 0) return renderEmptyChart(width, height, options.emptyMessage);

  const values = series.map((s) => Number(s.value || 0));
  const ticksObj = computeNiceTicks(Math.min(0, ...values), Math.max(0, ...values), 5);
  const padLeft = 58;
  const padRight = 16;
  const padTop = 16;
  const padBottom = 30;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const span = Math.max(1e-6, ticksObj.max - ticksObj.min);
  const zeroY = padTop + plotH - ((0 - ticksObj.min) / span) * plotH;

  const slotW = plotW / Math.max(1, series.length);
  const barW = Math.max(8, Math.min(44, slotW * 0.65));

  const bars = series
    .map((item, idx) => {
      const v = Number(item.value || 0);
      const valY = padTop + plotH - ((v - ticksObj.min) / span) * plotH;
      const y = Math.min(valY, zeroY);
      const h = Math.max(1, Math.abs(zeroY - valY));
      const x = padLeft + idx * slotW + (slotW - barW) / 2;
      const fill = item.color || (v < 0 ? '#b91c1c' : options.color || CHART_PALETTE[0]);

      return `
        <g class="chart-datum" data-label="${escapeHtml(item.label)}" data-value="${escapeHtml(formatIndianCompact(v, { currency: options.currency }))}">
          <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="3" fill="${escapeHtml(fill)}">
            <title>${escapeHtml(item.label)}: ${escapeHtml(formatIndianFull(v))}</title>
          </rect>
          <text x="${(x + barW / 2).toFixed(1)}" y="${height - 8}" text-anchor="middle" font-size="10" fill="#4b5563">
            ${escapeHtml(String(item.label).slice(0, 9))}
          </text>
        </g>`;
    })
    .join('');

  const axes = buildSvgAxes({
    width,
    height,
    padLeft,
    padRight,
    padTop,
    padBottom,
    ticksObj,
    xLabels: [],
    zeroY,
    currency: options.currency,
  });

  return `
    <div class="chart-wrap" style="position:relative;">
      <svg class="lc-svg-chart" viewBox="0 0 ${width} ${height}" width="100%" height="${height}" role="img" aria-label="${escapeHtml(options.title || 'Bar chart')}">
        ${axes}
        ${bars}
      </svg>
    </div>`;
}

export function buildStackedBarChartSvg(categories, datasets, options = {}) {
  const width = options.width ?? 640;
  const height = options.height ?? 260;
  if (!categories?.length || !datasets?.length) return renderEmptyChart(width, height, options.emptyMessage);

  const totals = categories.map((_, cIdx) => datasets.reduce((sum, ds) => sum + Math.max(0, Number(ds.values[cIdx] || 0)), 0));
  const ticksObj = computeNiceTicks(0, Math.max(1, ...totals), 5);
  const padLeft = 58;
  const padRight = 16;
  const padTop = 16;
  const padBottom = 30;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const span = Math.max(1e-6, ticksObj.max - ticksObj.min);
  const zeroY = padTop + plotH;

  const slotW = plotW / Math.max(1, categories.length);
  const barW = Math.max(10, Math.min(44, slotW * 0.65));

  const groups = categories
    .map((cat, cIdx) => {
      const x = padLeft + cIdx * slotW + (slotW - barW) / 2;
      let curY = zeroY;
      const segs = datasets
        .map((ds, dIdx) => {
          const val = Math.max(0, Number(ds.values[cIdx] || 0));
          const h = (val / span) * plotH;
          curY -= h;
          const color = ds.color || CHART_PALETTE[dIdx % CHART_PALETTE.length];
          return `
            <rect class="chart-datum" data-label="${escapeHtml(`${cat} - ${ds.label}`)}" data-value="${escapeHtml(formatIndianCompact(val, { currency: options.currency }))}"
              x="${x.toFixed(1)}" y="${curY.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(0, h).toFixed(1)}" fill="${escapeHtml(color)}">
              <title>${escapeHtml(cat)} (${escapeHtml(ds.label)}): ${escapeHtml(formatIndianFull(val))}</title>
            </rect>`;
        })
        .join('');
      return `${segs}<text x="${(x + barW / 2).toFixed(1)}" y="${height - 8}" text-anchor="middle" font-size="10" fill="#4b5563">${escapeHtml(String(cat).slice(0, 9))}</text>`;
    })
    .join('');

  const axes = buildSvgAxes({
    width,
    height,
    padLeft,
    padRight,
    padTop,
    padBottom,
    ticksObj,
    xLabels: [],
    zeroY,
    currency: options.currency,
  });

  const legend = renderLegendHtml(
    datasets.map((ds, idx) => ({ label: ds.label, color: ds.color || CHART_PALETTE[idx % CHART_PALETTE.length] })),
  );

  return `
    <div class="chart-wrap" style="position:relative;">
      <svg class="lc-svg-chart" viewBox="0 0 ${width} ${height}" width="100%" height="${height}" role="img" aria-label="${escapeHtml(options.title || 'Stacked bar chart')}">
        ${axes}
        ${groups}
      </svg>
      ${legend}
    </div>`;
}

export function buildLineOrAreaChartSvg(seriesList, options = {}) {
  const width = options.width ?? 640;
  const height = options.height ?? 240;
  const datasets = Array.isArray(seriesList?.[0]?.points)
    ? seriesList
    : [{ label: options.label || 'Series', color: options.color || CHART_PALETTE[0], points: seriesList || [] }];

  const allPts = datasets.flatMap((d) => d.points || []);
  if (allPts.length === 0) return renderEmptyChart(width, height, options.emptyMessage);

  const vals = allPts.map((p) => Number(p.value || 0));
  const ticksObj = computeNiceTicks(Math.min(0, ...vals), Math.max(0, ...vals), 5);
  const padLeft = 58;
  const padRight = 16;
  const padTop = 16;
  const padBottom = 30;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const span = Math.max(1e-6, ticksObj.max - ticksObj.min);
  const zeroY = padTop + plotH - ((0 - ticksObj.min) / span) * plotH;
  const xLabels = (datasets[0].points || []).map((p) => p.label);

  const pathsAndDots = datasets
    .map((ds, dsIdx) => {
      const pts = ds.points || [];
      const color = ds.color || CHART_PALETTE[dsIdx % CHART_PALETTE.length];
      const coords = pts.map((p, idx) => {
        const x = pts.length === 1 ? padLeft + plotW / 2 : padLeft + (idx * plotW) / Math.max(1, pts.length - 1);
        const y = padTop + plotH - ((Number(p.value || 0) - ticksObj.min) / span) * plotH;
        return { x, y, label: p.label, value: Number(p.value || 0) };
      });

      const linePoints = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
      let areaEl = '';
      if (options.area && coords.length >= 2) {
        const firstX = coords[0].x.toFixed(1);
        const lastX = coords[coords.length - 1].x.toFixed(1);
        areaEl = `<polygon points="${firstX},${zeroY.toFixed(1)} ${linePoints} ${lastX},${zeroY.toFixed(1)}" fill="${escapeHtml(color)}" fill-opacity="0.14" />`;
      }

      const dots = coords
        .map(
          (c) => `
          <circle class="chart-datum" cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="3.5" fill="#ffffff" stroke="${escapeHtml(color)}" stroke-width="2"
            data-label="${escapeHtml(`${ds.label}: ${c.label}`)}" data-value="${escapeHtml(formatIndianCompact(c.value, { currency: options.currency }))}">
            <title>${escapeHtml(ds.label)} (${escapeHtml(c.label)}): ${escapeHtml(formatIndianFull(c.value))}</title>
          </circle>`,
        )
        .join('');

      return `${areaEl}<polyline fill="none" stroke="${escapeHtml(color)}" stroke-width="2" points="${linePoints}" />${dots}`;
    })
    .join('');

  const axes = buildSvgAxes({
    width,
    height,
    padLeft,
    padRight,
    padTop,
    padBottom,
    ticksObj,
    xLabels,
    zeroY,
    currency: options.currency,
  });

  const legend = datasets.length > 1
    ? renderLegendHtml(datasets.map((d, i) => ({ label: d.label, color: d.color || CHART_PALETTE[i % CHART_PALETTE.length] })))
    : '';

  return `
    <div class="chart-wrap" style="position:relative;">
      <svg class="lc-svg-chart" viewBox="0 0 ${width} ${height}" width="100%" height="${height}" role="img" aria-label="${escapeHtml(options.title || 'Line chart')}">
        ${axes}
        ${pathsAndDots}
      </svg>
      ${legend}
    </div>`;
}

export function buildDonutChartSvg(slices, options = {}) {
  const size = options.size ?? 200;
  const total = (slices || []).reduce((sum, s) => sum + Math.max(0, Number(s.value || 0)), 0);
  if (total <= 0) return renderEmptyChart(size, size, options.emptyMessage || 'No positive slice values');

  const cx = size / 2;
  const cy = size / 2;
  const radius = size * 0.34;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  const segments = slices
    .map((sl, idx) => {
      const val = Math.max(0, Number(sl.value || 0));
      const pct = Math.round((val / total) * 100);
      const len = (val / total) * circumference;
      const color = sl.color || CHART_PALETTE[idx % CHART_PALETTE.length];
      const arc = `
        <circle class="chart-datum" cx="${cx}" cy="${cy}" r="${radius}" fill="none" stroke="${escapeHtml(color)}"
          stroke-width="24" stroke-dasharray="${len.toFixed(2)} ${(circumference - len).toFixed(2)}"
          stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 ${cx} ${cy})"
          data-label="${escapeHtml(sl.label)}" data-value="${escapeHtml(`${formatIndianCompact(val, { currency: options.currency })} (${pct}%)`)}">
          <title>${escapeHtml(sl.label)}: ${escapeHtml(formatIndianFull(val))} (${pct}%)</title>
        </circle>`;
      offset += len;
      return arc;
    })
    .join('');

  const centerText = `
    <text x="${cx}" y="${cy - 4}" text-anchor="middle" font-size="11" fill="#4b5563">Total</text>
    <text x="${cx}" y="${cy + 14}" text-anchor="middle" font-size="14" font-weight="600" fill="#0b0b0f">${escapeHtml(formatIndianCompact(total, { currency: options.currency }))}</text>`;

  const legend = renderLegendHtml(
    slices.map((sl, idx) => ({
      label: `${sl.label} (${formatIndianCompact(sl.value, { currency: options.currency })})`,
      color: sl.color || CHART_PALETTE[idx % CHART_PALETTE.length],
    })),
  );

  return `
    <div class="chart-wrap" style="position:relative; display:flex; flex-wrap:wrap; align-items:center; gap:16px;">
      <svg class="lc-svg-chart" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="${escapeHtml(options.title || 'Donut chart')}">
        ${segments}
        ${centerText}
      </svg>
      ${legend}
    </div>`;
}

export function buildWaterfallChartSvg(steps, options = {}) {
  const width = options.width ?? 640;
  const height = options.height ?? 250;
  if (!steps || steps.length === 0) return renderEmptyChart(width, height, options.emptyMessage);

  let running = 0;
  const computed = steps.map((s) => {
    const val = Number(s.value || 0);
    if (s.isTotal) {
      running = val;
      return { label: s.label, start: 0, end: val, isTotal: true, delta: val };
    }
    const start = running;
    running += val;
    return { label: s.label, start, end: running, isTotal: false, delta: val };
  });

  const allY = computed.flatMap((c) => [c.start, c.end, 0]);
  const ticksObj = computeNiceTicks(Math.min(...allY), Math.max(...allY), 5);
  const padLeft = 58;
  const padRight = 16;
  const padTop = 16;
  const padBottom = 30;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const span = Math.max(1e-6, ticksObj.max - ticksObj.min);
  const zeroY = padTop + plotH - ((0 - ticksObj.min) / span) * plotH;

  const slotW = plotW / Math.max(1, computed.length);
  const barW = Math.max(12, Math.min(44, slotW * 0.65));

  const bars = computed
    .map((c, idx) => {
      const y1 = padTop + plotH - ((c.start - ticksObj.min) / span) * plotH;
      const y2 = padTop + plotH - ((c.end - ticksObj.min) / span) * plotH;
      const topY = Math.min(y1, y2);
      const h = Math.max(2, Math.abs(y2 - y1));
      const x = padLeft + idx * slotW + (slotW - barW) / 2;
      const color = c.isTotal ? '#0a1a33' : c.delta >= 0 ? '#15803d' : '#b91c1c';
      return `
        <g class="chart-datum" data-label="${escapeHtml(c.label)}" data-value="${escapeHtml(formatIndianCompact(c.delta, { currency: options.currency }))}">
          <rect x="${x.toFixed(1)}" y="${topY.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="${color}">
            <title>${escapeHtml(c.label)}: ${escapeHtml(formatIndianFull(c.delta))}</title>
          </rect>
          <text x="${(x + barW / 2).toFixed(1)}" y="${height - 8}" text-anchor="middle" font-size="10" fill="#4b5563">${escapeHtml(c.label.slice(0, 9))}</text>
        </g>`;
    })
    .join('');

  const axes = buildSvgAxes({
    width,
    height,
    padLeft,
    padRight,
    padTop,
    padBottom,
    ticksObj,
    xLabels: [],
    zeroY,
    currency: options.currency,
  });

  return `
    <div class="chart-wrap" style="position:relative;">
      <svg class="lc-svg-chart" viewBox="0 0 ${width} ${height}" width="100%" height="${height}" role="img" aria-label="${escapeHtml(options.title || 'Waterfall chart')}">
        ${axes}
        ${bars}
      </svg>
    </div>`;
}

export function buildHeatStripSvg(cells, options = {}) {
  const width = options.width ?? 620;
  const height = options.height ?? 72;
  if (!cells || cells.length === 0) return renderEmptyChart(width, height, options.emptyMessage);

  const maxAbs = Math.max(1, ...cells.map((c) => Math.abs(Number(c.value || 0))));
  const padX = 8;
  const cellW = Math.max(6, (width - padX * 2) / cells.length - 3);
  const rects = cells
    .map((c, idx) => {
      const v = Number(c.value || 0);
      const intensity = Math.min(1, Math.max(0.12, Math.abs(v) / maxAbs));
      const baseRgb = v < 0 ? '185, 28, 28' : '29, 95, 180';
      const x = padX + idx * (cellW + 3);
      return `
        <rect class="chart-datum" x="${x.toFixed(1)}" y="10" width="${cellW.toFixed(1)}" height="32" rx="3"
          fill="rgba(${baseRgb}, ${intensity.toFixed(2)})"
          data-label="${escapeHtml(c.label)}" data-value="${escapeHtml(formatIndianCompact(v, { currency: options.currency }))}">
          <title>${escapeHtml(c.label)}: ${escapeHtml(formatIndianFull(v))}</title>
        </rect>`;
    })
    .join('');

  return `
    <div class="chart-wrap" style="position:relative;">
      <svg class="lc-svg-chart" viewBox="0 0 ${width} ${height}" width="100%" height="${height}" role="img" aria-label="${escapeHtml(options.title || 'Activity heat strip')}">
        ${rects}
      </svg>
    </div>`;
}

export function buildSparklineSvg(values = [], options = {}) {
  const width = options.width ?? 140;
  const height = options.height ?? 34;
  if (!values.length) return '';
  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = Math.max(1e-6, max - min);
  const pts = values
    .map((v, idx) => {
      const x = values.length > 1 ? (idx / (values.length - 1)) * width : width / 2;
      const y = height - ((v - min) / span) * (height - 6) - 3;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return `<svg class="lc-svg-chart" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="Trend sparkline"><polyline fill="none" stroke="${escapeHtml(options.color || '#1d5fb4')}" stroke-width="1.75" points="${pts}" /></svg>`;
}

export function exportSvgElementToFile(svgEl, filename = 'chart.svg') {
  if (!svgEl) return;
  const serializer = new XMLSerializer();
  const raw = serializer.serializeToString(svgEl);
  const blob = new Blob([raw], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function mountInteractiveChart(container, { type, data, options = {}, onExport }) {
  if (!container) return { destroy: () => {} };

  let html = '';
  if (type === 'bar') html = buildBarChartSvg(data, options);
  else if (type === 'stackedBar') html = buildStackedBarChartSvg(data.categories, data.datasets, options);
  else if (type === 'line') html = buildLineOrAreaChartSvg(data, { ...options, area: false });
  else if (type === 'area') html = buildLineOrAreaChartSvg(data, { ...options, area: true });
  else if (type === 'donut') html = buildDonutChartSvg(data, options);
  else if (type === 'waterfall') html = buildWaterfallChartSvg(data, options);
  else if (type === 'heatStrip') html = buildHeatStripSvg(data, options);
  else if (type === 'sparkline') html = buildSparklineSvg(data, options);

  container.innerHTML = `
    <div class="card" style="margin-bottom:0;">
      <div class="panel-header" style="margin-bottom:8px;">
        <strong>${escapeHtml(options.title || 'Chart')}</strong>
        <button type="button" class="btn btn-secondary" data-export-svg>Export SVG</button>
      </div>
      <div class="chart-stage" style="position:relative;">
        ${html}
        <div class="chart-tooltip" hidden style="position:absolute; pointer-events:none; background:#0b0b0f; color:#ffffff; padding:4px 8px; border-radius:4px; font-size:11px; z-index:20;"></div>
      </div>
    </div>`;

  const stage = container.querySelector('.chart-stage');
  const tip = container.querySelector('.chart-tooltip');

  const onMove = (e) => {
    const datum = e.target.closest?.('.chart-datum');
    if (!datum || !tip || !stage) {
      if (tip) tip.hidden = true;
      return;
    }
    const rect = stage.getBoundingClientRect();
    tip.textContent = `${datum.getAttribute('data-label')}: ${datum.getAttribute('data-value')}`;
    tip.style.left = `${Math.max(4, e.clientX - rect.left + 10)}px`;
    tip.style.top = `${Math.max(4, e.clientY - rect.top - 24)}px`;
    tip.hidden = false;
  };
  const onLeave = () => {
    if (tip) tip.hidden = true;
  };

  stage?.addEventListener('mousemove', onMove);
  stage?.addEventListener('mouseleave', onLeave);

  container.querySelector('[data-export-svg]')?.addEventListener('click', () => {
    const svgEl = container.querySelector('svg.lc-svg-chart');
    if (onExport) onExport(svgEl);
    else exportSvgElementToFile(svgEl, `${(options.title || 'chart').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.svg`);
  });

  let ro = null;
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => {
      const svgEl = container.querySelector('svg.lc-svg-chart');
      if (svgEl && options.autoHeight) {
        svgEl.style.maxWidth = '100%';
      }
    });
    ro.observe(container);
  }

  return {
    destroy: () => {
      stage?.removeEventListener('mousemove', onMove);
      stage?.removeEventListener('mouseleave', onLeave);
      ro?.disconnect();
    },
  };
}

export function buildHorizontalBarChartSvg(series, options = {}) {
  const width = options.width ?? 600;
  const rowH = 30;
  const items = series || [];
  const height = Math.max(120, items.length * rowH + 30);
  if (items.length === 0) return renderEmptyChart(width, height, options.emptyMessage);

  const maxVal = Math.max(1, ...items.map((i) => Math.abs(Number(i.value || 0))));
  const labelW = 140;
  const rightPad = 76;
  const barMaxW = Math.max(60, width - labelW - rightPad);

  const rowsSvg = items
    .map((item, idx) => {
      const val = Number(item.value || 0);
      const barW = Math.max(2, (Math.abs(val) / maxVal) * barMaxW);
      const y = 12 + idx * rowH;
      const color = item.color || (val < 0 ? '#b91c1c' : CHART_PALETTE[idx % CHART_PALETTE.length]);
      return `
        <g class="chart-datum" data-label="${escapeHtml(item.label)}" data-value="${escapeHtml(formatIndianCompact(val, { currency: options.currency }))}">
          <text x="${labelW - 8}" y="${y + 15}" text-anchor="end" font-size="11" fill="#0b0b0f">${escapeHtml(String(item.label).slice(0, 18))}</text>
          <rect x="${labelW}" y="${y + 3}" width="${barW.toFixed(1)}" height="16" rx="3" fill="${escapeHtml(color)}">
            <title>${escapeHtml(item.label)}: ${escapeHtml(formatIndianFull(val))}</title>
          </rect>
          <text x="${(labelW + barW + 6).toFixed(1)}" y="${y + 15}" font-size="11" fill="#4b5563">${escapeHtml(formatIndianCompact(val, { currency: options.currency }))}</text>
        </g>`;
    })
    .join('');

  return `
    <div class="chart-wrap" style="position:relative;">
      <svg class="lc-svg-chart" viewBox="0 0 ${width} ${height}" width="100%" height="${height}" role="img" aria-label="${escapeHtml(options.title || 'Horizontal bar chart')}">
        ${rowsSvg}
      </svg>
    </div>`;
}

export function buildGroupedBarChartSvg(categories, seriesA, seriesB, options = {}) {
  const width = options.width ?? 640;
  const height = options.height ?? 250;
  if (!categories?.length) return renderEmptyChart(width, height, options.emptyMessage);

  const valsA = seriesA?.values || [];
  const valsB = seriesB?.values || [];
  const allVals = [0, ...valsA.map(Number), ...valsB.map(Number)];
  const ticksObj = computeNiceTicks(Math.min(...allVals), Math.max(...allVals), 5);
  const padLeft = 58;
  const padRight = 16;
  const padTop = 16;
  const padBottom = 30;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const span = Math.max(1e-6, ticksObj.max - ticksObj.min);
  const zeroY = padTop + plotH - ((0 - ticksObj.min) / span) * plotH;

  const slotW = plotW / Math.max(1, categories.length);
  const singleW = Math.max(6, Math.min(22, slotW * 0.34));

  const pairs = categories
    .map((cat, idx) => {
      const baseX = padLeft + idx * slotW + slotW / 2;
      const vA = Number(valsA[idx] || 0);
      const vB = Number(valsB[idx] || 0);
      const yA = padTop + plotH - ((vA - ticksObj.min) / span) * plotH;
      const yB = padTop + plotH - ((vB - ticksObj.min) / span) * plotH;

      return `
        <g>
          <rect class="chart-datum" x="${(baseX - singleW - 2).toFixed(1)}" y="${Math.min(yA, zeroY).toFixed(1)}" width="${singleW.toFixed(1)}" height="${Math.max(1, Math.abs(zeroY - yA)).toFixed(1)}" rx="2" fill="${escapeHtml(seriesA.color || '#1d5fb4')}"
            data-label="${escapeHtml(`${cat} (${seriesA.label})`)}" data-value="${escapeHtml(formatIndianCompact(vA, { currency: options.currency }))}">
            <title>${escapeHtml(cat)} - ${escapeHtml(seriesA.label)}: ${escapeHtml(formatIndianFull(vA))}</title>
          </rect>
          <rect class="chart-datum" x="${(baseX + 2).toFixed(1)}" y="${Math.min(yB, zeroY).toFixed(1)}" width="${singleW.toFixed(1)}" height="${Math.max(1, Math.abs(zeroY - yB)).toFixed(1)}" rx="2" fill="${escapeHtml(seriesB.color || '#15803d')}"
            data-label="${escapeHtml(`${cat} (${seriesB.label})`)}" data-value="${escapeHtml(formatIndianCompact(vB, { currency: options.currency }))}">
            <title>${escapeHtml(cat)} - ${escapeHtml(seriesB.label)}: ${escapeHtml(formatIndianFull(vB))}</title>
          </rect>
          <text x="${baseX.toFixed(1)}" y="${height - 8}" text-anchor="middle" font-size="10" fill="#4b5563">${escapeHtml(String(cat).slice(0, 9))}</text>
        </g>`;
    })
    .join('');

  const axes = buildSvgAxes({
    width,
    height,
    padLeft,
    padRight,
    padTop,
    padBottom,
    ticksObj,
    xLabels: [],
    zeroY,
    currency: options.currency,
  });

  const legend = renderLegendHtml([
    { label: seriesA.label, color: seriesA.color || '#1d5fb4' },
    { label: seriesB.label, color: seriesB.color || '#15803d' },
  ]);

  return `
    <div class="chart-wrap" style="position:relative;">
      <svg class="lc-svg-chart" viewBox="0 0 ${width} ${height}" width="100%" height="${height}" role="img" aria-label="${escapeHtml(options.title || 'Grouped comparison chart')}">
        ${axes}
        ${pairs}
      </svg>
      ${legend}
    </div>`;
}

export function buildGaugeChartSvg(percent, options = {}) {
  const size = options.size ?? 160;
  const clamped = Math.max(0, Math.min(100, Number(percent || 0)));
  const r = size * 0.36;
  const cx = size / 2;
  const cy = size * 0.62;
  const halfCirc = Math.PI * r;
  const fillLen = (clamped / 100) * halfCirc;
  const color = clamped >= 75 ? '#15803d' : clamped >= 45 ? '#1d5fb4' : '#b45309';

  return `
    <div class="chart-wrap" style="display:flex; flex-direction:column; align-items:center;">
      <svg class="lc-svg-chart" viewBox="0 0 ${size} ${Math.round(size * 0.78)}" width="${size}" height="${Math.round(size * 0.78)}" role="img" aria-label="${escapeHtml(options.title || 'Gauge')}">
        <path d="M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}" fill="none" stroke="#e5e7eb" stroke-width="14" stroke-linecap="round" />
        <path d="M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}" fill="none" stroke="${color}" stroke-width="14" stroke-linecap="round"
          stroke-dasharray="${fillLen.toFixed(1)} ${halfCirc.toFixed(1)}" />
        <text x="${cx}" y="${cy - 8}" text-anchor="middle" font-size="18" font-weight="600" fill="#0b0b0f">${clamped}%</text>
        <text x="${cx}" y="${cy + 10}" text-anchor="middle" font-size="11" fill="#4b5563">${escapeHtml(options.label || 'Score')}</text>
      </svg>
    </div>`;
}

export function buildBulletChartSvg(items, options = {}) {
  const width = options.width ?? 600;
  const rowH = 38;
  const list = items || [];
  const height = Math.max(90, list.length * rowH + 16);
  if (list.length === 0) return renderEmptyChart(width, height, options.emptyMessage);

  const maxVal = Math.max(1, ...list.flatMap((i) => [Number(i.target || 0), Number(i.actual || 0)]));
  const labelW = 130;
  const barMaxW = Math.max(80, width - labelW - 90);

  const rowsSvg = list
    .map((item, idx) => {
      const actual = Math.max(0, Number(item.actual || 0));
      const target = Math.max(0, Number(item.target || 0));
      const actualW = (actual / maxVal) * barMaxW;
      const targetX = labelW + (target / maxVal) * barMaxW;
      const y = 12 + idx * rowH;
      const over = actual > target && target > 0;
      return `
        <g class="chart-datum" data-label="${escapeHtml(item.label)}" data-value="${escapeHtml(`${formatIndianCompact(actual, { currency: options.currency })} / ${formatIndianCompact(target, { currency: options.currency })}`)}">
          <text x="${labelW - 8}" y="${y + 18}" text-anchor="end" font-size="11" fill="#0b0b0f">${escapeHtml(String(item.label).slice(0, 16))}</text>
          <rect x="${labelW}" y="${y + 4}" width="${barMaxW}" height="18" rx="3" fill="#f3f4f6" />
          <rect x="${labelW}" y="${y + 8}" width="${actualW.toFixed(1)}" height="10" rx="2" fill="${over ? '#b91c1c' : '#1d5fb4'}">
            <title>${escapeHtml(item.label)}: Actual ${escapeHtml(formatIndianFull(actual))} vs Target ${escapeHtml(formatIndianFull(target))}</title>
          </rect>
          <line x1="${targetX.toFixed(1)}" y1="${y + 2}" x2="${targetX.toFixed(1)}" y2="${y + 24}" stroke="#0b0b0f" stroke-width="2" />
          <text x="${labelW + barMaxW + 8}" y="${y + 18}" font-size="11" fill="#4b5563">${escapeHtml(formatIndianCompact(actual, { currency: options.currency }))}</text>
        </g>`;
    })
    .join('');

  return `
    <div class="chart-wrap" style="position:relative;">
      <svg class="lc-svg-chart" viewBox="0 0 ${width} ${height}" width="100%" height="${height}" role="img" aria-label="${escapeHtml(options.title || 'Bullet chart')}">
        ${rowsSvg}
      </svg>
    </div>`;
}

export function renderDashboardChartPack(container, charts = []) {
  if (!container) return [];
  container.innerHTML = `<div class="wizard-grid">${charts.map((_, i) => `<div id="dashChartSlot_${i}"></div>`).join('')}</div>`;
  const instances = [];
  charts.forEach((cfg, idx) => {
    const slot = container.querySelector(`#dashChartSlot_${idx}`);
    if (slot) instances.push(mountInteractiveChart(slot, cfg));
  });
  return instances;
}

export function buildAgingStackedStripSvg(buckets, options = {}) {
  const width = options.width ?? 600;
  const height = 56;
  const parts = [
    { key: 'current', label: 'Current', color: '#15803d', val: Math.max(0, Number(buckets?.current || 0)) },
    { key: 'd1_30', label: '1-30d', color: '#1d5fb4', val: Math.max(0, Number(buckets?.d1_30 || 0)) },
    { key: 'd31_60', label: '31-60d', color: '#b45309', val: Math.max(0, Number(buckets?.d31_60 || 0)) },
    { key: 'd61_90', label: '61-90d', color: '#d97706', val: Math.max(0, Number(buckets?.d61_90 || 0)) },
    { key: 'd90plus', label: '90+d', color: '#b91c1c', val: Math.max(0, Number(buckets?.d90plus || 0)) },
  ];
  const total = parts.reduce((s, p) => s + p.val, 0);
  if (total <= 0) return renderEmptyChart(width, height, 'Zero outstanding aging balance');

  let curX = 0;
  const segs = parts
    .filter((p) => p.val > 0)
    .map((p) => {
      const segW = (p.val / total) * width;
      const rect = `
        <rect class="chart-datum" x="${curX.toFixed(1)}" y="8" width="${Math.max(2, segW).toFixed(1)}" height="22" fill="${p.color}"
          data-label="${escapeHtml(p.label)}" data-value="${escapeHtml(formatIndianCompact(p.val, { currency: options.currency }))}">
          <title>${escapeHtml(p.label)}: ${escapeHtml(formatIndianFull(p.val))}</title>
        </rect>`;
      curX += segW;
      return rect;
    })
    .join('');

  const legend = renderLegendHtml(
    parts.map((p) => ({ label: `${p.label}: ${formatIndianCompact(p.val, { currency: options.currency })}`, color: p.color })),
  );

  return `
    <div class="chart-wrap">
      <svg class="lc-svg-chart" viewBox="0 0 ${width} ${height}" width="100%" height="${height}" role="img" aria-label="Aging breakdown">${segs}</svg>
      ${legend}
    </div>`;
}

export function buildKpiTrendCardHtml({ label, value, trendValues = [], deltaPct = 0, currency = false }) {
  const positive = deltaPct >= 0;
  const badgeCls = positive ? 'badge-success' : 'badge-danger';
  const sign = positive ? '+' : '';
  return `
    <div class="stat-card">
      <div class="actions-row" style="justify-content:space-between;">
        <span class="stat-label">${escapeHtml(label)}</span>
        <span class="badge ${badgeCls}">${sign}${deltaPct}%</span>
      </div>
      <div class="actions-row" style="justify-content:space-between; margin-top:8px;">
        <div class="stat-value">${escapeHtml(formatIndianCompact(value, { currency }))}</div>
        <div>${buildSparklineSvg(trendValues, { width: 96, height: 28, color: positive ? '#15803d' : '#b91c1c' })}</div>
      </div>
    </div>`;
}

export function transformRowsToSeries(rows = [], labelKey, valueKey, { divisor = 100, maxBars = 12 } = {}) {
  return rows.slice(0, maxBars).map((r, idx) => ({
    label: String(r[labelKey] ?? `#${idx + 1}`),
    value: Math.round((Number(r[valueKey] || 0) / divisor) * 100) / 100,
  }));
}

export function serializeChartSvg(svgEl) {
  if (!svgEl) return '';
  return new XMLSerializer().serializeToString(svgEl);
}

export const SUPPORTED_CHART_TYPES = [
  { id: 'bar', label: 'Bar Chart' },
  { id: 'stackedBar', label: 'Stacked Bar' },
  { id: 'groupedBar', label: 'Grouped Comparison' },
  { id: 'horizontalBar', label: 'Horizontal Bar' },
  { id: 'line', label: 'Line Chart' },
  { id: 'area', label: 'Area Chart' },
  { id: 'donut', label: 'Donut Breakdown' },
  { id: 'waterfall', label: 'Waterfall Bridge' },
  { id: 'heatStrip', label: 'Activity Heat Strip' },
  { id: 'bullet', label: 'Target vs Actual Bullet' },
  { id: 'gauge', label: 'Performance Gauge' },
  { id: 'sparkline', label: 'Inline Sparkline' },
];

export function buildCashflowBridgeSvg({ openingMinor = 0, inflowMinor = 0, outflowMinor = 0, labelOpening = 'Opening', labelIn = 'Inflows', labelOut = 'Outflows', labelClose = 'Closing' } = {}) {
  const closingMinor = openingMinor + inflowMinor - outflowMinor;
  return buildWaterfallChartSvg(
    [
      { label: labelOpening, value: Math.round(openingMinor / 100), isTotal: true },
      { label: labelIn, value: Math.round(inflowMinor / 100), isTotal: false },
      { label: labelOut, value: -Math.round(outflowMinor / 100), isTotal: false },
      { label: labelClose, value: Math.round(closingMinor / 100), isTotal: true },
    ],
    { title: 'Cashflow Bridge', currency: true },
  );
}

export function buildBudgetVarianceSvg(lines = []) {
  return buildBulletChartSvg(
    lines.map((l) => ({
      label: String(l.department || l.label || 'Dept'),
      actual: Math.round(Number(l.actualMinor || l.actual || 0) / 100),
      target: Math.round(Number(l.allocatedMinor || l.target || 0) / 100),
    })),
    { title: 'Budget vs Actual', currency: true },
  );
}

export function attachChartResizeHandler(container, renderFn) {
  if (!container || typeof renderFn !== 'function') return () => {};
  let timer = null;
  const trigger = () => {
    clearTimeout(timer);
    timer = setTimeout(() => renderFn(container.clientWidth || 600), 120);
  };
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(trigger);
    ro.observe(container);
    return () => {
      clearTimeout(timer);
      ro.disconnect();
    };
  }
  window.addEventListener('resize', trigger);
  return () => {
    clearTimeout(timer);
    window.removeEventListener('resize', trigger);
  };
}

export function buildIncomeExpenseComparisonSvg(months = []) {
  const categories = months.map((m) => m.label || m.periodKey || '');
  const incomeVals = months.map((m) => Math.round(Number(m.incomeMinor || 0) / 100));
  const expenseVals = months.map((m) => Math.round(Number(m.expenseMinor || 0) / 100));
  return buildGroupedBarChartSvg(
    categories,
    { label: 'Income', color: '#15803d', values: incomeVals },
    { label: 'Expense', color: '#1d5fb4', values: expenseVals },
    { title: 'Income vs Expense', currency: true },
  );
}




