import { createClient } from '@supabase/supabase-js';
import { loadWeather, cachedWeather, YAHOO_URL } from './weather.js';

const SB_URL = import.meta.env.VITE_SUPABASE_URL;
const SB_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const sb = SB_URL && SB_KEY ? createClient(SB_URL, SB_KEY, { auth: { persistSession: true, autoRefreshToken: true } }) : null;

const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DAYS = [{ d: 1, md: '12/31', iso: '2026-12-31', dow: '목', base: '삿포로 시내 숙소' }, { d: 2, md: '1/1', iso: '2027-01-01', dow: '금', base: '조잔케이 료칸' }, { d: 3, md: '1/2', iso: '2027-01-02', dow: '토', base: '스스키노 숙소' }, { d: 4, md: '1/3', iso: '2027-01-03', dow: '일', base: '스스키노 숙소' }, { d: 5, md: '1/4', iso: '2027-01-04', dow: '월', base: '스스키노 숙소' }, { d: 6, md: '1/5', iso: '2027-01-05', dow: '화', base: '귀국' }];
const TYPES = { 이동: 'move', 관광: 'see', 식사: 'eat', 온천: 'onsen', 숙소: 'stay', 쇼핑: 'shop' };
const TABLE = { items: 'items', bookings: 'bookings', packing: 'packing_items' };
const BUCKET = 'photos';
const MAX_BYTES = 10 * 1024 * 1024;
const OK_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const S = { trip: null, role: null, allowUploads: true, items: [], bookings: [], packing: [], photos: [], expenses: [], receipts: [], moneyTab: 'calc', memberRows: [], checks: {}, urls: {}, me: null, owner: false, canWrite: false, ready: false, day: 1, tab: 'schedule' };
try { S.day = Math.min(6, Math.max(1, +localStorage.getItem('sp-day') || 1)) } catch (e) { }
const canUpload = () => S.canWrite && S.allowUploads;
const nf = new Intl.NumberFormat('ko-KR');
const money = (n, c) => (c === 'KRW' ? '₩' : '¥') + nf.format(Math.round(n));
const okUrl = u => typeof u === 'string' && /^https:\/\//.test(u) ? u : '';
const gm = p => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(p);
const okSeg = a => typeof a === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(a);
const rid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const byOrder = (a, b) => (+a.order || 0) - (+b.order || 0);
function toast(m) { const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => t.hidden = true, 3400) }
const errMsg = e => {
  const m = String((e && (e.message || e.error)) || ''), c = String((e && (e.code || e.statusCode)) || '');
  if (c === '42501' || /row-level security|permission denied|Unauthorized/i.test(m)) return '권한이 없어요';
  if (c === '413' || /too large|exceeded the maximum/i.test(m)) return '사진이 너무 커요 (10MB 이하)';
  if (/mime|invalid_mime_type|not supported/i.test(m)) return '이 형식은 올릴 수 없어요. JPG나 PNG로 올려 주세요';
  if (c === '429' || /rate limit/i.test(m)) return '잠시 후 다시 시도해 주세요';
  return '저장하지 못했어요. 다시 시도해 주세요';
};
const must = r => { if (r && r.error) throw r.error; return r };
const Q = {};
const queue = (k, fn) => { const p = (Q[k] || Promise.resolve()).catch(() => { }).then(fn); Q[k] = p; return p.then(() => true, e => { console.warn(e); toast(errMsg(e)); return false }) };

/* D-day */
{
  const now = new Date(Date.now() + 9 * 3600e3); const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()); const st = Date.UTC(2026, 11, 31), en = Date.UTC(2027, 0, 5); const el = $('#dd');
  el.textContent = today < st ? 'D-' + Math.round((st - today) / 864e5) : today <= en ? '여행 ' + (Math.round((today - st) / 864e5) + 1) + '일차' : '다녀왔어요'; el.hidden = false
}

/* 폼 정의 */
const opt = a => a.map(v => Array.isArray(v) ? v : [v, v]);
const F = {
  items: [['day', '날짜', 'sel', DAYS.map(x => [x.d, 'DAY ' + x.d + ' · ' + x.md])], ['order', '순서', 'num'], ['slot', '시간대', 'sel', opt(['오전', '점심', '오후', '저녁', '밤', '하루 종일'])], ['type', '종류', 'sel', opt(Object.keys(TYPES))], ['title', '일정 이름', 'txt', 1], ['place', '장소 (구글맵 검색어)', 'txt'], ['mapUrl', '구글맵 링크 (비우면 장소로 자동 검색)', 'txt'], ['reserve', '예약', 'sel', [['', '표시 안 함'], ['필요', '필요'], ['완료', '완료'], ['불필요', '불필요']]], ['hours', '영업시간', 'txt'], ['closed', '휴무일', 'txt'], ['memo', '메모', 'area']],
  bookings: [['kind', '구분', 'sel', opt(['항공', '숙소', '교통', '식당', '기타'])], ['order', '순서', 'num'], ['title', '이름', 'txt', 1], ['date', '날짜', 'txt'], ['status', '상태', 'sel', opt(['미예약', '예약완료', '결제완료'])], ['detail', '세부 내용 (편명·체크인 시간 등)', 'area'], ['link', '링크 (https://)', 'txt'], ['memo', '메모', 'area']],
  packing: [['name', '준비물', 'txt', 1], ['cat', '분류', 'sel', opt(['서류', '돈·결제', '전자기기', '방한', '세면·약', '기타'])], ['order', '순서', 'num']]
};
const TITLE = { items: '일정', bookings: '예약 정보', packing: '준비물' };
function formHtml(spec, v) {
  return spec.map(([k, l, t, req, o]) => {
    const val = v[k] ?? ''; const id = 'f_' + k;
    if (t === 'sel') { const ops = Array.isArray(req) ? req : o; return `<label class="f">${esc(l)}<select id="${id}">${ops.map(([a, b]) => `<option value="${esc(a)}"${String(a) === String(val) ? ' selected' : ''}>${esc(b)}</option>`).join('')}</select></label>` }
    if (t === 'area') return `<label class="f">${esc(l)}<textarea id="${id}" rows="3" maxlength="1000">${esc(val)}</textarea></label>`;
    return `<label class="f">${esc(l)}<input id="${id}" ${t === 'num' ? 'type="number" inputmode="numeric" step="1"' : 'type="text"'} value="${esc(val)}" maxlength="300"${req === 1 ? ' required' : ''}></label>`
  }).join('')
}
function readForm(spec) { const o = {}; for (const [k, , t] of spec) { const v = $('#f_' + k).value.trim(); o[k] = (t === 'num' || k === 'day') ? (+v || 0) : v } return o }

