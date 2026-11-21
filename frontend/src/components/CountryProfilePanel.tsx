import { useEffect, useState } from 'react';
import { fetchCountryProfile, type CountryProfile } from '../api';
import { EmptyState } from './EmptyState';
import { LoadingState } from './LoadingState';
import { Panel } from './Panel';

function formatValue(value: number) {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(value);
}

export function CountryProfilePanel({
  name,
  onClose,
}: {
  name: string;
  onClose: () => void;
}) {
  const [result, setResult] = useState<{
    name: string;
    profile: CountryProfile | null;
    error: string | null;
    loading: boolean;
  }>({ name, profile: null, error: null, loading: true });

  useEffect(() => {
    const abort = new AbortController();
    fetchCountryProfile(abort.signal, name)
      .then(profile => {
        if (!abort.signal.aborted) setResult({ name, profile, error: null, loading: false });
      })
      .catch(reason => {
        if (!abort.signal.aborted) {
          setResult({
            name,
            profile: null,
            error: reason instanceof Error ? reason.message : 'Country profile unavailable',
            loading: false,
          });
        }
      });
    return () => abort.abort();
  }, [name]);
  const current = result.name === name
    ? result
    : { name, profile: null, error: null, loading: true };

  return <Panel className="country-profile" title={name}
    action={<button className="icon-button" onClick={onClose} aria-label="Close country profile">×</button>}>
    {current.loading && <LoadingState label="Loading World Bank indicators" />}
    {current.error && <p className="country-profile__error" role="alert">{current.error}</p>}
    {current.profile && <>
      <p className="country-profile__identity">
        World Bank record: {current.profile.country_name} ({current.profile.country_code})
        {current.profile.capital_city && ` · Capital: ${current.profile.capital_city}`}
      </p>
      <p className="country-profile__map-source">
        Boundary: Natural Earth 1:110m. Its source-dependent depiction is not a universal determination of territorial status.
      </p>
      <dl className="country-profile__context">
        <div><dt>Region</dt><dd>{current.profile.region ?? 'Not reported'}</dd></div>
        <div><dt>Income level</dt><dd>{current.profile.income_level ?? 'Not reported'}</dd></div>
      </dl>
      {current.profile.indicators.length
        ? <div className="country-profile__indicators">
          {current.profile.indicators.map(indicator => (
            <div key={indicator.id}>
              <span>{indicator.name}</span>
              <strong>{formatValue(indicator.value)} {indicator.unit}</strong>
              <small>Latest available year: {indicator.year}</small>
            </div>
          ))}
        </div>
        : <EmptyState title="No indicators returned"
          detail="The World Bank API returned no non-null values for this country." />}
      <p className="country-profile__source">
        {current.profile.source.attribution} · Retrieved {new Date(current.profile.retrieved_at).toLocaleString()}
      </p>
      <ul className="country-profile__limitations">
        {current.profile.limitations.map(limitation => <li key={limitation}>{limitation}</li>)}
      </ul>
    </>}
  </Panel>;
}
