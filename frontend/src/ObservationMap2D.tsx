import {
  Map as MapLibreMap,
  NavigationControl,
  type Map as MapLibreInstance,
  type Source,
} from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import type { ConflictEvent, Observation } from './api';
import { boundaryAttribution, countriesGeoJson } from './world';
import 'maplibre-gl/dist/maplibre-gl.css';

interface ObservationMap2DProps {
  observations: Observation[];
  selected: string | null;
  onSelect: (id: string) => void;
  selectedCountry: string | null;
  onCountrySelect: (id: string, name: string) => void;
  conflictEvents?: ConflictEvent[];
  selectedConflict?: string | null;
  onConflictSelect?: (id: string) => void;
}

function observationsGeoJson(observations: Observation[]) {
  return {
    type: 'FeatureCollection' as const,
    features: observations.map(observation => ({
      type: 'Feature' as const,
      id: observation.id,
      geometry: {
        type: 'Point' as const,
        coordinates: [observation.longitude, observation.latitude],
      },
      properties: {
        id: observation.id,
        title: observation.title,
        source: observation.source,
        category: observation.category,
        observed_at: observation.observed_at,
      },
    })),
  };
}

function conflictsGeoJson(events: ConflictEvent[]) {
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
  setData(data: ReturnType<typeof observationsGeoJson> | ReturnType<typeof conflictsGeoJson>): Promise<void>;
};

function isMutableGeoJSONSource(source: Source | undefined): source is MutableGeoJSONSource {
  return source?.type === 'geojson' && 'setData' in source && typeof source.setData === 'function';
}

export function ObservationMap2D({
  observations,
  selected,
  onSelect,
  selectedCountry,
  onCountrySelect,
  conflictEvents = [],
  selectedConflict = null,
  onConflictSelect = () => {},
}: ObservationMap2DProps) {
  const host = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreInstance | null>(null);
  const previousCountry = useRef<string | null>(null);
  const callbacks = useRef({ onSelect, onCountrySelect, onConflictSelect });
  const currentData = useRef({ observations, selected, conflictEvents, selectedConflict });
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    callbacks.current = { onSelect, onCountrySelect, onConflictSelect };
  }, [onSelect, onCountrySelect, onConflictSelect]);

  useEffect(() => {
    currentData.current = { observations, selected, conflictEvents, selectedConflict };
  }, [observations, selected, conflictEvents, selectedConflict]);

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
        paint: {
          'fill-color': [
            'case',
            ['boolean', ['feature-state', 'selected'], false],
            '#266156',
            '#17272d',
          ],
          'fill-outline-color': '#617b80',
        },
      });
      map.addLayer({
        id: 'country-borders',
        type: 'line',
        source: 'countries',
        paint: { 'line-color': '#617b80', 'line-width': 0.7 },
      });
      map.addSource('observations', {
        type: 'geojson',
        data: observationsGeoJson(currentData.current.observations),
      });
      map.addLayer({
        id: 'observation-circles',
        type: 'circle',
        source: 'observations',
        paint: {
          'circle-radius': ['case', ['==', ['get', 'id'], currentData.current.selected], 8, 5],
          'circle-color': ['case', ['==', ['get', 'id'], currentData.current.selected], '#ffffff', '#75c99a'],
          'circle-stroke-color': '#091015',
          'circle-stroke-width': 1.5,
        },
      });
      map.addSource('conflict-events', {
        type: 'geojson',
        data: conflictsGeoJson(currentData.current.conflictEvents),
      });
      map.addLayer({
        id: 'conflict-event-circles',
        type: 'circle',
        source: 'conflict-events',
        paint: {
          'circle-radius': ['case', ['==', ['get', 'id'], currentData.current.selectedConflict], 8, 5],
          'circle-color': ['case', ['==', ['get', 'id'], currentData.current.selectedConflict], '#ffffff', '#d4a960'],
          'circle-stroke-color': '#091015',
          'circle-stroke-width': 1.5,
        },
      });
      map.addControl(new NavigationControl({ showCompass: false }), 'top-left');

      map.on('click', 'country-fills', event => {
        if (map.queryRenderedFeatures(event.point, {
          layers: ['observation-circles', 'conflict-event-circles'],
        }).length) return;
        const country = event.features?.[0];
        const id = country?.id === undefined ? undefined : String(country.id);
        const name = country?.properties?.name;
        if (!id || typeof name !== 'string') return;
        callbacks.current.onCountrySelect(id, name);
        map.easeTo({ center: event.lngLat, zoom: Math.max(map.getZoom(), 2.5) });
      });
      map.on('click', 'observation-circles', event => {
        const id = event.features?.[0]?.properties?.id;
        if (typeof id === 'string') callbacks.current.onSelect(id);
      });
      map.on('click', 'conflict-event-circles', event => {
        const id = event.features?.[0]?.properties?.id;
        if (typeof id === 'string') callbacks.current.onConflictSelect(id);
      });
      for (const layer of ['country-fills', 'observation-circles', 'conflict-event-circles']) {
        map.on('mouseenter', layer, () => { map.getCanvas().style.cursor = 'pointer'; });
        map.on('mouseleave', layer, () => { map.getCanvas().style.cursor = ''; });
      }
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
    const source = map?.getSource('observations');
    const conflictSource = map?.getSource('conflict-events');
    if (ready && isMutableGeoJSONSource(source)) {
      source.setData(observationsGeoJson(observations));
    }
    if (ready && isMutableGeoJSONSource(conflictSource)) {
      conflictSource.setData(conflictsGeoJson(conflictEvents));
    }
    if (ready) {
      map?.setPaintProperty('observation-circles', 'circle-radius', [
        'case', ['==', ['get', 'id'], selected], 8, 5,
      ]);
      map?.setPaintProperty('observation-circles', 'circle-color', [
        'case', ['==', ['get', 'id'], selected], '#ffffff', '#75c99a',
      ]);
      map?.setPaintProperty('conflict-event-circles', 'circle-radius', [
        'case', ['==', ['get', 'id'], selectedConflict], 8, 5,
      ]);
      map?.setPaintProperty('conflict-event-circles', 'circle-color', [
        'case', ['==', ['get', 'id'], selectedConflict], '#ffffff', '#d4a960',
      ]);
    }
    if (!ready || !selectedConflict) return;
    const event = conflictEvents.find(item => item.id === selectedConflict);
    if (event?.latitude !== null && event?.latitude !== undefined &&
        event.longitude !== null && event.longitude !== undefined) {
      map?.easeTo({
        center: [event.longitude, event.latitude],
        zoom: Math.max(map.getZoom(), 3),
      });
    }
  }, [observations, ready, selected, conflictEvents, selectedConflict]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    if (previousCountry.current) {
      map.setFeatureState(
        { source: 'countries', id: previousCountry.current },
        { selected: false },
      );
    }
    if (selectedCountry) {
      map.setFeatureState({ source: 'countries', id: selectedCountry }, { selected: true });
    }
    previousCountry.current = selectedCountry;
  }, [ready, selectedCountry]);

  return (
    <div className="map-2d">
      <div ref={host} className="map-2d__canvas" aria-label="Interactive political map" />
      {error && <p className="map-2d__error" role="alert">
        The 2D map failed to initialize. Use the record list or switch to the 3D globe.
      </p>}
      <p className="map-2d__notice">{boundaryAttribution}. Boundaries are source-dependent depictions, not universal determinations.</p>
    </div>
  );
}
