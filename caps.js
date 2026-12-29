// MP4 안에 든 글자 자막(tx3g)을 읽는다. 브라우저 재생기는 이 자막을 보여 주지 않아서 직접 꺼낸다
const Caps = (() => {
  const dv = b => new DataView(b.buffer, b.byteOffset, b.length), four = (b, i) => String.fromCharCode(...b.subarray(i, i + 4));
  function atoms(b, i = 0) { const r = [], d = dv(b); while (i + 8 <= b.length) { let n = d.getUint32(i), h = 8; if (n === 1 && i + 16 <= b.length) { n = d.getUint32(i + 8) * 2 ** 32 + d.getUint32(i + 12); h = 16; } if (!n) n = b.length - i; if (n < h || i + n > b.length) break; r.push([four(b, i + 4), b.subarray(i + h, i + n)]); i += n; } return r; }
  const kid = (b, ...path) => { for (const k of path) b = b && atoms(b).find(a => a[0] === k)?.[1]; return b || null; };
  const KIND = { avc1: 'H.264', avc3: 'H.264', hvc1: 'H.265', hev1: 'H.265', av01: 'AV1', vp09: 'VP9', mp4v: 'MPEG-4', mp4a: 'AAC', 'ac-3': 'AC-3', 'ec-3': 'E-AC-3', Opus: 'Opus', fLaC: 'FLAC' };
  // 앞에서부터 max개 조각의 자리: {o: 위치, s: 크기}
  function places(st, max) { const z = kid(st, 'stsz'), co = kid(st, 'stco') || kid(st, 'co64'), sc = kid(st, 'stsc'); if (!z || !co || !sc) return []; const Z = dv(z), C = dv(co), S = dv(sc), one = Z.getUint32(4), n = Math.min(max, Z.getUint32(8)), big = !kid(st, 'stco'), r = []; for (let c = 0, q = 0; c < C.getUint32(4) && r.length < n; c++) { while (q + 1 < S.getUint32(4) && S.getUint32(8 + (q + 1) * 12) <= c + 1) q++; let o = big ? C.getUint32(8 + c * 8) * 2 ** 32 + C.getUint32(12 + c * 8) : C.getUint32(8 + c * 4); for (let m = S.getUint32(12 + q * 12); m-- && r.length < n;) { const s = one || Z.getUint32(12 + r.length * 4); r.push({ o, s }); o += s; } } return r; }
  // 모든 조각의 자리와 시각(트랙 시간 단위)
  function all(st) { const l = places(st, Infinity), T = dv(kid(st, 'stts')); let k = 0, at = 0; for (let i = 0; i < T.getUint32(4); i++) for (let m = T.getUint32(8 + i * 8), d = T.getUint32(12 + i * 8); m-- && k < l.length; k++) { l[k].t = at; at += d; } return l; }
  const hex = x => x.toString(16).padStart(2, '0');
  function videoCfg(fmt, x) {
    const c = Object.fromEntries(atoms(x, 78)), X = dv(x), codedWidth = X.getUint16(24), codedHeight = X.getUint16(26), p = c.avcC || c.hvcC; let codec = '', more = '';
    if (/^avc/.test(fmt) && c.avcC) { codec = `avc1.${hex(p[1])}${hex(p[2])}${hex(p[3])}`; more = `sps${p[5] & 31}`; }
    else if (/^h[ve][cv]1/.test(fmt) && c.hvcC) { let f = dv(p).getUint32(2), v = 0; for (let i = 0; i < 32; i++) if (f >>> i & 1) v += 2 ** (31 - i); const k = [...p.subarray(6, 12)]; while (k.length && !k.at(-1)) k.pop(); codec = `hvc1.${['', 'A', 'B', 'C'][p[1] >> 6]}${p[1] & 31}.${v.toString(16)}.${p[1] & 32 ? 'H' : 'L'}${p[12]}${k.map(x => '.' + x.toString(16)).join('')}`; more = `${(p[17] & 7) + 8}bit arr${p[22]}`; }
    return { cfg: codec ? { codec, codedWidth, codedHeight, description: p.slice() } : null, say: `${codec || fmt} ${codedWidth}x${codedHeight} ${more}`.trim() };
  }
  function audioCfg(fmt, x) {
    const X = dv(x), v = X.getUint16(8), ch = X.getUint16(16), rate = X.getUint16(24), c = Object.fromEntries(atoms(x, 28 + (v === 1 ? 16 : v === 2 ? 36 : 0))), b = c.esds; let oti = 0, d = null; if (b) { let i = 4; while (i < b.length) { const tag = b[i++]; let n = 0, k; do { k = b[i++]; n = n << 7 | k & 127; } while (k & 128); if (tag === 3) i += 3; else if (tag === 4) { oti = b[i]; i += 13; } else if (tag === 5) { d = b.slice(i, i + n); break; } else i += n; } }
    return { cfg: oti === 0x40 && d ? { codec: 'mp4a.40.' + (d[0] >> 3), sampleRate: rate, numberOfChannels: ch, description: d } : null, say: `${fmt} ${oti ? hex(oti) : ''} ${rate}Hz ${ch}ch ${d ? [...d].map(hex).join('') : ''}` };
  }
  // 앞부분을 직접 풀어 보고 어디서 막히는지 돌려준다
  async function trial(get, t) {
    if (!t?.cfg) return '검사 못 함'; const D = t.video ? globalThis.VideoDecoder : globalThis.AudioDecoder, K = t.video ? globalThis.EncodedVideoChunk : globalThis.EncodedAudioChunk; if (!D) return '검사 못 함'; let ok = 0, err = '', d;
    try {
      if (!(await D.isConfigSupported(t.cfg)).supported) return '이 기기가 지원하지 않음'; d = new D({ output: f => { ok++; f.close(); }, error: x => err ||= x.message }); d.configure(t.cfg); const l = places(t.st, 60); let i = 0;
      for (const { o, s } of l) { if (err) break; if (s) d.decode(new K({ type: t.video && i ? 'delta' : 'key', timestamp: i * 40000, data: await get(o, s) })); i++; }
      if (!err) await Promise.race([d.flush(), new Promise((_, no) => setTimeout(() => no(new Error('멈춤')), 8000))]);
    } catch (x) { err ||= x.message; } finally { try { d?.close(); } catch { } } return err ? `실패(${ok}개 뒤, ${err.slice(0, 70)})` : `정상(${ok}개)`;
  }
  // get(위치, 길이) → Uint8Array. 돌려주는 값: {video, audio: 코덱 이름, tracks: [{lang, on, list}]}
  async function open(get, size) {
    let p = 0, moov = null, base = 0; for (let i = 0; i < 40 && p + 16 <= size; i++) { const h = await get(p, 16), d = dv(h), t = four(h, 4); let n = d.getUint32(0), k = 8; if (n === 1) { n = d.getUint32(8) * 2 ** 32 + d.getUint32(12); k = 16; } if (!n) n = size - p; if (n < k) break; if (t === 'moov') { if (n < 4e7 && p + n <= size) { moov = await get(p + k, n - k); base = p + k; } break; } p += n; }
    if (!moov) return null; const out = { video: '', audio: '', tracks: [], cut: false, V: null, A: null, hideA: [], hideT: [], vids: [], moov, moovAt: base - 4 }, traks = atoms(moov).filter(a => a[0] === 'trak').map(a => a[1]), chap = new Set(traks.flatMap(b => { const c = kid(b, 'tref', 'chap'); return c ? Array.from({ length: c.length >> 2 }, (_, i) => dv(c).getUint32(i * 4)) : []; })), mv = kid(moov, 'mvhd'), MT = mv ? dv(mv).getUint32(mv[0] ? 20 : 12) || 1 : 1;
    for (const b of traks) {
      const tk = kid(b, 'tkhd'), md = kid(b, 'mdia', 'mdhd'), hd = kid(b, 'mdia', 'hdlr'), st = kid(b, 'mdia', 'minf', 'stbl'), sd = st && kid(st, 'stsd'); if (!tk || !md || !hd || !sd || sd.length < 16) continue;
      const off = kid(st, 'stco'), off8 = kid(st, 'co64'), O = dv(off || off8 || new Uint8Array(8)), cnt = O.getUint32(4); if (cnt) { const x = 8 + (cnt - 1) * (off ? 4 : 8); if ((off ? O.getUint32(x) : O.getUint32(x) * 2 ** 32 + O.getUint32(x + 4)) >= size) out.cut = true; }
      const kind = four(hd, 8), fmt = four(sd, 12); if (kind === 'vide') out.video ||= KIND[fmt] || fmt; if (kind === 'soun') out.audio ||= KIND[fmt] || fmt; const mark = b.byteOffset - moov.byteOffset + base - 4, body = sd.subarray(16); (kind === 'vide' ? [] : kind === 'soun' ? out.hideA : out.hideT).push(mark); try { if (kind === 'vide') out.vids.push(b.byteOffset); if (kind === 'vide' && !out.V) out.V = { ...videoCfg(fmt, body), st, video: true }; if (kind === 'soun' && !out.A) out.A = { ...audioCfg(fmt, body), st, at: b.byteOffset, ts: dv(md).getUint32(md[0] ? 20 : 12) || 1 }; } catch (x) { console.warn(x); } if (fmt !== 'tx3g' || chap.has(dv(tk).getUint32(tk[0] ? 20 : 12))) continue;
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
  return { open, read, trial, all, places, atoms };
})();