/* 시트 */
function sheet(h) { $('#sheetBody').innerHTML = h; $('#sheet').hidden = false; fillNames(); const f = $('#sheetBody').querySelector('input,select,textarea,button'); if (f) f.focus() }
function closeSheet() { $('#sheet').hidden = true; $('#sheetBody').innerHTML = '' }

/* 이름 */
const nameOf = u => { const m = S.memberRows.find(r => r.user_id === u); return ((m && m.nickname) || '동행자') + (u === S.me ? ' (나)' : '') };
function fillNames() { document.querySelectorAll('[data-uid]').forEach(e => e.textContent = nameOf(e.dataset.uid)) }

/* 데이터 모음 */
const allPhotos = () => S.photos.map(p => ({ a: p.id, item: p.item_id, cap: p.caption || '', at: Date.parse(p.created_at), u: p.user_id, path: p.path }));
// 정산은 '사람' 단위: 같은 이름으로 여러 기기에서 들어와도 한 사람으로 묶음
const personOf = u => { const m = S.memberRows.find(r => r.user_id === u); return (m && m.nickname) || '동행자' };
const myPerson = () => personOf(S.me);
const personLabel = n => n + (S.me && n === myPerson() ? ' (나)' : '');
const repUid = n => (n === myPerson() && S.me) || (S.memberRows.find(r => r.nickname === n) || {}).user_id;
const allExp = () => S.expenses.map(e => ({ eid: e.id, u: e.user_id, title: e.title, amount: +e.amount, cur: e.cur, day: e.day, method: e.method || '현금', split: [...new Set((e.split || []).map(personOf))], at: Date.parse(e.created_at) }));
const members = () => [...new Set([...S.memberRows.filter(r => r.role !== 'viewer').map(r => r.nickname), ...(S.canWrite && S.me ? [myPerson()] : []), ...allExp().map(e => personOf(e.u))])];
const allReceipts = () => S.receipts.map(r => ({ a: r.id, u: r.user_id, exp: r.expense_id, cap: r.caption || '', at: Date.parse(r.created_at), path: r.path, bucket: 'receipts' }));

/* 사진 주소 (비공개 버킷 → 서명 URL) */
const pending = new Set();
let urlTimer = null;
const ukey = p => (p.bucket || BUCKET) + ':' + p.path;
function src(p) { const u = S.urls[ukey(p)]; if (u && u.exp > Date.now()) return u.url; pending.add(ukey(p)); clearTimeout(urlTimer); urlTimer = setTimeout(signUrls, 30); return '' }
async function signUrls() {
  const keys = [...pending]; pending.clear(); if (!keys.length || !sb) return;
  const byBucket = {}; keys.forEach(k => { const i = k.indexOf(':'); (byBucket[k.slice(0, i)] = byBucket[k.slice(0, i)] || []).push(k.slice(i + 1)) });
  const exp = Date.now() + 3300e3; let changed = false;
  for (const [bk, paths] of Object.entries(byBucket)) {
    const { data, error } = await sb.storage.from(bk).createSignedUrls(paths, 3600);
    if (error || !data) continue;
    data.forEach(d => { if (d.signedUrl) { S.urls[bk + ':' + d.path] = { url: d.signedUrl, exp }; changed = true } });
  }
  if (changed) { rSchedule(); rGallery(); rMoney(); fillNames(); const big = $('#sheetBody img.big[data-key]'); if (big && S.urls[big.dataset.key]) big.src = S.urls[big.dataset.key].url; const ts = document.querySelectorAll('#sheetBody .th[data-key]'); ts.forEach(t => { const u = S.urls[t.dataset.key]; if (u && !t.querySelector('img')) t.innerHTML = `<img src="${esc(u.url)}" alt="영수증" loading="lazy">` }) }
}
const rcThumb = p => { const s = src(p); return `<button class="th" data-act="rc" data-a="${esc(p.a)}" data-key="${esc(ukey(p))}" aria-label="영수증 보기">${s ? `<img src="${esc(s)}" alt="${esc(p.cap || '영수증')}" loading="lazy">` : ''}</button>` };
const thumb = p => { const s = src(p); return `<button class="th" data-act="photo" data-a="${esc(p.a)}" aria-label="사진 보기">${s ? `<img src="${esc(s)}" alt="${esc(p.cap || '여행 사진')}" loading="lazy">` : ''}</button>` };


/* 삿포로 날씨 배너 */
let wxBusy = false;
function rWeather() {
  const el = $('#wx'); if (!el) return;
  const W = S.wx, D = DAYS[S.day - 1];
  const rep = W && W.rep ? W.rep.slice(5, 7).replace(/^0/, '') + '/' + W.rep.slice(8, 10).replace(/^0/, '') + ' ' + W.rep.slice(11, 16) : '';
  const tile = x => { const w = W && W.days[x.iso]; return `<button class="wxd${x.d === S.day ? ' on' : ''}" data-act="day" data-d="${x.d}" aria-pressed="${x.d === S.day}" aria-label="${x.md} 날씨"><small>${x.md}</small><i aria-hidden="true">${w ? esc(w.icon) : '–'}</i><span class="t">${w && w.max != null ? `<b>${w.max}°</b>` : ''}${w && w.min != null ? `<em>/${w.min}°</em>` : ''}</span><small>${w && w.pop != null ? '☂ ' + w.pop + '%' : '&nbsp;'}</small></button>` };
  const sel = W && W.days[D.iso];
  const note = !W ? (S.wxErr ? '날씨를 불러오지 못했어요.' : '날씨를 불러오는 중…')
    : sel ? `${D.md}(${D.dow}) ${esc(sel.label)}${sel.max != null ? ` · 최고 ${sel.max}° / 최저 ${sel.min}°` : ''}${sel.pop != null ? ` · 강수 ${sel.pop}%` : ''}${sel.rel ? ` · 신뢰도 ${esc(sel.rel)}` : ''}`
    : `${D.md}(${D.dow}) 예보는 아직 발표 전이에요. 기상청 주간예보는 7일 앞까지 나와요.`;
  el.innerHTML = `<div class="wxh"><b>삿포로 날씨</b><span>${rep ? '일본 기상청 ' + esc(rep) + ' 발표' : ''}</span><a href="${YAHOO_URL}" target="_blank" rel="noopener">Yahoo!天気 ↗</a></div><div class="wxg">${DAYS.map(tile).join('')}</div><p class="wxn">${note}</p>`;
}
async function refreshWeather(minAge = 0) {
  if (!S.wx) S.wx = cachedWeather(); // 저장된 예보로 먼저 채우고
  if (wxBusy) return; wxBusy = true; rWeather();
  try { S.wx = await loadWeather(minAge); S.wxErr = false } catch (e) { if (!S.wx) S.wxErr = true }
  wxBusy = false; rWeather();
}

