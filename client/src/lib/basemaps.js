const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services';
const ESRI_ATTR = 'Tiles &copy; Esri';
const OSM_ATTR = '&copy; OpenStreetMap contributors';

/**
 * Every basemap is a raster XYZ tile source that allows cross-origin image use, which is what makes
 * "Save as PNG" and the PDF layout work. `overlay` (optional) is a transparent layer drawn on top.
 * Add your own by appending an entry - no other code changes needed.
 *
 * CARTO's free raster tiles now stamp "API KEY REQUIRED" across the map, so they are not used here.
 */
export const BASEMAPS = {
  sat: { label: 'Satellite', url: `${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}`, options: { attribution: `${ESRI_ATTR} &mdash; Maxar, Earthstar Geographics`, maxZoom: 19 } },
  hybrid: {
    label: 'Satellite + labels',
    url: `${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}`,
    options: { attribution: `${ESRI_ATTR} &mdash; Maxar, Earthstar Geographics`, maxZoom: 19 },
    overlay: { url: `${ESRI}/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}`, options: { attribution: ESRI_ATTR, maxZoom: 19 } },
  },
  streets: { label: 'Streets', url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', options: { attribution: OSM_ATTR, maxZoom: 19 } },
  esriStreets: { label: 'Esri Streets', url: `${ESRI}/World_Street_Map/MapServer/tile/{z}/{y}/{x}`, options: { attribution: ESRI_ATTR, maxZoom: 19 } },
  topo: { label: 'Topographic', url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', options: { attribution: 'Map data: &copy; OpenStreetMap contributors, SRTM | Style: &copy; OpenTopoMap (CC-BY-SA)', maxZoom: 17, subdomains: 'abc' } },
  esriTopo: { label: 'Esri Topo', url: `${ESRI}/World_Topo_Map/MapServer/tile/{z}/{y}/{x}`, options: { attribution: ESRI_ATTR, maxZoom: 19 } },
  dark: { label: 'Dark gray', url: `${ESRI}/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}`, options: { attribution: ESRI_ATTR, maxZoom: 16 } },
  gray: { label: 'Light gray', url: `${ESRI}/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}`, options: { attribution: ESRI_ATTR, maxZoom: 16 } },
};

/** The three-way switch from the original viewer: Streets · Satellite · Topographic. */
export const PRIMARY_BASEMAPS = ['streets', 'sat', 'topo'];
