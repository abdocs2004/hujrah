import { useEffect, useRef } from 'react';
import type { Map as LeafletMap } from 'leaflet';
import type { NearbyUniversity } from '../../types';
import { distanceLabel } from '../../lib/format';
import { L, createMap, dropIcon, universityIcon } from './leaflet';

interface Props { lat: number; lng: number; universities: NearbyUniversity[]; className?: string }

export const PropertyLocationMap = ({ lat, lng, universities, className }: Props) => {
  const element = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);

  useEffect(() => {
    if (!element.current) return undefined;
    const map = createMap(element.current, [lat, lng], 14);
    mapRef.current = map;
    const points: Array<[number, number]> = [[lat, lng]];
    L.marker([lat, lng], { icon: dropIcon() }).addTo(map);
    universities.slice(0, 3).forEach((university, index) => {
      L.marker([university.latitude, university.longitude], { icon: universityIcon() })
        .bindTooltip(`${university.name} · ${distanceLabel(university.distance_km)}`, { permanent: index === 0, direction: 'top', offset: [0, -18] })
        .addTo(map);
      if (index === 0) L.polyline([[lat, lng], [university.latitude, university.longitude]], { color: '#0e4f5c', weight: 3, dashArray: '6 8', opacity: 0.8 }).addTo(map);
      points.push([university.latitude, university.longitude]);
    });
    if (points.length > 1) map.fitBounds(L.latLngBounds(points), { padding: [48, 48], maxZoom: 15 });
    return () => { map.remove(); mapRef.current = null; };
  }, [lat, lng, universities]);

  return <div ref={element} className={className ?? 'h-full w-full'} role="application" aria-label="موقع العقار على الخريطة" />;
};
