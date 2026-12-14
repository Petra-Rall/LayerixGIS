import { useEffect, useMemo, useState } from 'react';
import { useStore, selectActiveLayer } from '../store/useStore';
import { layerMetrics, formatArea, formatDistance, layerBounds } from '../lib/geo';
import { getColorInfo } from '../lib/style';
import { registry } from '../lib/registry';
import { BASEMAPS } from '../lib/basemaps';
import { downloadBlob, safeFileName } from '../lib/exporters';
import Icon from './Icon';

function Modal({ title, children, onClose, wide }) {
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="modal-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head"><h3>{title}</h3><button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="x" size={16} /></button></div>
        {children}
      </div>
    </div>
  );
}

function Confirm({ modal, close }) {
  return (
    <Modal title={modal.title} onClose={close}>
      <p>{modal.message}</p>
      <div className="modal-actions">
        <button className="btn ghost" onClick={close}>Cancel</button>
        <button className={`btn ${modal.danger ? 'danger' : 'accent'}`} autoFocus onClick={() => { close(); modal.onConfirm?.(); }}>{modal.confirmLabel || 'OK'}</button>
      </div>
    </Modal>
  );
}

function Login({ close }) {
  const login = useStore((s) => s.login);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try { await login(email, password); close(); } catch (ex) { setErr(ex.message); } finally { setBusy(false); }
  };
  return (
    <Modal title="Sign in" onClose={close}>
      <form onSubmit={submit} className="form">
        <p className="hint">Sign in to add, edit and save layers in the database. Viewing and measuring never requires an account.</p>
        <label className="field">Email<input type="email" autoFocus required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="field">Password<input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {err && <div className="error" role="alert">{err}</div>}
        <div className="modal-actions"><button type="button" className="btn ghost" onClick={close}>Cancel</button><button className="btn accent" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button></div>
        <p className="hint auth-switch">New here? <button type="button" className="link" onClick={() => useStore.getState().openModal({ type: 'register' })}>Create an account</button></p>
      </form>
    </Modal>
  );
}

function Register({ close }) {
  const register = useStore((s) => s.register);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setErr('');
    if (password.length < 8) return setErr('Password must be at least 8 characters');
    if (password !== confirm) return setErr('Passwords do not match');
    setBusy(true);
    try { await register(name, email, password); close(); } catch (ex) { setErr(ex.message); } finally { setBusy(false); }
  };
  return (
    <Modal title="Create account" onClose={close}>
      <form onSubmit={submit} className="form">
        <p className="hint">Create a free account to add, edit and save your own protected layers. Viewing and measuring never requires an account.</p>
        <label className="field">Name <small>(optional)</small><input type="text" autoFocus autoComplete="name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="field">Email<input type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="field">Password <small>(min. 8 characters)</small><input type="password" required minLength={8} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        <label className="field">Confirm password<input type="password" required minLength={8} autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} /></label>
        {err && <div className="error" role="alert">{err}</div>}
        <div className="modal-actions"><button type="button" className="btn ghost" onClick={close}>Cancel</button><button className="btn accent" disabled={busy}>{busy ? 'Creating…' : 'Create account'}</button></div>
        <p className="hint auth-switch">Already have an account? <button type="button" className="link" onClick={() => useStore.getState().openModal({ type: 'login' })}>Sign in</button></p>
      </form>
    </Modal>
  );
}