/* 일정 */
function rowItem(i, ps) {
  const map = okUrl(i.mapUrl) || (i.place ? gm(i.place) : ''); const rs = { 완료: 'ok', 필요: 'need', 불필요: 'no' }[i.reserve];
  return `<article class="it t-${TYPES[i.type] || 'see'}"><div class="slot">${esc(i.slot)}</div><div class="card">
 <div class="top"><span class="tag">${esc(i.type || '일정')}</span>${rs ? `<span class="rv ${rs}">예약 ${esc(i.reserve)}</span>` : ''}${S.owner ? `<button class="lnk" data-act="edit" data-col="items" data-id="${esc(i.id)}">수정</button>` : ''}</div>
 <h3>${esc(i.title)}</h3>${i.place ? `<p class="pl">${esc(i.place)}${map ? ` · <a href="${esc(map)}" target="_blank" rel="noopener">구글맵 ↗</a>` : ''}</p>` : ''}
 ${(i.hours || i.closed) ? `<dl>${i.hours ? `<dt>영업</dt><dd>${esc(i.hours)}</dd>` : ''}${i.closed ? `<dt>휴무</dt><dd>${esc(i.closed)}</dd>` : ''}</dl>` : ''}
 ${i.memo ? `<p class="memo">${esc(i.memo)}</p>` : ''}
 ${Array.isArray(i.alts) && i.alts.length ? `<details class="alts"><summary>대안 ${i.alts.length}곳 보기</summary><ul>${i.alts.filter(a => a && a.name).map(a => `<li><b>${esc(a.name)}</b>${a.note ? ` <span>— ${esc(a.note)}</span>` : ''}${(a.place || a.name) ? ` · <a href="${esc(gm(a.place || a.name))}" target="_blank" rel="noopener">구글맵 ↗</a>` : ''}</li>`).join('')}</ul></details>` : ''}
 ${(ps.length || canUpload()) ? `<div class="ph">${ps.map(thumb).join('')}${canUpload() ? `<button class="add" data-act="addPhoto" data-id="${esc(i.id)}">+ 사진</button>` : ''}</div>` : ''}
 </div></article>`
}
function rSchedule() {
  rWeather();
  $('#strip').innerHTML = DAYS.map(x => `<button class="tk${x.d === S.day ? ' on' : ''}" data-act="day" data-d="${x.d}" aria-pressed="${x.d === S.day}"><b>DAY ${x.d}</b><span>${x.md} ${x.dow}</span><i>${esc(x.base)}</i></button>`).join('');
  const D = DAYS[S.day - 1]; const list = S.items.filter(i => +i.day === S.day).sort(byOrder); const ph = allPhotos();
  $('#dayhead').innerHTML = `<h2>${D.md} (${D.dow})</h2><p>${esc(D.base)}</p>${S.owner ? '<button class="btn sm" data-act="new" data-col="items">+ 일정 추가</button>' : ''}`;
  $('#items').innerHTML = list.length ? list.map(i => rowItem(i, ph.filter(p => p.item === i.id).sort((a, b) => a.at - b.at))).join('') : `<p class="empty">${S.ready ? '이 날 일정이 아직 없어요.' : '일정을 불러오는 중…'}</p>`
}

/* 전체 사진 갤러리 */
function rGallery() {
  const ph = allPhotos().sort((a, b) => a.at - b.at); const dayOf = p => { const it = S.items.find(i => i.id === p.item); return it ? +it.day : 0 };
  let h = `<h2 class="sec">여행 사진</h2><p class="muted">모두가 올린 사진 ${ph.length}장 · 일정 카드의 "+ 사진"으로 올릴 수 있어요. 내가 올린 사진만 지울 수 있어요.</p>`;
  if (S.owner) h += `<label class="switch"><input type="checkbox" data-act="allowUp"${S.allowUploads ? ' checked' : ''}><span>동행자 사진 업로드 허용</span></label>`;
  else if (S.canWrite && !S.allowUploads) h += `<p class="note">지금은 사진 업로드가 잠겨 있어요.</p>`;
  if (!ph.length) h += `<p class="empty">${S.ready ? '아직 올린 사진이 없어요.' : '불러오는 중…'}</p>`;
  else {
    const groups = [...DAYS.map(x => [x.d, `DAY ${x.d} · ${x.md} (${x.dow})`]), [0, '기타']];
    for (const [d, label] of groups) { const g = ph.filter(p => dayOf(p) === d); if (!g.length) continue; h += `<div class="gday"><h3>${esc(label)}</h3><span>${g.length}장</span></div><div class="ph gal">${g.map(thumb).join('')}</div>` }
  }
  $('#gallery').innerHTML = h
}

