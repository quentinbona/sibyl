// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import * as api from '../api';
import type { ConflictTrendSnapshot } from '../api';
import { ConflictTrends } from './ConflictTrends';

const snapshot: ConflictTrendSnapshot = {
  type: 'conflict_trend_snapshot',
  generated_at: '2026-11-19T10:00:00Z',
  from_year: 2025,
  to_year: 2026,
  series: [{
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
    points: [{ year: 2025, record_count: 25 }, { year: 2026, record_count: 0 }],
  }],
  limitations: ['Counts do not measure event severity.'],
};

describe('ConflictTrends', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('renders source-separated annual counts and applies bounded time filters', async () => {
    const fetchTrends = vi.spyOn(api, 'fetchConflictTrendSnapshot').mockResolvedValue(snapshot);
    render(<ConflictTrends />);

    expect(await screen.findByRole('img', {
      name: 'UCDP Georeferenced Event Dataset 26.1 26.1 records per year',
    })).toBeTruthy();
    expect(screen.getByText('Counts do not measure event severity.')).toBeTruthy();
    const chart = screen.getByRole('img', {
      name: 'UCDP Georeferenced Event Dataset 26.1 26.1 records per year',
    });
    expect(chart.querySelector('title')?.textContent?.replace(/\s+/g, ' ').trim())
      .toBe('2025: 25 source records');

    fireEvent.change(screen.getByLabelText('From year'), { target: { value: '2025' } });
    fireEvent.change(screen.getByLabelText('To year'), { target: { value: '2026' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply range' }));

    await waitFor(() => {
      expect(fetchTrends).toHaveBeenLastCalledWith(
        expect.any(AbortSignal),
        { from_year: 2025, to_year: 2026 },
      );
    });
  });
});
