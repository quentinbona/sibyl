import { expect,it } from 'vitest';
import { dataLabel,parseConflictSnapshot,parseConflictTrendSnapshot,parseCountryProfile,parseNewsSnapshot,parseSourceCatalog,USGS_SOURCE,parseSnapshot,type Observation } from './api';
const row: Observation={id:'a',title:'Ice',detail:'USGS test',source:USGS_SOURCE,category:'Seismic',latitude:79,longitude:0,observed_at:'2026-01-01T00:00:00Z'};
const sample={type:'snapshot',generated_at:row.observed_at,observations:[row]};
const publicSource={
  id:'gdelt-doc-geopolitical-news',name:'GDELT metadata feed',provider:'GDELT Project',
  kind:'public_dataset',provenance:'GDELT Project DOC 2.0',synthetic_only:false,
  spatial_reference:'EPSG:4326',license_or_access:'Metadata endpoint',
  attribution:'GDELT Project',retrieval_reference:'https://api.gdeltproject.org/api/v2/doc/doc',
  refresh_policy:'At most once every 15 minutes',spatial_coverage:'Global',
  temporal_coverage:'Rolling three months',access_method:'HTTPS JSON',
  validation_status:'approved',review_notes:'Metadata only',adapter_version:'1.0.0',
};
it('reads a timestamped observation snapshot',()=>expect(parseSnapshot(sample)).toEqual(sample));
it('decodes seismic observations',()=>{
  const seismic: Observation={...row,id:'usgs-1',title:'M 5.2 - Test Place',detail:'Test Place',source:USGS_SOURCE,category:'Seismic'};
  expect(parseSnapshot({...sample,observations:[seismic]}).observations[0].category).toBe('Seismic');
  expect(dataLabel([seismic])).toBe('USGS real data');
});
it('rejects synthetic observations',()=>{
  expect(()=>parseSnapshot({...sample,observations:[{...row,source:'SIBYL synthetic dataset'}]})).toThrow();
});
it('validates source metadata and an optional retrieval record',()=>{
  const source={
    id:'usgs-earthquakes',name:'USGS summary feed',provider:'USGS',
    kind:'public_dataset',provenance:USGS_SOURCE,synthetic_only:false,
    spatial_reference:'EPSG:4326',license_or_access:'Public domain',
    attribution:'USGS',retrieval_reference:'https://earthquake.usgs.gov/feed.geojson',
    refresh_policy:null,spatial_coverage:'Global',temporal_coverage:'Past day',
    access_method:'HTTPS GeoJSON',validation_status:'approved',
    review_notes:'Source reviewed',adapter_version:'1.0.0',
  };
  expect(parseSourceCatalog([{source,latest_run:null}])).toEqual([{source,latest_run:null}]);
  expect(()=>parseSourceCatalog([{source,latest_run:{status:'succeeded'}}])).toThrow();
});
it('validates source-attributed public news snapshots and rejects non-HTTPS publisher links',()=>{
  const news={
    type:'news_snapshot',generated_at:'2026-01-01T00:00:00Z',query:null,
    source:publicSource,latest_run:null,
    articles:[{
      id:'gdelt-doc:abc',title:'Reported diplomatic development',
      publisher_url:'https://publisher.example/story',publisher_domain:'publisher.example',
      source_seen_at:'2026-01-01T00:00:00Z',language:'English',source_country:null,
      retrieved_at:'2026-01-01T00:01:00Z',provenance:'GDELT Project DOC 2.0',
    }],
    limitations:['Publisher reports are not verified facts.'],
  };
  expect(parseNewsSnapshot(news)).toEqual(news);
  expect(()=>parseNewsSnapshot({
    ...news,
    articles:[{...news.articles[0],publisher_url:'javascript:alert(1)'}],
  })).toThrow();
});
it('validates source-attributed country indicators and their observation years',()=>{
  const source={...publicSource,id:'world-bank-wdi',name:'World Development Indicators'};
  const profile={
    retrieved_at:'2026-01-01T00:02:00Z',
    natural_earth_name:'United States of America',
    country_code:'USA',
    country_name:'United States',
    capital_city:'Washington D.C.',
    region:'North America',
    income_level:'High income',
    source,
    indicators:[{
      id:'SP.POP.TOTL',name:'Population, total',value:340000000,unit:'',year:2024,
    }],
    limitations:['The observation year is shown.'],
  };
  expect(parseCountryProfile(profile)).toEqual(profile);
  expect(()=>parseCountryProfile({...profile,country_code:'840'})).toThrow();
});
it('validates UCDP conflict events with separate dataset provenance and precision',()=>{
  const gedSource={
    ...publicSource,id:'ucdp-ged',name:'UCDP Georeferenced Event Dataset 26.1',
    provider:'Uppsala Conflict Data Program',provenance:'UCDP Georeferenced Event Dataset v26.1',
    attribution:'UCDP, CC BY 4.0',retrieval_reference:'https://ucdp.uu.se/downloads/ged/ged261-csv.zip',
  };
  const candidateSource={
    ...gedSource,id:'ucdp-candidate-events',name:'UCDP Candidate Events Dataset 26.0.9',
    provenance:'UCDP Candidate Events Dataset v26.0.9',
  };
  const event={
    id:'ucdp-ged:42',source_id:'ucdp-ged',external_id:'42',relation_id:'PAK-2025-1',
    dataset_version:'26.1',event_date_start:'2025-05-01',event_date_end:'2025-05-01',
    country:'Example country',region:'Asia',place:null,conflict_name:'Example conflict',
    type_of_violence:1,code_status:'Clear',date_precision:1,location_precision:2,
    event_clarity:1,latitude:34.5,longitude:70.5,deaths_estimate_best:4,
    deaths_estimate_low:2,deaths_estimate_high:6,retrieved_at:'2026-01-01T00:01:00Z',
  };
  const snapshot={
    type:'conflict_snapshot',generated_at:'2026-01-01T00:02:00Z',year:2025,
    country:null,region:null,offset:0,total_count:1,sources:[
      {source:gedSource,dataset_version:'26.1',last_successful_retrieved_at:null,latest_run:null},
      {source:candidateSource,dataset_version:'26.0.9',last_successful_retrieved_at:null,latest_run:null},
    ],events:[event],limitations:['Candidate records are preliminary.'],
  };
  expect(parseConflictSnapshot(snapshot)).toEqual(snapshot);
  expect(()=>parseConflictSnapshot({
    ...snapshot,
    events:[{...event,latitude:91}],
  })).toThrow();
});
it('validates UCDP trend counts as source-separated nonnegative records',()=>{
  const source={
    ...publicSource,id:'ucdp-ged',name:'UCDP Georeferenced Event Dataset 26.1',
    provider:'Uppsala Conflict Data Program',provenance:'UCDP Georeferenced Event Dataset v26.1',
  };
  const trends={
    type:'conflict_trend_snapshot',generated_at:'2026-01-01T00:02:00Z',
    from_year:2025,to_year:2026,series:[{
      source,dataset_version:'26.1',last_successful_retrieved_at:'2026-01-01T00:01:00Z',
      latest_run:null,points:[{year:2025,record_count:25},{year:2026,record_count:0}],
    }],limitations:['Counts do not measure event severity.'],
  };
  expect(parseConflictTrendSnapshot(trends)).toEqual(trends);
  expect(()=>parseConflictTrendSnapshot({
    ...trends,series:[{...trends.series[0],points:[{year:2026,record_count:-1}]}],
  })).toThrow();
});
it.each([{latitude:91},{longitude:NaN},{category:'Unknown'},{observed_at:'invalid'}])('rejects invalid fields %o',bad=>{
  expect(()=>parseSnapshot({...sample,observations:[{...row,...bad}]})).toThrow();
});
it('rejects an invalid snapshot generated_at timestamp',()=>expect(()=>parseSnapshot({...sample,generated_at:'invalid'})).toThrow());
it('rejects an observation with an invalid observed_at timestamp',()=>expect(()=>parseSnapshot({...sample,observations:[{...row,observed_at:'invalid'}]})).toThrow());
