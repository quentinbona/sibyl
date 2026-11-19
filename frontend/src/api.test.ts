import { expect,it } from 'vitest';
import {parseSnapshot} from './api';
const row={id:'a',title:'Ice',detail:'Synthetic',source:'Fixture',category:'Cryosphere',latitude:79,longitude:0,observed_at:'2026-01-01T00:00:00Z'};
const sample={type:'snapshot',generated_at:row.observed_at,observations:[row]};
it('reads a timestamped observation snapshot',()=>expect(parseSnapshot(sample)).toEqual(sample));
it.each([{latitude:91},{longitude:NaN},{category:'Unknown'},{observed_at:'invalid'}])('rejects invalid fields %o',bad=>{
  expect(()=>parseSnapshot({...sample,observations:[{...row,...bad}]})).toThrow();
});
it('rejects an invalid snapshot generated_at timestamp',()=>expect(()=>parseSnapshot({...sample,generated_at:'invalid'})).toThrow());