/* 정산 */
function settle(cur) {
  const ms = members(), bal = {}; ms.forEach(m => bal[m] = 0); let total = 0;
  allExp().filter(e => e.cur === cur).forEach(e => { const sp = (e.split.length ? e.split : ms); const a = +e.amount || 0; if (!sp.length || a <= 0) return; total += a; const payer = personOf(e.u); bal[payer] = (bal[payer] || 0) + a; sp.forEach(m => bal[m] = (bal[m] || 0) - a / sp.length) });
  const pos = [], neg = []; Object.entries(bal).forEach(([u, v]) => { if (v > 0.5) pos.push([u, v]); else if (v < -0.5) neg.push([u, -v]) }); pos.sort((a, b) => b[1] - a[1]); neg.sort((a, b) => b[1] - a[1]);
  const tr = []; let i = 0, j = 0; while (i < neg.length && j < pos.length) { const x = Math.min(neg[i][1], pos[j][1]); tr.push([neg[i][0], pos[j][0], x]); neg[i][1] -= x; pos[j][1] -= x; if (neg[i][1] < 0.5) i++; if (pos[j][1] < 0.5) j++ }
  return { bal, tr, total }
}
function rMoney() {
  const ex = allExp().sort((a, b) => (b.at || 0) - (a.at || 0)); const curs = ['JPY', 'KRW'].filter(c => ex.some(e => e.cur === c)); const rcs = allReceipts();
  let h = `<h2 class="sec">경비 정산</h2><div class="seg" role="tablist"><button role="tab" data-act="mtab" data-t="calc" aria-selected="${S.moneyTab === 'calc'}">정산</button><button role="tab" data-act="mtab" data-t="rc" aria-selected="${S.moneyTab === 'rc'}">영수증·증빙 ${rcs.length ? `<span>${rcs.length}</span>` : ''}</button></div>`;
  if (S.moneyTab === 'rc') { $('#money').innerHTML = h + rReceipts(rcs, ex); return }
  h += `<p class="muted">각자 결제한 내역을 올리면 누가 누구에게 얼마를 보내면 되는지 계산해요. 같은 이름은 기기가 달라도 한 사람으로 계산해요. 내역은 입력한 기기에서만 고치거나 지울 수 있어요.</p>`;
  const sumBy = (c, m) => ex.filter(e => e.cur === c && e.method === m).reduce((t, e) => t + (+e.amount || 0), 0);
  h += curs.length ? curs.map(c => {
    const s = settle(c); return `<div class="box"><div class="muted">총 지출 (${c === 'JPY' ? '엔화' : '원화'})</div><div class="big-n">${money(s.total, c)}</div><div class="muted">💴 현금 ${money(sumBy(c, '현금'), c)} · 💳 카드 ${money(sumBy(c, '카드'), c)}</div>
  ${Object.entries(s.bal).map(([u, v]) => `<div class="tr"><span>${esc(personLabel(u))}</span><span class="amt ${v > 0.5 ? 'pos' : v < -0.5 ? 'neg' : ''}">${v > 0.5 ? '받을 돈 ' : v < -0.5 ? '낼 돈 ' : ''}${money(Math.abs(v), c)}</span></div>`).join('')}
  ${s.tr.length ? `<div class="cat">보내면 끝</div>${s.tr.map(([a, b, x]) => `<div class="tr"><span>${esc(personLabel(a))} → ${esc(personLabel(b))}</span><span class="amt">${money(x, c)}</span></div>`).join('')}` : '<p class="muted">정산할 금액이 없어요.</p>'}</div>`
  }).join('') : `<p class="empty">${S.ready ? '아직 올린 지출이 없어요.' : '불러오는 중…'}</p>`;
  if (S.canWrite) h += `<button class="btn pri" data-act="newExp">+ 지출 추가</button>`;
  if (ex.length) h += `<div class="cat">지출 내역</div>` + ex.map(e => { const n = rcs.filter(r => r.exp === e.eid).length; return `<button class="ex" data-act="exp" data-u="${esc(e.u)}" data-e="${esc(e.eid)}"><span>${esc(e.title)}</span><span class="amt">${money(+e.amount || 0, e.cur)}</span><small>${esc(personLabel(personOf(e.u)))} 결제 · ${e.method === '카드' ? '💳 카드' : '💴 현금'} · ${e.day ? 'DAY ' + esc(e.day) : ''} · ${e.split.length || members().length}명${n ? ` · 🧾 ${n}` : ''}</small></button>` }).join('');
  $('#money').innerHTML = h
}
function rReceipts(rcs, ex) {
  let h = `<p class="muted">영수증 사진이나 결제 화면 스크린샷을 올려 두는 곳이에요. 지출 내역에 연결하면 그 내역에서도 바로 볼 수 있어요. 내가 올린 것만 지울 수 있어요.</p>`;
  if (S.canWrite) h += `<button class="btn pri" data-act="newRc">+ 영수증·스크린샷 올리기</button>`;
  if (!rcs.length) return h + `<p class="empty">${S.ready ? '아직 올린 영수증이 없어요.' : '불러오는 중…'}</p>`;
  const groups = ex.map(e => [e, rcs.filter(r => r.exp === e.eid)]).filter(([, g]) => g.length);
  const loose = rcs.filter(r => !r.exp || !ex.some(e => e.eid === r.exp));
  for (const [e, g] of groups) h += `<div class="gday"><h3>${esc(e.title)}</h3><span>${money(+e.amount || 0, e.cur)} · ${e.method === '카드' ? '💳' : '💴'} · ${esc(personLabel(personOf(e.u)))}</span></div><div class="ph gal">${g.map(rcThumb).join('')}</div>`;
  if (loose.length) h += `<div class="gday"><h3>지출 미연결</h3><span>${loose.length}장</span></div><div class="ph gal">${loose.map(rcThumb).join('')}</div>`;
  return h
}
async function uploadReceipts(files, expId, cap) {
  let n = 0;
  for (const [k, f] of files.entries()) {
    toast(`영수증 올리는 중… (${k + 1}/${files.length})`);
    if (f.type && !OK_TYPES.includes(f.type)) { toast('이 형식은 올릴 수 없어요. JPG나 PNG로 올려 주세요'); continue }
    let b = f; try { b = await shrink(f, 2560, .9) } catch (e) { }
    const type = b.type || f.type || 'image/jpeg';
    if (!OK_TYPES.includes(type)) { toast('이 형식은 올릴 수 없어요'); continue }
    if (b.size > MAX_BYTES) { toast('파일이 너무 커요 (10MB 이하)'); continue }
    const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heif' }[type];
    const path = `${S.trip}/${S.me}/${crypto.randomUUID()}.${ext}`;
    const up = await sb.storage.from('receipts').upload(path, b, { contentType: type, upsert: false });
    if (up.error) { toast(errMsg(up.error)); continue }
    const ins = await sb.from('receipts').insert({ trip_id: S.trip, user_id: S.me, expense_id: expId || null, path, caption: cap || null });
    if (ins.error) { toast(errMsg(ins.error)); await sb.storage.from('receipts').remove([path]); continue }
    n++
  }
  await load('receipts'); return n
}
function openRcUpload() {
  const ex = allExp().sort((a, b) => (b.at || 0) - (a.at || 0));
  sheet(`<h3>영수증·스크린샷 올리기</h3><form id="rf"><label class="f">사진 (여러 장 가능)<input type="file" id="r_f" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" multiple required></label>
 <label class="f">연결할 지출 (선택)<select id="r_e"><option value="">연결 안 함</option>${ex.map(e => `<option value="${esc(e.eid)}">${esc(e.title)} · ${money(+e.amount || 0, e.cur)} · ${esc(personOf(e.u))}</option>`).join('')}</select></label>
 <label class="f">메모 (선택)<textarea id="r_c" rows="2" maxlength="300"></textarea></label><button class="btn pri" type="submit">올리기</button><p class="note">JPG·PNG·WebP·HEIC, 장당 10MB 이하. 글씨가 읽히도록 긴 변 2560px까지 유지해요.</p></form>`);
  $('#rf').onsubmit = async e => { e.preventDefault(); const files = [...$('#r_f').files], exp = $('#r_e').value, cap = $('#r_c').value.trim(); closeSheet(); const n = await uploadReceipts(files, exp, cap); if (n) toast(`영수증 ${n}장을 올렸어요`) }
}
function openReceipt(a) {
  const p = allReceipts().find(x => x.a === a); if (!p) return; const mine = p.u === S.me; const e = allExp().find(x => x.eid === p.exp);
  sheet(`<img class="big" data-key="${esc(ukey(p))}"${src(p) ? ` src="${esc(src(p))}"` : ''} alt="${esc(p.cap || '영수증')}"><p class="cap">${esc(p.cap || '')}</p><p class="by">${esc(personLabel(personOf(p.u)))}${p.at ? ' · ' + esc(new Date(p.at).toLocaleDateString('ko-KR')) : ''}${e ? ' · ' + esc(e.title) + ' ' + money(+e.amount || 0, e.cur) : ' · 지출 미연결'}</p>${src(p) ? `<p class="pl"><a href="${esc(src(p))}" target="_blank" rel="noopener">원본 크게 보기 ↗</a></p>` : ''}${mine ? `<div class="row"><button class="btn danger" data-act="delRc" data-a="${esc(a)}">삭제</button></div>` : ''}`)
}

