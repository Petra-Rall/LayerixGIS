import { useRef, useState } from 'react';
import { useStore, selectActiveLayer, canEditLayer } from '../store/useStore';
import { CMAPS } from '../lib/colormaps';
import { gradientCss } from '../lib/style';
import { BASEMAPS, PRIMARY_BASEMAPS } from '../lib/basemaps';
import { filterFeatures } from '../lib/geo';
import Icon from './Icon';

function Block({ title, children }) {
  return (
    <section className="block">
      <h2>{title}</h2>
      {children}
    </section>
  );
}

function LoadData() {
  const inputRef = useRef(null);
  const [drag, setDrag] = useState(false);
  const { importFiles, apiStatus, saveUploads, setSaveUploads, activeLayerId, layers, confirm, removeLayer } = useStore();
  const pick = (files) => files.length && importFiles(Array.from(files));
  const active = layers.find((l) => l.id === activeLayerId);
  const removeActive = () => {
    if (!active) return;
    confirm({
      title: 'Remove layer?',
      message: `"${active.name}" will be removed from your view.${active.local ? '' : ' It stays in the database and reappears on reload.'}`,
      confirmLabel: 'Remove',
      danger: true,
      onConfirm: () => removeLayer(active.id),
    });
  };
  return (
    <>
      <div
        className={`upload-zone ${drag ? 'drag' : ''}`}
        role="button"
        tabIndex={0}
        onClick={() => inputRef.current.click()}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && inputRef.current.click()}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files); }}
      >
        <div className="ic">📂</div>
        <div className="t1">Click or drop shapefile here</div>
        <div className="t2">.ZIP (.shp+.dbf+.shx+.prj)<br />or select the loose files together<br />GeoJSON · CSV · Excel (.xlsx) also supported</div>
      </div>
      <input ref={inputRef} type="file" multiple hidden accept=".zip,.shp,.dbf,.shx,.prj,.cpg,.geojson,.json,.csv,.tsv,.xlsx" onChange={(e) => { pick(e.target.files); e.target.value = ''; }} />
      <div className="btn-row">
        <button className="btn accent block" onClick={() => inputRef.current.click()}>＋ Add Layer</button>
        <button className="btn danger sm" onClick={removeActive} disabled={!active}>Remove</button>
      </div>
      {apiStatus === 'online' ? (
        <label className="check"><input type="checkbox" checked={saveUploads} onChange={(e) => setSaveUploads(e.target.checked)} /> Save uploads to the shared database</label>
      ) : apiStatus === 'offline' ? (
        <p className="hint">Database not reachable — layers stay in this browser.</p>
      ) : null}
    </>
  );
}

function LayerRow({ layer, active }) {
  const { setActive, toggleVisible, renameLayer, zoomToLayer, confirm, removeLayer, user } = useStore();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(layer.name);
  const commit = () => { setEditing(false); if (name.trim() && name !== layer.name) renameLayer(layer.id, name); else setName(layer.name); };
  const remove = () => {
    const permanent = !layer.local && user;
    confirm({
      title: permanent ? 'Delete layer permanently?' : 'Remove layer?',
      message: permanent ? `"${layer.name}" and all its features will be deleted from the database for everyone.` : `"${layer.name}" will be removed from your view.`,
      confirmLabel: permanent ? 'Delete' : 'Remove',
      danger: true,
      onConfirm: () => removeLayer(layer.id),
    });
  };
  return (
    <div className={`layer-item ${active ? 'active' : ''}`} onClick={() => setActive(layer.id)}>
      <input type="checkbox" checked={layer.visible} onChange={() => toggleVisible(layer.id)} onClick={(e) => e.stopPropagation()} aria-label={layer.visible ? `Hide ${layer.name}` : `Show ${layer.name}`} />
      {editing ? (
        <input className="rename" autoFocus value={name} onChange={(e) => setName(e.target.value)} onBlur={commit} onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') { setName(layer.name); setEditing(false); } }} />
      ) : (
        <span className="lname" title={`${layer.name} — double-click to rename`} onDoubleClick={() => canEditLayer(layer, user) && setEditing(true)}>{layer.name}</span>
      )}
      {!layer.loaded ? <span className="spinner" /> : <span className="ltype" title={layer.local ? 'Only in this browser' : 'Stored in the database'}>{layer.geometryType === 'LineString' ? 'Line' : layer.geometryType}{layer.local ? '' : ' · db'}</span>}
      <button className="icon-btn" onClick={(e) => { e.stopPropagation(); zoomToLayer(layer.id); }} aria-label="Zoom to layer"><Icon name="target" size={14} /></button>
      <button className="icon-btn danger" onClick={(e) => { e.stopPropagation(); remove(); }} aria-label="Remove layer"><Icon name="x" size={14} /></button>
    </div>
  );
}