function Stats({ close }) {
  const layer = useStore(selectActiveLayer);
  const units = useStore((s) => s.units);
  const data = useMemo(() => {
    if (!layer) return null;
    const m = layerMetrics(layer.features);
    const nums = layer.columns.filter((c) => c.type === 'number').map((c) => {
      const v = layer.features.map((f) => f.properties?.[c.name]).filter((x) => typeof x === 'number');
      if (!v.length) return null;
      const sum = v.reduce((a, b) => a + b, 0);
      return { name: c.name, n: v.length, min: Math.min(...v), max: Math.max(...v), mean: sum / v.length };
    }).filter(Boolean);
    return { m, nums, info: getColorInfo(layer), b: layerBounds(layer) };
  }, [layer]);
  if (!layer) return null;
  const rows = [
    ['Features', layer.features.length.toLocaleString()], ['Geometry', layer.geometryType], ['CRS', 'WGS 84 (EPSG:4326)'], ['Columns', layer.columns.length],
    ...(data.m.length ? [['Total length', formatDistance(data.m.length, units)]] : []),
    ...(data.m.area ? [['Total area', formatArea(data.m.area, units)]] : []),
    ...(data.b ? [['Bounds W / E', `${data.b[0][1].toFixed(5)} / ${data.b[1][1].toFixed(5)}`], ['Bounds S / N', `${data.b[0][0].toFixed(5)} / ${data.b[1][0].toFixed(5)}`]] : []),
  ];
  return (
    <Modal title={`Statistics · ${layer.name}`} onClose={close} wide>
      <div className="kv">{rows.map(([k, v]) => <div key={k}><span>{k}</span><b>{v}</b></div>)}</div>
      {data.nums.length > 0 && (
        <>
          <h4>Numeric columns</h4>
          <div className="table-scroll small"><table><thead><tr><th>Column</th><th>Count</th><th>Min</th><th>Max</th><th>Mean</th></tr></thead>
            <tbody>{data.nums.map((r) => <tr key={r.name}><td>{r.name}</td><td>{r.n}</td><td>{+r.min.toFixed(6)}</td><td>{+r.max.toFixed(6)}</td><td>{+r.mean.toFixed(6)}</td></tr>)}</tbody></table></div>
        </>
      )}
      {data.info.type === 'categorical' && (
        <>
          <h4>Categories · {layer.style.column}</h4>
          <div className="kv">{data.info.catList.map((c) => <div key={c}><span><i className="swatch" style={{ background: data.info.catColor[c] }} /> {c}</span><b>{data.info.bucketCounts[c]}</b></div>)}</div>
        </>
      )}
      <div className="modal-actions"><button className="btn accent" onClick={close}>Close</button></div>
    </Modal>
  );
}

function FeatureEdit({ modal, close }) {
  const { layers, updateFeatureProps, updateFeatureGeometry, patchLayer, toast } = useStore.getState();
  const layer = layers.find((l) => l.id === modal.layerId);
  const feature = layer?.features.find((f) => f.id === modal.featureId);
  const [vals, setVals] = useState(() => Object.fromEntries((layer?.columns || []).map((c) => [c.name, feature?.properties?.[c.name] ?? ''])));
  const isPoint = feature?.geometry?.type === 'Point';
  const [lat, setLat] = useState(isPoint ? feature.geometry.coordinates[1] : '');
  const [lng, setLng] = useState(isPoint ? feature.geometry.coordinates[0] : '');
  if (!layer || !feature) return null;

  const save = async (e) => {
    e.preventDefault();
    const props = { ...feature.properties };
    for (const c of layer.columns) {
      const raw = vals[c.name];
      if (raw === '' || raw === null) props[c.name] = null;
      else if (c.type === 'number') props[c.name] = Number.isFinite(Number(raw)) ? Number(raw) : null;
      else if (c.type === 'boolean') props[c.name] = raw === true || /^(true|1|yes)$/i.test(String(raw));
      else props[c.name] = String(raw);
    }
    await updateFeatureProps(layer.id, feature.id, props);
    if (isPoint && (Number(lat) !== feature.geometry.coordinates[1] || Number(lng) !== feature.geometry.coordinates[0])) {
      if (Math.abs(lat) > 90 || Math.abs(lng) > 180 || lat === '' || lng === '') return toast('Invalid coordinates', 'warning');
      await updateFeatureGeometry(layer.id, feature.id, { type: 'Point', coordinates: [Number(lng), Number(lat)] });
      patchLayer(layer.id, { rev: useStore.getState().layers.find((l) => l.id === layer.id).rev + 1 });
    }
    close();
  };
  return (
    <Modal title="Edit attributes" onClose={close}>
      <form className="form" onSubmit={save}>
        <div className="scroll-form">
          {layer.columns.map((c) => (
            <label className="field" key={c.name}>{c.name} <small>{c.type}</small>
              {c.type === 'boolean' ? <select value={String(vals[c.name])} onChange={(e) => setVals({ ...vals, [c.name]: e.target.value })}><option value="">—</option><option value="true">true</option><option value="false">false</option></select>
                : <input type={c.type === 'number' ? 'number' : 'text'} step="any" value={vals[c.name] ?? ''} onChange={(e) => setVals({ ...vals, [c.name]: e.target.value })} />}
            </label>
          ))}
          {isPoint && <div className="row2"><label className="field">Latitude<input type="number" step="any" value={lat} onChange={(e) => setLat(e.target.value)} /></label><label className="field">Longitude<input type="number" step="any" value={lng} onChange={(e) => setLng(e.target.value)} /></label></div>}
        </div>
        <div className="modal-actions"><button type="button" className="btn ghost" onClick={close}>Cancel</button><button className="btn accent">Save</button></div>
      </form>
    </Modal>
  );
}