function openExp(e) {
  const ms = members(); const v = e || { cur: 'JPY', day: S.day, split: ms, method: '카드' }; const rcs = e ? allReceipts().filter(r => r.exp === e.eid) : [];
  sheet(`<h3>지출 ${e ? '수정' : '추가'}</h3><form id="xf"><label class="f">항목<input id="x_t" required maxlength="100" value="${esc(v.title)}"></label>
 <div class="grid2"><label class="f">금액<input id="x_a" type="number" inputmode="numeric" min="1" step="1" required value="${esc(v.amount)}"></label><label class="f">통화<select id="x_c"><option value="JPY"${v.cur === 'JPY' ? ' selected' : ''}>엔 (¥)</option><option value="KRW"${v.cur === 'KRW' ? ' selected' : ''}>원 (₩)</option></select></label></div>
 <div class="grid2"><label class="f">결제 수단<select id="x_m"><option value="현금"${v.method === '현금' ? ' selected' : ''}>💴 현금</option><option value="카드"${v.method === '카드' ? ' selected' : ''}>💳 카드</option></select></label><label class="f">날짜<select id="x_d">${DAYS.map(x => `<option value="${x.d}"${+v.day === x.d ? ' selected' : ''}>DAY ${x.d} · ${x.md}</option>`).join('')}</select></label></div>
 <div class="f">함께 쓴 사람<div class="chips">${ms.map(m => `<label><input type="checkbox" value="${esc(m)}"${(v.split || []).includes(m) ? ' checked' : ''}><span>${esc(personLabel(m))}</span></label>`).join('')}</div></div>
 <div class="f">영수증·스크린샷 (선택)${rcs.length ? `<div class="ph">${rcs.map(rcThumb).join('')}</div>` : ''}<input type="file" id="x_r" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" multiple></div>
 <div class="row"><button class="btn pri" type="submit">저장</button>${e ? `<button class="btn danger" type="button" data-act="delExp" data-e="${esc(e.eid)}">삭제</button>` : ''}</div></form>`);
  $('#xf').onsubmit = ev => {
    ev.preventDefault(); const split = [...document.querySelectorAll('#xf .chips input:checked')].map(x => x.value); if (!split.length) return toast('함께 쓴 사람을 한 명 이상 골라 주세요');
    const amount = Math.round(+$('#x_a').value || 0); if (amount <= 0) return toast('금액을 입력해 주세요');
    const row = { trip_id: S.trip, id: e ? e.eid : rid('e'), user_id: S.me, title: $('#x_t').value.trim(), amount, cur: $('#x_c').value, method: $('#x_m').value, day: +$('#x_d').value, split: split.map(repUid).filter(Boolean) };
    const files = [...$('#x_r').files];
    closeSheet();
    queue('exp', async () => { must(await sb.from('expenses').upsert(row)); await load('expenses'); if (files.length) await uploadReceipts(files, row.id, '') }).then(ok => ok && toast(files.length ? '저장하고 영수증을 올렸어요' : '저장했어요'))
  }
}
function delExp(eid) { closeSheet(); queue('exp', async () => { must(await sb.from('expenses').delete().eq('trip_id', S.trip).eq('id', eid)); await load('expenses') }).then(ok => ok && toast('삭제했어요')) }

/* 준비물 */
function rPack() {
  const L = [...S.packing].sort(byOrder); const done = S.checks || {}; const cats = [...new Set(L.map(p => p.cat || '기타'))]; const my = L.filter(p => done[p.id]).length;
  let h = `<h2 class="sec">준비물</h2><div class="box"><div class="big-n">${my} / ${L.length}</div><div class="muted">내가 챙긴 것 · 체크는 사람마다 따로 저장돼요</div></div>`;
  if (S.owner) h += `<button class="btn sm" data-act="new" data-col="packing">+ 준비물 추가</button>`;
  h += L.length ? cats.map(c => `<div class="cat">${esc(c)}</div>` + L.filter(p => (p.cat || '기타') === c).map(p => `<label class="ck${done[p.id] ? ' done' : ''}"><input type="checkbox" data-act="chk" data-id="${esc(p.id)}"${done[p.id] ? ' checked' : ''}${S.canWrite ? '' : ' disabled'}><span>${esc(p.name)}</span>${S.owner ? `<button class="lnk" data-act="edit" data-col="packing" data-id="${esc(p.id)}">수정</button>` : ''}</label>`).join('')).join('') : `<p class="empty">${S.ready ? '준비물 목록이 비어 있어요.' : '불러오는 중…'}</p>`;
  $('#pack').innerHTML = h
}

