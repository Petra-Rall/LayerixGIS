import L from 'leaflet';
import { useStore, canEditLayer } from '../store/useStore';
import { getColorInfo, featureFill } from '../lib/style';
import { FAMILY, filterFeatures, formatCoord } from '../lib/geo';
import { registry } from '../lib/registry';

const BIG_LAYER = 3000;
const LABEL_LIMIT = 2500;
const HIGHLIGHT = '#E8B34C';

function popupNode(layerId, featureId) {
  const { layers, user } = useStore.getState();
  const layer = layers.find((l) => l.id === layerId);
  const feature = layer?.features.find((f) => f.id === featureId);
  const root = document.createElement('div');
  if (!layer || !feature) return root;

  const props = feature.properties || {};
  const keys = Object.keys(props);
  const titleKey = layer.style.labelField && layer.style.labelField in props ? layer.style.labelField : keys[0];
  const title = document.createElement('div');
  title.className = 'pop-title';
  title.textContent = String(props[titleKey] ?? layer.name);
  root.appendChild(title);

  keys.slice(0, 25).forEach((k) => {
    let v = props[k];
    if (typeof v === 'number' && !Number.isInteger(v)) v = v.toFixed(6);
    const row = document.createElement('div');
    row.className = 'pop-row';
    const b = document.createElement('b');
    b.textContent = k;
    const span = document.createElement('span');
    span.textContent = v === null || v === undefined ? '—' : String(v);
    row.append(b, span);
    root.appendChild(row);
  });
  if (keys.length > 25) {
    const more = document.createElement('div');
    more.className = 'pop-row';
    more.textContent = `… and ${keys.length - 25} more (see attribute table)`;
    root.appendChild(more);
  }

  if (feature.geometry?.type === 'Point') {
    const [lng, lat] = feature.geometry.coordinates;
    const row = document.createElement('div');
    row.className = 'pop-row pop-coord';
    row.textContent = `${formatCoord(lat)}, ${formatCoord(lng)}`;
    root.appendChild(row);
  }

  if (canEditLayer(layer, user)) {
    const actions = document.createElement('div');
    actions.className = 'pop-actions';
    const edit = document.createElement('button');
    edit.textContent = 'Edit attributes';
    edit.onclick = () => useStore.getState().openModal({ type: 'feature', layerId, featureId });
    const del = document.createElement('button');
    del.textContent = 'Delete';
    del.className = 'danger';
    del.onclick = () =>
      useStore.getState().confirm({
        title: 'Delete feature?',
        message: 'This feature will be removed from the layer.',
        confirmLabel: 'Delete',
        danger: true,
        onConfirm: () => useStore.getState().deleteFeature(layerId, featureId),
      });
    actions.append(edit, del);
    root.appendChild(actions);
  }
  return root;
}

function buildGroup(layer, { search, editable, canvas }) {
  const info = getColorInfo(layer);
  const s = layer.style;
  const byFeature = new Map();
  const big = layer.features.length > BIG_LAYER;

  const styleFor = (feature) => {
    const fam = FAMILY[feature.geometry?.type];
    const fill = featureFill(layer, info, feature);
    if (fam === 'LineString') return { color: fill, weight: Math.max(2, s.weight), opacity: Math.max(0.3, s.opacity), fillOpacity: 0 };
    return { color: s.edgeColor, weight: s.weight, opacity: Math.min(1, s.opacity + 0.25), fillColor: fill, fillOpacity: s.opacity, radius: s.radius };
  };

  const group = L.geoJSON(layer.features, {
    filter: (feature) => {
      if (!feature.geometry) return false;
      if (info.type === 'categorical' && s.categoryActive?.[info.bucketMap.get(feature.id)] === false) return false;
      return true;
    },
    pointToLayer: (feature, latlng) => L.circleMarker(latlng, { ...styleFor(feature), radius: s.radius, renderer: big ? canvas : undefined }),
    style: (feature) => ({ ...styleFor(feature), renderer: big ? canvas : undefined }),
    onEachFeature: (feature, lyr) => {
      byFeature.set(feature.id, lyr);
      lyr._wgLayerId = layer.id;
      if (!editable || big) lyr.options.pmIgnore = true;
      lyr.bindPopup(() => popupNode(layer.id, feature.id), { maxWidth: 320 });

      if (s.showLabels && s.labelField && FAMILY[feature.geometry.type] === 'Point' && layer.features.length <= LABEL_LIMIT) {
        const txt = feature.properties?.[s.labelField];
        if (txt !== undefined && txt !== null && txt !== '') lyr.bindTooltip(String(txt), { permanent: true, direction: 'top', offset: [0, -6], className: 'pt-label' });
      }
      lyr.on('pm:edit pm:dragend', () => {
        const geometry = lyr.toGeoJSON().geometry;
        useStore.getState().updateFeatureGeometry(layer.id, feature.id, geometry);
      });
    },
  });

  // Only features that pass the search box are drawn on the active layer
  if (search) {
    const keep = new Set(filterFeatures(layer.features, search).map((f) => f.id));
    for (const [id, lyr] of byFeature) if (!keep.has(id)) group.removeLayer(lyr), byFeature.delete(id);
  }
  return { group, byFeature };
}

