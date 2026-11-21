// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import * as api from '../api';
import type { ConflictSnapshot } from '../api';
import { Nexus } from './Nexus';

const source = {
  id: 'ucdp-ged',
  name: 'UCDP Georeferenced Event Dataset 26.1',
  provider: 'Uppsala Conflict Data Program',
  kind: 'public_dataset' as const,
  provenance: 'UCDP GED v26.1',
  synthetic_only: false,
  spatial_reference: 'EPSG:4326' as const,
  license_or_access: 'CC BY 4.0',
  attribution: 'UCDP GED; CC BY 4.0',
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

describe('Nexus', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('builds a provenance-linked graph and exposes the selected source record', async () => {
    const fetchConflicts = vi.spyOn(api, 'fetchConflictSnapshot').mockResolvedValue(snapshot);
    render(<Nexus />);

    expect(await screen.findByRole('group', {
      name: 'UCDP source to event, country, and conflict-relation graph',
    })).toBeTruthy();
    expect(screen.getByText(/Links reflect UCDP-coded fields/)).toBeTruthy();
    expect(fetchConflicts).toHaveBeenCalledWith(expect.any(AbortSignal), {}, 0, 25);
    expect(await screen.findByText(/date precision 1/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Source record' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Select event 42 in Test country' }));
    await waitFor(() => expect(screen.getByText(/date precision 1/)).toBeTruthy());
  });

  it('applies country, source, and year filters and pages through matching records', async () => {
    const fetchConflicts = vi.spyOn(api, 'fetchConflictSnapshot')
      .mockResolvedValue({ ...snapshot, total_count: 30 });
    render(<Nexus />);

    await screen.findByRole('group', {
      name: 'UCDP source to event, country, and conflict-relation graph',
    });
    fireEvent.change(screen.getByLabelText('Country contains'), { target: { value: 'Test' } });
    fireEvent.change(screen.getByLabelText('Source dataset'), { target: { value: 'ucdp-ged' } });
    fireEvent.change(screen.getByLabelText('Event-start year'), { target: { value: '2025' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }));

    await waitFor(() => expect(fetchConflicts).toHaveBeenLastCalledWith(
      expect.any(AbortSignal),
      { year: 2025, country: 'Test', source_id: 'ucdp-ged' },
      0,
      25,
    ));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(fetchConflicts).toHaveBeenLastCalledWith(
      expect.any(AbortSignal),
      { year: 2025, country: 'Test', source_id: 'ucdp-ged' },
      25,
      25,
    ));
  });
});