/* 예약 */
function rBook() {
  const L = [...S.bookings].sort(byOrder);
  let h = `<h2 class="sec">항공·숙소 예약</h2>${S.owner ? '<button class="btn sm" data-act="new" data-col="bookings">+ 예약 정보 추가</button>' : ''}`;
  h += L.length ? L.map(b => {
    const l = okUrl(b.link); const st = { 미예약: 'need', 예약완료: 'ok', 결제완료: 'ok' }[b.status] || 'no'; return `<div class="box bk"><div class="top"><span class="tag">${esc(b.kind)}</span><span class="rv ${st}">${esc(b.status || '')}</span>${S.owner ? `<button class="lnk" data-act="edit" data-col="bookings" data-id="${esc(b.id)}">수정</button>` : ''}</div>
 <h3>${esc(b.title)}</h3>${b.date ? `<div class="dt">${esc(b.date)}</div>` : ''}${b.detail ? `<p class="memo">${esc(b.detail)}</p>` : ''}${l ? `<p class="pl"><a href="${esc(l)}" target="_blank" rel="noopener">예약 페이지 ↗</a></p>` : ''}${b.memo ? `<p class="memo muted">${esc(b.memo)}</p>` : ''}</div>`
  }).join('') : `<p class="empty">${S.ready ? '예약 정보가 아직 없어요.' : '불러오는 중…'}</p>`;
  h += `<p class="note">여기 적은 내용은 초대 링크를 받은 사람 모두가 볼 수 있어요. 카드 번호나 비밀번호는 적지 마세요.</p>`;
  $('#book').innerHTML = h
}

function render() { rSchedule(); rGallery(); rMoney(); rPack(); rBook(); fillNames() }
const TABS = ['schedule', 'gallery', 'money', 'packing', 'booking'];
function showTab(t) {
  if (!TABS.includes(t)) t = 'schedule'; S.tab = t;
  document.querySelectorAll('.view').forEach(v => v.hidden = v.id !== 'v-' + t); document.querySelectorAll('.tabs button').forEach(b => b.toggleAttribute('aria-current', false) || b.dataset.t === t && b.setAttribute('aria-current', 'page'))
}

/* 사진 */
async function shrink(f, maxSide = 2048, q = .85) {
  const bm = await createImageBitmap(f); const k = Math.min(1, maxSide / Math.max(bm.width, bm.height)); const c = document.createElement('canvas'); c.width = Math.round(bm.width * k); c.height = Math.round(bm.height * k); c.getContext('2d').drawImage(bm, 0, 0, c.width, c.height);
  return new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('x')), 'image/jpeg', q))
}
function openUpload(item) {
  sheet(`<h3>사진 올리기</h3><form id="uf"><label class="f">사진 (여러 장 가능)<input type="file" id="u_f" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" multiple required></label><label class="f">설명 (선택)<textarea id="u_c" rows="2" maxlength="300"></textarea></label><button class="btn pri" type="submit">올리기</button><p class="note">JPG·PNG·WebP·HEIC, 장당 10MB 이하. 긴 변 2048px로 줄여서 올려요.</p></form>`);
  $('#uf').onsubmit = e => { e.preventDefault(); doUpload(item, [...$('#u_f').files], $('#u_c').value.trim()) }
}
async function doUpload(item, files, cap) {
  if (!files.length) return; closeSheet(); let n = 0;
  for (const [k, f] of files.entries()) {
    toast(`사진 올리는 중… (${k + 1}/${files.length})`);
    if (f.type && !OK_TYPES.includes(f.type)) { toast('이 형식은 올릴 수 없어요. JPG나 PNG로 올려 주세요'); continue }
    let b = f; try { b = await shrink(f) } catch (e) { }
    const type = b.type || f.type || 'image/jpeg';
    if (!OK_TYPES.includes(type)) { toast('이 형식은 올릴 수 없어요'); continue }
    if (b.size > MAX_BYTES) { toast('사진이 너무 커요 (10MB 이하)'); continue }
    const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heif' }[type];
    const path = `${S.trip}/${S.me}/${crypto.randomUUID()}.${ext}`;
    const up = await sb.storage.from(BUCKET).upload(path, b, { contentType: type, upsert: false });
    if (up.error) { toast(errMsg(up.error)); continue }
    const ins = await sb.from('photos').insert({ trip_id: S.trip, user_id: S.me, item_id: item, path, caption: cap || null });
    if (ins.error) { toast(errMsg(ins.error)); await sb.storage.from(BUCKET).remove([path]); continue }
    n++
  }
  await load('photos'); if (n) toast(`사진 ${n}장을 올렸어요`)
}
function openPhoto(a) {
  const p = allPhotos().find(x => x.a === a); if (!p) return; const mine = p.u === S.me; const it = S.items.find(i => i.id === p.item);
  sheet(`<img class="big" data-key="${esc(ukey(p))}"${src(p) ? ` src="${esc(src(p))}"` : ''} alt="${esc(p.cap || '여행 사진')}"><p class="cap">${esc(p.cap || '')}</p><p class="by"><span data-uid="${esc(p.u)}">…</span>${p.at ? ' · ' + esc(new Date(p.at).toLocaleDateString('ko-KR')) : ''}${it ? ' · ' + esc(it.title) : ''}</p>${mine ? `<div class="row"><button class="btn" data-act="capEdit" data-a="${esc(a)}">설명 수정</button><button class="btn danger" data-act="delPhoto" data-a="${esc(a)}">삭제</button></div>` : ''}`)
}

