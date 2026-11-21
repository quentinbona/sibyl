import {
  Map as MapLibreMap,
  NavigationControl,
  type Map as MapLibreInstance,
  type Source,
} from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import type { ConflictEvent } from '../api';
import { boundaryAttribution, countriesGeoJson } from '../world';
import 'maplibre-gl/dist/maplibre-gl.css';

interface ConflictMapProps {
  events: ConflictEvent[];
  selected: string | null;
  onSelect: (id: string) => void;
}

function eventsGeoJson(events: ConflictEvent[]) {
  return {
    type: 'FeatureCollection' as const,
    features: events.flatMap(event => event.latitude === null || event.longitude === null ? [] : [{
      type: 'Feature' as const,
      id: event.id,
      geometry: {
        type: 'Point' as const,
        coordinates: [event.longitude, event.latitude],
      },
      properties: { id: event.id },
    }]),
  };
}

type MutableGeoJSONSource = Source & {
  type: 'geojson';
  setData(data: ReturnType<typeof eventsGeoJson>): Promise<void>;
};

function isMutableGeoJSONSource(source: Source | undefined): source is MutableGeoJSONSource {
  return source?.type === 'geojson' && 'setData' in source && typeof source.setData === 'function';
}

export function ConflictMap({ events, selected, onSelect }: ConflictMapProps) {
  const host = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreInstance | null>(null);
  const callbacks = useRef({ onSelect });
  const current = useRef({ events, selected });
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    callbacks.current = { onSelect };
  }, [onSelect]);

  useEffect(() => {
    current.current = { events, selected };
  }, [events, selected]);

  useEffect(() => {
    if (!host.current) return;
    let map: MapLibreInstance;
    try {
      map = new MapLibreMap({
        container: host.current,
        style: {
          version: 8,
          sources: {},
          layers: [{
            id: 'background',
            type: 'background',
            paint: { 'background-color': '#0b1820' },
          }],
        },
        center: [0, 20],
        zoom: 0.6,
        minZoom: 0,
        maxZoom: 8,
        renderWorldCopies: false,
        attributionControl: false,
      });
    } catch {
      setTimeout(() => setError(true), 0);
      return;
    }

    mapRef.current = map;
    map.on('load', () => {
      map.addSource('countries', {
        type: 'geojson',
        data: countriesGeoJson,
        promoteId: 'mapId',
      });
      map.addLayer({
        id: 'country-fills',
        type: 'fill',
        source: 'countries',
        paint: { 'fill-color': '#17272d', 'fill-outline-color': '#617b80' },
      });
      map.addLayer({
        id: 'country-borders',
        type: 'line',
        source: 'countries',
        paint: { 'line-color': '#617b80', 'line-width': 0.7 },
      });
      map.addSource('conflict-events', {
        type: 'geojson',
        data: eventsGeoJson(current.current.events),
      });
      map.addLayer({
        id: 'conflict-event-circles',
        type: 'circle',
        source: 'conflict-events',
        paint: {
          'circle-radius': ['case', ['==', ['get', 'id'], current.current.selected], 9, 5],
          'circle-color': ['case', ['==', ['get', 'id'], current.current.selected], '#ffffff', '#d4a960'],
          'circle-stroke-color': '#091015',
          'circle-stroke-width': 1.5,
        },
      });
      map.addControl(new NavigationControl({ showCompass: false }), 'top-left');
      map.on('click', 'conflict-event-circles', event => {
        const id = event.features?.[0]?.properties?.id;
        if (typeof id === 'string') callbacks.current.onSelect(id);
      });
      map.on('mouseenter', 'conflict-event-circles', () => {
        map.getCanvas().style.cursor = 'pointer';
      });
      map.on('mouseleave', 'conflict-event-circles', () => {
        map.getCanvas().style.cursor = '';
      });
      setReady(true);
    });

    map.on('error', () => setError(true));
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const source = map?.getSource('conflict-events');
    if (ready && isMutableGeoJSONSource(source)) {
      source.setData(eventsGeoJson(events));
    }
    if (ready) {
      map?.setPaintProperty('conflict-event-circles', 'circle-radius', [
        'case', ['==', ['get', 'id'], selected], 9, 5,
      ]);
      map?.setPaintProperty('conflict-event-circles', 'circle-color', [
        'case', ['==', ['get', 'id'], selected], '#ffffff', '#d4a960',
      ]);
    }
  }, [events, ready, selected]);

  useEffect(() => {
    if (!ready || !selected) return;
    const event = events.find(item => item.id === selected);
    if (event?.latitude !== null && event?.latitude !== undefined &&
        event.longitude !== null && event.longitude !== undefined) {
      mapRef.current?.easeTo({
        center: [event.longitude, event.latitude],
        zoom: Math.max(mapRef.current.getZoom(), 3),
      });
    }
  }, [events, ready, selected]);

  return <div className="conflicts__map">
    <div ref={host} className="conflicts__map-canvas" aria-label="Interactive UCDP event map" />
    {error && <p className="conflicts__map-error" role="alert">
      The event map failed to initialize. Event records remain available in the list.
    </p>}
    <p className="conflicts__map-notice">
      {boundaryAttribution}. Event locations are UCDP-coded and may be imprecise.
    </p>
  </div>;
}
