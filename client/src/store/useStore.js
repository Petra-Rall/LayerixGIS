import { create } from 'zustand';
import { api, setToken, getStoredToken, setUnauthorizedHandler } from '../api/client';
import { DEFAULT_STYLE, forgetColorInfo } from '../lib/style';
import { LAYER_CYCLE } from '../lib/colormaps';
import { uid, detectGeometryType, collectColumns, FAMILY, layerBounds, featuresBounds } from '../lib/geo';
import { registry, getLeafletFeature } from '../lib/registry';

const PREFS_KEY = 'layerixgis.prefs';
const loadPrefs = () => {
  try {
    return JSON.parse(localStorage.getItem(PREFS_KEY)) || {};
  } catch {
    return {};
  }
};
const savePrefs = (patch) => {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify({ ...loadPrefs(), ...patch }));
  } catch {
    /* ignore */
  }
};

const prefs = loadPrefs();
// The classic navy look is the default; the light theme is opt-in via the header toggle.
const initialTheme = prefs.theme || 'dark';
export const applyTheme = (theme) => {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'light' ? '#12335F' : '#0B2545');
};

// Browser-only layers and "open" database layers (created without an account) are editable by everyone;
// account-owned database layers need a signed-in user.
export const canEditLayer = (layer, user) => !!layer && (layer.local || layer.open || !!user);

/** The map always opens on satellite imagery. */
export const DEFAULT_BASEMAP = 'sat';
const DEFAULT_COLUMNS = [
  { name: 'Name', type: 'string' },
  { name: 'Description', type: 'string' },
];

function makeLayer({ id, name, local, open = false, features = [], columns, style, geometryType, description = '', drawn = false, loaded = true, index = 0 }) {
  return {
    id: id || uid('layer'),
    name,
    description,
    local,
    open,
    drawn,
    loaded,
    visible: true,
    rev: 0,
    features,
    columns: columns || collectColumns(features),
    geometryType: geometryType || detectGeometryType(features),
    style: { ...DEFAULT_STYLE, fillColor: LAYER_CYCLE[index % LAYER_CYCLE.length], ...(style || {}) },
  };
}

const fromServer = (l, index) =>
  makeLayer({ id: l.id, name: l.name, description: l.description, local: false, open: !!l.open, columns: l.columns, geometryType: l.geometryType, style: l.style, loaded: false, index });

const persistTimers = new Map();
const schedulePersist = (get, layerId, build) => {
  clearTimeout(persistTimers.get(layerId));
  persistTimers.set(
    layerId,
    setTimeout(async () => {
      const { layers, user } = get();
      const layer = layers.find((l) => l.id === layerId);
      if (!layer || layer.local || !canEditLayer(layer, user)) return;
      try {
        await api.patchLayer(layerId, build(layer));
      } catch (e) {
        get().toast(`Could not save layer settings: ${e.message}`, 'error');
      }
    }, 800),
  );
};

const errMsg = (e) => e?.message || String(e);

