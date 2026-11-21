// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mapState = vi.hoisted(() => ({
  listeners: {} as Record<string, (event: unknown) => void>,
  sources: {} as Record<string, { type: string; setData: () => void }>,
}));

vi.mock('maplibre-gl', () => ({
  Map: class {
    constructor() {
      queueMicrotask(() => mapState.listeners.load?.({}));
    }

    on(event: string, layerOrListener: string | ((event: unknown) => void), listener?: (event: unknown) => void) {
      const key = typeof layerOrListener === 'string' ? `${event}:${layerOrListener}` : event;
      const callback = typeof layerOrListener === 'function' ? layerOrListener : listener;
      if (callback) mapState.listeners[key] = callback;
    }

    addSource(id: string, source: { type: string }) {
      mapState.sources[id] = { type: source.type, setData: () => {} };
    }

    getSource(id: string) {
      return mapState.sources[id];
    }

    addLayer() {}
    addControl() {}
    setPaintProperty() {}
    setFeatureState() {}
    easeTo() {}
    remove() {}
    getZoom() { return 0; }
    getCanvas() { return { style: { cursor: '' } }; }
    queryRenderedFeatures() { return []; }
  },
  NavigationControl: class {},
}));

import { cleanup, render, waitFor } from '@testing-library/react';
import type { ConflictEvent } from './api';
import { ObservationMap2D } from './ObservationMap2D';

const conflictEvent: ConflictEvent = {
  id: 'ucdp-ged:42',
  source_id: 'ucdp-ged',
  external_id: '42',
  relation_id: 'TEST-2025-1',
  dataset_version: '26.1',
  event_date_start: '2025-05-01',
  event_date_end: '2025-05-01',
  country: 'Test country',
  region: 'Test region',
  place: null,
  conflict_name: 'Test conflict',
  type_of_violence: 1,
  code_status: 'Clear',
  date_precision: 1,
  location_precision: 1,
  event_clarity: 1,
  latitude: 34.5,
  longitude: 70.5,
  deaths_estimate_best: 4,
  deaths_estimate_low: 2,
  deaths_estimate_high: 6,
  retrieved_at: '2026-01-01T00:00:00Z',
};

describe('ObservationMap2D', () => {
  beforeEach(() => {
    mapState.listeners = {};
    mapState.sources = {};
  });

  afterEach(cleanup);

  it('selects a country when its boundary is clicked', async () => {
    const onCountrySelect = vi.fn();
    render(
      <ObservationMap2D
        observations={[]}
        selected={null}
        onSelect={vi.fn()}
        selectedCountry={null}
        onCountrySelect={onCountrySelect}
      />,
    );

    await waitFor(() => expect(mapState.listeners['click:country-fills']).toBeDefined());
    mapState.listeners['click:country-fills']({
      features: [{ id: '840', properties: { name: 'United States of America' } }],
      point: {},
      lngLat: { lng: -100, lat: 40 },
    });

    expect(onCountrySelect).toHaveBeenCalledWith('840', 'United States of America');
  });

  it('selects an observation when its marker is clicked', async () => {
    const onSelect = vi.fn();
    render(
      <ObservationMap2D
        observations={[]}
        selected={null}
        onSelect={onSelect}
        selectedCountry={null}
        onCountrySelect={vi.fn()}
      />,
    );

    await waitFor(() => expect(mapState.listeners['click:observation-circles']).toBeDefined());
    mapState.listeners['click:observation-circles']({
      features: [{ properties: { id: 'usgs:abc' } }],
    });

    expect(onSelect).toHaveBeenCalledWith('usgs:abc');
  });

  it('selects an attributed UCDP event from the conflict overlay', async () => {
    const onConflictSelect = vi.fn();
    render(
      <ObservationMap2D
        observations={[]}
        selected={null}
        onSelect={vi.fn()}
        selectedCountry={null}
        onCountrySelect={vi.fn()}
        conflictEvents={[conflictEvent]}
        selectedConflict={null}
        onConflictSelect={onConflictSelect}
      />,
    );

    await waitFor(() => {
      expect(mapState.sources['conflict-events']).toBeDefined();
      expect(mapState.listeners['click:conflict-event-circles']).toBeDefined();
    });
    mapState.listeners['click:conflict-event-circles']({
      features: [{ properties: { id: conflictEvent.id } }],
    });

    expect(onConflictSelect).toHaveBeenCalledWith(conflictEvent.id);
  });
});
