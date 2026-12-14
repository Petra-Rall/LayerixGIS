import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import '../lib/leafletSetup';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';
import { useStore } from '../store/useStore';
import { BASEMAPS } from '../lib/basemaps';
import { registry } from '../lib/registry';
import { startLayerSync } from '../hooks/useLayerSync';
import { useMeasureTool, useMeasurementLayers } from '../hooks/useMeasure';
import { useDrawTools } from '../hooks/useDraw';
import { formatCoord } from '../lib/geo';
import MapToolbar from './MapToolbar';

L.Icon.Default.mergeOptions({ iconUrl: markerIcon, iconRetinaUrl: markerIcon2x, shadowUrl: markerShadow });

export default function MapView() {
  const elRef = useRef(null);
  const latRef = useRef(null);
  const lonRef = useRef(null);
  const zoomRef = useRef(null);
  const [map, setMap] = useState(null);
  const [dragOver, setDragOver] = useState(false);
  const tileRef = useRef(null);
  const basemap = useStore((s) => s.basemap);
  const layerCount = useStore((s) => s.layers.length);
  const importFiles = useStore((s) => s.importFiles);

  // create the map once
  useEffect(() => {
    const m = L.map(elRef.current, { zoomControl: false, center: [22.4711, 91.787], zoom: 16, maxZoom: 20, worldCopyJump: true, zoomSnap: 0.5, zoomDelta: 0.5, wheelPxPerZoomLevel: 90 });
    L.control.scale({ imperial: false, position: 'bottomright' }).addTo(m);
    registry.map = m;
    m.on('mousemove', (e) => {
      if (latRef.current) latRef.current.textContent = formatCoord(e.latlng.lat);
      if (lonRef.current) lonRef.current.textContent = formatCoord(e.latlng.lng);
    });
    const z = () => zoomRef.current && (zoomRef.current.textContent = m.getZoom().toFixed(1));
    m.on('zoomend', z);
    z();
    const stop = startLayerSync(m);
    setMap(m);
    // layers may already be in the store (e.g. hot reload)
    useStore.getState().zoomToAll();

    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(elRef.current);
    return () => {
      ro.disconnect();
      stop();
      m.remove();
      registry.map = null;
    };
  }, []);

  // basemap
  useEffect(() => {
    if (!map) return;
    const def = BASEMAPS[basemap] || BASEMAPS.sat;
    const make = ({ url, options }, z) =>
      L.tileLayer(url, { ...options, maxNativeZoom: options.maxZoom, maxZoom: 20, crossOrigin: true, zIndex: z });
    const tiles = [make(def, 1), ...(def.overlay ? [make(def.overlay, 2)] : [])];
    tiles.forEach((t) => t.addTo(map));
    tileRef.current = tiles[0];
    return () => {
      tiles.forEach((t) => map.removeLayer(t));
    };
  }, [map, basemap]);

  useMeasureTool(map);
  useMeasurementLayers(map);
  useDrawTools(map);

  const copyCoords = () => {
    const text = `${latRef.current?.textContent}, ${lonRef.current?.textContent}`;
    navigator.clipboard?.writeText(text).then(
      () => useStore.getState().toast(`Copied ${text}`, 'success', 1800),
      () => {},
    );
  };

  const onDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files.length) importFiles(Array.from(e.dataTransfer.files));
  };

  return (
    <div
      className="map-wrap"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setDragOver(true);
        }
      }}
      onDragLeave={(e) => e.currentTarget === e.target && setDragOver(false)}
      onDrop={onDrop}
    >
      <div ref={elRef} className="map" role="application" aria-label="Interactive map" />
      {layerCount === 0 && (
        <div className="empty-map">
          <div className="hex">⬡</div>
          <div className="big">No layers loaded</div>
          <div>Drop a shapefile (.zip), GeoJSON, CSV or Excel file here — or use “Add layer”.</div>
        </div>
      )}
      {dragOver && <div className="drop-overlay">Drop files to add layers</div>}
      {map && <MapToolbar map={map} />}
      <button className="readout" onClick={copyCoords} title="Click to copy coordinates">
        <span><b>LAT</b> <span ref={latRef}>—</span></span>
        <span><b>LON</b> <span ref={lonRef}>—</span></span>
        <span><b>ZOOM</b> <span ref={zoomRef}>—</span></span>
      </button>
    </div>
  );
}
