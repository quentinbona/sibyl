// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../api', () => ({
  fetchConflictSnapshot: vi.fn(),
}));

vi.mock('../components/ConflictMap', () => ({
  ConflictMap: ({ onSelect }: { onSelect: (id: string) => void }) =>
    <button type="button" onClick={() => onSelect('ucdp-ged:42')}>Select mapped event</button>,
}));

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { fetchConflictSnapshot, type ConflictSnapshot } from '../api';
import { Conflicts } from './Conflicts';

const source = {
  id: 'ucdp-ged',
  name: 'UCDP Georeferenced Event Dataset 26.1',
  provider: 'Uppsala Conflict Data Program',
  kind: 'public_dataset' as const,
  provenance: 'UCDP Georeferenced Event Dataset v26.1',
  synthetic_only: false,
  spatial_reference: 'EPSG:4326' as const,
  license_or_access: 'CC BY 4.0',
  attribution: 'UCDP, CC BY 4.0',
  retrieval_reference: 'https://ucdp.uu.se/downloads/ged/ged261-csv.zip',
  refresh_policy: 'Every 30 days',
  spatial_coverage: 'Global',
  temporal_coverage: 'Through 2025',
  access_method: 'Public CSV',
  validation_status: 'approved' as const,
  review_notes: 'Source-coded events',
  adapter_version: '1.0.0',
};

const snapshot: ConflictSnapshot = {
  type: 'conflict_snapshot',
  generated_at: '2026-11-19T10:00:00Z',
  year: null,
  country: null,
  region: null,
  offset: 0,
  total_count: 1,
  sources: [{
    source,
    dataset_version: '26.1',
    last_successful_retrieved_at: '2026-11-19T09:00:00Z',
    latest_run: {
      status: 'succeeded',
      started_at: '2026-11-19T09:00:00Z',
      completed_at: '2026-11-19T09:01:00Z',
      retrieved_at: '2026-11-19T09:00:00Z',
      accepted_count: 1,
      quarantined_count: 0,
      error: null,
    },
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

describe('Conflicts', () => {
  beforeEach(() => {
    vi.mocked(fetchConflictSnapshot).mockResolvedValue(snapshot);
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('shows UCDP provenance, event date, uncertainty codes, and mapped selection', async () => {
    render(<Conflicts />);
    expect(await screen.findByText('Source conflict label')).toBeTruthy();
    expect(screen.getAllByText(/UCDP Georeferenced Event Dataset v26.1/).length).toBeGreaterThan(1);
    expect(screen.getByText(/UCDP-coded death estimate/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Select mapped event' }));

    await waitFor(() => {
      expect(screen.getByText(/precision code 1/)).toBeTruthy();
    });
  });

  it('applies year and geography filters to the source query', async () => {
    render(<Conflicts />);
    await screen.findByText('Source conflict label');
    fireEvent.change(screen.getByLabelText('Year'), { target: { value: '2025' } });
    fireEvent.change(screen.getByLabelText('Country'), { target: { value: 'Test country' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }));

    await waitFor(() => {
      expect(fetchConflictSnapshot).toHaveBeenLastCalledWith(
        expect.any(AbortSignal),
        { year: 2025, country: 'Test country' },
        0,
      );
    });
  });
});
