/**
 * Rasterise the current Leaflet view (tiles + vectors + permanent tooltips) onto a canvas.
 * Works by composing the already-rendered DOM elements at their on-screen positions, so it handles
 * SVG and canvas renderers alike and needs no extra libraries. Basemap tiles must be CORS-enabled.
 */
function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

export async function captureMap(map, scale = 2) {
  const container = map.getContainer();
  const box = container.getBoundingClientRect();
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(box.width * scale);
  canvas.height = Math.round(box.height * scale);
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  ctx.fillStyle = getComputedStyle(container).backgroundColor || '#0B2545';
  ctx.fillRect(0, 0, box.width, box.height);

  // 1. basemap tiles
  for (const tile of container.querySelectorAll('.leaflet-tile-pane img.leaflet-tile')) {
    if (!tile.complete || !tile.naturalWidth) continue;
    const r = tile.getBoundingClientRect();
    const layerOpacity = parseFloat(getComputedStyle(tile.closest('.leaflet-layer') || tile).opacity);
    ctx.globalAlpha = Number.isFinite(layerOpacity) ? layerOpacity : 1;
    ctx.drawImage(tile, Math.floor(r.left - box.left), Math.floor(r.top - box.top), Math.ceil(r.width) + 1, Math.ceil(r.height) + 1);
  }
  ctx.globalAlpha = 1;

  // 2. vector layers (canvas + svg renderers)
  for (const c of container.querySelectorAll('.leaflet-overlay-pane canvas')) {
    const r = c.getBoundingClientRect();
    ctx.drawImage(c, r.left - box.left, r.top - box.top, r.width, r.height);
  }
  for (const svg of container.querySelectorAll('.leaflet-overlay-pane svg')) {
    const r = svg.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    const clone = svg.cloneNode(true);
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('width', r.width);
    clone.setAttribute('height', r.height);
    clone.style.transform = 'none';
    const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)], { type: 'image/svg+xml;charset=utf-8' }));
    try {
      ctx.drawImage(await loadImage(url), r.left - box.left, r.top - box.top, r.width, r.height);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  // 3. permanent tooltips (point labels, measurement labels)
  for (const tip of container.querySelectorAll('.leaflet-tooltip-pane .leaflet-tooltip')) {
    const r = tip.getBoundingClientRect();
    const text = tip.textContent.trim();
    if (!text || !r.width) continue;
    const cs = getComputedStyle(tip);
    const x = r.left - box.left;
    const y = r.top - box.top;
    ctx.fillStyle = cs.backgroundColor;
    ctx.fillRect(x, y, r.width, r.height);
    ctx.strokeStyle = cs.borderTopColor;
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, r.width - 1, r.height - 1);
    ctx.fillStyle = cs.color;
    ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + parseFloat(cs.paddingLeft || 4), y + r.height / 2);
  }

  return { canvas, width: box.width, height: box.height };
}

export function canvasToBlob(canvas, type = 'image/png', quality) {
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not encode image'))), type, quality);
    } catch (e) {
      reject(e);
    }
  });
}

export const isTaintError = (e) => e && (e.name === 'SecurityError' || /tainted/i.test(e.message || ''));
