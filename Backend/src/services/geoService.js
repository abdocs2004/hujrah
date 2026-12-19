import db from '../config/db.js';

// الحد الأقصى لبعد العقار عن أقرب جامعة (كم). قابل للتعديل من البيئة.
export const MAX_UNIVERSITY_DISTANCE_KM = Number(process.env.MAX_UNIVERSITY_DISTANCE_KM || 15);
const EARTH_RADIUS_KM = 6371;

// حدود جغرافية تقريبية لمصر لرفض الإحداثيات الخاطئة مبكرًا.
const EGYPT_BOUNDS = { minLat: 21.5, maxLat: 31.9, minLng: 24.5, maxLng: 36.9 };

const toRad = (degrees) => (degrees * Math.PI) / 180;

export const isValidEgyptCoordinate = (lat, lng) => Number.isFinite(lat) && Number.isFinite(lng)
  && lat >= EGYPT_BOUNDS.minLat && lat <= EGYPT_BOUNDS.maxLat
  && lng >= EGYPT_BOUNDS.minLng && lng <= EGYPT_BOUNDS.maxLng;

export const haversineKm = (lat1, lng1, lat2, lng2) => {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return EARTH_RADIUS_KM * 2 * Math.asin(Math.min(1, Math.sqrt(a)));
};

// تعبير SQL لحساب المسافة بين عمود (lat,lng) ونقطة ثابتة. يعيد { sql, params }.
export const haversineSql = (latCol, lngCol, lat, lng) => ({
  sql: `(${EARTH_RADIUS_KM} * 2 * ASIN(SQRT(
    POWER(SIN(RADIANS(? - ${latCol}) / 2), 2)
    + COS(RADIANS(${latCol})) * COS(RADIANS(?)) * POWER(SIN(RADIANS(? - ${lngCol}) / 2), 2)
  )))`,
  params: [lat, lat, lng],
});

let cache = { at: 0, rows: [] };
export const clearUniversitiesCache = () => { cache = { at: 0, rows: [] }; };

export const getUniversities = async () => {
  if (Date.now() - cache.at < 60_000 && cache.rows.length) return cache.rows;
  const [rows] = await db.query(
    'SELECT id, name, slug, city, latitude, longitude FROM universities ORDER BY id ASC'
  );
  cache = {
    at: Date.now(),
    rows: rows.map((row) => ({
      ...row,
      latitude: row.latitude === null ? null : Number(row.latitude),
      longitude: row.longitude === null ? null : Number(row.longitude),
    })),
  };
  return cache.rows;
};

const round = (value) => Math.round(value * 100) / 100;

// يحسب المسافة من نقطة إلى كل الجامعات مرتبة من الأقرب.
export const distancesToUniversities = async (lat, lng) => {
  const universities = await getUniversities();
  return universities
    .filter((university) => university.latitude !== null && university.longitude !== null)
    .map((university) => ({
      id: university.id,
      name: university.name,
      latitude: university.latitude,
      longitude: university.longitude,
      distance_km: round(haversineKm(lat, lng, university.latitude, university.longitude)),
    }))
    .sort((a, b) => a.distance_km - b.distance_km);
};

// يحدد أقرب جامعة ويتحقق أن العقار ضمن النطاق المسموح.
export const resolveLocation = async (lat, lng) => {
  if (!isValidEgyptCoordinate(lat, lng)) {
    return { error: 'حدّد موقع العقار على الخريطة داخل مصر' };
  }
  const distances = await distancesToUniversities(lat, lng);
  if (!distances.length) return { error: 'إحداثيات الجامعات غير مضبوطة. تواصل مع إدارة المنصة' };
  const nearest = distances[0];
  if (nearest.distance_km > MAX_UNIVERSITY_DISTANCE_KM) {
    return {
      error: `الموقع بعيد عن الجامعات المدعومة (أقرب جامعة على بعد ${nearest.distance_km} كم). الحد الأقصى ${MAX_UNIVERSITY_DISTANCE_KM} كم`,
    };
  }
  return { universityId: nearest.id, distanceKm: nearest.distance_km, distances };
};
