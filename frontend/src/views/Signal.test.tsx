// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../api', () => ({
  fetchNewsSnapshot: vi.fn(),
}));

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { fetchNewsSnapshot, type NewsSnapshot } from '../api';
import { Signal } from './Signal';

const snapshot: NewsSnapshot = {
  type: 'news_snapshot',
  generated_at: '2026-01-01T00:02:00Z',
  query: null,
  source: {
    id: 'gdelt-doc-geopolitical-news',
    name: 'GDELT DOC 2.0 metadata search',
    provider: 'GDELT Project',
    kind: 'public_dataset',
    provenance: 'GDELT Project DOC 2.0',
    synthetic_only: false,
    spatial_reference: 'EPSG:4326',
    license_or_access: 'GDELT terms permit redistribution with attribution',
    attribution: 'GDELT Project',
    retrieval_reference: 'https://api.gdeltproject.org/api/v2/doc/doc',
    refresh_policy: 'At least 15 minutes between requests',
    spatial_coverage: 'Global',
    temporal_coverage: 'Rolling three months',
    access_method: 'HTTPS JSON',
    validation_status: 'approved',
    review_notes: 'Metadata only',
    adapter_version: '1.0.0',
  },
  latest_run: null,
  articles: [{
    id: 'gdelt-doc:1',
    title: 'Reported diplomatic development',
    publisher_url: 'https://publisher.example/report',
    publisher_domain: 'publisher.example',
    source_seen_at: '2026-01-01T00:00:00Z',
    language: 'English',
    source_country: null,
    retrieved_at: '2026-01-01T00:01:00Z',
    provenance: 'GDELT Project DOC 2.0',
  }],
  limitations: ['Publisher reports are not independently verified facts.'],
};

describe('Signal', () => {
  beforeEach(() => {
    vi.mocked(fetchNewsSnapshot).mockResolvedValue(snapshot);
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('renders source-attributed reports and searches captured titles', async () => {
    render(<Signal />);
    const report = await screen.findByRole('link', { name: snapshot.articles[0].title });
    expect(report.getAttribute('href')).toBe(snapshot.articles[0].publisher_url);

    fireEvent.change(screen.getByLabelText('Search titles'), {
      target: { value: 'diplomacy' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));

    await waitFor(() => {
      expect(fetchNewsSnapshot).toHaveBeenLastCalledWith(
        expect.any(AbortSignal),
        'diplomacy',
      );
    });
  });
});
