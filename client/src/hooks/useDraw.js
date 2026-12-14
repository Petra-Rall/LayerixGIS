import { useEffect } from 'react';
import { useStore } from '../store/useStore';

const DRAW_SHAPES = {
  'draw-Point': ['CircleMarker', { continueDrawing: true, pathOptions: { radius: 6, color: '#000', weight: 1, fillColor: '#E8B34C', fillOpacity: 0.9 } }],
  'draw-LineString': ['Line', {}],
  'draw-Polygon': ['Polygon', {}],
  'draw-Rectangle': ['Rectangle', {}],
};

// Geoman logs a warning when a mode is disabled that was never enabled, so check first.
function disableAll(map) {
  if (map.pm.globalDrawModeEnabled()) map.pm.disableDraw();
  if (map.pm.globalEditModeEnabled()) map.pm.disableGlobalEditMode();
  if (map.pm.globalDragModeEnabled()) map.pm.disableGlobalDragMode();
  if (map.pm.globalRemovalModeEnabled()) map.pm.disableGlobalRemovalMode();
}

/** Wires Leaflet-Geoman (draw / edit / drag / delete) to the store through the toolbar's `tool` state. */
export function useDrawTools(map) {
  const tool = useStore((s) => s.tool);

  // global options + creation handler (once per map)
  useEffect(() => {
    if (!map?.pm) return undefined;
    map.pm.setGlobalOptions({
      snappable: true,
      snapDistance: 14,
      allowSelfIntersection: true,
      pathOptions: { color: '#E8B34C', weight: 3, fillColor: '#E8B34C', fillOpacity: 0.2 },
      templineStyle: { color: '#E8B34C', weight: 2 },
      hintlineStyle: { color: '#E8B34C', weight: 2, dashArray: [5, 6] },
    });

    const onCreate = async (e) => {
      const geometry = e.layer.toGeoJSON().geometry;
      e.layer.remove(); // the store re-renders it as part of the target layer
      try {
        await useStore.getState().addDrawnGeometry(geometry);
      } catch (err) {
        useStore.getState().toast(`Could not add feature: ${err.message}`, 'error');
      }
    };
    const onRemove = (e) => {
      const lyr = e.layer;
      if (lyr?._wgLayerId && lyr.feature) useStore.getState().deleteFeature(lyr._wgLayerId, lyr.feature.id);
    };
    const onDrawEnd = () => {
      // Keep the draw tool armed so several lines/polygons can be digitised in a row
      setTimeout(() => {
        const t = useStore.getState().tool;
        if (DRAW_SHAPES[t] && !map.pm.globalDrawModeEnabled()) map.pm.enableDraw(...DRAW_SHAPES[t]);
      }, 0);
    };
    map.on('pm:create', onCreate);
    map.on('pm:remove', onRemove);
    map.on('pm:drawend', onDrawEnd);
    return () => {
      map.off('pm:create', onCreate);
      map.off('pm:remove', onRemove);
      map.off('pm:drawend', onDrawEnd);
    };
  }, [map]);

  // activate the selected tool
  useEffect(() => {
    if (!map?.pm) return undefined;
    const apply = () => {
      disableAll(map);
      const { tool: t } = useStore.getState();
      if (DRAW_SHAPES[t]) map.pm.enableDraw(...DRAW_SHAPES[t]);
      else if (t === 'edit') map.pm.enableGlobalEditMode({ allowSelfIntersection: true });
      else if (t === 'drag') map.pm.enableGlobalDragMode();
      else if (t === 'delete') map.pm.enableGlobalRemovalMode();
    };
    apply();
    // layers get re-created after edits; re-arm the mode so new shapes are editable too
    const onRebuilt = () => {
      const t = useStore.getState().tool;
      if (t === 'edit' || t === 'drag' || t === 'delete') apply();
    };
    window.addEventListener('layerixgis:layers-rebuilt', onRebuilt);
    const container = map.getContainer();
    container.classList.toggle('tool-draw', !!DRAW_SHAPES[tool]);
    return () => {
      window.removeEventListener('layerixgis:layers-rebuilt', onRebuilt);
      container.classList.remove('tool-draw');
      disableAll(map);
    };
  }, [map, tool]);
}
