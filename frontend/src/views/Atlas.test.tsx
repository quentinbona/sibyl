// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../Globe', () => ({
  default: ({
    conflictEvents,
    selectedConflict,
    onConflictSelect,
  }: {
    conflictEvents: { id: string }[];
    selectedConflict: string | null;
    onConflictSelect: (id: string) => void;
  }) => <button
    type="button"
    onClick={() => onConflictSelect(conflictEvents[0]?.id ?? '')}
  >
    {selectedConflict ?? `${conflictEvents.length} conflict overlay records`}
  </button>,
}));

vi.mock('../ObservationMap2D', () => ({
  ObservationMap2D: () => <div>2D map</div>,
}));

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import * as api from '../api';
import type { ConflictSnapshot } from '../api';
import { Atlas } from './Atlas';

const snapshot: ConflictSnapshot = {
  type: 'conflict_snapshot',
  generated_at: '2026-11-19T10:00:00Z',
  year: null,
  country: null,
  region: null,
  offset: 0,
  total_count: 419982,
  sources: [{
    source: {
      id: 'ucdp-ged',
      name: 'UCDP Georeferenced Event Dataset 26.1',
      provider: 'Uppsala Conflict Data Program',
      kind: 'public_dataset',
      provenance: 'UCDP GED v26.1',
      synthetic_only: false,
      spatial_reference: 'EPSG:4326',
      license_or_access: 'CC BY 4.0',
      attribution: 'UCDP GED; CC BY 4.0',
      retrieval_reference: 'https://ucdp.uu.se/downloads/ged/ged261-csv.zip',
      refresh_policy: 'Every 30 days',
      spatial_coverage: 'Global',
      temporal_coverage: 'Through 2025',
      access_method: 'Public CSV',
      validation_status: 'approved',
      review_notes: 'Source-coded events',
      adapter_version: '1.0.0',
    },
    dataset_version: '26.1',
    last_successful_retrieved_at: '2026-11-19T09:00:00Z',
    latest_run: null,
  }],
  events: [{
    id: 'ucdp-ged:42',
    source_id: 'ucdp-ged',
    external_id: '42',
    relation_id: 'TEST-2025-1',
    dataset_version: '26.1',
    event_date_start: '2025-05-01',
    event_date_end: '2025-05-01',
    country: 'Test country',
    region: 'Test region',
    place: 'Test place',
    conflict_name: 'Source conflict label',
    type_of_violence: 1,
    code_status: 'Clear',
    date_precision: 1,
    location_precision: 2,
    event_clarity: 1,
    latitude: 34.5,
    longitude: 70.5,
    deaths_estimate_best: 4,
    deaths_estimate_low: 2,
    deaths_estimate_high: 6,
    retrieved_at: '2026-11-19T09:00:00Z',
  }],
  limitations: ['Source data has uncertainty.'],
};

describe('Atlas conflict overlay', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('loads real UCDP events only after enabling the overlay and synchronizes map selection', async () => {
    const fetchConflictSnapshot = vi.spyOn(api, 'fetchConflictSnapshot').mockResolvedValue(snapshot);
    render(<Atlas observations={[]} />);

    expect(fetchConflictSnapshot).not.toHaveBeenCalled();
    fireEvent.click(screen.getByLabelText('UCDP conflict events'));

    await waitFor(() => {
      expect(fetchConflictSnapshot).toHaveBeenCalledWith(expect.any(AbortSignal));
      expect(screen.getByText('1 conflict overlay records')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: '1 conflict overlay records' }));
    expect(await screen.findByText('ucdp-ged:42')).toBeTruthy();
  });
});
