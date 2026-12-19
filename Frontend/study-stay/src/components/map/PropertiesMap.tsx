import { useEffect, useRef } from 'react';
import type { Map as LeafletMap, Marker, LayerGroup } from 'leaflet';
import { CAIRO_CENTER } from '../../lib/geo';
import { money } from '../../lib/format';
import type { Property, University } from '../../types';
import { L, createMap, priceIcon, universityIcon } from './leaflet';

interface Props {
  properties: Property[];
  universities: University[];
  activeId?: number | null;
  onSelect?: (id: number) => void;
  focusUniversity?: University | null;
  className?: string;
}

export const PropertiesMap = ({ properties, universities, activeId, onSelect, focusUniversity, className }: Props) => {
  const element = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const layerRef = useRef<LayerGroup | null>(null);
  const markersRef = useRef<Map<number, Marker>>(new Map());
  const fittedRef = useRef('');

  useEffect(() => {
    if (!element.current) return undefined;
    const map = createMap(element.current, CAIRO_CENTER, 11);
    mapRef.current = map;
    layerRef.current = L.layerGroup().addTo(map);
    return () => { map.remove(); mapRef.current = null; layerRef.current = null; markersRef.current.clear(); fittedRef.current = ''; };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();
    markersRef.current.clear();
    const points: Array<[number, number]> = [];

    universities.forEach((university) => {
      if (university.latitude === null || university.longitude === null) return;
      L.marker([university.latitude, university.longitude], { icon: universityIcon(), zIndexOffset: -100, title: university.name })
        .bindTooltip(university.name, { direction: 'top', offset: [0, -18] })
        .addTo(layer);
    });
    properties.forEach((property) => {
      if (property.latitude === null || property.longitude === null) return;
      const marker = L.marker([property.latitude, property.longitude], { icon: priceIcon(money(property.rent), property.id === activeId), title: property.title });
      marker.on('click', () => onSelect?.(property.id));
      marker.addTo(layer);
      markersRef.current.set(property.id, marker);
      points.push([property.latitude, property.longitude]);
    });

    const key = `${properties.map((p) => p.id).join(',')}|${focusUniversity?.id ?? ''}`;
    if (fittedRef.current !== key) {
      fittedRef.current = key;
      if (focusUniversity?.latitude && focusUniversity.longitude) points.push([focusUniversity.latitude, focusUniversity.longitude]);
      if (points.length > 1) map.fitBounds(L.latLngBounds(points), { padding: [50, 50], maxZoom: 15 });
      else if (points.length === 1) map.setView(points[0], 14);
    }
  }, [properties, universities, onSelect, focusUniversity, activeId]);

  useEffect(() => {
    markersRef.current.forEach((marker, id) => {
      const property = properties.find((item) => item.id === id);
      if (property) marker.setIcon(priceIcon(money(property.rent), id === activeId));
      marker.setZIndexOffset(id === activeId ? 1000 : 0);
    });
  }, [activeId, properties]);

  return <div ref={element} className={className ?? 'h-full w-full'} role="application" aria-label="خريطة العقارات" />;
};
