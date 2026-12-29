// 텔레그램에서 목록과 영상 조각을 가져오는 부분. 로그인 정보는 이 기기의 브라우저에만 저장한다
const Cloud = (() => {
  const VIDEO = /\.(mp4|m4v|webm|mov)$/i, hex = b => [...b].map(x => x.toString(16).padStart(2, '0')).join(''), unhex = s => new Uint8Array((s.match(/../g) || []).map(x => parseInt(x, 16)));
  let client = null, floods = 0, up = null; const big = x => TG.bigInt(String(x));

  function make(id, hash, session) {
    const log = new TG.Logger('info'); log.log = (level, msg) => { if (/flood wait/i.test(msg)) floods++; if (level === 'error') console.warn('[telegram]', msg); };
    client = new TG.TelegramClient(new TG.StringSession(session || ''), +id, hash, { connectionRetries: 5, useWSS: true, baseLogger: log, deviceModel: 'MP4 OTT player', systemVersion: 'Web', appVersion: '1', floodSleepThreshold: 60, requestRetries: 3 });
    client.onError = async e => console.warn('[telegram]', e.message);
  }
  const session = () => client.session.save();
  // 저장된 로그인으로 들어간다. 로그인이 끝났으면 true
  async function resume(id, hash, saved) { make(id, hash, saved); await (up = client.connect()); try { await client.invoke(new TG.Api.updates.GetState()); return true; } catch (e) { if (/AUTH|SESSION|USER_DEACTIVATED/.test(e.errorMessage || '')) return false; throw e; } }
  async function login(id, hash, ask) {
    if (client) try { await client.destroy(); } catch { }
    make(id, hash, ''); await client.start({
      phoneNumber: () => ask('phone'), phoneCode: app => ask('code', app), password: hint => ask('password', hint),
      firstAndLastNames: async () => { throw new Error('NO_ACCOUNT'); }, // 새 계정은 만들지 않는다
      onError: async e => ask('error', e)
    }); return session();
  }
  async function logout() { try { await client.invoke(new TG.Api.auth.LogOut()); } finally { try { await client.destroy(); } catch { } client = null; } }

  /* ---------- 목록 ---------- */
  const peerOf = p => p.me ? new TG.Api.InputPeerSelf() : new TG.Api.InputPeerChannel({ channelId: big(p.id), accessHash: big(p.ah) });
  function docOf(m) {
    const d = m.media?.document; if (!d || !d.size) return null; const at = d.attributes || [], v = at.find(a => a.className === 'DocumentAttributeVideo'), fn = at.find(a => a.className === 'DocumentAttributeFilename')?.fileName || '';
    if (at.some(a => /Animated|Sticker/.test(a.className)) || v?.roundMessage) return null;
    const th = (d.thumbs || []).filter(t => /^PhotoSize(Progressive)?$/.test(t.className)).sort((a, b) => b.w - a.w)[0];
    return { mid: m.id, id: String(d.id), ah: String(d.accessHash), fr: hex(d.fileReference), dc: d.dcId, size: Number(String(d.size)), mime: d.mimeType, name: fn, text: (m.message || '').trim(), th: th?.type || '', dur: v?.duration || 0, w: v?.w || 0, h: v?.h || 0, video: /^video\//.test(d.mimeType) || VIDEO.test(fn) };
  }
  // 내가 만든 비공개 채널과 저장한 메시지에서 영상이 있는 것만 고른다
  async function shows(onOne) {
    const peers = [], seen = new Set();
    for await (const d of client.iterDialogs({ limit: 400 })) { const c = d.entity; if (c?.className === 'Channel' && c.creator && !c.username && !c.usernames?.length && !seen.has(String(c.id))) { seen.add(String(c.id)); peers.push({ id: String(c.id), ah: String(c.accessHash), title: c.title, photo: c.photo?.className === 'ChatPhoto' ? { id: String(c.photo.photoId), dc: c.photo.dcId } : null }); } }
    peers.push({ id: 'me', me: true, title: '저장한 메시지', photo: null }); const out = [];
    for (const p of peers) { const docs = await files(p); if (docs.some(d => d.video)) { const s = arrange(p, docs); out.push(s); onOne?.(s, out); } }
    return out;
  }
  async function files(p) {
    const got = new Map();
    for (const filter of [new TG.Api.InputMessagesFilterVideo(), new TG.Api.InputMessagesFilterDocument()]) for await (const m of client.iterMessages(peerOf(p), { limit: 3000, filter })) { const d = docOf(m); if (d) got.set(d.mid, d); }
    return [...got.values()].sort((a, b) => a.mid - b.mid);
  }
  // 설명(없으면 파일 이름)에서 시즌과 회차를 읽는다
  function label(d) {
    const first = d.text.split('\n')[0].trim();
    for (const t of [first, d.name]) { const e = t && Subs.episode(t.normalize('NFC').toLowerCase()); if (e) { const tail = first.replace(/^.*?(s\d{1,2}[ ._-]*e\d{1,3}|\d{1,4}\s*[화회]|e(?:p|pisode)?[ ._-]*\d{1,4})/i, ''); return { s: e.s ?? 1, e: e.e, title: t === first && tail !== first ? tail.replace(/^[\s.:\-–|]+/, '').replace(/\.[a-z0-9]{2,4}$/i, '') : '' }; } }
    return { s: 0, e: 0, title: first || d.name.replace(/\.[^.]*$/, '') || '이름 없는 영상' };
  }
  function arrange(p, docs) {
    const caps = docs.filter(d => Subs.is(d.name)).map(d => ({ ...d, ...label(d) })), eps = docs.filter(d => d.video).map(d => ({ ...d, ...label(d) }));
    for (const v of eps) v.subs = caps.filter(c => v.e && c.e ? v.s === c.s && v.e === c.e : Subs.score(v.title + '.x', c.title + '.x') > 0);
    eps.sort((a, b) => (a.s || 1e3) - (b.s || 1e3) || a.e - b.e || a.mid - b.mid); return { ...p, eps };
  }

  /* ---------- 파일 받기 ---------- */
  const late = (p, ms) => { let t; return Promise.race([p, new Promise((_, no) => t = setTimeout(() => no(new Error('TIMEOUT')), ms))]).finally(() => clearTimeout(t)); };
  async function piece(p, d, offset, limit, thumb = '') {
    let last;
    for (let turn = 0; turn < 6; turn++) {
      try {
        await late(up, 30000); if (!client.connected) await late(client.connect(), 20000); // 앱을 켜자마자 누르거나 오래 쉬었다 돌아왔을 때
        const s = await late(client.getSender(d.dc), 30000), r = await late(client.invokeWithSender(new TG.Api.upload.GetFile({ location: new TG.Api.InputDocumentFileLocation({ id: big(d.id), accessHash: big(d.ah), fileReference: TG.bytes(unhex(d.fr)), thumbSize: thumb }), offset: big(offset), limit, precise: true }), s), 25000);
        if (!r.bytes) throw new Error('NO_BYTES'); return new Uint8Array(r.bytes);
      } catch (e) {
        last = e; const m = e.errorMessage || e.message || '';
        if (/FILE_REFERENCE/.test(m)) await renew(p, d); else if (e.newDc) d.dc = e.newDc; else if (/LOCATION_INVALID|FILE_ID_INVALID/.test(m)) throw e;
        else await new Promise(r => setTimeout(r, 600 * (turn + 1)));
      }
    }
    throw last;
  }
  // 파일 주소는 시간이 지나면 만료되므로 메시지를 다시 읽어 새 주소를 얻는다
  async function renew(p, d) { const [m] = await client.getMessages(peerOf(p), { ids: [d.mid] }), n = m && docOf(m); if (!n) throw new Error('GONE'); d.fr = n.fr; d.ah = n.ah; d.dc = n.dc; }
  async function whole(p, d) { const out = new Uint8Array(d.size); for (let o = 0; o < d.size; o += 524288) out.set(await piece(p, d, o, 524288), o); return out.buffer; }
  // 그림은 한 번 받으면 이 기기에 넣어 둔다
  async function picture(key, get) { const c = await caches.open('ott-pictures'), u = `./picture/${key}`, hit = await c.match(u); if (hit) return URL.createObjectURL(await hit.blob()); const b = new Blob([await get()], { type: 'image/jpeg' }); await c.put(u, new Response(b)); return URL.createObjectURL(b); }
  const thumb = (p, d) => d.th ? picture('t' + d.id, () => piece(p, d, 0, 524288, d.th)) : Promise.resolve('');
  const poster = p => p.photo ? picture('p' + p.photo.id, async () => { const s = await late(client.getSender(p.photo.dc), 30000), r = await client.invokeWithSender(new TG.Api.upload.GetFile({ location: new TG.Api.InputPeerPhotoFileLocation({ peer: peerOf(p), photoId: big(p.photo.id), big: true }), offset: big(0), limit: 524288 }), s); return r.bytes; }) : Promise.resolve('');
  // 로그인 없이 서버와 암호화 연결이 되는지만 본다
  async function probe() { make(1, 'x', ''); const t = performance.now(); try { await late(client.connect(), 25000); let answer = ''; try { await late(client.invoke(new TG.Api.help.GetNearestDc()), 15000); answer = 'ok'; } catch (e) { answer = e.errorMessage || e.message; } return { ms: Math.round(performance.now() - t), answer }; } finally { try { await client.destroy(); } catch { } client = null; } }
  return { resume, login, logout, shows, arrange, label, piece, whole, thumb, poster, probe, get floods() { return floods; }, get on() { return !!client; } };
})();
