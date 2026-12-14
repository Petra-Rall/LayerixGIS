import { gradientCss } from './style';
import { CMAPS } from './colormaps';

const NAVY = [11, 37, 69];
const GOLD = [232, 179, 76];
const PAPER_SIZES = { a4: [297, 210], a3: [420, 297] };

const niceNumber = (v) => {
  const exp = 10 ** Math.floor(Math.log10(v));
  const f = v / exp;
  return (f >= 5 ? 5 : f >= 2 ? 2 : 1) * exp;
};

function hex(h) {
  const x = h.replace('#', '');
  return [parseInt(x.slice(0, 2), 16), parseInt(x.slice(2, 4), 16), parseInt(x.slice(4, 6), 16)];
}

/**
 * Generate a print-ready PDF map layout (title block, map frame, north arrow, scale bar,
 * legend and metadata) from what is currently on screen.
 */
export async function generateMapLayoutPdf({ map, layer, colorInfo, options }) {
  const [{ jsPDF }, { captureMap, canvasToBlob, isTaintError }] = await Promise.all([import('jspdf'), import('./captureMap')]);
  const { title, subtitle, author, paper = 'a4', orientation = 'landscape', legend = true, scaleBar = true, northArrow = true, basemapName = '' } = options;

  let captured;
  try {
    captured = await captureMap(map, 2);
    captured.canvas.toDataURL('image/jpeg', 0.5); // throws if tainted
  } catch (e) {
    if (isTaintError(e)) throw new Error('This basemap does not allow image export (CORS). Switch basemap and try again.');
    throw e;
  }
  const dataUrl = captured.canvas.toDataURL('image/jpeg', 0.92);

  const [pw0, ph0] = PAPER_SIZES[paper] || PAPER_SIZES.a4;
  const landscape = orientation === 'landscape';
  const pw = landscape ? pw0 : ph0;
  const ph = landscape ? ph0 : pw0;
  const doc = new jsPDF({ orientation, unit: 'mm', format: paper });
  const M = 10;
  const titleH = 16;
  const footerH = 8;
  const sideW = landscape ? 62 : 0;
  const bottomH = landscape ? 0 : 48;

  // outer frame + title block
  doc.setDrawColor(...NAVY);
  doc.setLineWidth(0.6);
  doc.rect(M, M, pw - 2 * M, ph - 2 * M);
  doc.setFillColor(...NAVY);
  doc.rect(M, M, pw - 2 * M, titleH, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(landscape ? 17 : 15);
  doc.text(title || 'Map', M + 5, M + (subtitle ? 7 : 10.2));
  if (subtitle) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(...GOLD);
    doc.text(subtitle, M + 5, M + 12.2);
  }

  // map frame: fit the captured aspect ratio inside the available area
  const areaX = M + 3;
  const areaY = M + titleH + 3;
  const areaW = pw - 2 * M - 6 - sideW;
  const areaH = ph - 2 * M - titleH - 6 - footerH - bottomH;
  const aspect = captured.width / captured.height;
  let fw = areaW;
  let fh = fw / aspect;
  if (fh > areaH) {
    fh = areaH;
    fw = fh * aspect;
  }
  const fx = areaX + (areaW - fw) / 2;
  const fy = areaY + (areaH - fh) / 2;
  doc.addImage(dataUrl, 'JPEG', fx, fy, fw, fh);
  doc.setDrawColor(...NAVY);
  doc.setLineWidth(0.4);
  doc.rect(fx, fy, fw, fh);

  // geometry for the side / bottom panel
  const px = landscape ? M + (pw - 2 * M) - sideW + 2 : M + 3;
  const py = landscape ? areaY : areaY + areaH + 3;
  const panelW = landscape ? sideW - 5 : pw - 2 * M - 6;
  let y = py;

  const heading = (text) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...NAVY);
    doc.text(text.toUpperCase(), px, y);
    doc.setDrawColor(...GOLD);
    doc.setLineWidth(0.5);
    doc.line(px, y + 1.2, px + panelW, y + 1.2);
    y += 6;
  };

  if (northArrow) {
    const cx = landscape ? px + panelW - 8 : pw - M - 14;
    const cy = py + 8;
    doc.setFillColor(...NAVY);
    doc.triangle(cx, cy - 7, cx - 4, cy + 4, cx, cy + 1.5, 'F');
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(...NAVY);
    doc.setLineWidth(0.3);
    doc.triangle(cx, cy - 7, cx + 4, cy + 4, cx, cy + 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...NAVY);
    doc.text('N', cx, cy + 9, { align: 'center' });
  }

  if (legend && layer) {
    heading(`Legend · ${layer.name}`);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(40, 40, 40);
    if (!colorInfo || colorInfo.type === 'solid') {
      doc.setFillColor(...hex(layer.style.fillColor));
      doc.setDrawColor(...hex(layer.style.edgeColor));
      doc.rect(px, y - 3, 6, 4, 'FD');
      doc.text(layer.name, px + 9, y);
      y += 6;
    } else if (colorInfo.type === 'numeric') {
      doc.setFontSize(7);
      doc.text(layer.style.column, px, y);
      y += 2;
      const stops = CMAPS[layer.style.colormap]?.stops || CMAPS.viridis.stops;
      const steps = 40;
      const segW = (panelW - 4) / steps;
      for (let i = 0; i < steps; i++) {
        const t = (i / (steps - 1)) * (stops.length - 1);
        const a = Math.min(Math.floor(t), stops.length - 2);
        const ca = hex(stops[a]);
        const cb = hex(stops[a + 1]);
        const f = t - a;
        doc.setFillColor(...ca.map((v, k) => v + (cb[k] - v) * f));
        doc.rect(px + i * segW, y, segW + 0.1, 4, 'F');
      }
      y += 8;
      doc.text(String(Number(colorInfo.min.toFixed(3))), px, y);
      doc.text(String(Number(colorInfo.max.toFixed(3))), px + panelW - 4, y, { align: 'right' });
      y += 5;
    } else {
      doc.setFontSize(7);
      doc.text(layer.style.column, px, y);
      y += 4;
      const maxRows = landscape ? 14 : 7;
      colorInfo.catList.filter((c) => layer.style.categoryActive?.[c] !== false).slice(0, maxRows).forEach((cat) => {
        doc.setFillColor(...hex(colorInfo.catColor[cat]));
        doc.setDrawColor(90, 90, 90);
        doc.setLineWidth(0.15);
        doc.circle(px + 2, y - 1, 1.6, 'FD');
        const label = `${cat} (${colorInfo.bucketCounts[cat] || 0})`;
        doc.text(label.length > 34 ? `${label.slice(0, 33)}…` : label, px + 6, y);
        y += 4.4;
      });
      y += 1;
    }
  }

  if (scaleBar) {
    const center = map.getCenter();
    const mpp = (40075016.686 * Math.cos((center.lat * Math.PI) / 180)) / (256 * 2 ** map.getZoom());
    const mmPerPx = fw / captured.width;
    const metersPerMm = mpp / mmPerPx;
    const maxBarMm = Math.min(panelW - 8, 45);
    const nice = niceNumber(metersPerMm * maxBarMm);
    const barMm = nice / metersPerMm;
    const unit = nice >= 1000 ? 'km' : 'm';
    const div = nice >= 1000 ? 1000 : 1;

    y = Math.max(y + 2, landscape ? py + 80 : py);
    if (landscape) y = Math.min(y, ph - M - footerH - 28);
    heading('Scale');
    const seg = barMm / 4;
    doc.setLineWidth(0.25);
    doc.setDrawColor(0, 0, 0);
    for (let i = 0; i < 4; i++) {
      doc.setFillColor(i % 2 ? 255 : 20, i % 2 ? 255 : 20, i % 2 ? 255 : 20);
      doc.rect(px + i * seg, y, seg, 2.6, 'FD');
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(0, 0, 0);
    doc.text('0', px, y + 6);
    doc.text(`${nice / 2 / div} `, px + barMm / 2, y + 6, { align: 'center' });
    doc.text(`${nice / div} ${unit}`, px + barMm, y + 6, { align: 'center' });
    doc.setFontSize(7);
    doc.text(`Approx. 1 : ${Math.round(metersPerMm * 1000).toLocaleString('en-US')}  (at ${paper.toUpperCase()})`, px, y + 11);
    y += 15;
  }

  // footer
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(90, 90, 90);
  const fy2 = ph - M - 3;
  const left = [author && `Prepared by: ${author}`, `Date: ${new Date().toLocaleDateString('en-GB')}`].filter(Boolean).join('   |   ');
  doc.text(left, M + 3, fy2);
  doc.text(`CRS: WGS 84 (EPSG:4326)   |   Basemap: ${basemapName || '—'}`, pw - M - 3, fy2, { align: 'right' });

  doc.setProperties({ title: title || 'Map layout', author: author || '', creator: 'WebGIS' });
  return doc.output('blob');
}

export { gradientCss };