/* 데이터 읽기 */
async function load(what) {
  const t = S.trip;
  const doc = async (tb, key) => { const { data, error } = await sb.from(tb).select('id,data').eq('trip_id', t); if (!error) S[key] = (data || []).map(r => ({ ...(r.data || {}), id: r.id })) };
  const jobs = {
    items: () => doc('items', 'items'), bookings: () => doc('bookings', 'bookings'), packing: () => doc('packing_items', 'packing'),
    photos: async () => { const { data, error } = await sb.from('photos').select('id,user_id,item_id,path,caption,created_at').eq('trip_id', t); if (!error) S.photos = data || [] },
    receipts: async () => { const { data, error } = await sb.from('receipts').select('id,user_id,expense_id,path,caption,created_at').eq('trip_id', t); if (!error) S.receipts = data || [] },
    expenses: async () => { const { data, error } = await sb.from('expenses').select('id,user_id,title,amount,cur,method,day,split,created_at').eq('trip_id', t); if (!error) S.expenses = data || [] },
    members: async () => { const { data, error } = await sb.from('trip_members').select('user_id,role,nickname').eq('trip_id', t); if (!error) S.memberRows = data || [] },
    checks: async () => { const { data } = await sb.from('packing_checks').select('done').eq('trip_id', t).eq('user_id', S.me).maybeSingle(); S.checks = (data && data.done) || {} },
    trip: async () => { const { data } = await sb.from('trips').select('allow_uploads').eq('id', t).maybeSingle(); if (data) S.allowUploads = !!data.allow_uploads }
  };
  await Promise.all((what ? [what] : Object.keys(jobs)).map(k => jobs[k]()));
  render()
}
const REALTIME = { items: 'items', bookings: 'bookings', packing_items: 'packing', photos: 'photos', expenses: 'expenses', receipts: 'receipts', trip_members: 'members', trips: 'trip' };
const rtTimers = {};
function subscribe() {
  let ch = sb.channel('trip-' + S.trip);
  for (const [tb, key] of Object.entries(REALTIME)) ch = ch.on('postgres_changes', { event: '*', schema: 'public', table: tb }, () => { clearTimeout(rtTimers[key]); rtTimers[key] = setTimeout(() => load(key), 250) });
  ch.subscribe();
  // 휴대폰에서 앱 전환 후 돌아오면 최신으로 다시 읽기
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') load() })
}

/* 클릭 */
document.addEventListener('click', async ev => {
  const t = ev.target.closest('[data-act]'); if (!t) return; const a = t.dataset.act;
  if (a === 'close') return closeSheet();
  if (a === 'tab') { location.hash = t.dataset.t; return }
  if (a === 'day') { S.day = +t.dataset.d; try { localStorage.setItem('sp-day', S.day) } catch (e) { } rSchedule(); fillNames(); return }
  if (!sb || !S.role) return;
  if (a === 'chk') { if (!S.canWrite) return; const id = t.dataset.id; const done = { ...S.checks }; if (t.checked) done[id] = true; else delete done[id]; S.checks = done; rPack(); queue('chk', async () => must(await sb.from('packing_checks').upsert({ trip_id: S.trip, user_id: S.me, done, updated_at: new Date().toISOString() }))); return }
  if (a === 'allowUp') { if (!S.owner) return; const v = t.checked; queue('trip', async () => { must(await sb.from('trips').update({ allow_uploads: v }).eq('id', S.trip)); await load('trip') }).then(ok => ok && toast(v ? '사진 업로드를 허용했어요' : '사진 업로드를 잠갔어요')); return }
  if (a === 'new' || a === 'edit') {
    if (!S.owner) return; const col = t.dataset.col; if (!F[col]) return; const arr = S[col]; const id = a === 'edit' ? t.dataset.id : null;
    const v = id ? arr.find(x => x.id === id) : { day: S.day, order: (Math.max(0, ...arr.filter(x => col !== 'items' || +x.day === S.day).map(x => +x.order || 0)) + 1), slot: '오전', type: '관광', kind: '숙소', status: '미예약', cat: '기타' }; if (!v) return;
    sheet(`<h3>${TITLE[col]} ${id ? '수정' : '추가'}</h3><form id="ef">${formHtml(F[col], v)}<div class="row"><button class="btn pri" type="submit">저장</button>${id ? `<button class="btn danger" type="button" data-act="del" data-col="${col}" data-id="${esc(id)}">삭제</button>` : ''}</div></form>`);
    $('#ef').onsubmit = e => {
      e.preventDefault(); const data = readForm(F[col]); const key = id || rid(col[0]); if (!okSeg(key)) return;
      const prev = id ? (({ id: _x, ...r }) => r)(arr.find(x => x.id === id) || {}) : {};
      closeSheet(); queue(col, async () => { must(await sb.from(TABLE[col]).upsert({ trip_id: S.trip, id: key, data: { ...prev, ...data }, updated_at: new Date().toISOString() })); await load(col) }).then(ok => ok && toast('저장했어요'))
    }; return
  }
  if (a === 'del') { const col = t.dataset.col, id = t.dataset.id; if (!F[col] || !okSeg(id)) return; sheet(`<h3>삭제할까요?</h3><p>이 ${TITLE[col]} 항목을 지우면 되돌릴 수 없어요.</p><div class="row"><button class="btn danger" data-act="delYes" data-col="${col}" data-id="${esc(id)}">삭제</button><button class="btn" data-act="close">취소</button></div>`); return }
  if (a === 'delYes') { const col = t.dataset.col, id = t.dataset.id; closeSheet(); queue(col, async () => { must(await sb.from(TABLE[col]).delete().eq('trip_id', S.trip).eq('id', id)); await load(col) }).then(ok => ok && toast('삭제했어요')); return }
  if (a === 'addPhoto') { if (!canUpload()) return toast('사진을 올릴 권한이 없어요'); openUpload(t.dataset.id); return }
  if (a === 'photo') return openPhoto(t.dataset.a);
  if (a === 'capEdit') {
    const p = allPhotos().find(x => x.a === t.dataset.a && x.u === S.me); if (!p) return; sheet(`<h3>설명 수정</h3><form id="cf"><label class="f">설명<textarea id="c_t" rows="3" maxlength="300">${esc(p.cap || '')}</textarea></label><button class="btn pri" type="submit">저장</button></form>`);
    $('#cf').onsubmit = e => { e.preventDefault(); const c = $('#c_t').value.trim(); closeSheet(); queue('photos', async () => { must(await sb.from('photos').update({ caption: c || null }).eq('id', p.a)); await load('photos') }).then(ok => ok && toast('저장했어요')) }; return
  }
  if (a === 'delPhoto') { sheet(`<h3>사진을 삭제할까요?</h3><p>삭제하면 되돌릴 수 없어요.</p><div class="row"><button class="btn danger" data-act="delPhotoYes" data-a="${esc(t.dataset.a)}">삭제</button><button class="btn" data-act="close">취소</button></div>`); return }
  if (a === 'delPhotoYes') {
    const p = allPhotos().find(x => x.a === t.dataset.a && x.u === S.me); if (!p) return; closeSheet();
    queue('photos', async () => { const r = await sb.from('photos').delete().eq('id', p.a).select('id'); must(r); if (!r.data || !r.data.length) throw { code: '42501' }; await sb.storage.from(BUCKET).remove([p.path]); await load('photos') }).then(ok => ok && toast('사진을 삭제했어요')); return
  }
  if (a === 'mtab') { S.moneyTab = t.dataset.t === 'rc' ? 'rc' : 'calc'; rMoney(); return }
  if (a === 'newRc') return S.canWrite && openRcUpload();
  if (a === 'rc') return openReceipt(t.dataset.a);
  if (a === 'delRc') { sheet(`<h3>영수증을 삭제할까요?</h3><p>삭제하면 되돌릴 수 없어요.</p><div class="row"><button class="btn danger" data-act="delRcYes" data-a="${esc(t.dataset.a)}">삭제</button><button class="btn" data-act="close">취소</button></div>`); return }
  if (a === 'delRcYes') {
    const p = allReceipts().find(x => x.a === t.dataset.a && x.u === S.me); if (!p) return; closeSheet();
    queue('rc', async () => { const r = await sb.from('receipts').delete().eq('id', p.a).select('id'); must(r); if (!r.data || !r.data.length) throw { code: '42501' }; await sb.storage.from('receipts').remove([p.path]); await load('receipts') }).then(ok => ok && toast('영수증을 삭제했어요')); return
  }
  if (a === 'newExp') return S.canWrite && openExp(null);
  if (a === 'exp') { const e = allExp().find(x => x.eid === t.dataset.e && x.u === t.dataset.u); if (e && e.u === S.me) openExp(e); else if (e) toast(personOf(e.u) === myPerson() ? '이 내역은 처음 입력한 기기에서만 고칠 수 있어요' : '다른 사람의 내역은 그 사람만 고칠 수 있어요'); return }
  if (a === 'delExp') return delExp(t.dataset.e);
});
document.addEventListener('error', e => { const i = e.target; if (i && i.tagName === 'IMG' && i.parentNode && i.parentNode.classList) i.parentNode.classList.add('miss') }, true);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#sheet').hidden) closeSheet() });
$('#sheet').addEventListener('click', e => { if (e.target.id === 'sheet') closeSheet() });
addEventListener('hashchange', () => showTab(location.hash.slice(1)));
showTab(location.hash.slice(1)); render(); refreshWeather();
// 사이트를 열 때마다 최신 예보를 받고, 앱으로 돌아오거나 켜 둔 동안에는 10분마다 확인
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refreshWeather(10 * 60e3) });
setInterval(() => { if (document.visibilityState === 'visible') refreshWeather(10 * 60e3) }, 10 * 60e3);

