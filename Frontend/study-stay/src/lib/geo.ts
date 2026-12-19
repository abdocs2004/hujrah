import type { University } from '../types';

const toRad = (degrees: number) => (degrees * Math.PI) / 180;

export const haversineKm = (lat1: number, lng1: number, lat2: number, lng2: number) => {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(a)));
};

export const distancesFrom = (lat: number, lng: number, universities: University[]) =>
  universities
    .filter((u) => u.latitude !== null && u.longitude !== null)
    .map((u) => ({ ...u, distance_km: Math.round(haversineKm(lat, lng, u.latitude as number, u.longitude as number) * 100) / 100 }))
    .sort((a, b) => a.distance_km - b.distance_km);

export const CAIRO_CENTER: [number, number] = [30.02, 31.25];