function AddColumn({ modal, close }) {
  const [name, setName] = useState('');
  const [type, setType] = useState('string');
  const [err, setErr] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    try { await useStore.getState().addColumn(modal.layerId, name, type); close(); } catch (ex) { setErr(ex.message); }
  };
  return (
    <Modal title="Add column" onClose={close}>
      <form className="form" onSubmit={submit}>
        <label className="field">Column name<input autoFocus required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="field">Type<select value={type} onChange={(e) => setType(e.target.value)}><option value="string">Text</option><option value="number">Number</option><option value="boolean">True / false</option></select></label>
        {err && <div className="error">{err}</div>}
        <div className="modal-actions"><button type="button" className="btn ghost" onClick={close}>Cancel</button><button className="btn accent">Add</button></div>
      </form>
    </Modal>
  );
}

function Pdf({ close }) {
  const layer = useStore(selectActiveLayer);
  const basemap = useStore((s) => s.basemap);
  const toast = useStore((s) => s.toast);
  const user = useStore((s) => s.user);
  const [o, setO] = useState({ title: layer?.name || 'Map', subtitle: '', author: user?.name || '', paper: 'a4', orientation: 'landscape', legend: true, scaleBar: true, northArrow: true });
  const [busy, setBusy] = useState(false);
  const set = (p) => setO({ ...o, ...p });
  const go = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const { generateMapLayoutPdf } = await import('../lib/mapLayout');
      const blob = await generateMapLayoutPdf({ map: registry.map, layer, colorInfo: layer && getColorInfo(layer), options: { ...o, basemapName: BASEMAPS[basemap]?.label } });
      downloadBlob(blob, `${safeFileName(o.title)}_layout.pdf`);
      close();
    } catch (ex) { toast(ex.message, 'error', 8000); } finally { setBusy(false); }
  };
  return (
    <Modal title="PDF map layout" onClose={close}>
      <form className="form" onSubmit={go}>
        <p className="hint">The layout uses exactly what you see on the map right now — pan, zoom and style first.</p>
        <label className="field">Title<input value={o.title} onChange={(e) => set({ title: e.target.value })} /></label>
        <label className="field">Subtitle<input value={o.subtitle} onChange={(e) => set({ subtitle: e.target.value })} /></label>
        <label className="field">Prepared by<input value={o.author} onChange={(e) => set({ author: e.target.value })} /></label>
        <div className="row2">
          <label className="field">Paper<select value={o.paper} onChange={(e) => set({ paper: e.target.value })}><option value="a4">A4</option><option value="a3">A3</option></select></label>
          <label className="field">Orientation<select value={o.orientation} onChange={(e) => set({ orientation: e.target.value })}><option value="landscape">Landscape</option><option value="portrait">Portrait</option></select></label>
        </div>
        <div className="checks">
          <label className="check"><input type="checkbox" checked={o.legend} onChange={(e) => set({ legend: e.target.checked })} /> Legend</label>
          <label className="check"><input type="checkbox" checked={o.scaleBar} onChange={(e) => set({ scaleBar: e.target.checked })} /> Scale bar</label>
          <label className="check"><input type="checkbox" checked={o.northArrow} onChange={(e) => set({ northArrow: e.target.checked })} /> North arrow</label>
        </div>
        <div className="modal-actions"><button type="button" className="btn ghost" onClick={close}>Cancel</button><button className="btn accent2" disabled={busy}>{busy ? 'Generating…' : 'Generate PDF'}</button></div>
      </form>
    </Modal>
  );
}

export default function Modals() {
  const modal = useStore((s) => s.modal);
  const close = useStore((s) => s.closeModal);
  if (!modal) return null;
  switch (modal.type) {
    case 'confirm': return <Confirm modal={modal} close={close} />;
    case 'login': return <Login close={close} />;
    case 'register': return <Register close={close} />;
    case 'stats': return <Stats close={close} />;
    case 'feature': return <FeatureEdit modal={modal} close={close} />;
    case 'column': return <AddColumn modal={modal} close={close} />;
    case 'pdf': return <Pdf close={close} />;
    default: return null;
  }
}
