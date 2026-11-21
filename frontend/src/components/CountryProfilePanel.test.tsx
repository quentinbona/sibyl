// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../api', () => ({
  fetchCountryProfile: vi.fn(),
}));

import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { fetchCountryProfile, type CountryProfile } from '../api';
import { CountryProfilePanel } from './CountryProfilePanel';

const profile: CountryProfile = {
  retrieved_at: '2026-01-01T00:02:00Z',
  natural_earth_name: 'United States of America',
  country_code: 'USA',
  country_name: 'United States',
  capital_city: 'Washington D.C.',
  region: 'North America',
  income_level: 'High income',
  source: {
    id: 'world-bank-wdi',
    name: 'World Bank World Development Indicators',
    provider: 'World Bank',
    kind: 'public_dataset',
    provenance: 'World Bank World Development Indicators',
    synthetic_only: false,
    spatial_reference: 'EPSG:4326',
    license_or_access: 'CC BY 4.0',
    attribution: 'World Bank, World Development Indicators, CC BY 4.0',
    retrieval_reference: 'https://api.worldbank.org/v2/',
    refresh_policy: '24-hour in-process cache',
    spatial_coverage: 'Global',
    temporal_coverage: 'Latest annual values',
    access_method: 'Indicators API v2',
    validation_status: 'approved',
    review_notes: 'Attribution required',
    adapter_version: '1.0.0',
  },
  indicators: [{
    id: 'SP.POP.TOTL',
    name: 'Population, total',
    value: 340000000,
    unit: '',
    year: 2024,
  }],
  limitations: ['Values may lag.'],
};

describe('CountryProfilePanel', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('renders sourced indicators and closes the selected profile', async () => {
    vi.mocked(fetchCountryProfile).mockResolvedValue(profile);
    const onClose = vi.fn();
    render(<CountryProfilePanel name="United States of America" onClose={onClose} />);

    expect(await screen.findByText('Population, total')).toBeTruthy();
    expect(screen.getByText('340,000,000')).toBeTruthy();
    expect(screen.getByText(/World Bank, World Development Indicators/)).toBeTruthy();
    screen.getByRole('button', { name: 'Close country profile' }).click();
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  });
});
