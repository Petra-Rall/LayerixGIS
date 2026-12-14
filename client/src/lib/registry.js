/** Imperative handles shared between components (the Leaflet map and rendered feature groups). */
export const registry = {
  map: null,
  /** layerId -> { group: L.GeoJSON, byFeature: Map<featureId, L.Layer> } */
  groups: new Map(),
};

export function getLeafletFeature(layerId, featureId) {
  return registry.groups.get(layerId)?.byFeature.get(featureId) || null;
}
