// 영상 요청을 가로채서, 페이지가 텔레그램에서 받은 조각을 브라우저 재생기에 넘겨준다
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => { const m = /\/stream\/([\w-]+)$/.exec(new URL(e.request.url).pathname); if (m) e.respondWith(stream(e, m[1])); });

async function stream(e, id) {
  const r = /bytes=(\d+)-(\d*)/.exec(e.request.headers.get('range') || ''), start = r ? +r[1] : 0, end = r && r[2] ? +r[2] : null;
  const own = e.clientId && await self.clients.get(e.clientId), all = own ? [own] : await self.clients.matchAll({ type: 'window' });
  if (!all.length) return new Response('', { status: 503 });
  const a = await new Promise(done => {
    const t = setTimeout(() => done({ error: 'timeout' }), 120000);
    for (const c of all) { const ch = new MessageChannel(); ch.port1.onmessage = m => { if (m.data.skip) return; clearTimeout(t); done(m.data); }; c.postMessage({ stream: id, start, end }, [ch.port2]); }
  });
  if (a.error) return new Response(a.error, { status: a.error === 'range' ? 416 : 503 });
  return new Response(a.buf, { status: 206, headers: { 'Content-Type': a.type, 'Accept-Ranges': 'bytes', 'Content-Length': String(a.buf.byteLength), 'Content-Range': `bytes ${start}-${start + a.buf.byteLength - 1}/${a.total}`, 'Cache-Control': 'no-store' } });
}