export function applySelection(prev) {
  const { selected } = useStore.getState();
  const reset = (sel) => {
    if (!sel) return;
    const entry = registry.groups.get(sel.layerId);
    const lyr = entry?.byFeature.get(sel.featureId);
    if (lyr) entry.group.resetStyle(lyr);
  };
  reset(prev);
  if (!selected) return;
  const lyr = registry.groups.get(selected.layerId)?.byFeature.get(selected.featureId);
  if (lyr?.setStyle) {
    lyr.setStyle({ color: HIGHLIGHT, weight: 4, opacity: 1 });
    lyr.bringToFront?.();
  }
}

/** Keeps the Leaflet map in sync with the store, rebuilding only layers whose inputs changed. */
export function startLayerSync(map) {
  const keys = new Map();
  const canvas = L.canvas({ padding: 0.3 });
  let prevSelected = null;

  const sync = () => {
    const { layers, search, activeLayerId, user } = useStore.getState();
    const alive = new Set(layers.map((l) => l.id));
    let rebuilt = false;

    for (const id of [...registry.groups.keys()]) {
      const layer = layers.find((l) => l.id === id);
      if (!alive.has(id) || !layer.visible) {
        map.removeLayer(registry.groups.get(id).group);
        registry.groups.delete(id);
        keys.delete(id);
        rebuilt = true;
      }
    }

    for (const layer of layers) {
      if (!layer.visible) continue;
      const isActive = layer.id === activeLayerId;
      const editable = canEditLayer(layer, user);
      const key = [layer.rev, layer.features.length, JSON.stringify(layer.style), isActive ? search : '', editable].join('|');
      if (keys.get(layer.id) === key && registry.groups.has(layer.id)) continue;

      const old = registry.groups.get(layer.id);
      if (old) map.removeLayer(old.group);
      const entry = buildGroup(layer, { search: isActive ? search : '', editable, canvas });
      entry.group.addTo(map);
      registry.groups.set(layer.id, entry);
      keys.set(layer.id, key);
      rebuilt = true;
    }

    if (rebuilt) {
      // keep stacking order identical to the layer list (last = top)
      layers.forEach((l) => registry.groups.get(l.id)?.group.eachLayer((x) => x.bringToFront?.()));
      applySelection(null);
      window.dispatchEvent(new Event('layerixgis:layers-rebuilt'));
    }
  };

  const unsub = useStore.subscribe((state, prev) => {
    if (state.layers !== prev.layers || state.search !== prev.search || state.activeLayerId !== prev.activeLayerId || state.user !== prev.user) sync();
    if (state.selected !== prev.selected) {
      applySelection(prevSelected);
    }
    prevSelected = state.selected;
  });
  sync();

  return () => {
    unsub();
    for (const { group } of registry.groups.values()) map.removeLayer(group);
    registry.groups.clear();
  };
}
