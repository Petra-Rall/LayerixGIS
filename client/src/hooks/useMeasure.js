import { useEffect } from 'react';
import L from 'leaflet';
import centroid from '@turf/centroid';
import { polygon } from '@turf/helpers';
import { useStore } from '../store/useStore';
import { lineLengthMeters, ringAreaMeters, formatDistance, formatArea } from '../lib/geo';
import { registry } from '../lib/registry';

const COLOR = '#E8B34C';
const base = { color: COLOR, weight: 3, interactive: false, pmIgnore: true };

/** Interactive distance / area measuring (geodesic, via turf). Double-click or Enter finishes. */
export function useMeasureTool(map) {
  const tool = useStore((s) => s.tool);

  useEffect(() => {
    if (!map || (tool !== 'measure-distance' && tool !== 'measure-area')) return undefined;
    const mode = tool === 'measure-area' ? 'area' : 'distance';
    const container = map.getContainer();
    container.classList.add('tool-measure');
    map.doubleClickZoom.disable();

    const group = L.layerGroup().addTo(map);
    const shape = mode === 'area' ? L.polygon([], { ...base, fillColor: COLOR, fillOpacity: 0.15 }) : L.polyline([], base);
    const rubber = L.polyline([], { ...base, weight: 2, dashArray: '5 6' });
    const dots = L.layerGroup();
    const tip = L.tooltip({ permanent: true, direction: 'right', offset: [14, 0], className: 'measure-tip', interactive: false });
    tip.setLatLng(map.getCenter());
    group.addLayer(shape).addLayer(rubber).addLayer(dots).addLayer(tip);
    tip.setContent('Click to start measuring');

    let pts = [];
    const units = () => useStore.getState().units;

    const redraw = (mouse) => {
      const live = mouse ? [...pts, mouse] : pts;
      if (mode === 'area') {
        shape.setLatLngs(live);
        const { area, perimeter } = ringAreaMeters(live);
        if (pts.length === 0) tip.setContent('Click to start measuring');
        else if (live.length < 3) tip.setContent('Click to add more points');
        else tip.setContent(`<b>${formatArea(area, units())}</b><br/>Perimeter ${formatDistance(perimeter, units())}`);
      } else {
        shape.setLatLngs(pts);
        rubber.setLatLngs(mouse && pts.length ? [pts[pts.length - 1], mouse] : []);
        const total = lineLengthMeters(live);
        if (pts.length === 0) tip.setContent('Click to start measuring');
        else tip.setContent(`<b>${formatDistance(total, units())}</b><br/>Double-click to finish`);
      }
      if (mouse) tip.setLatLng(mouse);
    };

    const reset = () => {
      pts = [];
      dots.clearLayers();
      shape.setLatLngs([]);
      rubber.setLatLngs([]);
      tip.setContent('Click to start measuring');
      registry.measuring = false;
    };

    const finish = () => {
      const need = mode === 'area' ? 3 : 2;
      if (pts.length >= need) {
        const points = pts.map((p) => [p.lat, p.lng]);
        if (mode === 'area') {
          const { area, perimeter } = ringAreaMeters(pts);
          useStore.getState().addMeasurement({ mode, points, area, perimeter });
        } else {
          useStore.getState().addMeasurement({ mode, points, length: lineLengthMeters(pts) });
        }
      }
      reset();
    };

    const onClick = (e) => {
      if (e.originalEvent.detail > 1) return; // second click of a double-click
      pts.push(e.latlng);
      dots.addLayer(L.circleMarker(e.latlng, { radius: 4, color: COLOR, weight: 2, fillColor: '#0B2545', fillOpacity: 1, interactive: false, pmIgnore: true }));
      registry.measuring = true;
      redraw(e.latlng);
    };
    const onMove = (e) => redraw(e.latlng);
    const onDbl = (e) => {
      L.DomEvent.stop(e);
      finish();
    };
    const onKey = (e) => {
      if (/input|textarea|select/i.test(e.target.tagName)) return;
      if (e.key === 'Enter') finish();
      if (e.key === 'Backspace' && pts.length) {
        e.preventDefault();
        pts.pop();
        dots.removeLayer(dots.getLayers()[dots.getLayers().length - 1]);
        redraw();
      }
    };

    registry.cancelMeasure = reset;
    map.on('click', onClick).on('mousemove', onMove).on('dblclick', onDbl);
    document.addEventListener('keydown', onKey);

    return () => {
      map.off('click', onClick).off('mousemove', onMove).off('dblclick', onDbl);
      document.removeEventListener('keydown', onKey);
      container.classList.remove('tool-measure');
      map.doubleClickZoom.enable();
      map.removeLayer(group);
      registry.measuring = false;
      registry.cancelMeasure = null;
    };
  }, [map, tool]);
}

/** Draws finished measurements (kept until removed) and re-labels them when units change. */
export function useMeasurementLayers(map) {
  const measurements = useStore((s) => s.measurements);
  const units = useStore((s) => s.units);

  useEffect(() => {
    if (!map) return undefined;
    const group = L.layerGroup().addTo(map);
    for (const m of measurements) {
      const latlngs = m.points.map(([lat, lng]) => L.latLng(lat, lng));
      const isArea = m.mode === 'area';
      const shape = isArea ? L.polygon(latlngs, { ...base, weight: 2, fillColor: COLOR, fillOpacity: 0.18 }) : L.polyline(latlngs, { ...base, weight: 3 });
      group.addLayer(shape);
      latlngs.forEach((ll) => group.addLayer(L.circleMarker(ll, { radius: 3.5, color: COLOR, weight: 2, fillColor: '#0B2545', fillOpacity: 1, interactive: false, pmIgnore: true })));

      let anchor = latlngs[latlngs.length - 1];
      if (isArea) {
        const ring = m.points.map(([lat, lng]) => [lng, lat]);
        const c = centroid(polygon([[...ring, ring[0]]])).geometry.coordinates;
        anchor = L.latLng(c[1], c[0]);
      }
      const label = isArea ? `${formatArea(m.area, units)}` : formatDistance(m.length, units);
      const tip = L.tooltip({ permanent: true, direction: isArea ? 'center' : 'right', offset: isArea ? [0, 0] : [10, 0], className: 'measure-tip done', interactive: false });
      tip.setLatLng(anchor).setContent(label);
      group.addLayer(tip);
    }
    return () => {
      map.removeLayer(group);
    };
  }, [map, measurements, units]);
}
