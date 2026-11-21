import { feature } from 'topojson-client';
import topology from 'world-atlas/countries-110m.json';

const countryCollection = feature(topology, topology.objects.countries);

export const countriesGeoJson = {
  type: 'FeatureCollection' as const,
  features: countryCollection.features.flatMap(country => {
  const id = country.id;
  const name = country.properties?.name;
    if (id === undefined || !name || !country.geometry) return [];
    return [{
      ...country,
      id: String(id),
      properties: { ...country.properties, mapId: String(id) },
    }];
  }),
};

export const boundaryAttribution = 'Made with Natural Earth · Admin 0 boundaries, 1:110m';
