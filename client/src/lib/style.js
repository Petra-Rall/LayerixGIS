import { CMAPS, NA_COLOR, colorForContinuous, getColors } from './colormaps';

export const MAX_CATEGORIES = 30;

export const DEFAULT_STYLE = {
  column: '__solid__',
  colormap: 'viridis',
  fillColor: '#4f8ef7',
  edgeColor: '#000000',
  opacity: 0.7,
  radius: 6,
  weight: 1,
  labelField: null,
  showLabels: false,
  categoryActive: {},
};

const isNum = (v) => v !== null && v !== undefined && v !== '' && typeof v !== 'boolean' && Number.isFinite(Number(v));

function compute(layer) {
  const { column, colormap } = layer.style;
  if (!column || column === '__solid__') return { type: 'solid' };

  const feats = layer.features;
  const raw = feats.map((f) => f.properties?.[column]);
  const empty = (v) => v === null || v === undefined || v === '';
  const anyNumeric = raw.some(isNum);

  if (anyNumeric && raw.every((v) => empty(v) || isNum(v))) {
    const nums = raw.map((v) => (isNum(v) ? Number(v) : NaN));
    let min = Infinity;
    let max = -Infinity;
    for (const n of nums) {
      if (Number.isNaN(n)) continue;
      if (n < min) min = n;
      if (n > max) max = n;
    }
    const colorMap = new Map();
    feats.forEach((f, i) => {
      const v = nums[i];
      colorMap.set(f.id, Number.isNaN(v) ? NA_COLOR : colorForContinuous(colormap, max === min ? 0.5 : (v - min) / (max - min)));
    });
    return { type: 'numeric', min, max, colorMap };
  }

  const strVals = raw.map((v) => (empty(v) ? '(null)' : String(v)));
  const counts = {};
  strVals.forEach((v) => (counts[v] = (counts[v] || 0) + 1));
  const uniq = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
  const overflow = uniq.length > MAX_CATEGORIES;
  const catList = overflow ? [...uniq.slice(0, MAX_CATEGORIES), 'Other'] : uniq;
  const palette = getColors(colormap, catList.length);
  const catColor = {};
  catList.forEach((c, i) => (catColor[c] = palette[i]));

  const colorMap = new Map();
  const bucketMap = new Map();
  const bucketCounts = {};
  feats.forEach((f, i) => {
    const bucket = Object.prototype.hasOwnProperty.call(catColor, strVals[i]) ? strVals[i] : 'Other';
    bucketMap.set(f.id, bucket);
    colorMap.set(f.id, catColor[bucket] || NA_COLOR);
    bucketCounts[bucket] = (bucketCounts[bucket] || 0) + 1;
  });
  return { type: 'categorical', catColor, catList, bucketMap, colorMap, bucketCounts, overflow };
}

const cache = new Map();

/** Colour classification for a layer, memoised on (rev, feature count, column, colormap). */
export function getColorInfo(layer) {
  const key = `${layer.rev}|${layer.features.length}|${layer.style.column}|${layer.style.colormap}`;
  const hit = cache.get(layer.id);
  if (hit && hit.key === key) return hit.info;
  const info = compute(layer);
  cache.set(layer.id, { key, info });
  return info;
}

export function forgetColorInfo(layerId) {
  cache.delete(layerId);
}

export function featureFill(layer, info, feature) {
  return info.type === 'solid' ? layer.style.fillColor : info.colorMap.get(feature.id) || NA_COLOR;
}

export function gradientCss(colormap) {
  return `linear-gradient(90deg, ${(CMAPS[colormap] || CMAPS.viridis).stops.join(',')})`;
}
