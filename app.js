{
const $ = i => document.getElementById(i), show = (e, on) => { (typeof e === 'string' ? $(e) : e).hidden = !on; };
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };
const DB = { get(k, d) { try { return JSON.parse(localStorage.getItem('ott.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('ott.' + k, JSON.stringify(v)); } catch { } }, del(k) { try { localStorage.removeItem('ott.' + k); } catch { } } };
const clock = s => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, p = n => String(n).padStart(2, '0'); return h ? `${h}:${p(m)}:${p(s % 60)}` : `${m}:${p(s % 60)}`; };
let shows = [], seen = DB.get('seen', {}), local = null;
const keyOf = (s, d) => s.id + ':' + d.mid, epName = d => d.e ? `${d.many ? `시즌 ${d.s}, ` : ''}${d.e}화` : d.title || '영상', full = d => d.e ? epName(d) + (d.title ? ` · ${d.title}` : '') : epName(d);
const page = id => { for (const p of ['setup', 'home', 'show']) show(p, p === id); scrollTo(0, 0); };

/* ---------- 로그인 ---------- */
let answer = null;
function why(e) {
  const m = e instanceof Event ? 'connect' : e?.errorMessage || e?.message || String(e);
  for (const [r, t] of [[/PHONE_NUMBER_INVALID/, '전화번호를 다시 확인해 주세요. +82 10-1234-5678 처럼 나라 번호부터 적어요.'], [/PHONE_CODE_INVALID|Code is empty/, '코드가 맞지 않아요. 텔레그램 앱에 온 최신 코드를 넣어 주세요.'], [/PHONE_CODE_EXPIRED/, '코드가 만료됐어요. 처음부터 다시 해 주세요.'], [/PASSWORD_HASH_INVALID/, '2단계 인증 비밀번호가 맞지 않아요.'], [/API_ID|API_HASH/, 'api_id나 api_hash가 맞지 않아요. 앞뒤 빈칸이 없는지 보고 다시 붙여 넣어 주세요.'], [/NO_ACCOUNT/, '이 번호로 만든 텔레그램 계정이 없어요. 번호를 확인해 주세요.'], [/FLOOD/, `너무 여러 번 시도해서 텔레그램이 잠시 막았어요.${e?.seconds ? ` 약 ${Math.ceil(e.seconds / 60)}분 뒤에 다시 해 주세요.` : ' 나중에 다시 해 주세요.'}`], [/TIMEOUT|disconnect|WebSocket|connect/i, '텔레그램에 연결하지 못했어요. 인터넷을 확인하고 다시 해 주세요.']]) if (r.test(m)) return t;
  return `문제가 생겼어요. (${m})`;
}
const ASK = {
  phone: ['전화번호', '텔레그램에 가입한 번호를 나라 번호까지 적어요.', '전화번호', { type: 'tel', autocomplete: 'tel', placeholder: '+82 10-1234-5678' }],
  code: ['로그인 코드', '텔레그램 앱의 Telegram 대화방에 온 숫자를 넣어요. 이 코드는 다른 사람에게 알려주지 마세요.', '코드', { type: 'text', autocomplete: 'one-time-code', inputmode: 'numeric', placeholder: '' }],
  password: ['2단계 인증 비밀번호', '텔레그램에서 따로 정해 둔 비밀번호예요.', '비밀번호', { type: 'password', autocomplete: 'current-password', placeholder: '' }]
};
function ask(kind, extra) {
  if (kind === 'error') { $('setupMsg').textContent = why(extra); $('askB').disabled = false; return /NO_ACCOUNT|API_ID|API_HASH|PHONE_CODE_EXPIRED/.test((extra.errorMessage || extra.message || '')); }
  const [t, p, l, a] = ASK[kind]; $('askT').textContent = t; $('askP').textContent = kind === 'code' && !extra ? '문자 메시지로 온 숫자를 넣어요. 이 코드는 다른 사람에게 알려주지 마세요.' : p + (kind === 'password' && extra ? ` 힌트: ${extra}` : ''); $('askL').textContent = l;
  const i = $('askI'); for (const k of ['type', 'autocomplete', 'inputmode', 'placeholder']) a[k] ? i.setAttribute(k, a[k]) : i.removeAttribute(k); i.value = ''; $('askB').disabled = false; $('askB').textContent = '다음'; show('keyForm', false); show('askForm', true); i.focus();
  return new Promise(r => answer = v => { answer = null; $('setupMsg').textContent = ''; $('askB').disabled = true; $('askB').textContent = '확인하고 있어요'; r(kind === 'phone' ? v.replace(/[^\d+]/g, '').replace(/^\+?820/, '+82').replace(/^0/, '+82') : kind === 'code' ? v.replace(/\D/g, '') : v); });
}
$('af').addEventListener('submit', e => { e.preventDefault(); const v = $('askI').value; $('askI').value = ''; answer?.(v); });
$('kf').addEventListener('submit', async e => {
  e.preventDefault(); const id = $('apiId').value.trim(), hash = $('apiHash').value.trim(); if (!/^\d+$/.test(id) || !/^[0-9a-f]{32}$/i.test(hash)) return $('setupMsg').textContent = 'api_id는 숫자, api_hash는 영어와 숫자 32자예요. 다시 확인해 주세요.';
  const b = e.submitter; if (b) b.disabled = true; $('setupMsg').textContent = '텔레그램에 연결하고 있어요.';
  try { const s = await Cloud.login(id, hash, ask); DB.set('key', { id, hash }); DB.set('login', s); $('setupMsg').textContent = ''; page('home'); refresh(); }
  catch (x) { if (!/AUTH_USER_CANCEL/.test(x.message)) $('setupMsg').textContent = why(x); show('askForm', false); show('keyForm', true); } finally { if (b) b.disabled = false; }
});
$('askBack').addEventListener('click', () => location.reload());

/* ---------- 목록 화면 ---------- */
const memo = new Map();
function pic(img, k, get) { let p = memo.get(k); if (!p) memo.set(k, p = get().catch(() => { memo.delete(k); return ''; })); p.then(u => { if (u) { img.src = u; img.hidden = false; } }); }
const eager = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { eager.unobserve(e.target); e.target.go?.(); } }, { rootMargin: '300px' });
function lazy(box, k, get, alt) { const i = el('img'); i.alt = alt; i.hidden = true; box.append(i); box.go = () => pic(i, k, get); eager.observe(box); }
function bar(s, d) { const w = seen[keyOf(s, d)], b = el('div', 'bar'), i = el('i'); if (!w) return null; i.style.width = (w.done ? 100 : Math.min(100, w.t / (w.d || 1) * 100)) + '%'; b.append(i); return b; }
function thumb(s, d) { const p = el('div', 'pic'); p.append(el('b', '', d.e || '▶')); if (d.th && !s.local) lazy(p, 't' + d.id, () => Cloud.thumb(s, d), ''); const b = bar(s, d); if (b) p.append(b); return p; }
// 이어서 볼 회차: 보던 회차, 다 봤으면 그다음 회차
function resumeOf(s) { const l = s.eps.map((d, i) => [seen[keyOf(s, d)], i]).filter(x => x[0]).sort((a, b) => b[0].at - a[0].at)[0]; if (!l) return null; const i = l[0].done ? l[1] + 1 : l[1]; return i < s.eps.length ? { s, d: s.eps[i], at: l[0].at, t: l[0].done ? 0 : l[0].t } : null; }
function home() {
  for (const s of shows) { const many = s.eps.some(d => d.s > 1); for (const d of s.eps) d.many = many; }
  const next = shows.map(resumeOf).filter(Boolean).sort((a, b) => b.at - a.at), top = next[0] || (shows[0] && { s: shows[0], d: shows[0].eps[0], t: 0 }), H = $('hero'); H.replaceChildren(); show(H, !!top); H.classList.toggle('flat', !(top && !top.s.local && (top.s.photo || top.d.th)));
  if (top) { if (!top.s.local) lazy(H, top.s.photo ? 'p' + top.s.photo.id : 't' + top.d.id, () => top.s.photo ? Cloud.poster(top.s) : Cloud.thumb(top.s, top.d), ''); const b = el('div'), go = el('button', 'red', top.t ? `${clock(top.t)}부터 이어보기` : '재생'); b.append(el('h1', '', top.s.title), el('p', '', full(top.d))); const g = bar(top.s, top.d); if (g && top.t) b.append(g); b.append(go); H.append(b); H.onclick = () => play(top.s, top.d); }
  $('cont').replaceChildren(); $('shelf').replaceChildren();
  if (next.length > 1) { const c = el('section', 'sec'), r = el('div', 'rail'); c.append(el('h2', '', '이어보기'), r); for (const n of next.slice(1, 12)) { const b = el('button', 'ep'); b.append(thumb(n.s, n.d), el('strong', '', n.s.title), el('span', 'small', full(n.d))); b.onclick = () => play(n.s, n.d); r.append(b); } $('cont').append(c); }
  if (shows.length) { const c = el('section', 'sec'), g = el('div', 'grid'); c.append(el('h2', '', '내 드라마'), g); for (const s of shows) { const b = el('button', 'card'), p = el('div', 'post', s.title); if (s.photo) lazy(p, 'p' + s.photo.id, () => Cloud.poster(s), ''); const n = new Set(s.eps.filter(d => d.s).map(d => d.s)).size; b.append(p, el('span', 'small', `${s.photo ? s.title + ' · ' : ''}${n > 1 ? `시즌 ${n}개 · ` : ''}${s.eps.length}편`)); b.onclick = () => open(s); g.append(b); } $('shelf').append(c); }
}
let working = false;
async function refresh() {
  if (working) return; working = true; const M = $('homeMsg'); M.textContent = shows.length ? '새로 올린 영상이 있는지 보고 있어요.' : '텔레그램에서 목록을 읽고 있어요. 영상이 많으면 조금 걸려요.';
  try {
    const first = !shows.filter(s => !s.local).length, out = await Cloud.shows((s, all) => { if (first) { shows = [...(local ? [local] : []), ...all]; home(); } });
    shows = [...(local ? [local] : []), ...out]; DB.set('list', out); home(); M.textContent = out.length ? '' : '영상이 있는 비공개 채널을 찾지 못했어요. 텔레그램에서 드라마 이름으로 비공개 채널을 만들고 mp4를 올린 다음, 메뉴에서 목록을 새로 고쳐 주세요.';
    if (!$('show').hidden && $('show').dataset.id) { const s = shows.find(s => s.id === $('show').dataset.id); if (s) open(s, true); }
  } catch (e) { console.warn(e); M.textContent = why(e); } finally { working = false; }
}
function open(s, keep) {
  const V = $('show'); V.dataset.id = s.id; V.replaceChildren(); const seasons = [...new Set(s.eps.map(d => d.s))], r = resumeOf(s) || { d: s.eps[0], t: 0 }; let cur = r.d.s;
  const h = el('div', 'head'), b = el('button', 'red', r.t ? `${epName(r.d)} ${clock(r.t)}부터 이어보기` : `${epName(r.d)} 재생`); b.onclick = () => play(s, r.d); h.append(el('h1', '', s.title), el('p', 'small', `${s.eps.length}편`), b); V.append(h);
  const bar1 = el('div', 'seasons'), list = el('div'); if (seasons.length > 1) V.append(bar1); V.append(list);
  const draw = () => { bar1.replaceChildren(...seasons.map(n => { const c = el('button', '', n ? `시즌 ${n}` : '기타'); c.setAttribute('aria-pressed', n === cur); c.onclick = () => { cur = n; draw(); }; return c; }));
    list.replaceChildren(...s.eps.filter(d => d.s === cur).map(d => { const l = el('button', 'line'), t = el('div'), w = seen[keyOf(s, d)]; t.append(el('strong', '', d.e ? `${d.e}화${d.title ? ` · ${d.title}` : ''}` : d.title), el('p', '', [d.dur && `${Math.round(d.dur / 60)}분`, d.size && `${(d.size / 1e6).toFixed(0)}MB`, d.subs?.length && '자막', w?.done && '다 봤어요'].filter(Boolean).join(' · '))); l.append(thumb(s, d), t); l.onclick = () => play(s, d); return l; })); };
  draw(); if (!keep) { page('show'); history.pushState({ v: 'show' }, ''); }
}
addEventListener('popstate', () => { if (!$('stage').hidden) return shut(true); if (!$('show').hidden) { page(shows.length || Cloud.on ? 'home' : 'setup'); if (shows.length) home(); } });
$('logo').onclick = () => { if (shows.length || Cloud.on) { page('home'); home(); } };

/* ---------- 폰에 있는 영상 ---------- */
async function openLocal(fs) {
  const docs = [...fs].map((f, i) => ({ mid: f.name + f.size, id: f.name, name: f.name, text: '', size: f.size, th: '', dur: 0, mime: f.type || 'video/mp4', video: /^video\//.test(f.type) || /\.(mp4|m4v|webm|mov|mkv)$/i.test(f.name), file: f })); if (!docs.some(d => d.video)) return;
  local = { ...Cloud.arrange({ id: 'local', title: '폰에 있는 영상' }, docs), local: true }; if (local.eps.length === 1) local.eps[0].subs = docs.filter(d => Subs.is(d.name)); shows = [local, ...shows.filter(s => !s.local)]; page('home'); home(); $('menu').close(); $('homeMsg').textContent = ''; play(local, local.eps[0]);
}
for (const i of ['local1', 'local2']) $(i).addEventListener('change', e => { const fs = [...e.target.files]; e.target.value = ''; openLocal(fs); });

/* ---------- 재생기 ---------- */
const v = $('v'), S = $('stage'), feeds = new Map(); let now = null, feed = null, cues = [], capName = '', hideT = 0, wake = null, base = DB.get('rate', 1), capSize = DB.get('cap', 1), capShift = 0, locked = false, saveT = 0;
navigator.serviceWorker?.addEventListener('message', async e => {
  const { stream, start, end } = e.data || {}, port = e.ports[0], f = feeds.get(stream); if (!stream) return; if (!f) return port.postMessage({ skip: true });
  try { const buf = await (f.dub || f).read(start, end); port.postMessage(buf ? { buf, total: f.dub ? f.dub.total : f.size, type: f.type } : { error: 'range' }, buf ? [buf] : []); } catch (x) { console.warn(x); port.postMessage({ error: 'load' }); }
});
navigator.serviceWorker?.startMessages?.();
const ready = (async () => { if (!('serviceWorker' in navigator)) return false; try { await navigator.serviceWorker.register('sw.js'); await navigator.serviceWorker.ready; if (!navigator.serviceWorker.controller) await Promise.race([new Promise(r => navigator.serviceWorker.addEventListener('controllerchange', r, { once: true })), new Promise(r => setTimeout(r, 4000))]); return !!navigator.serviceWorker.controller; } catch (e) { console.warn(e); return false; } })();

let tries = 0, good = 0, meta = false, pos = 0, goal = null, errs = [], info = null, looked = false, look = null, mute = false;
const CUT = '이 파일은 중간에서 잘려 있어요. 저장이나 업로드가 덜 끝난 것 같아요. 변환기에서 다시 저장한 뒤 올려 주세요.';
// 같은 영상을 새 주소로 다시 물린다. 이미 받은 조각은 그대로 쓴다
function tap() { feeds.clear(); const id = Math.random().toString(36).slice(2); feeds.set(id, feed); v.src = new URL('stream/' + id, location.href).href; }
const shown = () => new Promise(r => { if (!document.hidden) return r(); const f = () => { if (!document.hidden) { document.removeEventListener('visibilitychange', f); r(); } }; document.addEventListener('visibilitychange', f); });
// 끊기면 보던 곳에서 다시 잇는다. 그 자리의 영상이 안 풀리면 조금 앞뒤로 옮겨 본다
async function revive() {
  if (!now || !v.getAttribute('src')) return; const d = now.d, c = v.error?.code || 0, f = feed; errs.push(`${c} ${v.error?.message || ''}`.trim()); good = 0; if (tries >= (meta || f?.error ? 5 : 2)) return fail(c);
  const n = tries++; show('spin', true); if (n) { say('끊겨서 다시 잇고 있어요.'); $('stat').append(el('small', '', errs.at(-1).replace(/PipelineStatus::/g, '').slice(0, 160))); } await new Promise(r => setTimeout(r, [200, 1000, 2000, 3500, 6000][n])); await shown(); if (now?.d !== d || feed !== f) return;
  if (n) await Promise.race([look, new Promise(r => setTimeout(r, 6000))]); if (now?.d !== d || feed !== f) return;
  // 풀다가 막히면: 그대로 → 글자 자막 트랙 빼고 → 소리까지 빼고 → 조금 뒤에서
  if (f?.dub) { if (n === 2) { f.dub = null; f.mask = info.hideA; mute = true; } } else if (f && c === 3 && info && !mute) { f.mask = n === 1 || n >= 3 ? info.hideT : n === 2 ? [...info.hideT, ...info.hideA] : null; if (n === 2) mute = true; }
  goal = Math.max(0, pos + (c === 3 ? [0, 0, 0, 12, 20][n] : 0)); if (!f) v.src = URL.createObjectURL(d.file); else tap(); v.play().catch(() => poke());
}
function fail(c) {
  show('spin', false); const net = !!feed?.error || c === 2, b = el('button', 'red', '다시 시도'), k = info?.video, tip = info?.cut ? CUT : net ? '텔레그램에서 영상을 받지 못했어요. 인터넷을 확인하고 다시 시도해 주세요.' : meta ? '이 부분에서 영상이 멈춰요. 다시 시도하거나, 다른 탭에서 켜 둔 영상을 닫고 다시 열어 보세요.' : looked && !info ? '이 파일에서 영상 정보를 찾지 못했어요. 저장이나 업로드가 덜 끝난 파일일 수 있어요. 변환기에서 다시 저장한 뒤 올려 주세요.' : `이 기기의 브라우저가 이 영상${k ? `(${k})` : ''}을 읽지 못해요.`;
  say(tip); b.onclick = () => { tries = 0; errs = []; if (feed) feed.error = null; say(''); revive(); }; $('stat').append(b, el('small', '', `원인: ${[...new Set(errs)].slice(-2).join(' / ').slice(0, 220)}${feed?.error ? ` / ${feed.error.errorMessage || feed.error.message}` : ''}${k ? ` / ${k}, ${info.audio}` : ''}`)); poke(); if (!net && info) check(now.d);
}
// 어느 쪽이 안 풀리는지 직접 풀어 보고 적는다. 사진 한 장이면 원인을 알 수 있다
async function check(d) {
  const f = feed, get = d.file ? async (o, n) => new Uint8Array(await d.file.slice(o, o + n).arrayBuffer()) : (o, n) => f.peek(o, n), i = info, x = el('small', '', '영상과 소리를 따로 검사하고 있어요.'); $('stat').append(x);
  const a = await Caps.trial(get, i.V), b = await Caps.trial(get, i.A); if (now?.d !== d) return; x.textContent = `영상: ${a} · ${i.V?.say || '없음'}\n소리: ${b} · ${i.A?.say || '없음'}\n파일 ${(d.size / 1e6).toFixed(1)}MB · ${$('ver').textContent.split(' ')[0]}`; x.style.whiteSpace = 'pre-line';
}
// 재생하기 전에 파일의 목차를 읽는다. 소리 이름표가 AAC여도 내용이 AC-3인 파일이 있어서 첫 조각을 직접 본다
async function inspect(d, get) {
  try { const i = await Caps.open(get, d.size); if (now?.d !== d) return; looked = true; if (!i) return; info = i; if (i.cut) { say(CUT); setTimeout(() => { if (now?.d === d && !v.error && !v.ended) say(''); }, 8000); } const p = i.A && Caps.places(i.A.st, 1)[0]; if (p && Dub.isAc3(await get(p.o, Math.min(p.s, 16)))) { i.dolby = true; i.audio = 'AC-3'; } } catch (e) { console.warn(e); }
}
async function voice(f) { if (!info?.dolby) return; try { f.dub = await Dub.make(f, info); } catch (e) { console.warn(e); f.dub = null; f.mask = info.hideA; mute = true; } }
// 영상 안에 든 자막을 찾아 목록에 넣고, 따로 올린 자막이 없으면 바로 켠다
async function inside(d) {
  const f = feed, get = d.file ? async (o, n) => new Uint8Array(await d.file.slice(o, o + n).arrayBuffer()) : (o, n) => f.peek(o, n), i = info; if (!i?.tracks.length) return;
  const T = i.tracks.map((t, k) => ({ mid: 'in' + k, name: `영상 안의 자막${i.tracks.length > 1 ? ` ${k + 1}` : ''}${{ kor: ' (한국어)', eng: ' (영어)' }[t.lang] || ''}`, t, get })), best = T.find(x => x.t.lang === 'kor') || T.find(x => x.t.on) || T[0], had = (d.subs || []).filter(x => !x.t);
  d.subs = [...had, ...T]; if (!had.length) await useSub(best);
}
function stopFeed() { if (feed) { feed.close(); feed = null; } feeds.clear(); if (v.src.startsWith('blob:')) URL.revokeObjectURL(v.src); }
async function play(s, d) {
  const fresh = S.hidden; keep(); stopFeed(); now = { s, d }; cues = []; capName = ''; capShift = 0; $('cap').textContent = ''; show('nextCard', false); show('sheet', false); say('');
  $('pTitle').textContent = `${s.title} · ${full(d)}`; show(S, true); document.body.style.overflow = 'hidden'; if (fresh) { history.pushState({ v: 'play' }, ''); goFull(); }
  const i = s.eps.indexOf(d), nx = s.eps[i + 1]; show('pNext', !!nx); poke(); show('spin', true);
  tries = good = 0; meta = false; $('tNow').textContent = $('tEnd').textContent = '0:00'; sk.value = 0; errs = []; info = null; looked = false; mute = false; const w = seen[keyOf(s, d)]; pos = w && !w.done && w.t > 5 ? w.t : 0; goal = pos || null;
  v.pause(); v.removeAttribute('src'); v.load(); v.play().catch(() => { }); // 누른 순간에 재생 허락을 받아 둔다
  if (d.file) { look = inspect(d, async (o, n) => new Uint8Array(await d.file.slice(o, o + n).arrayBuffer())); await look; if (now?.d !== d) return; if (info?.dolby && await ready) { feed = new Feed(d.size, 'video/mp4', async (o, n) => new Uint8Array(await d.file.slice(o, o + n).arrayBuffer())); await voice(feed); if (now?.d !== d) return; tap(); } else v.src = URL.createObjectURL(d.file); }
  else { if (!await ready) return say('재생 준비를 하지 못했어요. 페이지를 새로 고친 뒤 다시 눌러 주세요. 시크릿 창에서는 안 될 수 있어요.'); if (now.d !== d) return; const type = /webm/.test(d.mime) ? 'video/webm' : 'video/mp4'; feed = new Feed(d.size, type, (o, n) => Cloud.piece(s, d, o, n)); const f = feed; look = inspect(d, (o, n) => f.peek(o, n)); await look; if (now?.d !== d || feed !== f) return; await voice(f); if (now?.d !== d || feed !== f) return; tap(); }
  v.onloadedmetadata = () => { if (now?.d !== d) return; meta = true; if (goal !== null && goal < v.duration - 20) v.currentTime = goal; goal = null; v.playbackRate = base; }; v.play().catch(() => poke());
  if (d.subs) d.subs = d.subs.filter(x => !x.t); const own = d.subs?.length ? [...d.subs] : null; inside(d).catch(e => console.warn(e)); if (own) useSub(own.sort((a, b) => /ko|한/i.test(b.name) - /ko|한/i.test(a.name))[0]).catch(e => console.warn(e));
  try { navigator.mediaSession.metadata = new MediaMetadata({ title: full(d), artist: s.title }); navigator.mediaSession.setActionHandler('seekbackward', () => jump(-10)); navigator.mediaSession.setActionHandler('seekforward', () => jump(10)); navigator.mediaSession.setActionHandler('nexttrack', nx ? () => play(s, nx) : null); } catch { }
}
// 자막이 영상 사이사이에 흩어진 파일은 통째로 받지 않고, 보고 있는 곳 근처만 읽는다
let slow = null;
async function trickle() {
  const s = slow; if (!s || s.busy || now?.d !== s.d || capName !== s.c.mid) return; const t = v.currentTime * 1000, l = s.c.t.list.filter(x => !s.had.has(x) && x.t > t - 15000 && x.t < t + 45000); if (!l.length) return; s.busy = true;
  try { const q = await Caps.read(s.c.get, { list: l }); for (const x of l) s.had.add(x); if (slow === s && now?.d === s.d && capName === s.c.mid) { cues = [...cues, ...q]; capNow = null; } } catch (e) { console.warn(e); } finally { s.busy = false; }
}
setInterval(trickle, 1000);
async function useSub(c) { const d = now?.d; if (!c) { cues = []; capName = ''; return; } if (c.t) { slow = null; if (new Set(c.t.list.map(x => x.o >> 19)).size > 12) { cues = []; capName = c.mid; slow = { d, c, had: new Set() }; return trickle(); } const q = await Caps.read(c.get, c.t); if (now?.d !== d) return; cues = q; capName = c.mid; capNow = null; return; } const raw = c.file ? await c.file.arrayBuffer() : await Cloud.whole(now.s, c); if (now?.d !== d) return; const sets = Subs.parse(c.name || 'a.srt', raw), t = sets.find(x => x.lang === 'kor') || sets[0]; if (!t) throw new Error('EMPTY_SUB'); cues = t.cues; capName = c.mid; capNow = null; }
function shut(back) { if (!back) return history.back(); keep(); stopFeed(); v.pause(); v.removeAttribute('src'); v.load(); now = null; show(S, false); S.classList.remove('on'); setLock(false); document.body.style.overflow = ''; if (document.fullscreenElement) document.exitFullscreen().catch(() => { }); try { screen.orientation.unlock(); } catch { } wake?.release?.(); wake = null; home(); if (!$('show').hidden) { const s = shows.find(s => s.id === $('show').dataset.id); if (s) open(s, true); } }
function keep() { if (!now || !v.duration || v.currentTime < 3) return; const left = v.duration - v.currentTime, done = left < Math.min(60, v.duration * .04); seen[keyOf(now.s, now.d)] = { t: v.currentTime, d: v.duration, at: Date.now(), done }; DB.set('seen', seen); }
async function goFull() { try { if (!document.fullscreenElement) await S.requestFullscreen({ navigationUI: 'hide' }); if (v.videoWidth >= v.videoHeight) await screen.orientation.lock('landscape'); } catch { } }
const say = t => { const x = $('stat'); if (!t) { if (x.dataset.k === 'msg') show(x, false); return; } x.dataset.k = 'msg'; x.textContent = t; show(x, true); };
function poke(on = true) { clearTimeout(hideT); if (locked) { show('unlock', on); hideT = setTimeout(() => show('unlock', false), 2500); return; } S.classList.toggle('on', on); if (on) hideT = setTimeout(() => { if (!v.paused && $('sheet').hidden) S.classList.remove('on'); }, 3200); }
function setLock(on) { locked = on; show('unlock', on); if (on) { S.classList.remove('on'); poke(); } else clearTimeout(hideT); }
function toggle() { if (v.error) { tries = 0; say(''); return revive(); } v.paused ? v.play().catch(e => console.warn(e)) : v.pause(); poke(); }
let acc = 0, accT = 0;
function jump(n) { if (!v.duration) return; if (Math.sign(n) !== Math.sign(acc)) acc = 0; acc += n; v.currentTime = Math.max(0, Math.min(v.duration - .5, v.currentTime + n)); const a = $(n < 0 ? 'jumpL' : 'jumpR'), b = $(n < 0 ? 'jumpR' : 'jumpL'); a.textContent = `${n < 0 ? '◀◀' : ''} ${Math.abs(acc)}초 ${n > 0 ? '▶▶' : ''}`; show(a, true); show(b, false); clearTimeout(accT); accT = setTimeout(() => { acc = 0; show(a, false); }, 700); }

/* 손동작: 꾹 누르면 2배속, 양옆 두 번 탭하면 10초, 옆으로 밀면 위치 찾기 */
let dn = null, holdT = 0, held = false, tapT = 0, last = { t: 0, side: '' }, target = null;
const letGo = () => { clearTimeout(holdT); if (held) { held = false; v.playbackRate = base; show('fast', false); } };
S.addEventListener('pointerdown', e => {
  if (e.target.closest('.ctl') || e.button > 0) return; if (dn) { letGo(); dn = null; return; } dn = { id: e.pointerId, x: e.clientX, y: e.clientY, t: v.currentTime }; target = null; try { S.setPointerCapture(e.pointerId); } catch { }
  if (!locked) holdT = setTimeout(() => { if (!dn || v.paused || target !== null) return; held = true; const r = base >= 2 ? 3 : 2; v.playbackRate = r; $('fast').textContent = `${r}배속 ▶▶`; show('fast', true); S.classList.remove('on'); navigator.vibrate?.(15); }, 380);
});
S.addEventListener('pointermove', e => { if (!dn || e.pointerId !== dn.id || held || locked || !v.duration) return; const dx = e.clientX - dn.x, dy = e.clientY - dn.y; if (target === null && (Math.abs(dx) < 18 || Math.abs(dx) < Math.abs(dy) * 1.5)) { if (Math.abs(dy) > 18) clearTimeout(holdT); return; } clearTimeout(holdT); target = Math.max(0, Math.min(v.duration - 1, dn.t + dx / S.clientWidth * 120)); const n = Math.round(target - dn.t); $('scrub').textContent = `${clock(target)} (${n < 0 ? '−' : '+'}${Math.abs(n)}초)`; show('scrub', true); });
const up = e => {
  if (!dn || e.pointerId !== dn.id) return; const was = held, goal = target; dn = null; target = null; letGo(); show('scrub', false); if (e.type === 'pointercancel' || was) return; if (goal !== null) { v.currentTime = goal; return; }
  if (!$('sheet').hidden) { show('sheet', false); return poke(); } if (locked) return poke();
  const x = (e.clientX - S.getBoundingClientRect().left) / S.clientWidth, side = x < .38 ? 'L' : x > .62 ? 'R' : 'M', t = performance.now(), again = side === last.side && t - last.t < (acc ? 650 : 300); last = { t, side };
  if (again) { clearTimeout(tapT); if (side === 'M') { toggle(); last.t = 0; } else jump(side === 'L' ? -10 : 10); } else tapT = setTimeout(() => poke(!S.classList.contains('on')), 280);
};
S.addEventListener('pointerup', up); S.addEventListener('pointercancel', up); S.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('keydown', e => { if (S.hidden || /INPUT|SELECT/.test(e.target.tagName) && e.target.type !== 'range') return; const k = e.key; if (k === ' ' || k === 'k') toggle(); else if (k === 'ArrowRight' || k === 'l') jump(10); else if (k === 'ArrowLeft' || k === 'j') jump(-10); else if (k === 'f') $('pFull').click(); else if (k === 'Escape') shut(); else return; e.preventDefault(); });

$('pPlay').onclick = toggle; $('pM10').onclick = () => { jump(-10); poke(); }; $('pP10').onclick = () => { jump(10); poke(); }; $('pBack').onclick = () => shut(); $('pLock').onclick = () => setLock(true); $('unlock').onclick = () => { setLock(false); poke(); };
$('pNext').onclick = () => { const s = now.s, n = s.eps[s.eps.indexOf(now.d) + 1]; if (n) play(s, n); }; $('pFull').onclick = () => document.fullscreenElement ? document.exitFullscreen() : goFull(); $('pFit').onclick = () => { $('pFit').textContent = S.classList.toggle('fill') ? '꽉 채우기' : '화면 맞춤'; poke(); };
$('pPip').onclick = async () => { try { document.pictureInPictureElement ? await document.exitPictureInPicture() : await v.requestPictureInPicture(); } catch { say('이 브라우저에서는 작은 창을 쓸 수 없어요.'); setTimeout(say, 2500); } };
let drag = false; const sk = $('seek'); sk.addEventListener('input', () => { drag = true; clearTimeout(hideT); $('tNow').textContent = clock(sk.value / 1000 * v.duration); }); sk.addEventListener('change', () => { drag = false; if (v.duration) v.currentTime = sk.value / 1000 * v.duration; poke(); });
const choice = (list, cur, set) => { const o = el('div', 'opts'); for (const [t, val] of list) { const b = el('button', '', t); b.setAttribute('aria-pressed', val === cur); b.onclick = () => set(val); o.append(b); } return o; };
function sheet(...x) { $('sheet').replaceChildren(...x); show('sheet', true); poke(); }
const rateSheet = () => sheet(el('h3', '', '재생 속도'), choice([.5, .75, 1, 1.25, 1.5, 1.75, 2].map(r => [`${r}배`, r]), base, r => { base = r; DB.set('rate', r); v.playbackRate = r; $('pRate').textContent = `${r}배속`; rateSheet(); })); $('pRate').onclick = rateSheet; $('pRate').textContent = `${base}배속`;
function subSheet() {
  const list = [['끄기', ''], ...(now.d.subs || []).map(c => [c.name || c.title || '자막', c.mid])], r = el('input'), pick = el('label', 'pick', '폰에 있는 자막 열기'), f = el('input'); r.type = 'range'; r.min = 60; r.max = 200; r.step = 5; r.value = capSize * 100; r.oninput = () => { capSize = r.value / 100; S.style.setProperty('--cap', capSize); DB.set('cap', capSize); lb.textContent = `글자 크기 ${r.value}%`; }; f.type = 'file'; f.onchange = async () => { const x = f.files[0]; if (!x) return; const c = { mid: 'f' + Date.now(), name: x.name, file: x }; now.d.subs = [...(now.d.subs || []), c]; try { await useSub(c); } catch { now.d.subs.pop(); say('이 자막 파일은 읽지 못했어요.'); setTimeout(say, 2500); } subSheet(); }; pick.append(f);
  const lb = el('span', '', `글자 크기 ${Math.round(capSize * 100)}%`), sync = el('div', 'opts'), st = el('span', '', ''), upd = () => st.textContent = capShift ? `싱크 ${capShift > 0 ? '+' : '−'}${Math.abs(capShift).toFixed(1)}초` : '싱크 그대로'; for (const [t, n] of [['0.5초 빠르게', -.5], ['0.5초 느리게', .5]]) { const b = el('button', '', t); b.onclick = () => { capShift += n; capNow = null; upd(); }; sync.append(b); } upd();
  sheet(el('h3', '', '자막'), choice(list, capName, n => useSub(now.d.subs?.find(c => c.mid === n)).catch(() => say('자막을 받지 못했어요.')).then(subSheet)), lb, r, st, sync, pick);
}
$('pSub').onclick = subSheet; S.style.setProperty('--cap', capSize);

let statT = 0;
function stats() {
  const x = $('stat'); if (x.dataset.k !== 'speed' || x.hidden) return clearInterval(statT); if (!feed) return x.replaceChildren(el('p', '', '폰에 있는 영상이라 받을 필요가 없어요.')); const need = v.duration ? feed.size * 8 / v.duration / 1e6 : 0, got = feed.mbps, ahead = need ? feed.ready * 8 / 1e6 / need : 0;
  const verdict = !got || !need ? '재고 있어요.' : got > need * 2.2 ? '2배속까지 끊기지 않을 속도예요.' : got > need * 1.15 ? '보통 속도는 괜찮지만 2배속을 오래 하면 끊길 수 있어요.' : '이 영상에는 느려요. 변환기에서 절반쯤으로 줄여 올려 보세요.';
  x.replaceChildren(el('strong', '', verdict), el('div', '', `받는 속도 ${got.toFixed(1)}Mbps · 필요한 속도 ${need.toFixed(1)}Mbps`), el('div', '', `미리 받아 둔 분량 약 ${Math.round(ahead)}초`), el('div', '', `텔레그램이 속도를 늦춘 횟수 ${Cloud.floods}번`));
}
$('pStat').onclick = () => { const x = $('stat'), on = x.hidden || x.dataset.k !== 'speed'; x.dataset.k = 'speed'; show(x, on); clearInterval(statT); if (on) { stats(); statT = setInterval(stats, 1000); } poke(); };

let capNow = null;
function tick() {
  if (!now) return; const t = v.currentTime, d = v.duration || 0; if (d && goal === null && !v.error && !v.seeking && v.readyState > 1) pos = t; if (d && !drag) { sk.value = t / d * 1000; $('tNow').textContent = clock(t); $('tEnd').textContent = clock(d); } let b = 0; for (let i = 0; i < v.buffered.length; i++) if (v.buffered.start(i) <= t + 1) b = v.buffered.end(i); if (feed && d) b = Math.max(b, Math.min(d, t + feed.ready / feed.size * d)); sk.style.setProperty('--p', sk.value / 10 + '%'); sk.style.setProperty('--b', (d ? Math.max(b / d * 100, sk.value / 10) : 0) + '%');
  const ms = (t - capShift) * 1000, x = cues.filter(c => c[0] <= ms && ms < c[0] + c[1]).map(c => c[2]).join('\n'); if (x !== capNow) { capNow = x; $('cap').textContent = x; }
}
(function loop() { tick(); requestAnimationFrame(loop); })();
v.addEventListener('playing', () => { show('spin', false); if (v.playbackRate !== base && !held) v.playbackRate = base; say(mute ? '이 영상은 소리 부분을 풀지 못해서 소리 없이 틀었어요. 변환기에서 다른 소리나 "소리를 AAC로 바꾸기"를 골라 다시 만들어 주세요.' : ''); }); v.addEventListener('waiting', () => show('spin', true)); v.addEventListener('seeking', () => { show('spin', true); if (goal === null && v.duration) pos = v.currentTime; }); v.addEventListener('seeked', () => show('spin', false)); v.addEventListener('canplay', () => show('spin', false));
v.addEventListener('play', async () => { $('pIcon').setAttribute('d', 'M13 8h8v32h-8zM27 8h8v32h-8z'); $('pPlay').setAttribute('aria-label', '일시정지'); try { wake = await navigator.wakeLock?.request('screen'); } catch { } poke(); });
v.addEventListener('pause', () => { $('pIcon').setAttribute('d', 'M14 8v32l26-16z'); $('pPlay').setAttribute('aria-label', '재생'); keep(); wake?.release?.(); wake = null; if (now) poke(); });
v.addEventListener('error', revive);
v.addEventListener('ended', () => { keep(); if (info?.cut) { say(CUT); return poke(); } const s = now.s, n = s.eps[s.eps.indexOf(now.d) + 1]; if (!n) return poke(); let left = 5; const c = $('nextCard'), t = el('strong'), go = el('button', 'red', '바로 보기'), no = el('button', 'plain', '그만 보기'), stop = () => { clearInterval(z); show(c, false); }, tell = () => t.textContent = `${left}초 뒤 ${epName(n)} 재생`; const z = setInterval(() => { if (now?.s !== s || c.hidden) return stop(); if (--left <= 0) { stop(); play(s, n); } else tell(); }, 1000); go.onclick = () => { stop(); play(s, n); }; no.onclick = () => { stop(); poke(); }; tell(); c.replaceChildren(t, go, no); show(c, true); });
setInterval(() => { if (now && !v.paused && ++saveT % 5 === 0) keep(); if (now && !v.paused && !v.error && v.readyState > 2 && ++good >= 15) { tries = 0; errs = []; } }, 1000); addEventListener('pagehide', keep); document.addEventListener('visibilitychange', () => { if (document.hidden) { letGo(); keep(); } else newer(); });

/* ---------- 메뉴와 새 버전 ---------- */
$('menuBtn').onclick = () => { const on = !!DB.get('login'); show('mReload', on); show('mOut', on); $('menu').showModal(); }; $('mClose').onclick = () => $('menu').close(); $('mReload').onclick = () => { $('menu').close(); page('home'); refresh(); };
$('mProbe').onclick = async () => { const M = $('probeMsg'); if (Cloud.on) return M.textContent = '이미 로그인해서 연결돼 있어요.'; M.textContent = '연결해 보고 있어요.'; try { const r = await Cloud.probe(); M.textContent = `텔레그램 서버와 암호화 연결이 됐어요. ${r.ms / 1000}초 (${r.answer})`; } catch (e) { M.textContent = why(e); } };
let sure = false; $('mOut').onclick = async () => { if (!sure) { sure = true; $('mOut').textContent = '한 번 더 누르면 로그아웃해요. 영상은 텔레그램에 그대로 있어요'; return; } $('mOut').textContent = '로그아웃하고 있어요'; try { await Cloud.logout(); } catch (e) { console.warn(e); } for (const k of ['login', 'key', 'list', 'seen']) DB.del(k); try { await caches.delete('ott-pictures'); } catch { } location.reload(); };
const VER = +/v(\d+)/.exec($('ver').textContent)[1]; let asked = 0;
async function newer() { if (!/\.github\.io$/.test(location.hostname) || Date.now() - asked < 60000) return; asked = Date.now(); try { const m = /id="ver">v(\d+)/.exec(await (await fetch('./?t=' + asked, { cache: 'no-store' })).text()), n = m ? +m[1] : 0; if (n > VER) { $('fresh').textContent = `새 버전 v${n}으로 바꾸기`; $('fresh').onclick = () => location.href = location.pathname + '?v=' + n; show('fresh', true); } } catch { } }

(async () => {
  newer(); const k = DB.get('key'), s = DB.get('login'); if (!k || !s) return page('setup'); shows = DB.get('list', []); page('home'); home(); $('homeMsg').textContent = '텔레그램에 연결하고 있어요.';
  try { if (!await Cloud.resume(k.id, k.hash, s)) { DB.del('login'); page('setup'); $('apiId').value = k.id; $('apiHash').value = k.hash; $('setupMsg').textContent = '로그인이 풀렸어요. 다시 로그인해 주세요.'; return; } refresh(); } catch (e) { console.warn(e); $('homeMsg').textContent = why(e); }
})();
}
