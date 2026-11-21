import { expect, it } from 'vitest';
import { countriesGeoJson } from './world';

it('provides source-attributed country boundaries with stable IDs for map selection', () => {
  expect(countriesGeoJson.features.length).toBeGreaterThan(150);
  const canada = countriesGeoJson.features.find(country => country.properties.name === 'Canada');
  expect(canada?.id).toBeTruthy();
  expect(canada?.properties.mapId).toBe(canada?.id);
  expect(canada?.geometry.type).toBe('MultiPolygon');
});
