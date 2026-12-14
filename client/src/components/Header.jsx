import { useRef, useState } from 'react';
import L from 'leaflet';
import { useStore, selectActiveLayer } from '../store/useStore';
import { registry } from '../lib/registry';
import { parseLatLng } from '../lib/geo';
import Icon from './Icon';

export const APP_TITLE = import.meta.env.VITE_APP_TITLE || 'LayerixGIS';
export const APP_SUBTITLE = import.meta.env.VITE_APP_SUBTITLE || 'Open-source WebGIS · upload, style, measure and export your map data';

let marker = null;
function dropMarker(lat, lng, label) {
  const map = registry.map;
  if (!map) return;
  if (marker) map.removeLayer(marker);
  marker = L.marker([lat, lng], { pmIgnore: true }).addTo(map);
  if (label) marker.bindPopup(label.replace(/[<>&]/g, ''));
  marker.openPopup();
  map.flyTo([lat, lng], Math.max(map.getZoom(), 16), { duration: 0.8 });
}

function GoToBox() {
  const [q, setQ] = useState('');
  const [results, setResults] = useState([]);
  const [busy, setBusy] = useState(false);
  const abort = useRef(null);
  const toast = useStore((s) => s.toast);

  const submit = async (e) => {
    e.preventDefault();
    const text = q.trim();
    if (!text) return;
    const ll = parseLatLng(text);
    if (ll) {
      dropMarker(ll.lat, ll.lng, `${ll.lat}, ${ll.lng}`);
      setResults([]);
      return;
    }
    abort.current?.abort();
    abort.current = new AbortController();
    setBusy(true);
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(text)}`, { signal: abort.current.signal, headers: { Accept: 'application/json' } });
      const data = await res.json();
      if (!data.length) toast('No places found', 'warning');
      setResults(data);
    } catch (err) {
      if (err.name !== 'AbortError') toast('Place search is unavailable right now', 'warning');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="goto" onSubmit={submit} role="search">
      <Icon name="search" size={15} />
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a place or enter lat, lon…" aria-label="Search a place or coordinates" />
      {busy && <span className="spinner" />}
      {q && (
        <button type="button" className="icon-btn" onClick={() => { setQ(''); setResults([]); }} aria-label="Clear search">
          <Icon name="x" size={14} />
        </button>
      )}
      {results.length > 0 && (
        <ul className="goto-results">
          {results.map((r) => (
            <li key={r.place_id}>
              <button type="button" onClick={() => { dropMarker(Number(r.lat), Number(r.lon), r.display_name); setResults([]); }}>
                <Icon name="pin" size={13} /> {r.display_name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}

export default function Header() {
  const { user, openModal, logout, apiStatus, theme, setTheme } = useStore();
  const layers = useStore((s) => s.layers);
  const active = useStore(selectActiveLayer);
  const features = layers.reduce((n, l) => n + l.features.length, 0);

  return (
    <header className="titleblock">
      <div className="left">
        <img src="/favicon.svg" width="28" height="28" alt="" className="logo" />
        <h1>{APP_TITLE}</h1>
        <span className="sub">{APP_SUBTITLE}</span>
      </div>
      <GoToBox />
      <div className="meta">
        <div><b>Layers</b><span>{layers.length}</span></div>
        <div><b>Active Layer</b><span className="meta-active" title={active?.name}>{active ? active.name : '—'}</span></div>
        <div><b>Features</b><span>{features.toLocaleString()}</span></div>
        <div className="hide-narrow"><b>Datum (assumed)</b><span>WGS 84</span></div>
        <div className={`status ${apiStatus}`} title={apiStatus === 'online' ? 'Connected to the database' : 'Database not reachable - layers stay in this browser'}>
          <b>Database</b><span>{apiStatus === 'online' ? 'Online' : apiStatus === 'offline' ? 'Local mode' : '…'}</span>
        </div>
      </div>
      <div className="tb-actions">
        <button className="theme-toggle" onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')} aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`} title={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}>
          <Icon name={theme === 'light' ? 'moon' : 'sun'} size={16} />
        </button>
        {user ? (
          <button className="btn ghost sm" onClick={() => logout()} title={`Signed in as ${user.email} - click to sign out`}>
            <Icon name="user" size={15} /> <span className="hide-narrow">{user.name || user.email.split('@')[0]}</span> · Sign out
          </button>
        ) : (
          <>
            <button className="btn ghost sm" onClick={() => openModal({ type: 'login' })} disabled={apiStatus === 'offline'} title="Optional - sign in to edit or delete protected layers">
              <Icon name="user" size={15} /> Sign in
            </button>
            <button className="btn accent sm" onClick={() => openModal({ type: 'register' })} disabled={apiStatus === 'offline'} title="Create a free account to save your own protected layers">
              Create account
            </button>
          </>
        )}
      </div>
    </header>
  );
}
