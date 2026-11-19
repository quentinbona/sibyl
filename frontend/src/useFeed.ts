import { useEffect, useState } from 'react';
import { fetchSnapshot, parseSnapshot, type Snapshot } from './api';

export function useFeed() {
  const [data,setData] = useState<Snapshot|null>(null);
  const [status,setStatus] = useState('Connecting');
  useEffect(()=>{
    const abort = new AbortController();
    let socket: WebSocket, timer: ReturnType<typeof setTimeout>, delay = 1000;
    function receive(next:Snapshot) {
      if (!abort.signal.aborted) setData(old=>old && Date.parse(old.generated_at)>Date.parse(next.generated_at)?old:next);
    }
    function connect() {
      socket = new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host+'/api/stream');
      socket.onmessage = event=>{
        try { receive(parseSnapshot(JSON.parse(event.data))); setStatus('Connected'); delay=1000; }
        catch { socket.close(); }
      };
      socket.onclose = ()=>{
        if (abort.signal.aborted) return;
        setStatus('Reconnecting');
        timer=setTimeout(connect,delay);
        delay=Math.min(delay*2,15000);
      };
    }
    fetchSnapshot(abort.signal).then(receive).catch(()=>{});
    connect();
    return ()=>{abort.abort(); clearTimeout(timer); socket.close()};
  },[]);
  return {data,status};
}
