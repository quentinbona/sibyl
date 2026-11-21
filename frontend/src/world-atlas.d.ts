declare module 'world-atlas/countries-110m.json' {
  import type { GeometryCollection, Topology } from 'topojson-specification';

  interface CountryProperties {
    name?: string;
  }

  const topology: Topology<{ countries: GeometryCollection<CountryProperties> }>;
  export default topology;
}
