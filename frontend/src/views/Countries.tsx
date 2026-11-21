import { useState } from 'react';
import { CountryProfilePanel } from '../components/CountryProfilePanel';
import { Panel } from '../components/Panel';
import { boundaryAttribution, countriesGeoJson } from '../world';

const countries = countriesGeoJson.features
  .map(feature => ({
    id: String(feature.properties.mapId),
    name: String(feature.properties.name),
  }))
  .sort((left, right) => left.name.localeCompare(right.name));

export function Countries() {
  const [selectedName, setSelectedName] = useState('');
  const selectedCountry = countries.find(country => country.name === selectedName);

  return <div className="page-content countries">
    <div className="page-heading">
      <div>
        <span className="eyebrow">Political geography and public indicators</span>
        <h1>Countries</h1>
        <p>Browse Natural Earth 1:110m boundary features and retrieve available World Bank indicators on demand.</p>
      </div>
    </div>
    <Panel title="Country selection">
      <label className="countries__selector">
        <span>Select a mapped country or territory</span>
        <select value={selectedName} onChange={event => setSelectedName(event.target.value)}>
          <option value="">Choose from {countries.length} mapped features</option>
          {countries.map(country => <option key={country.id} value={country.name}>
            {country.name}
          </option>)}
        </select>
      </label>
      <p className="countries__attribution">
        {boundaryAttribution}. Boundaries are source-dependent depictions and do not determine
        sovereignty or territorial status.
      </p>
      {!selectedCountry && <p className="table-count">
        Full diplomatic histories and additional country indicators are not yet implemented.
      </p>}
    </Panel>
    {selectedCountry && <CountryProfilePanel
      name={selectedCountry.name}
      onClose={() => setSelectedName('')}
    />}
  </div>;
}
