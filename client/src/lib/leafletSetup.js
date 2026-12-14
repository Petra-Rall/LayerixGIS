// Leaflet-Geoman reads a global `L` while it is being evaluated, and bundlers may reorder static
// imports across chunks. Setting the global first and loading the plugin with a dynamic import
// (top-level await) makes the order deterministic.
import L from 'leaflet';
import '@geoman-io/leaflet-geoman-free/dist/leaflet-geoman.css';

window.L = L;
await import('@geoman-io/leaflet-geoman-free');
