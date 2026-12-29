// 영상을 512KB 조각으로 나눠 받고, 보고 있는 곳보다 앞쪽을 미리 받아 둔다
class Feed {
  static CH = 524288;
  constructor(size, type, read, { ahead = 80, behind = 24, lanes = 4 } = {}) { Object.assign(this, { size, type, load: read, ahead, behind, lanes, got: new Map(), busy: new Map(), head: 0, log: [], closed: false, error: null }); this.count = Math.ceil(size / Feed.CH); }
  // start부터 그 조각의 끝까지 돌려준다. 재생기는 이어서 다음 조각을 또 달라고 한다
  async read(start, end) {
    if (start >= this.size) return null; const i = Math.floor(start / Feed.CH), b = await this.need(i), at = i * Feed.CH;
    const r = b.slice(start - at, Math.min(b.length, end === null ? b.length : end + 1 - at)); for (const m of this.mask || []) for (let k = 0; k < 4; k++) { const x = m + k - start; if (x >= 0 && x < r.length) r[x] = 'free'.charCodeAt(k); } return r.buffer;
  }
  // 재생 위치를 바꾸지 않고 아무 곳이나 읽는다 (안에 든 자막용)
  async peek(o, n) {
    const S = this.side ||= new Map(), at = i => { let p = S.get(i); if (p) S.delete(i); else { const b = this.got.get(i); p = b ? Promise.resolve(b) : this.busy.get(i) || this.take(i); p.catch(() => S.delete(i)); } S.set(i, p); if (S.size > 16) S.delete(S.keys().next().value); return p; };
    const out = new Uint8Array(n), a = Math.floor(o / Feed.CH), z = Math.floor((o + n - 1) / Feed.CH), wait = []; for (let i = a; i <= z; i++) { if (wait.length >= 6) await wait[wait.length - 6]; const p = at(i); p.catch(() => { }); wait.push(p); }
    for (let i = a, p = o; i <= z; i++) { const b = await wait[i - a], s = b.subarray(p - i * Feed.CH, Math.min(b.length, o + n - i * Feed.CH)); if (!s.length) throw new Error('SHORT'); out.set(s, p - o); p += s.length; } return out;
  }
  need(i) { this.head = i; const b = this.got.get(i); this.fill(); return b ? Promise.resolve(b) : this.busy.get(i) || this.take(i); }
  take(i) {
    const t0 = performance.now(), p = this.load(i * Feed.CH, Feed.CH).then(b => { this.busy.delete(i); if (this.closed) return b; this.got.set(i, b); this.error = null; this.log.push([t0, performance.now(), b.length]); if (this.log.length > 24) this.log.shift(); this.trim(); this.fill(); return b; }, e => { this.busy.delete(i); this.error = e; throw e; });
    this.busy.set(i, p); p.catch(() => { }); return p;
  }
  fill() { if (this.closed) return; for (let i = this.head; i < Math.min(this.count, this.head + this.ahead) && this.busy.size < this.lanes; i++) if (!this.got.has(i) && !this.busy.has(i)) this.take(i); }
  trim() { for (const i of this.got.keys()) if (i !== 0 && i !== this.count - 1 && (i < this.head - this.behind || i > this.head + this.ahead)) this.got.delete(i); }
  // 최근에 실제로 받은 속도(Mbps). 쉬고 있던 시간은 빼고 잰다
  get mbps() { if (this.log.length < 3) return 0; let busy = 0, end = 0, n = 0; for (const [a, b, l] of [...this.log].sort((x, y) => x[0] - y[0])) { busy += Math.max(0, b - Math.max(a, end)); end = Math.max(end, b); n += l; } return busy ? n * 8 / busy / 1000 : 0; }
  get ready() { let i = this.head; while (this.got.has(i)) i++; return Math.min(this.size, i * Feed.CH) - this.head * Feed.CH; }
  close() { this.closed = true; this.got.clear(); this.side?.clear(); }
}
