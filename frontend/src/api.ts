export const categories = ['Ocean','Weather','Cryosphere'] as const;
export type Category = typeof categories[number];
export interface Observation {
  id:string; title:string; category:Category; detail:string; latitude:number; longitude:number;
  observed_at:string; source:string;
}
export interface Snapshot { type:'snapshot'; generated_at:string; observations:Observation[] }
const timestamp = (v:unknown) => typeof v === 'string' && Number.isFinite(Date.parse(v));
function observation(v:unknown): v is Observation {
  if (!v || typeof v !== 'object') return false;
  const r = v as Record<string,unknown>;
  return ['id','title','detail','source'].every(k=>typeof r[k]==='string') &&
    categories.includes(r.category as Category) && timestamp(r.observed_at) &&
    typeof r.latitude==='number' && Math.abs(r.latitude)<=90 &&
    typeof r.longitude==='number' && Math.abs(r.longitude)<=180;
}
export function parseSnapshot(input:unknown):Snapshot {
  const data = input as Partial<Snapshot> | null;
  if (data?.type !== 'snapshot' || !timestamp(data.generated_at) || !Array.isArray(data.observations) ||
      !data.observations.every(observation)) throw new Error('Invalid observation response');
  return data as Snapshot;
}
export async function fetchSnapshot(signal:AbortSignal) {
  const res = await fetch('/api/observations',{signal});
  if (!res.ok) throw new Error('Observation service unavailable');
  return parseSnapshot(await res.json());
}
