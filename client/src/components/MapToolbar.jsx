import { useEffect } from 'react';
import L from 'leaflet';
import { useStore, selectActiveLayer, canEditLayer } from '../store/useStore';
import Icon from './Icon';

const HINTS = {
  'measure-distance': 'Click to add points · double-click or Enter to finish · Backspace undoes · Esc cancels',
  'measure-area': 'Click to outline an area · double-click or Enter to finish · Backspace undoes · Esc cancels',
  'draw-Point': 'Click the map to add points to the active layer · Esc to stop',
  'draw-LineString': 'Click to add vertices · click the last vertex to finish · Esc to stop',
  'draw-Polygon': 'Click to add vertices · click the first vertex to close · Esc to stop',
  'draw-Rectangle': 'Click and click again to place opposite corners · Esc to stop',
  edit: 'Drag vertices or points to reshape · changes are saved automatically',
  drag: 'Drag whole features to move them',
  delete: 'Click a feature to delete it',
};

function Btn({ icon, label, active, disabled, onClick, kbd }) {
  return (
    <button className={`tb-btn ${active ? 'active' : ''}`} onClick={onClick} disabled={disabled} title={kbd ? `${label} (${kbd})` : label} aria-label={label} aria-pressed={active}>
      <Icon name={icon} size={17} />
    </button>
  );
}

export default function MapToolbar({ map }) {
  const tool = useStore((s) => s.tool);
  const setTool = useStore((s) => s.setTool);
  const user = useStore((s) => s.user);
  const active = useStore(selectActiveLayer);
  // Drawing is always allowed (guests get a browser-only layer); reshaping needs an editable active layer
  const editable = !!active && canEditLayer(active, user);

  const locate = () => {
    map.once('locationfound', (e) => {
      const c = L.circleMarker(e.latlng, { radius: 7, color: '#fff', weight: 2, fillColor: '#4f8ef7', fillOpacity: 1, pmIgnore: true }).addTo(map);
      const r = L.circle(e.latlng, { radius: e.accuracy, color: '#4f8ef7', weight: 1, fillOpacity: 0.08, interactive: false, pmIgnore: true }).addTo(map);
      setTimeout(() => {
        map.removeLayer(c);
        map.removeLayer(r);
      }, 15000);
    });
    map.once('locationerror', (e) => useStore.getState().toast(`Could not get your location: ${e.message}`, 'warning'));
    map.locate({ setView: true, maxZoom: 18 });
  };

  const fullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen?.().catch(() => {});
  };

  useEffect(() => {
    const t = setTimeout(() => map.invalidateSize(), 0);
    return () => clearTimeout(t);
  }, [map]);

  return (
    <>
      <div className="map-toolbar" role="toolbar" aria-label="Map tools">
        <div className="tb-group">
          <Btn icon="plus" label="Zoom in" onClick={() => map.zoomIn()} />
          <Btn icon="minus" label="Zoom out" onClick={() => map.zoomOut()} />
          <Btn icon="home" label="Zoom to all layers" onClick={() => useStore.getState().zoomToAll()} />
          <Btn icon="locate" label="My location" onClick={locate} />
          <Btn icon="maximize" label="Fullscreen" onClick={fullscreen} />
        </div>
        <div className="tb-group">
          <Btn icon="ruler" label="Measure distance" kbd="M" active={tool === 'measure-distance'} onClick={() => setTool('measure-distance')} />
          <Btn icon="area" label="Measure area" kbd="A" active={tool === 'measure-area'} onClick={() => setTool('measure-area')} />
        </div>
        <div className="tb-group">
          <Btn icon="point" label="Draw point" active={tool === 'draw-Point'} onClick={() => setTool('draw-Point')} />
          <Btn icon="line" label="Draw line" active={tool === 'draw-LineString'} onClick={() => setTool('draw-LineString')} />
          <Btn icon="polygon" label="Draw polygon" active={tool === 'draw-Polygon'} onClick={() => setTool('draw-Polygon')} />
          <Btn icon="rect" label="Draw rectangle" active={tool === 'draw-Rectangle'} onClick={() => setTool('draw-Rectangle')} />
        </div>
        <div className="tb-group" title={editable ? '' : 'Select an editable layer (sign in for database layers)'}>
          <Btn icon="edit" label="Edit vertices" kbd="E" active={tool === 'edit'} disabled={!editable} onClick={() => setTool('edit')} />
          <Btn icon="move" label="Move features" active={tool === 'drag'} disabled={!editable} onClick={() => setTool('drag')} />
          <Btn icon="trash" label="Delete features" active={tool === 'delete'} disabled={!editable} onClick={() => setTool('delete')} />
        </div>
      </div>
      {tool !== 'none' && (
        <div className="tool-hint" role="status">
          <span>{HINTS[tool]}</span>
          <button onClick={() => useStore.getState().clearTool()} aria-label="Exit tool"><Icon name="x" size={14} /></button>
        </div>
      )}
    </>
  );
}