/* 시작: 익명 로그인 → 초대 토큰 확인 → 데이터 */
function gate(title, msg, form) {
  const g = $('#gate'); g.innerHTML = `<h2>${esc(title)}</h2><p>${esc(msg)}</p>${form || ''}`; g.hidden = false;
  $('#app').hidden = true; document.querySelector('.tabs').hidden = true
}
function ungate() { $('#gate').hidden = true; $('#app').hidden = false; document.querySelector('.tabs').hidden = false }
const askNick = () => new Promise(res => {
  gate('여행에 참여하기', '함께 보는 사람들에게 보일 이름을 정해 주세요. 사진·정산에 이 이름이 표시돼요.', `<form id="nf"><label class="f">이름<input id="n_v" required maxlength="20" autocomplete="nickname" placeholder="예: 길동"></label><button class="btn pri" type="submit">참여하기</button></form>`);
  $('#n_v').focus(); $('#nf').onsubmit = e => { e.preventDefault(); const v = $('#n_v').value.trim(); if (v) res(v) }
});

(async () => {
  if (!sb) return gate('설정이 필요해요', 'Supabase 환경변수가 설정되지 않았어요.');
  const m = location.pathname.match(/^\/t\/([0-9a-f-]{36})\/?$/i);
  if (!m || !UUID.test(m[1])) return gate('초대 링크로 접속해 주세요', '여행을 만든 사람에게 받은 링크로 들어오면 일정과 사진을 볼 수 있어요.');
  S.trip = m[1].toLowerCase();
  const hp = new URLSearchParams(location.hash.slice(1)); const token = hp.get('k');

  let { data: { session } } = await sb.auth.getSession();
  if (session) { const u = await sb.auth.getUser(); if (u.error && u.error.status && u.error.status < 500) { await sb.auth.signOut({ scope: 'local' }); session = null } }
  if (!session) {
    const r = await sb.auth.signInAnonymously();
    if (r.error) return gate('접속하지 못했어요', '잠시 후 다시 시도해 주세요. 계속 안 되면 링크를 보낸 사람에게 알려 주세요.');
    session = r.data.session
  }
  S.me = session.user.id;

  if (token) {
    let r = await sb.rpc('join_trip', { p_trip: S.trip, p_token: token, p_nickname: null });
    if (r.error && /nickname_required/.test(r.error.message)) { const nick = await askNick(); r = await sb.rpc('join_trip', { p_trip: S.trip, p_token: token, p_nickname: nick }) }
    if (r.error) return gate('초대 링크가 올바르지 않아요', /invalid_invite/.test(r.error.message) ? '링크가 만료됐거나 잘못됐어요. 링크를 보낸 사람에게 새 링크를 받아 주세요.' : '잠시 후 다시 시도해 주세요.');
    history.replaceState(null, '', location.pathname + location.search + '#schedule');
  }
  const { data: me } = await sb.from('trip_members').select('role,nickname').eq('trip_id', S.trip).eq('user_id', S.me).maybeSingle();
  if (!me) return gate('초대 링크로 접속해 주세요', '이 기기에서는 아직 이 여행에 참여하지 않았어요. 받은 초대 링크를 이 기기에서 한 번 열어 주세요.');
  S.role = me.role; S.owner = me.role === 'editor'; S.canWrite = me.role !== 'viewer';
  ungate();
  await load(); S.ready = true; render(); subscribe();
})();
