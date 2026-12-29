// 브라우저가 못 푸는 AC-3 소리를 직접 풀어서, 소리만 PCM으로 바뀐 것처럼 보이는 가상 MP4를 만든다.
// 가상 파일 = [원본 그대로(옛 moov는 free로)] [새 moov] [mdat: PCM]. PCM은 재생기가 달라고 할 때마다 그 자리만 만든다
const Dub = (() => {
  const enc = new TextEncoder(), N = 1536, SB = N * 4, PER = 31, dv = b => new DataView(b.buffer, b.byteOffset, b.length);
  const cat = a => { let n = 0; for (const x of a) n += x.length; const o = new Uint8Array(n); n = 0; for (const x of a) { o.set(x, n); n += x.length; } return o; };
  const u32 = (...v) => { const d = new DataView(new ArrayBuffer(v.length * 4)); v.forEach((x, i) => d.setUint32(i * 4, x)); return new Uint8Array(d.buffer); };
  const box = (t, ...p) => { const b = cat(p); return cat([u32(b.length + 8), enc.encode(t), b]); };
  const isAc3 = u => u && u.length > 7 && u[0] === 0x0B && u[1] === 0x77 && u[5] >> 3 <= 10;
  // info: Caps.open의 결과, feed.peek로 원본을 읽는다
  async function make(feed, info) {
    const A = info.A, raw = Caps.all(A.st), rate = [48000, 44100, 32000][(await feed.peek(raw[0].o, 8))[4] >> 6] || 48000, ts = A.ts, slots = new Int32Array(Math.round((raw.at(-1).t) * rate / ts / N) + 1).fill(-1);
    raw.forEach((x, i) => { const k = Math.round(x.t * rate / ts / N); if (k < slots.length) slots[k] = i; }); const n = slots.length;
    const swap = (b, f) => cat(Caps.atoms(b).map(([t, x]) => f(t, x) || box(t, x)));
    const head = base => {
      const chunks = Math.ceil(n / PER), last = n - (chunks - 1) * PER, big = base + n * SB > 0xfffffff0;
      const stsd = box('stsd', u32(0, 1), box('sowt', new Uint8Array([0, 0, 0, 0, 0, 0, 0, 1]), u32(0, 0), new Uint8Array([0, 2, 0, 16, 0, 0, 0, 0]), u32(rate * 65536)));
      const off = new Uint8Array(8 + chunks * (big ? 8 : 4)), O = dv(off); O.setUint32(4, chunks); for (let i = 0; i < chunks; i++) { const p = base + i * PER * SB; if (big) { O.setUint32(8 + i * 8, Math.floor(p / 2 ** 32)); O.setUint32(12 + i * 8, p >>> 0); } else O.setUint32(8 + i * 4, p); }
      const stbl = box('stbl', stsd, box('stts', u32(0, 1, n * N, 1)), box('stsc', last === PER || chunks < 2 ? u32(0, 1, 1, (chunks < 2 ? n : PER) * N, 1) : u32(0, 2, 1, PER * N, 1, chunks, last * N, 1)), box('stsz', u32(0, 4, n * N)), box(big ? 'co64' : 'stco', off));
      const mdhd = x => { const lang = dv(x).getUint16(x[0] ? 32 : 20); return box('mdhd', u32(0, 0, 0, rate, n * N), new Uint8Array([lang >> 8, lang & 255, 0, 0])); };
      const elst = x => { if (x[0] || rate === ts) return null; const c = x.slice(), E = dv(c); for (let i = 0; i < E.getUint32(4); i++) { const p = 12 + i * 12, m = E.getInt32(p); if (m > 0) E.setInt32(p, Math.round(m * rate / ts)); } return box('elst', c); };
      const trak = b => swap(b, (t, x) => t === 'edts' ? box(t, swap(x, (t, x) => t === 'elst' ? elst(x) : null)) : t === 'mdia' ? box(t, swap(x, (t, x) => t === 'mdhd' ? mdhd(x) : t === 'minf' ? box(t, swap(x, (t, x) => t === 'stbl' ? stbl : null)) : null)) : null);
      const moov = box('moov', swap(info.moov, (t, x) => t !== 'trak' ? null : x.byteOffset === A.at ? box(t, trak(x)) : info.vids.includes(x.byteOffset) ? null : new Uint8Array(0)));
      const size = n * SB + 16; return cat([moov, u32(1), enc.encode('mdat'), u32(Math.floor(size / 2 ** 32), size >>> 0)]);
    };
    const S = feed.size; let h = head(S + 5e6), h2 = head(S + h.length); if (h2.length !== h.length) h2 = head(S + h2.length); h = h2; const base = S + h.length, total = base + n * SB;
    // PCM 만들기. 앞 조각과 이어지는 소리라서 순서대로 풀고, 건너뛰면 바로 앞 조각부터 다시 푼다
    let dec = null, next = -1, line = Promise.resolve(); const kept = new Map(), quiet = new Uint8Array(SB);
    const one = async k => {
      const c = kept.get(k); if (c) return c; const go = async j => { const x = j >= 0 && slots[j] >= 0 ? raw[slots[j]] : null; if (!x) return null; const u = await feed.peek(x.o, x.s); try { return isAc3(u) ? Ac3.stereo(dec(u)) : null; } catch { return null; } };
      if (next !== k) { dec = Ac3.decoder(); await go(k - 1); } const p = await go(k); next = k + 1; let out = quiet;
      if (p) { const L = p[0], R = p[1] || L, w = new Int16Array(N * 2); for (let i = 0; i < N; i++) { w[i * 2] = Math.max(-32768, Math.min(32767, Math.round(L[i] * 32767))); w[i * 2 + 1] = Math.max(-32768, Math.min(32767, Math.round(R[i] * 32767))); } out = new Uint8Array(w.buffer); }
      kept.set(k, out); if (kept.size > 700) kept.delete(kept.keys().next().value); return out;
    };
    const pcm = (p, end) => { const run = async () => { const a = Math.floor(p / SB), z = Math.min(n - 1, a + PER * 2 - 1, end === null ? n : Math.floor(end / SB)), o = new Uint8Array((z - a + 1) * SB); for (let k = a; k <= z; k++) o.set(await one(k), (k - a) * SB); return o.slice(p - a * SB, end === null ? o.length : Math.min(o.length, end + 1 - a * SB)).buffer; }, r = line.then(run); line = r.catch(() => { next = -1; }); return r; };
    feed.mask = [info.moovAt];
    return { total, read(s, e) { if (s >= total) return null; if (s < S) return feed.read(s, e === null ? null : Math.min(e, S - 1)); if (s < base) return h.slice(s - S, e === null ? h.length : e + 1 - S).buffer; return pcm(s - base, e === null ? null : Math.min(e, total - 1) - base); } };
  }
  return { make, isAc3 };
})();
