// 따로 있는 자막 파일(SRT, SMI, ASS, VTT)을 읽고, 이름으로 영상과 짝을 찾는 부분 (mkvtomp4 변환기와 같은 코드)
const Subs = (() => {
  const EXT = /\.(srt|smi|sami|ass|ssa|vtt)$/i;
  function text(buf) {
    const b = new Uint8Array(buf);
    if (b[0] === 0xFF && b[1] === 0xFE) return new TextDecoder('utf-16le').decode(b);
    if (b[0] === 0xFE && b[1] === 0xFF) return new TextDecoder('utf-16be').decode(b);
    if (b.length > 3 && b[1] === 0 && b[3] === 0) return new TextDecoder('utf-16le').decode(b);
    try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('euc-kr').decode(b); }
  }
  const ENT = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  const plain = s => s.replace(/<[^>]*>/g, '').replace(/&(#?\w+);?/g, (m, e) => e[0] === '#' ? String.fromCodePoint(Math.min(0x10FFFF, +e.slice(1) || 32)) : ENT[e.toLowerCase()] ?? m).replace(/\u00a0/g, ' ').split('\n').map(x => x.trim()).filter(Boolean).join('\n');
  const T = '(?:(\\d+):)?(\\d{1,2}):(\\d{1,2})[.,](\\d{1,3})', ms = (h, m, s, f) => ((+h || 0) * 3600 + +m * 60 + +s) * 1000 + +f.padEnd(3, '0');
  const LINE = new RegExp('^\\s*' + T + '\\s*-->\\s*' + T);

  function srt(s, vtt) {
    const L = s.split('\n'), at = []; L.forEach((x, i) => { const m = LINE.exec(x); if (m) at.push([i, ms(...m.slice(1, 5)), ms(...m.slice(5, 9))]); });
    return at.map(([i, a, b], k) => { let t = L.slice(i + 1, at[k + 1]?.[0]); if (at[k + 1] && /^\s*\d+\s*$/.test(t.at(-1) || '')) t.pop(); if (vtt) { const e = t.findIndex(x => !x.trim()); if (e >= 0) t = t.slice(0, e); } return [a, b - a, plain(t.join('\n').replace(/\{\\[^}]*\}/g, ''))]; });
  }
  function ass(s) {
    let f = null; const out = [];
    for (const l of s.slice(Math.max(0, s.search(/^\[Events\]/mi))).split('\n')) {
      if (/^Format:/i.test(l)) f = l.slice(7).split(',').map(x => x.trim().toLowerCase());
      if (!/^Dialogue:/i.test(l) || !f) continue;
      const p = l.slice(9).split(','), g = n => p[f.indexOf(n)]?.trim() || '', t = x => { const m = new RegExp(T).exec(x); return m ? ms(...m.slice(1, 5)) : NaN; }, a = t(g('start')), b = t(g('end')), body = p.slice(f.length - 1).join(',');
      if (/\{[^}]*\\p[1-9]/.test(body)) continue; // 그림 그리기 명령
      out.push([a, b - a, plain(body.replace(/\{[^}]*\}/g, '').replace(/\\n/gi, '\n').replace(/\\h/g, ' '))]);
    }
    return out;
  }
  function smi(s) {
    const by = new Map();
    for (const part of s.replace(/<!--[\s\S]*?-->/g, '').split(/<SYNC\b/i).slice(1)) {
      const st = /^[^>]*?Start\s*=\s*["']?(-?\d+)/i.exec(part); if (!st) continue; const body = part.slice(part.indexOf('>') + 1).replace(/<\/(body|sami)>[\s\S]*/i, '');
      const ps = body.split(/<P\b/i); if (ps.length === 1) ps.push('>' + body);
      for (const p of ps.slice(1)) { const e = p.indexOf('>'), c = (/Class\s*=\s*["']?([\w-]+)/i.exec(p.slice(0, e))?.[1] || '').toUpperCase(); if (!by.has(c)) by.set(c, []); by.get(c).push([+st[1], plain(p.slice(e + 1).replace(/\s*\n\s*/g, ' ').replace(/<br\s*\/?>/gi, '\n'))]); }
    }
    return [...by].map(([c, l]) => { l.sort((a, b) => a[0] - b[0]); return { cls: c, cues: l.map(([a, t], i) => { const n = l.slice(i + 1, i + 9).find(x => x[0] > a); return [a, n ? n[0] - a : 5000, t]; }) }; });
  }
  function lang(cues, hint) {
    if (/^(ko|kr|한)/i.test(hint)) return 'kor'; if (/^(en|영)/i.test(hint)) return 'eng'; if (/^(ja|jp|일)/i.test(hint)) return 'jpn';
    const s = cues.slice(0, 200).map(c => c[2]).join(''); return (s.match(/[가-힣]/g) || []).length > s.length * .15 ? 'kor' : (s.match(/[ぁ-ヿ]/g) || []).length > s.length * .1 ? 'jpn' : 'und';
  }
  const TAG = /[._ \-[(]+(ko-kr|kor|ko|kr|korean|en-us|eng|en|english|jpn|ja|jp|한글|한국어|영어|일본어|자막|한글자막|default|forced|sdh|cc)[\])]*$/i;
  function parse(name, buf) {
    const s = text(buf).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n'), x = EXT.exec(name)?.[1].toLowerCase(), hint = TAG.exec(name.replace(EXT, ''))?.[1] || '';
    const sets = /<SYNC\b/i.test(s) ? smi(s) : [{ cls: '', cues: /^Dialogue:/mi.test(s) && x !== 'srt' ? ass(s) : srt(s, x === 'vtt') }];
    return sets.map(({ cls, cues }) => { cues = cues.filter(c => c[2] && c[0] >= 0 && c[1] > 0); return { lang: lang(cues, cls || hint), cues }; }).filter(t => t.cues.length);
  }

  /* ---------- 이름 비교 ---------- */
  const base = n => { n = n.normalize('NFC').toLowerCase().replace(/\.[^.]*$/, ''); for (let p; p !== n;) { p = n; n = n.replace(TAG, ''); } return n; };
  const key = s => s.replace(/[^\p{L}\p{N}]+/gu, '');
  function episode(s) {
    let m = /s(\d{1,2})[ ._-]*e(\d{1,3})/.exec(s) || /(?<![a-z0-9])(\d{1,2})x(\d{2,3})(?!\d)/.exec(s); if (m) return { s: +m[1], e: +m[2], t: key(s.slice(0, m.index)) };
    m = /(?<!\d)(\d{1,4})\s*[화회]/.exec(s) || /(?<![a-z0-9])(?:episode|ep|e)[ ._-]*(\d{1,4})(?!\d)/.exec(s) || /\s-\s(\d{1,3})(?![\dp])/.exec(s); return m && { s: null, e: +m[1], t: key(s.slice(0, m.index)) };
  }
  // 3: 이름이 같음, 2: 같은 작품의 같은 회차, 1: 한쪽 이름이 다른 쪽을 포함, 0: 다름, -1: 회차가 다름
  function score(v, s) {
    const a = base(v), b = base(s), x = key(a), y = key(b); if (x && x === y) return 3;
    const p = episode(a), q = episode(b), head = (m, n) => m.startsWith(n) || n.startsWith(m);
    if (p && q) return p.e !== q.e || p.s !== null && q.s !== null && p.s !== q.s ? -1 : head(p.t, q.t) ? 2 : 0;
    const w = n => n.split(/[^\p{L}\p{N}]+/u).filter(Boolean), [k, l] = [w(a), w(b)].sort((m, n) => m.length - n.length); return k.join('').length > 1 && k.every((t, i) => t === l[i]) ? 1 : 0;
  }
  return { is: n => EXT.test(n), parse, score, episode };
})();
