export const CMAPS = {
  viridis: { type: 'continuous', stops: ['#440154', '#414487', '#2a788e', '#22a884', '#7ad151', '#fde725'] },
  plasma: { type: 'continuous', stops: ['#0d0887', '#6a00a8', '#b12a90', '#e16462', '#fca636', '#f0f921'] },
  OrRd: { type: 'continuous', stops: ['#fff7ec', '#fee8c8', '#fdd49e', '#fdbb84', '#fc8d59', '#ef6548', '#d7301f', '#b30000', '#7f0000'] },
  Blues: { type: 'continuous', stops: ['#f7fbff', '#deebf7', '#c6dbef', '#9ecae1', '#6baed6', '#4292c6', '#2171b5', '#08519c', '#08306b'] },
  Greens: { type: 'continuous', stops: ['#f7fcf5', '#e5f5e0', '#c7e9c0', '#a1d99b', '#74c476', '#41ab5d', '#238b45', '#006d2c', '#00441b'] },
  RdYlGn: { type: 'continuous', stops: ['#a50026', '#d73027', '#f46d43', '#fdae61', '#fee08b', '#ffffbf', '#d9ef8b', '#a6d96a', '#66bd63', '#1a9850', '#006837'] },
  coolwarm: { type: 'continuous', stops: ['#3b4cc0', '#6f92f3', '#aec9fc', '#dcdcdc', '#f6bfa6', '#e6785c', '#b40426'] },
  Set2: { type: 'discrete', stops: ['#66c2a5', '#fc8d62', '#8da0cb', '#e78ac3', '#a6d854', '#ffd92f', '#e5c494', '#b3b3b3'] },
  Set3: { type: 'discrete', stops: ['#8dd3c7', '#ffffb3', '#bebada', '#fb8072', '#80b1d3', '#fdb462', '#b3de69', '#fccde5', '#d9d9d9', '#bc80bd', '#ccebc5', '#ffed6f'] },
  tab10: { type: 'discrete', stops: ['#1f77b4', '#ff7f0e', '#2ca02c', '#d62728', '#9467bd', '#8c564b', '#e377c2', '#7f7f7f', '#bcbd22', '#17becf'] },
};

export const NA_COLOR = '#b0b0b0';
export const LAYER_CYCLE = ['#4f8ef7', '#22c55e', '#f59e0b', '#f43f5e', '#a855f7', '#06b6d4', '#f97316', '#84cc16'];

export function hexToRgb(hex) {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

export function rgbToHex(r, g, b) {
  const c = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

export function lerpColor(a, b, t) {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  return rgbToHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
}

export function colorForContinuous(cmapName, t) {
  const stops = (CMAPS[cmapName] || CMAPS.viridis).stops;
  const clamped = Math.max(0, Math.min(1, t));
  const segs = stops.length - 1;
  const pos = clamped * segs;
  let idx = Math.floor(pos);
  if (idx >= segs) idx = segs - 1;
  return lerpColor(stops[idx], stops[idx + 1], pos - idx);
}

export function getColors(cmapName, n) {
  const cm = CMAPS[cmapName] || CMAPS.viridis;
  if (n <= 0) return [];
  if (cm.type === 'discrete') return Array.from({ length: n }, (_, i) => cm.stops[i % cm.stops.length]);
  if (n === 1) return [cm.stops[0]];
  return Array.from({ length: n }, (_, i) => colorForContinuous(cmapName, i / (n - 1)));
}
