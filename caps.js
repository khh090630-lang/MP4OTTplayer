// MP4 안에 든 글자 자막(tx3g)을 읽는다. 브라우저 재생기는 이 자막을 보여 주지 않아서 직접 꺼낸다
const Caps = (() => {
  const dv = b => new DataView(b.buffer, b.byteOffset, b.length), four = (b, i) => String.fromCharCode(...b.subarray(i, i + 4));
  function atoms(b, i = 0) { const r = [], d = dv(b); while (i + 8 <= b.length) { let n = d.getUint32(i), h = 8; if (n === 1 && i + 16 <= b.length) { n = d.getUint32(i + 8) * 2 ** 32 + d.getUint32(i + 12); h = 16; } if (!n) n = b.length - i; if (n < h || i + n > b.length) break; r.push([four(b, i + 4), b.subarray(i + h, i + n)]); i += n; } return r; }
  const kid = (b, ...path) => { for (const k of path) b = b && atoms(b).find(a => a[0] === k)?.[1]; return b || null; };
  const KIND = { avc1: 'H.264', avc3: 'H.264', hvc1: 'H.265', hev1: 'H.265', av01: 'AV1', vp09: 'VP9', mp4v: 'MPEG-4', mp4a: 'AAC', 'ac-3': 'AC-3', 'ec-3': 'E-AC-3', Opus: 'Opus', fLaC: 'FLAC' };
  // get(위치, 길이) → Uint8Array. 돌려주는 값: {video, audio: 코덱 이름, tracks: [{lang, on, list}]}
  async function open(get, size) {
    let p = 0, moov = null; for (let i = 0; i < 40 && p + 16 <= size; i++) { const h = await get(p, 16), d = dv(h), t = four(h, 4); let n = d.getUint32(0), k = 8; if (n === 1) { n = d.getUint32(8) * 2 ** 32 + d.getUint32(12); k = 16; } if (!n) n = size - p; if (n < k) break; if (t === 'moov') { if (n < 4e7 && p + n <= size) moov = await get(p + k, n - k); break; } p += n; }
    if (!moov) return null; const out = { video: '', audio: '', tracks: [], cut: false }, traks = atoms(moov).filter(a => a[0] === 'trak').map(a => a[1]), chap = new Set(traks.flatMap(b => { const c = kid(b, 'tref', 'chap'); return c ? Array.from({ length: c.length >> 2 }, (_, i) => dv(c).getUint32(i * 4)) : []; })), mv = kid(moov, 'mvhd'), MT = mv ? dv(mv).getUint32(mv[0] ? 20 : 12) || 1 : 1;
    for (const b of traks) {
      const tk = kid(b, 'tkhd'), md = kid(b, 'mdia', 'mdhd'), hd = kid(b, 'mdia', 'hdlr'), st = kid(b, 'mdia', 'minf', 'stbl'), sd = st && kid(st, 'stsd'); if (!tk || !md || !hd || !sd || sd.length < 16) continue;
      const off = kid(st, 'stco'), off8 = kid(st, 'co64'), O = dv(off || off8 || new Uint8Array(8)), cnt = O.getUint32(4); if (cnt) { const x = 8 + (cnt - 1) * (off ? 4 : 8); if ((off ? O.getUint32(x) : O.getUint32(x) * 2 ** 32 + O.getUint32(x + 4)) >= size) out.cut = true; }
      const kind = four(hd, 8), fmt = four(sd, 12); if (kind === 'vide') out.video ||= KIND[fmt] || fmt; if (kind === 'soun') out.audio ||= KIND[fmt] || fmt; if (fmt !== 'tx3g' || chap.has(dv(tk).getUint32(tk[0] ? 20 : 12))) continue;
      const L = dv(md), lo = md[0] ? 20 : 12, ts = L.getUint32(lo) || 1, lg = L.getUint16(lo + (md[0] ? 12 : 8)), lang = [10, 5, 0].map(k => String.fromCharCode((lg >> k & 31) + 96)).join(''); let wait = 0, shift = 0; const el = kid(b, 'edts', 'elst');
      if (el && !el[0]) { const E = dv(el); for (let i = 0, q = 8; i < E.getUint32(4) && q + 12 <= el.length; i++, q += 12) { const at = E.getInt32(q + 4); if (at < 0) wait += E.getUint32(q); else { shift = at; break; } } }
      const z = kid(st, 'stsz'), co = kid(st, 'stco') || kid(st, 'co64'), sc = kid(st, 'stsc'), tt = kid(st, 'stts'); if (!z || !co || !sc || !tt) continue; const Z = dv(z), C = dv(co), S = dv(sc), T = dv(tt), one = Z.getUint32(4), n = Z.getUint32(8), big = !kid(st, 'stco'), list = []; let k = 0;
      for (let c = 0, q = 0; c < C.getUint32(4) && k < n; c++) { while (q + 1 < S.getUint32(4) && S.getUint32(8 + (q + 1) * 12) <= c + 1) q++; let o = big ? C.getUint32(8 + c * 8) * 2 ** 32 + C.getUint32(12 + c * 8) : C.getUint32(8 + c * 4); for (let m = S.getUint32(12 + q * 12); m-- && k < n; k++) { const s = one || Z.getUint32(12 + k * 4); list.push({ o, s, t: 0, d: 0 }); o += s; } }
      let at = 0; k = 0; for (let i = 0; i < T.getUint32(4); i++) for (let m = T.getUint32(8 + i * 8), d = T.getUint32(12 + i * 8); m-- && k < list.length; k++) { list[k].t = (at - shift) * 1000 / ts + wait * 1000 / MT; list[k].d = d * 1000 / ts; at += d; }
      const words = list.filter(x => x.s > 2); if (words.length) out.tracks.push({ lang, on: !!(tk[3] & 1), list: words });
    }
    return out;
  }
  // 자막 글을 읽어 [[시작ms, 길이ms, 글]]로. 가까이 모인 것은 한 번에 받는다
  async function read(get, t) {
    const l = [...t.list].sort((a, b) => a.o - b.o), out = []; for (let i = 0; i < l.length;) { let j = i; while (j + 1 < l.length && l[j + 1].o + l[j + 1].s - l[i].o < 524288) j++; const a = l[i].o, b = await get(a, l[j].o + l[j].s - a); for (; i <= j; i++) { const u = b.subarray(l[i].o - a, l[i].o - a + l[i].s), n = u[0] << 8 | u[1], x = u.subarray(2, 2 + n), s = (x[0] === 0xFE && x[1] === 0xFF ? new TextDecoder('utf-16be').decode(x.subarray(2)) : new TextDecoder().decode(x)).trim(); if (s) out.push([l[i].t, l[i].d, s]); } }
    return out.sort((a, b) => a[0] - b[0]);
  }
  return { open, read };
})();