export const useStore = create((set, get) => ({
  /* ----------------------------- state ----------------------------- */
  layers: [],
  activeLayerId: null,
  selected: null, // { layerId, featureId }
  user: null,
  authReady: false,
  apiStatus: 'unknown', // 'online' | 'offline'
  theme: initialTheme,
  basemap: DEFAULT_BASEMAP,
  units: prefs.units || 'metric',
  saveUploads: prefs.saveUploads ?? true,
  tool: 'none',
  measurements: [],
  search: '',
  view: 'map', // 'map' | 'table' (the table replaces the map, like the original viewer)
  toasts: [],
  modal: null,
  busy: null, // { label, progress? }

  /* ------------------------------- ui ------------------------------- */
  toast(message, type = 'info', ms = 4500) {
    const id = uid('t');
    set((s) => ({ toasts: [...s.toasts.slice(-4), { id, type, message }] }));
    if (ms) setTimeout(() => get().dismissToast(id), ms);
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  setView(view) {
    set({ view });
    if (view === 'map') setTimeout(() => registry.map?.invalidateSize(), 60);
  },
  toggleView: () => get().setView(get().view === 'table' ? 'map' : 'table'),
  setTool: (tool) => set((s) => ({ tool: s.tool === tool ? 'none' : tool })),
  clearTool: () => set({ tool: 'none' }),
  setTheme(theme) {
    applyTheme(theme);
    savePrefs({ theme });
    set({ theme });
  },
  setBasemap(basemap) {
    set({ basemap }); // deliberately not remembered: every visit starts on satellite
  },
  setUnits(units) {
    savePrefs({ units });
    set({ units });
  },
  setSaveUploads(saveUploads) {
    savePrefs({ saveUploads });
    set({ saveUploads });
  },
  setSearch: (search) => set({ search }),
  openModal: (modal) => set({ modal }),
  closeModal: () => set({ modal: null }),
  confirm: (opts) => set({ modal: { type: 'confirm', ...opts } }),

  /* ------------------------------ auth ------------------------------ */
  async login(email, password) {
    const { token, user } = await api.login(email, password);
    setToken(token);
    set({ user });
    get().toast(`Signed in as ${user.email}`, 'success');
  },
  async register(name, email, password) {
    const { token, user } = await api.register(name, email, password);
    setToken(token);
    set({ user });
    get().toast(`Account created. Signed in as ${user.email}`, 'success');
  },
  logout(silent = false) {
    setToken(null);
    set({ user: null });
    if (!silent) get().toast('Signed out', 'info');
  },

  /* ----------------------------- loading ---------------------------- */
  async init() {
    if (get().authReady || get()._initStarted) return;
    set({ _initStarted: true });
    setUnauthorizedHandler(() => {
      if (get().user) {
        get().logout(true);
        get().toast('Your session expired. Please sign in again.', 'warning');
      }
    });
    if (getStoredToken()) {
      try {
        const { user } = await api.me();
        set({ user });
      } catch (e) {
        if (e.status === 401) setToken(null);
      }
    }
    set({ authReady: true });
    await get().loadRemoteLayers();
  },

  async loadRemoteLayers() {
    let remote;
    try {
      ({ layers: remote } = await api.listLayers());
    } catch (e) {
      set({ apiStatus: 'offline' });
      get().toast('Database not reachable - running in local mode. You can still upload and explore files.', 'warning', 8000);
      return;
    }
    set({ apiStatus: 'online' });
    const placeholders = remote.map(fromServer);
    set((s) => ({
      layers: [...placeholders, ...s.layers.filter((l) => l.local)],
      activeLayerId: s.activeLayerId && s.layers.some((l) => l.id === s.activeLayerId) ? s.activeLayerId : placeholders[0]?.id || null,
    }));
    if (!placeholders.length) return;

    set({ busy: { label: 'Loading layers…' } });
    await Promise.all(
      placeholders.map(async (p) => {
        try {
          const features = await api.fetchFeatures(p.id);
          set((s) => ({
            layers: s.layers.map((l) =>
              l.id === p.id ? { ...l, features, loaded: true, rev: l.rev + 1, columns: l.columns.length ? l.columns : collectColumns(features), geometryType: l.features.length ? l.geometryType : detectGeometryType(features) } : l,
            ),
          }));
        } catch (e) {
          get().toast(`Failed to load "${p.name}": ${errMsg(e)}`, 'error');
        }
      }),
    );
    set({ busy: null });
    get().zoomToAll();
  },

  async importFiles(files) {
    set({ busy: { label: 'Reading files…' } });
    try {
      const { parseFiles } = await import('../lib/parsers');
      const { layers, errors } = await parseFiles(files);
      const { saveUploads, apiStatus } = get();
      const persist = saveUploads && apiStatus === 'online'; // no sign-in needed
      for (const l of layers) {
        try {
          await get().addLayerFromGeojson(l.name, l.geojson, { persist });
        } catch (e) {
          errors.push(`${l.name}: ${errMsg(e)}`);
        }
      }
      errors.forEach((m) => get().toast(m, 'error', 9000));
      layers.forEach((l) => l.geojson.dropped && get().toast(`${l.name}: ${l.geojson.dropped} row(s)/geometries without valid coordinates were skipped`, 'warning', 7000));
      if (layers.length) get().toast(`Loaded ${layers.length} layer${layers.length > 1 ? 's' : ''}`, 'success');
      else if (!errors.length) get().toast('No files to load', 'warning');
    } finally {
      set({ busy: null });
    }
  },

  async addLayerFromGeojson(name, geojson, { persist = false } = {}) {
    const existing = new Set(get().layers.map((l) => l.name));
    let unique = name;
    for (let i = 1; existing.has(unique); i++) unique = `${name}_${i}`;
    const features = geojson.features.map((f) => ({ ...f, id: f.id || uid() }));
    const layer = makeLayer({ name: unique, local: true, features, index: get().layers.length });
    set((s) => ({ layers: [...s.layers, layer], activeLayerId: layer.id }));
    get().zoomToLayer(layer.id);
    if (persist) {
      try {
        await get().saveLayerToServer(layer.id);
      } catch (e) {
        get().toast(`"${unique}" is loaded but could not be saved: ${errMsg(e)}`, 'error', 9000);
      }
    }
    return layer.id;
  },

  async saveLayerToServer(layerId) {
    const layer = get().layers.find((l) => l.id === layerId);
    if (!layer) return;
    set({ busy: { label: `Saving "${layer.name}"…`, progress: 0 } });
    let created;
    try {
      ({ layer: created } = await api.createLayer({
        name: layer.name,
        description: layer.description || undefined,
        geometryType: layer.geometryType,
        columns: layer.columns,
        style: layer.style,
      }));
      const saved = await api.uploadFeatures(
        created.id,
        layer.features.filter((f) => f.geometry).map((f) => ({ type: 'Feature', geometry: f.geometry, properties: f.properties || {} })),
        (done, total) => set({ busy: { label: `Saving "${layer.name}"…`, progress: done / total } }),
      );
      forgetColorInfo(layerId);
      set((s) => ({
        layers: s.layers.map((l) => (l.id === layerId ? { ...l, id: created.id, local: false, open: !!created.open, features: saved, rev: l.rev + 1 } : l)),
        activeLayerId: s.activeLayerId === layerId ? created.id : s.activeLayerId,
        selected: null,
      }));
    } catch (e) {
      if (created) api.deleteLayer(created.id).catch(() => {}); // don't leave a half-uploaded layer behind
      throw e;
    } finally {
      set({ busy: null });
    }
  },

  /* ------------------------------ layers ----------------------------- */
  setActive: (id) => set({ activeLayerId: id }),
  toggleVisible: (id) => set((s) => ({ layers: s.layers.map((l) => (l.id === id ? { ...l, visible: !l.visible } : l)) })),
  patchLayer: (id, patch) => set((s) => ({ layers: s.layers.map((l) => (l.id === id ? { ...l, ...patch } : l)) })),

  updateStyle(id, patch) {
    set((s) => ({ layers: s.layers.map((l) => (l.id === id ? { ...l, style: { ...l.style, ...patch } } : l)) }));
    schedulePersist(get, id, (l) => ({ style: l.style }));
  },

  renameLayer(id, name) {
    const trimmed = name.trim();
    if (!trimmed) return;
    set((s) => ({ layers: s.layers.map((l) => (l.id === id ? { ...l, name: trimmed } : l)) }));
    schedulePersist(get, id, (l) => ({ name: l.name }));
  },

  async removeLayer(id) {
    const { layers, user } = get();
    const layer = layers.find((l) => l.id === id);
    if (!layer) return;
    if (!layer.local && user) {
      try {
        await api.deleteLayer(id);
      } catch (e) {
        get().toast(`Could not delete layer: ${errMsg(e)}`, 'error');
        return;
      }
    }
    forgetColorInfo(id);
    set((s) => {
      const rest = s.layers.filter((l) => l.id !== id);
      return {
        layers: rest,
        activeLayerId: s.activeLayerId === id ? rest[rest.length - 1]?.id || null : s.activeLayerId,
        selected: s.selected?.layerId === id ? null : s.selected,
      };
    });
  },

  clearAll() {
    get().layers.forEach((l) => forgetColorInfo(l.id));
    set({ layers: [], activeLayerId: null, selected: null, measurements: [] });
  },

  /* ----------------------------- features ---------------------------- */
  async addFeature(layerId, { geometry, properties = {} }) {
    const { user } = get();
    const layer = get().layers.find((l) => l.id === layerId);
    if (!layer || !canEditLayer(layer, user)) throw new Error('You do not have permission to edit this layer');
    const props = { ...Object.fromEntries(layer.columns.map((c) => [c.name, null])), ...properties };
    let feature = { type: 'Feature', id: uid(), geometry, properties: props };
    if (!layer.local) {
      const res = await api.addFeatures(layerId, [{ type: 'Feature', geometry, properties: props }]);
      feature = res.features[0];
    }
    set((s) => ({
      layers: s.layers.map((l) =>
        l.id === layerId
          ? {
              ...l,
              features: [...l.features, feature],
              columns: collectColumns([feature], l.columns),
              geometryType: l.features.length === 0 ? FAMILY[geometry.type] : l.geometryType === FAMILY[geometry.type] ? l.geometryType : 'Mixed',
              rev: l.rev + 1,
            }
          : l,
      ),
      selected: { layerId, featureId: feature.id },
    }));
    return feature;
  },

  /** Geometry edits arrive from the map (already moved), so no `rev` bump -> no re-render of the layer. */
  async updateFeatureGeometry(layerId, featureId, geometry) {
    const layer = get().layers.find((l) => l.id === layerId);
    const old = layer?.features.find((f) => f.id === featureId);
    if (!layer || !old) return;
    set((s) => ({
      layers: s.layers.map((l) => (l.id === layerId ? { ...l, features: l.features.map((f) => (f.id === featureId ? { ...f, geometry } : f)) } : l)),
    }));
    if (!layer.local) {
      try {
        await api.updateFeature(featureId, { geometry });
      } catch (e) {
        get().toast(`Could not save geometry: ${errMsg(e)}`, 'error');
        set((s) => ({ layers: s.layers.map((l) => (l.id === layerId ? { ...l, features: l.features.map((f) => (f.id === featureId ? old : f)), rev: l.rev + 1 } : l)) }));
      }
    }
  },

  async updateFeatureProps(layerId, featureId, properties) {
    const layer = get().layers.find((l) => l.id === layerId);
    const old = layer?.features.find((f) => f.id === featureId);
    if (!layer || !old) return;
    const apply = (props) =>
      set((s) => ({
        layers: s.layers.map((l) =>
          l.id === layerId ? { ...l, features: l.features.map((f) => (f.id === featureId ? { ...f, properties: props } : f)), columns: collectColumns([{ properties: props }], l.columns), rev: l.rev + 1 } : l,
        ),
      }));
    apply(properties);
    if (!layer.local) {
      try {
        await api.updateFeature(featureId, { properties });
      } catch (e) {
        get().toast(`Could not save attributes: ${errMsg(e)}`, 'error');
        apply(old.properties);
      }
    }
  },

  async deleteFeature(layerId, featureId) {
    const layer = get().layers.find((l) => l.id === layerId);
    const old = layer?.features.find((f) => f.id === featureId);
    if (!layer || !old) return;
    set((s) => ({
      layers: s.layers.map((l) => (l.id === layerId ? { ...l, features: l.features.filter((f) => f.id !== featureId), rev: l.rev + 1 } : l)),
      selected: s.selected?.featureId === featureId ? null : s.selected,
    }));
    if (!layer.local) {
      try {
        await api.deleteFeature(featureId);
      } catch (e) {
        get().toast(`Could not delete feature: ${errMsg(e)}`, 'error');
        set((s) => ({ layers: s.layers.map((l) => (l.id === layerId ? { ...l, features: [...l.features, old], rev: l.rev + 1 } : l)) }));
      }
    }
  },

  async addColumn(layerId, name, type = 'string') {
    const clean = name.trim().replace(/\./g, '_').replace(/^\$/, '_');
    const layer = get().layers.find((l) => l.id === layerId);
    if (!layer || !clean) return;
    if (layer.columns.some((c) => c.name.toLowerCase() === clean.toLowerCase())) throw new Error(`Column "${clean}" already exists`);
    if (!layer.local) await api.patchLayer(layerId, { addColumns: [{ name: clean, type }] });
    set((s) => ({ layers: s.layers.map((l) => (l.id === layerId ? { ...l, columns: [...l.columns, { name: clean, type }] } : l)) }));
  },

  /** Called by the draw tools with a finished geometry. Picks / creates a suitable target layer. */
  async addDrawnGeometry(geometry) {
    const family = FAMILY[geometry.type];
    const { layers, activeLayerId, user, apiStatus } = get();
    const active = layers.find((l) => l.id === activeLayerId);
    const fits = (l) => l && canEditLayer(l, user) && (l.geometryType === family || l.geometryType === 'Mixed' || l.features.length === 0);
    let target = fits(active) ? active : layers.find((l) => l.drawn && l.geometryType === family && canEditLayer(l, user));

    if (!target) {
      const name = `Drawn ${family === 'LineString' ? 'Lines' : `${family}s`}`;
      const remote = apiStatus === 'online';
      let layer;
      if (remote) {
        const { layer: created } = await api.createLayer({ name, geometryType: family, columns: DEFAULT_COLUMNS });
        layer = makeLayer({ id: created.id, name: created.name, local: false, open: !!created.open, columns: created.columns, geometryType: family, drawn: true, index: layers.length });
      } else {
        layer = makeLayer({ name, local: true, columns: DEFAULT_COLUMNS, geometryType: family, drawn: true, index: layers.length });
      }
      set((s) => ({ layers: [...s.layers, layer] }));
      target = layer;
    }
    set({ activeLayerId: target.id });
    await get().addFeature(target.id, { geometry, properties: {} });
  },

  /* ----------------------------- selection --------------------------- */
  select: (layerId, featureId) => set({ selected: layerId ? { layerId, featureId } : null }),

  flyToFeature(layerId, featureId) {
    const map = registry.map;
    const layer = get().layers.find((l) => l.id === layerId);
    const feature = layer?.features.find((f) => f.id === featureId);
    if (!map || !feature?.geometry) return;
    set({ selected: { layerId, featureId } });
    if (feature.geometry.type === 'Point') {
      const [lng, lat] = feature.geometry.coordinates;
      map.flyTo([lat, lng], Math.max(map.getZoom(), 18), { duration: 0.6 });
    } else {
      const b = featuresBounds([feature]);
      if (b) map.flyToBounds(b, { maxZoom: 19, padding: [60, 60], duration: 0.6 });
    }
    setTimeout(() => getLeafletFeature(layerId, featureId)?.openPopup?.(), 750);
  },

  zoomToLayer(id) {
    const layer = get().layers.find((l) => l.id === id);
    const b = layer && layerBounds(layer);
    if (b && registry.map) registry.map.fitBounds(b, { padding: [40, 40], maxZoom: 19 });
  },

  zoomToAll() {
    const all = get().layers.filter((l) => l.visible);
    const boxes = all.map(layerBounds).filter(Boolean);
    if (!boxes.length || !registry.map) return;
    const s = Math.min(...boxes.map((b) => b[0][0]));
    const w = Math.min(...boxes.map((b) => b[0][1]));
    const n = Math.max(...boxes.map((b) => b[1][0]));
    const e = Math.max(...boxes.map((b) => b[1][1]));
    registry.map.fitBounds([[s, w], [n, e]], { padding: [40, 40], maxZoom: 19 });
  },

  /* --------------------------- measurements -------------------------- */
  addMeasurement: (m) => set((s) => ({ measurements: [...s.measurements, { id: uid('m'), ...m }] })),
  removeMeasurement: (id) => set((s) => ({ measurements: s.measurements.filter((m) => m.id !== id) })),
  clearMeasurements: () => set({ measurements: [] }),
}));

export const selectActiveLayer = (s) => s.layers.find((l) => l.id === s.activeLayerId) || null;
