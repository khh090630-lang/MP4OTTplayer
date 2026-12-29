// AC-3(돌비 디지털) 소리를 푸는 부분. ATSC A/52 규격을 보고 만들었다. 브라우저가 AC-3를 못 읽어서 필요하다
const Ac3 = (() => {
  const RATE = [48000, 44100, 32000], NCH = [2, 1, 2, 3, 3, 4, 4, 5];
  const BND = [...Array(28).keys(), 28, 31, 34, 37, 40, 43, 46, 49, 55, 61, 67, 73, 79, 85, 97, 109, 121, 133, 157, 181, 205, 229, 253];
  const MASK = new Uint8Array(256); for (let b = 0; b < 50; b++) for (let i = BND[b]; i < BND[b + 1]; i++) MASK[i] = b;
  const LOGADD = [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2, 1, 1, 1, 1, 2, 1, 1, 2, 1, 1, 2, 1, 1, 2, 1, 2, 2, 1, 2, 2, 1, 2, 2, 2, 2, 2, 2, 2, 2, 2, 3, 2, 3, 3, 3, 3, 3, 3, 4, 4, 4, 5, 5, 6, 6, 8, 8, 11, 14, 19, 32, 46].flatMap((n, i) => Array(n).fill(64 - i)); // 값 64부터 0까지 몇 번씩 나오는지
  const HTH = [1232, 1264, 1408, 1232, 1264, 1408, 1088, 1120, 1200, 1024, 1040, 1104, 992, 992, 1056, 960, 976, 1008, 944, 960, 992, 944, 944, 976, 928, 944, 960, 928, 928, 944, 928, 928, 944, 928, 928, 944, 928, 928, 928, 912, 928, 928, 912, 912, 928, 912, 912, 928, 896, 912, 928, 896, 896, 928, 880, 896, 928, 880, 896, 928, 864, 880, 912, 864, 880, 912, 848, 864, 912, 848, 864, 912, 832, 848, 896, 832, 848, 896, 816, 832, 896, 800, 832, 880, 784, 800, 864, 768, 784, 848, 752, 768, 832, 752, 752, 816, 752, 752, 800, 752, 752, 784, 768, 752, 768, 784, 768, 752, 832, 800, 752, 912, 848, 752, 992, 912, 768, 1056, 992, 784, 1120, 1056, 816, 1168, 1104, 848, 1184, 1184, 960, 1120, 1168, 1040, 1088, 1120, 1136, 1088, 1088, 1184, 1312, 1152, 1120, 2048, 1584, 1088, 2112, 2112, 1104, 2112, 2112, 1248];
  const BAP = [0, 1, 1, 1, 1, 1, 2, 2, 3, 3, 3, 4, 4, 5, 5, 6, 6, 6, 6, 7, 7, 7, 7, 8, 8, 8, 8, 9, 9, 9, 9, 10, 10, 10, 10, 11, 11, 11, 11, 12, 12, 12, 12, 13, 13, 13, 13, 14, 14, 14, 14, 14, 14, 14, 14, 15, 15, 15, 15, 15, 15, 15, 15, 15];
  const QBITS = [0, 0, 0, 3, 0, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 16];
  const SDEC = [15, 17, 19, 21], FDEC = [63, 83, 103, 123], SGAIN = [0x540, 0x4d8, 0x478, 0x410], DBPB = [0, 0x700, 0x900, 0xb00], FLOOR = [0x2f0, 0x2b0, 0x270, 0x230, 0x1f0, 0x170, 0xf0, -2048];
  const POW = Float64Array.from({ length: 64 }, (_, i) => 2 ** -i), CMIX = [.7071, .5946, .5, .5946], SMIX = [.7071, .5, 0, .5];
  // 창 함수(KBD, alpha 5)와 IMDCT 준비
  const WIN = (() => { const bes = x => { let s = 1, t = 1; for (let k = 1; k < 60; k++) { t *= (x / 2 / k) ** 2; s += t; } return s; }, k = Array.from({ length: 257 }, (_, i) => bes(Math.PI * 5 * Math.sqrt(1 - (2 * i / 256 - 1) ** 2))), sum = k.reduce((a, b) => a + b); let c = 0; return Float64Array.from({ length: 256 }, (_, i) => Math.sqrt((c += k[i]) / sum)); })();
  const fftOf = n => {
    const rev = new Uint8Array(n), co = new Float64Array(n / 2), si = new Float64Array(n / 2), bits = Math.log2(n);
    for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) if (i >> b & 1) r |= 1 << bits - 1 - b; rev[i] = r; } for (let i = 0; i < n / 2; i++) { co[i] = Math.cos(2 * Math.PI * i / n); si[i] = Math.sin(2 * Math.PI * i / n); }
    return (re, im) => {
      for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
      for (let s = 2; s <= n; s *= 2) { const h = s / 2, st = n / s; for (let i = 0; i < n; i += s) for (let k = 0; k < h; k++) { const c = co[k * st], d = si[k * st], a = i + k, b = a + h, x = re[b] * c - im[b] * d, y = re[b] * d + im[b] * c; re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y; } }
    };
  };
  const twid = (n, d) => [Float64Array.from({ length: n }, (_, k) => -Math.cos(2 * Math.PI * (8 * k + 1) / d)), Float64Array.from({ length: n }, (_, k) => -Math.sin(2 * Math.PI * (8 * k + 1) / d))];
  const F128 = fftOf(128), F64 = fftOf(64), [C1, S1] = twid(128, 4096), [C2, S2] = twid(64, 2048);
  const half = (X, off, step, n, C, S, F, re, im) => { for (let k = 0; k < n; k++) { const a = X[off + step * (2 * n - 2 * k - 1)], b = X[off + step * 2 * k]; re[k] = a * C[k] - b * S[k]; im[k] = a * S[k] + b * C[k]; } F(re, im); for (let k = 0; k < n; k++) { const a = re[k], b = im[k]; re[k] = a * C[k] - b * S[k]; im[k] = a * S[k] + b * C[k]; } };
  const r1 = new Float64Array(128), i1 = new Float64Array(128), r2 = new Float64Array(64), i2 = new Float64Array(64), w = WIN;
  function imdct(X, short, delay, out, at) {
    const x = imdct.x ||= new Float64Array(512);
    if (!short) { half(X, 0, 1, 128, C1, S1, F128, r1, i1); for (let n = 0; n < 64; n++) { x[2 * n] = -i1[64 + n] * w[2 * n]; x[2 * n + 1] = r1[63 - n] * w[2 * n + 1]; x[128 + 2 * n] = -r1[n] * w[128 + 2 * n]; x[129 + 2 * n] = i1[127 - n] * w[129 + 2 * n]; x[256 + 2 * n] = -r1[64 + n] * w[255 - 2 * n]; x[257 + 2 * n] = i1[63 - n] * w[254 - 2 * n]; x[384 + 2 * n] = i1[n] * w[127 - 2 * n]; x[385 + 2 * n] = -r1[127 - n] * w[126 - 2 * n]; } }
    else { half(X, 0, 2, 64, C2, S2, F64, r1, i1); half(X, 1, 2, 64, C2, S2, F64, r2, i2); for (let n = 0; n < 64; n++) { x[2 * n] = -i1[n] * w[2 * n]; x[2 * n + 1] = r1[63 - n] * w[2 * n + 1]; x[128 + 2 * n] = -r1[n] * w[128 + 2 * n]; x[129 + 2 * n] = i1[63 - n] * w[129 + 2 * n]; x[256 + 2 * n] = -r2[n] * w[255 - 2 * n]; x[257 + 2 * n] = i2[63 - n] * w[254 - 2 * n]; x[384 + 2 * n] = i2[n] * w[127 - 2 * n]; x[385 + 2 * n] = -r2[63 - n] * w[126 - 2 * n]; } }
    for (let n = 0; n < 256; n++) { out[at + n] = 2 * (x[n] + delay[n]); delay[n] = x[256 + n]; }
  }

  // 돌려주는 decode(프레임): {rate, acmod, lfe, ch: 채널별 1536개, cmix, smix} — 순서는 규격대로 (예: L C R Ls Rs LFE)
  function decoder() {
    const delay = Array.from({ length: 6 }, () => new Float64Array(256)), exps = Array.from({ length: 7 }, () => new Uint8Array(256)), baps = Array.from({ length: 7 }, () => new Uint8Array(256)), co = Array.from({ length: 6 }, () => new Float64Array(256)), cpl = new Float64Array(256), psd = new Int32Array(256), bpsd = new Int32Array(50), mask = new Int32Array(50); let seed = 1;
    const CPL = 6, LFE = 5, rnd = () => { seed = Math.imul(seed, 1664525) + 1013904223 | 0; return seed / 2 ** 31 * .7071; };
    return function decode(b) {
      if (b[0] !== 0x0B || b[1] !== 0x77) throw new Error('ac3 sync'); let p = 32; const end = b.length * 8;
      const g = n => { if (p + n > end) throw new Error('ac3 short'); let v = 0; while (n > 0) { const o = p & 7, t = Math.min(8 - o, n); v = v << t | (b[p >> 3] >> 8 - o - t & (1 << t) - 1); p += t; n -= t; } return v; };
      const fs = g(2); g(6); const bsid = g(5); if (fs === 3 || bsid > 10) throw new Error('ac3 bsid ' + bsid); g(3);
      const ac = g(3), nf = NCH[ac]; let cm = 0, sm = 0; if (ac & 1 && ac !== 1) cm = CMIX[g(2)]; if (ac & 4) sm = SMIX[g(2)]; if (ac === 2) g(2); const lfe = g(1);
      for (let i = 0; i < (ac ? 1 : 2); i++) { g(5); if (g(1)) g(8); if (g(1)) g(8); if (g(1)) g(7); } g(2); if (g(1)) g(14); if (g(1)) g(14); if (g(1)) { let n = g(6) + 1; while (n--) g(8); }
      const out = Array.from({ length: nf + lfe }, () => new Float32Array(1536)), chans = [...Array(nf).keys()], rate = RATE[fs] >> Math.max(0, bsid - 8);
      let cplin = 0, inc = [], phs = 0, cb = 0, ce = 0, bstruct = [], nb = 0, cplco = [[], [], [], [], []], phf = [], rem = [0, 0, 0, 0], endm = [0, 0, 0, 0, 0, 7, 0], startm = 0, ba = null, csnr = 0, fsnr = [0, 0, 0, 0, 0, 0, 0], fgain = [0, 0, 0, 0, 0, 0, 0], fleak = 0, sleak = 0, gain = [1, 1], dba = Array(7).fill(null);
      const readExp = (c, str, n, from, abs) => { const e = exps[c], rep = [0, 1, 2, 4][str]; let v = abs, i = from; while (n--) { let q = g(7); const m = [Math.floor(q / 25), Math.floor(q / 5) % 5, q % 5]; for (const d of m) { v += d - 2; if (v < 0 || v > 24) throw new Error('ac3 exp'); for (let k = 0; k < rep; k++) if (i < 256) e[i++] = v; } } };
      const alloc = (c, s, e) => {
        const x = exps[c], bp = baps[c]; if (!csnr && !fsnr.some((v, i) => v && (i < nf || i === LFE && lfe || i === CPL && cplin))) { bp.fill(0); return; }
        for (let i = s; i < e; i++) psd[i] = 3072 - (x[i] << 7);
        const b0 = MASK[s], b1 = MASK[e - 1] + 1; for (let j = b0, i = s; j < b1; j++) { const l = Math.min(BND[j + 1], e); let v = psd[i++]; for (; i < l; i++) { const d = v - psd[i], a = LOGADD[Math.min(Math.abs(d) >> 1, 255)]; v = d >= 0 ? v + a : psd[i] + a; } bpsd[j] = v; }
        const sd = SDEC[ba[0]], fd = FDEC[ba[1]], sg = SGAIN[ba[2]], knee = DBPB[ba[3]], fl = FLOOR[ba[4]], fg = (fgain[c] + 1) << 7; let low = 0, fk = 0, sk = 0, j = b0; const P = bpsd;
        const lc = j => { const a = P[j], z = P[j + 1]; if (j < 7) { if (a + 256 === z) low = 384; else if (a > z) low = Math.max(0, low - 64); } else if (j < 20) { if (a + 256 === z) low = 320; else if (a > z) low = Math.max(0, low - 64); } else low = Math.max(0, low - 128); };
        if (b0 === 0) {
          lc(0); mask[0] = P[0] - fg - low; lc(1); mask[1] = P[1] - fg - low; let bg = 7;
          for (j = 2; j < 7; j++) { const ok = b1 !== 7 || j !== 6; if (ok) lc(j); fk = P[j] - fg; sk = P[j] - sg; mask[j] = fk - low; if (ok && P[j] <= P[j + 1]) { bg = j + 1; break; } }
          for (j = bg; j < Math.min(b1, 22); j++) { if (b1 !== 7 || j !== 6) lc(j); fk = Math.max(fk - fd, P[j] - fg); sk = Math.max(sk - sd, P[j] - sg); mask[j] = Math.max(fk - low, sk); } j = 22;
        } else { fk = (fleak << 8) + 768; sk = (sleak << 8) + 768; }
        for (; j < b1; j++) { fk = Math.max(fk - fd, P[j] - fg); sk = Math.max(sk - sd, P[j] - sg); mask[j] = Math.max(fk, sk); }
        for (j = b0; j < b1; j++) { if (P[j] < knee) mask[j] += knee - P[j] >> 2; mask[j] = Math.max(mask[j], HTH[j * 3 + fs]); }
        if (dba[c]) { let q = b0; for (const [o, l, a] of dba[c]) { q += o; const d = a >= 4 ? a - 3 << 7 : a - 4 << 7; for (let k = 0; k < l && q < 50; k++) mask[q++] += d; } }
        const snr = ((csnr - 15 << 4) + fsnr[c]) << 2; for (let i = s, j = b0; i < e; j++) { const l = Math.min(BND[j + 1], e), m = (Math.max(0, mask[j] - snr - fl) & 0x1fe0) + fl; for (; i < l; i++) bp[i] = BAP[Math.max(0, Math.min(63, psd[i] - m >> 5))]; }
      };
      for (let blk = 0; blk < 6; blk++) {
        const sw = chans.map(() => g(1)), dith = chans.map(() => g(1)); for (let i = 0; i < (ac ? 1 : 2); i++) if (g(1)) { const d = g(8); gain[i] = (d & 31 | 32) * 2 ** ((d << 24 >> 29) - 5); }
        if (g(1)) { cplin = g(1); inc = []; if (cplin) { inc = chans.map(() => g(1)); phs = ac === 2 ? g(1) : 0; cb = g(4); ce = g(4); const n = 3 + ce - cb; if (n < 1) throw new Error('ac3 cpl'); startm = 37 + 12 * cb; endm[CPL] = 37 + 12 * (ce + 3); bstruct = [0]; nb = 1; for (let i = 1; i < n; i++) { if (!g(1)) nb++; bstruct.push(nb - 1); } } }
        else if (!blk) throw new Error('ac3 blk0');
        if (cplin) { let any = 0; for (const c of chans) if (inc[c] && g(1)) { any = 1; const m = 3 * g(2); for (let i = 0; i < nb; i++) { const e = g(4), q = g(4); cplco[c][i] = (e === 15 ? q / 16 : (q + 16) / 32) * 2 ** -(e + m) * 8; } } if (ac === 2 && phs && any) for (let i = 0; i < nb; i++) phf[i] = g(1); }
        if (ac === 2 && g(1)) { const n = !cplin || cb > 2 ? 4 : cb > 0 ? 3 : 2; rem = [0, 0, 0, 0]; for (let i = 0; i < n; i++) rem[i] = g(1); }
        const cs = cplin ? g(2) : 0, str = chans.map(() => g(2)), ls = lfe ? g(1) : 0;
        for (const c of chans) if (str[c]) { if (inc[c]) endm[c] = startm; else { const bw = g(6); if (bw > 60) throw new Error('ac3 bw'); endm[c] = 37 + 3 * (bw + 12); } }
        if (cs) { const a = g(4) << 1; readExp(CPL, cs, (endm[CPL] - startm) / (3 << cs - 1), startm, a); }
        for (const c of chans) if (str[c]) { const a = g(4), z = endm[c]; exps[c][0] = a; readExp(c, str[c], str[c] === 1 ? Math.floor((z - 1) / 3) : str[c] === 2 ? Math.floor((z + 2) / 6) : Math.floor((z + 8) / 12), 1, a); g(2); }
        if (ls) { const a = g(4); exps[LFE][0] = a; readExp(LFE, 1, 2, 1, a); }
        if (g(1)) ba = [g(2), g(2), g(2), g(2), g(3)];
        if (g(1)) { csnr = g(6); if (cplin) { fsnr[CPL] = g(4); fgain[CPL] = g(3); } for (const c of chans) { fsnr[c] = g(4); fgain[c] = g(3); } if (lfe) { fsnr[LFE] = g(4); fgain[LFE] = g(3); } }
        if (cplin && g(1)) { fleak = g(3); sleak = g(3); }
        if (g(1)) { const ord = [...(cplin ? [CPL] : []), ...chans], e = ord.map(() => g(2)); ord.forEach((c, i) => { if (e[i] === 1) { const n = g(3) + 1; dba[c] = Array.from({ length: n }, () => [g(5), g(4), g(3)]); } else if (e[i] === 2) dba[c] = null; }); }
        if (g(1)) { const n = g(9); p += n * 8; }
        for (const c of chans) alloc(c, 0, endm[c]); if (cplin) alloc(CPL, startm, endm[CPL]); if (lfe) alloc(LFE, 0, 7);
        // 가수(mantissa) 읽기: 묶음 부호는 블록 안에서 채널을 넘어 이어진다
        let q1 = [], q2 = [], q4 = [];
        const mant = (c, s, e, dst, d) => { const bp = baps[c], x = exps[c]; for (let i = s; i < e; i++) { let v; switch (bp[i]) {
          case 0: v = d ? rnd() : 0; break;
          case 1: if (!q1.length) { const k = g(5); q1 = [k % 3, Math.floor(k / 3) % 3, Math.floor(k / 9)]; } v = (q1.pop() * 2 - 2) / 3; break;
          case 2: if (!q2.length) { const k = g(7); q2 = [k % 5, Math.floor(k / 5) % 5, Math.floor(k / 25)]; } v = (q2.pop() * 2 - 4) / 5; break;
          case 3: v = (g(3) * 2 - 6) / 7; break;
          case 4: if (!q4.length) { const k = g(7); q4 = [k % 11, Math.floor(k / 11)]; } v = (q4.pop() * 2 - 10) / 11; break;
          case 5: v = (g(4) * 2 - 14) / 15; break;
          default: { const n = QBITS[bp[i]]; v = (g(n) << 32 - n >> 32 - n) / (1 << n - 1); } } dst[i] = v * POW[x[i]]; } };
        let got = false;
        for (const c of chans) { co[c].fill(0); mant(c, 0, endm[c], co[c], dith[c]); if (cplin && inc[c] && !got) { got = true; mant(CPL, startm, endm[CPL], cpl, 0); } }
        if (lfe) { co[LFE].fill(0); mant(LFE, 0, 7, co[LFE], 0); }
        if (cplin) for (const c of chans) if (inc[c]) for (let i = startm; i < endm[CPL]; i++) { const bn = bstruct[Math.floor((i - startm) / 12)]; let v = baps[CPL][i] ? cpl[i] : dith[c] ? rnd() * POW[exps[CPL][i]] : 0; v *= cplco[c][bn]; if (c === 1 && phs && phf[bn]) v = -v; co[c][i] = v; }
        if (ac === 2) { const lim = Math.min(endm[0], endm[1]), R = [13, 25, 37, 61, 253]; for (let k = 0; k < 4; k++) if (rem[k]) for (let i = R[k]; i < Math.min(R[k + 1], lim); i++) { const a = co[0][i], z = co[1][i]; co[0][i] = a + z; co[1][i] = a - z; } }
        for (const c of chans) { const k = gain[ac ? 0 : c]; if (k !== 1) for (let i = 0; i < 253; i++) co[c][i] *= k; imdct(co[c], sw[c], delay[c], out[c], blk * 256); }
        if (lfe) { if (gain[0] !== 1) for (let i = 0; i < 7; i++) co[LFE][i] *= gain[0]; imdct(co[LFE], 0, delay[LFE], out[nf], blk * 256); }
      }
      return { rate, acmod: ac, lfe, ch: out, cm, sm };
    };
  }
  // 5.1채널을 스테레오로 합친다. 대사(가운데)가 묻히지 않게 규격의 비율을 쓴다
  function stereo(f) {
    const { ch, acmod: a, cm, sm } = f, n = 1536; if (a === 1) return [ch[0]]; if (a === 2 || a === 0) return [ch[0], ch[1]];
    const ctr = a & 1, L = ch[0], C = ctr ? ch[1] : null, R = ch[ctr + 1], s1 = a & 4 ? ch[ctr + 2] : null, s2 = a >= 6 ? ch[ctr + 3] : s1, k = .75, lim = v => { const m = Math.abs(v); return m <= .8 ? v : Math.sign(v) * (.8 + .2 * Math.tanh((m - .8) / .2)); }, l = new Float32Array(n), r = new Float32Array(n);
    for (let i = 0; i < n; i++) { const c = C ? C[i] * cm : 0; l[i] = lim((L[i] + c + (s1 ? s1[i] * sm : 0)) * k); r[i] = lim((R[i] + c + (s2 ? s2[i] * sm : 0)) * k); } return [l, r];
  }
  return { decoder, stereo };
})();
