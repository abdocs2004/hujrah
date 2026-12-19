import { useEffect, useMemo, useRef } from 'react';
import type { Map as LeafletMap, Marker } from 'leaflet';
import { LocateFixed, MapPin } from 'lucide-react';
import { CAIRO_CENTER, distancesFrom } from '../../lib/geo';
import { MAX_DISTANCE_KM } from '../../lib/constants';
import { distanceLabel, num } from '../../lib/format';
import { cx } from '../../lib/cx';
import type { University } from '../../types';
import { useToast } from '../../context/ToastContext';
import { L, createMap, dropIcon, universityIcon } from './leaflet';

interface Props {
  lat: number | null;
  lng: number | null;
  universities: University[];
  onChange: (lat: number, lng: number) => void;
  error?: string | null;
}

export const LocationPicker = ({ lat, lng, universities, onChange, error }: Props) => {
  const toast = useToast();
  const element = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const markerRef = useRef<Marker | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const nearest = useMemo(() => (lat !== null && lng !== null ? distancesFrom(lat, lng, universities) : []), [lat, lng, universities]);
  const tooFar = nearest.length > 0 && nearest[0].distance_km > MAX_DISTANCE_KM;

  useEffect(() => {
    if (!element.current) return undefined;
    const map = createMap(element.current, lat !== null && lng !== null ? [lat, lng] : CAIRO_CENTER, lat !== null ? 15 : 11);
    mapRef.current = map;
    const place = (la: number, ln: number) => {
      if (markerRef.current) markerRef.current.setLatLng([la, ln]);
      else {
        const marker = L.marker([la, ln], { icon: dropIcon(), draggable: true }).addTo(map);
        marker.on('dragend', () => { const p = marker.getLatLng(); onChangeRef.current(Number(p.lat.toFixed(6)), Number(p.lng.toFixed(6))); });
        markerRef.current = marker;
      }
    };
    if (lat !== null && lng !== null) place(lat, lng);
    map.on('click', (event) => {
      place(event.latlng.lat, event.latlng.lng);
      onChangeRef.current(Number(event.latlng.lat.toFixed(6)), Number(event.latlng.lng.toFixed(6)));
    });
    return () => { map.remove(); mapRef.current = null; markerRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return undefined;
    const layers = universities
      .filter((u) => u.latitude !== null && u.longitude !== null)
      .flatMap((u) => [
        L.circle([u.latitude as number, u.longitude as number], { radius: MAX_DISTANCE_KM * 1000, color: '#1f7f8a', weight: 1.5, dashArray: '5 7', fillColor: '#1f7f8a', fillOpacity: 0.05, interactive: false }).addTo(map),
        L.marker([u.latitude as number, u.longitude as number], { icon: universityIcon(), interactive: false }).addTo(map),
      ]);
    return () => { layers.forEach((layer) => layer.remove()); };
  }, [universities]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || lat === null || lng === null) return;
    if (markerRef.current) markerRef.current.setLatLng([lat, lng]);
    else {
      const marker = L.marker([lat, lng], { icon: dropIcon(), draggable: true }).addTo(map);
      marker.on('dragend', () => { const p = marker.getLatLng(); onChangeRef.current(Number(p.lat.toFixed(6)), Number(p.lng.toFixed(6))); });
      markerRef.current = marker;
    }
  }, [lat, lng]);

  const locate = () => {
    if (!navigator.geolocation) { toast.error('المتصفح لا يدعم تحديد الموقع'); return; }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude } = position.coords;
        onChange(Number(latitude.toFixed(6)), Number(longitude.toFixed(6)));
        mapRef.current?.setView([latitude, longitude], 16);
      },
      () => toast.error('تعذر الوصول لموقعك. اسمح بالوصول للموقع أو اضغط على الخريطة'),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };
  const jump = (u: University) => { if (u.latitude !== null && u.longitude !== null) mapRef.current?.setView([u.latitude, u.longitude], 14); };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={locate} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-brand-50 px-3 text-sm font-semibold text-brand-800 hover:bg-brand-100"><LocateFixed size={16} />استخدم موقعي الحالي</button>
        <span className="text-xs text-ink-500">أو انتقل لمنطقة جامعة:</span>
        {universities.map((u) => (
          <button key={u.id} type="button" onClick={() => jump(u)} className="rounded-full border border-ink-200 bg-white px-3 py-1 text-xs font-medium text-ink-700 hover:border-brand-400">{u.name}</button>
        ))}
      </div>
      <div className={cx('relative h-80 overflow-hidden rounded-2xl border-2', error || tooFar ? 'border-bad-600' : 'border-ink-200')}>
        <div ref={element} className="h-full w-full" role="application" aria-label="اختيار موقع العقار" />
        {lat === null && (
          <div className="pointer-events-none absolute inset-x-0 top-3 mx-auto w-fit rounded-full bg-ink-900/85 px-4 py-1.5 text-sm font-medium text-white"><MapPin size={14} className="me-1.5 inline" />اضغط على الخريطة لتحديد موقع العقار</div>
        )}
      </div>
      {error && <p role="alert" className="text-[13px] font-medium text-bad-600">{error}</p>}
      {nearest.length > 0 && (
        <div className={cx('rounded-2xl border p-4', tooFar ? 'border-bad-600/30 bg-bad-50' : 'border-brand-200 bg-brand-50')}>
          {tooFar ? (
            <p className="text-sm font-semibold text-bad-700">الموقع بعيد: أقرب جامعة على بعد {distanceLabel(nearest[0].distance_km)}. الحد الأقصى المسموح {num(MAX_DISTANCE_KM)} كم من إحدى الجامعات الخمس.</p>
          ) : (
            <>
              <p className="text-sm font-bold text-brand-900">موقع مقبول، وأقرب جامعة هي {nearest[0].name} ({distanceLabel(nearest[0].distance_km)})</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {nearest.slice(0, 5).map((u) => (
                  <span key={u.id} className="rounded-full bg-white px-3 py-1 text-xs font-medium text-ink-700">{u.name}: {distanceLabel(u.distance_km)}</span>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
