import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore, selectActiveLayer, canEditLayer } from '../store/useStore';
import { filterFeatures } from '../lib/geo';
import { getColorInfo } from '../lib/style';
import { exportCSV } from '../lib/exporters';
import Icon from './Icon';

const PAGE = 100;

export default function AttributeTable() {
  const layer = useStore(selectActiveLayer);
  const search = useStore((s) => s.search);
  const selected = useStore((s) => s.selected);
  const user = useStore((s) => s.user);
  const { updateFeatureProps, confirm, deleteFeature, openModal, toast } = useStore.getState();
  const [sort, setSort] = useState({ key: null, dir: 1 });
  const [page, setPage] = useState(0);
  const [edit, setEdit] = useState(null); // { id, col, value }
  const bodyRef = useRef(null);
  const editable = canEditLayer(layer, user);

  const rows = useMemo(() => {
    if (!layer) return [];
    const list = filterFeatures(layer.features, search).slice();
    if (sort.key) {
      list.sort((a, b) => {
        const va = a.properties?.[sort.key];
        const vb = b.properties?.[sort.key];
        if (va == null) return 1;
        if (vb == null) return -1;
        if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * sort.dir;
        return String(va).localeCompare(String(vb), undefined, { numeric: true }) * sort.dir;
      });
    }
    return list;
  }, [layer, search, sort]);

  useEffect(() => setPage(0), [layer?.id, search, sort]);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));

  // jump to the page containing the selected feature
  useEffect(() => {
    if (!selected || selected.layerId !== layer?.id) return;
    const i = rows.findIndex((f) => f.id === selected.featureId);
    if (i >= 0) setPage(Math.floor(i / PAGE));
    setTimeout(() => bodyRef.current?.querySelector('tr.sel')?.scrollIntoView({ block: 'nearest' }), 30);
  }, [selected, layer?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const showOnMap = (featureId) => {
    useStore.getState().setView('map');
    setTimeout(() => useStore.getState().flyToFeature(layer.id, featureId), 120);
  };

  const commit = () => {
    if (!edit) return;
    const col = layer.columns.find((c) => c.name === edit.col);
    let v = edit.value;
    if (v === '') v = null;
    else if (col?.type === 'number') {
      if (!Number.isFinite(Number(v))) { toast(`"${edit.col}" expects a number`, 'warning'); return; }
      v = Number(v);
    } else if (col?.type === 'boolean') v = /^(true|1|yes)$/i.test(v);
    const f = layer.features.find((x) => x.id === edit.id);
    if (f && f.properties?.[edit.col] !== v) updateFeatureProps(layer.id, f.id, { ...f.properties, [edit.col]: v });
    setEdit(null);
  };

  if (!layer) return <div className="table-panel"><p className="hint pad">No layer selected. Add a layer from the left panel to see its attributes.</p></div>;
  const info = getColorInfo(layer);
  const cols = layer.columns;
  const slice = rows.slice(page * PAGE, page * PAGE + PAGE);

  return (
    <div className="table-panel">
      <div className="table-bar">
        <strong>{layer.name}</strong>
        <span className="muted">{rows.length.toLocaleString()} of {layer.features.length.toLocaleString()} features{search ? ` matching “${search}”` : ''}</span>
        <span className="spacer" />
        {editable && <button className="btn ghost sm" onClick={() => openModal({ type: 'column', layerId: layer.id })}><Icon name="plus" size={13} /> Column</button>}
        <button className="btn ghost sm" onClick={() => exportCSV(layer)}><Icon name="download" size={13} /> CSV</button>
        <div className="pager">
          <button className="icon-btn" disabled={page === 0} onClick={() => setPage(page - 1)} aria-label="Previous page">‹</button>
          <span>{page + 1} / {pages}</span>
          <button className="icon-btn" disabled={page >= pages - 1} onClick={() => setPage(page + 1)} aria-label="Next page">›</button>
        </div>
      </div>
      <div className="table-scroll" ref={bodyRef}>
        <table>
          <thead>
            <tr>
              <th className="narrow wide2" />
              {cols.map((c) => (
                <th key={c.name} onClick={() => setSort((s) => ({ key: c.name, dir: s.key === c.name ? -s.dir : 1 }))}>
                  {c.name}{sort.key === c.name ? (sort.dir > 0 ? ' ▲' : ' ▼') : ''}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {slice.map((f) => {
              const isSel = selected?.featureId === f.id;
              return (
                <tr key={f.id} className={isSel ? 'sel' : ''} onClick={() => useStore.getState().select(layer.id, f.id)}>
                  <td className="narrow rowtools">
                    <button className="icon-btn" aria-label="Show on map" title="Show on map" onClick={(e) => { e.stopPropagation(); showOnMap(f.id); }}><Icon name="target" size={13} /></button>
                    {editable && (
                      <button className="icon-btn danger" aria-label="Delete feature" onClick={(e) => { e.stopPropagation(); confirm({ title: 'Delete feature?', message: 'This row and its geometry will be removed.', confirmLabel: 'Delete', danger: true, onConfirm: () => deleteFeature(layer.id, f.id) }); }}>
                        <Icon name="trash" size={13} />
                      </button>
                    )}
                  </td>
                  {cols.map((c) => {
                    const v = f.properties?.[c.name];
                    const isEditing = edit && edit.id === f.id && edit.col === c.name;
                    if (isEditing) {
                      return (
                        <td key={c.name} onClick={(e) => e.stopPropagation()}>
                          <input autoFocus className="cell-input" value={edit.value} onChange={(e) => setEdit({ ...edit, value: e.target.value })} onBlur={commit}
                            onKeyDown={(e) => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') setEdit(null); }} />
                        </td>
                      );
                    }
                    const text = v === null || v === undefined ? '' : typeof v === 'number' && !Number.isInteger(v) ? v.toFixed(6) : String(v);
                    let content = text;
                    if (info.type === 'categorical' && c.name === layer.style.column) {
                      const col = info.catColor[info.bucketMap.get(f.id)];
                      content = <span className="cat-pill" style={{ color: col, background: `${col}22`, borderColor: `${col}66` }}>{text}</span>;
                    }
                    return <td key={c.name} onDoubleClick={() => editable && setEdit({ id: f.id, col: c.name, value: v ?? '' })} title={editable ? 'Double-click to edit' : undefined}>{content}</td>;
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
        {!rows.length && <p className="hint pad">No features to show.</p>}
      </div>
    </div>
  );
}
