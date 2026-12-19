import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const TILE_ATTRIBUTION = '&copy; مساهمو <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

export const createMap = (element: HTMLElement, center: [number, number], zoom: number, interactive = true) => {
  const map = L.map(element, { center, zoom, zoomControl: false, scrollWheelZoom: interactive, dragging: interactive, attributionControl: true });
  L.tileLayer(TILE_URL, { attribution: TILE_ATTRIBUTION, maxZoom: 19 }).addTo(map);
  L.control.zoom({ position: 'bottomleft' }).addTo(map);
  return map;
};

export const priceIcon = (label: string, active = false) =>
  L.divIcon({ className: '', html: `<div class="pin-price${active ? ' active' : ''}">${label}</div>`, iconSize: [0, 0] });

export const universityIcon = () =>
  L.divIcon({ className: '', html: '<div class="pin-uni">🎓</div>', iconSize: [0, 0] });

export const dropIcon = () => L.divIcon({ className: '', html: '<div class="pin-drop"></div>', iconSize: [0, 0] });

export { L };
