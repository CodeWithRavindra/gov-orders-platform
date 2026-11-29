import {bus} from '@/lib/events';
export const dynamic='force-dynamic';
export function GET(req){const enc=new TextEncoder();let off;
 const stream=new ReadableStream({start(c){const send=d=>c.enqueue(enc.encode(`data: ${JSON.stringify(d)}\n\n`));bus.on('pub',send);
  const ping=setInterval(()=>c.enqueue(enc.encode(': ping\n\n')),25000);off=()=>{bus.off('pub',send);clearInterval(ping)};req.signal.addEventListener('abort',off)},cancel(){off&&off()}});
 return new Response(stream,{headers:{'Content-Type':'text/event-stream','Cache-Control':'no-cache, no-transform',Connection:'keep-alive'}})}