function StylePanel() {
  const layer = useStore(selectActiveLayer);
  const updateStyle = useStore((s) => s.updateStyle);
  if (!layer) return <p className="hint">Select a layer to style it.</p>;
  const s = layer.style;
  const set = (patch) => updateStyle(layer.id, patch);
  const hasPoints = layer.geometryType === 'Point' || layer.geometryType === 'Mixed';
  return (
    <div className="form">
      <label className="field">Colour by column
        <select value={s.column} onChange={(e) => set({ column: e.target.value, categoryActive: {} })}>
          <option value="__solid__">— Solid colour —</option>
          {layer.columns.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
        </select>
      </label>
      <label className="field">Colormap
        <select value={s.colormap} onChange={(e) => set({ colormap: e.target.value })}>{Object.keys(CMAPS).map((n) => <option key={n}>{n}</option>)}</select>
        <span className="cmap-strip" style={{ background: gradientCss(s.colormap) }} />
      </label>
      <div className="row2">
        <label className="field">Fill<input type="color" value={s.fillColor} onChange={(e) => set({ fillColor: e.target.value })} /></label>
        <label className="field">Edge<input type="color" value={s.edgeColor} onChange={(e) => set({ edgeColor: e.target.value })} /></label>
      </div>
      <label className="field">Opacity <em>{s.opacity.toFixed(2)}</em>
        <input type="range" min="0.1" max="1" step="0.05" value={s.opacity} onChange={(e) => set({ opacity: Number(e.target.value) })} /></label>
      {hasPoints && <label className="field">Point size <em>{s.radius}px</em>
        <input type="range" min="2" max="20" step="1" value={s.radius} onChange={(e) => set({ radius: Number(e.target.value) })} /></label>}
      <label className="field">Line / edge width <em>{s.weight}px</em>
        <input type="range" min="0" max="8" step="0.5" value={s.weight} onChange={(e) => set({ weight: Number(e.target.value) })} /></label>
      {hasPoints && (
        <>
          <label className="field">Label field
            <select value={s.labelField || ''} onChange={(e) => set({ labelField: e.target.value || null })}>
              <option value="">— None —</option>
              {layer.columns.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
            </select>
          </label>
          <label className="check"><input type="checkbox" checked={s.showLabels} onChange={(e) => set({ showLabels: e.target.checked })} /> Show point labels</label>
        </>
      )}
    </div>
  );
}

function BasemapSwitch() {
  const { basemap, setBasemap } = useStore();
  const isPrimary = PRIMARY_BASEMAPS.includes(basemap);
  return (
    <>
      <div className="basemap-toggle" role="group" aria-label="Basemap">
        {PRIMARY_BASEMAPS.map((k) => (
          <button key={k} className={basemap === k ? 'active' : ''} onClick={() => setBasemap(k)}>{BASEMAPS[k].label}</button>
        ))}
      </div>
      <label className="field">More basemaps
        <select value={isPrimary ? '' : basemap} onChange={(e) => e.target.value && setBasemap(e.target.value)}>
          <option value="">{isPrimary ? '— choose —' : BASEMAPS[basemap]?.label}</option>
          {Object.entries(BASEMAPS).filter(([k]) => !PRIMARY_BASEMAPS.includes(k) && k !== basemap).map(([k, b]) => <option key={k} value={k}>{b.label}</option>)}
        </select>
      </label>
    </>
  );
}

export default function LeftPanel() {
  const { layers, activeLayerId, search, setSearch, patchLayer } = useStore();
  const active = layers.find((l) => l.id === activeLayerId);
  const matches = active ? filterFeatures(active.features, search).length : 0;
  return (
    <aside className="panel left sidebar" aria-label="Layers and style">
      <Block title="Load Data"><LoadData /></Block>
      <Block title="Layers">
        <div className="layer-list">
          {layers.length ? layers.map((l) => <LayerRow key={l.id} layer={l} active={l.id === activeLayerId} />) : <div className="empty-note">No layers loaded yet</div>}
        </div>
      </Block>
      <Block title="Search Active Layer">
        <div className="search-box">
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="value, name, id…" aria-label="Search active layer" />
          <span title="Matching features">{matches.toLocaleString()}</span>
        </div>
      </Block>
      <Block title="Style">
        <StylePanel />
        <button className="btn accent2 block" disabled={!active} onClick={() => active && patchLayer(active.id, { rev: active.rev + 1 })}>↺ Redraw Map</button>
      </Block>
      <Block title="Basemap"><BasemapSwitch /></Block>
    </aside>
  );
}
