(() => {
'use strict';
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const nf = new Intl.NumberFormat('he-IL', {maximumFractionDigits: 2});
const money = n => '₪' + nf.format(Math.round((n || 0) * 100) / 100);
const M = n => `<span class="num">${esc(money(n))}</span>`;
const num = v => { if (v === '' || v == null) return null; const x = Number(v); return isFinite(x) ? x : null; };

let S = {settings: {avgGift: 450, portions: 600}, expenses: [], groups: []};
let sb = null, uid = null, toastT = 0;
const note = (t, ms = 2600) => { $('note').textContent = t || ''; clearTimeout(toastT); if (t && ms) toastT = setTimeout(() => $('note').textContent = '', ms); };

/* ---------- calculations (same logic as the Excel) ---------- */
const total = e => (e.price != null && e.qty != null) ? e.price * e.qty : null;
function payState(e) {
  const t = total(e);
  if (e.status !== 'נסגר') return {k: 'open', l: 'טרם נסגר', c: 'c-open'};
  if (t == null) return {k: 'open', l: 'נסגר · חסר מחיר', c: 'c-open'};
  const p = e.paid || 0;
  if (p >= t) return {k: 'done', l: 'שולם במלואו', c: 'c-done'};
  if (p > 0) return {k: 'due', l: 'שולמה מקדמה', c: 'c-dep'};
  return {k: 'due', l: 'טרם שולם', c: 'c-due'};
}
function totals() {
  let all = 0, closed = 0, paid = 0, due = 0, open = 0, noprice = 0;
  for (const e of S.expenses) {
    const t = total(e); paid += e.paid || 0;
    if (t == null) { noprice++; continue; }
    all += t;
    if (e.status === 'נסגר') { closed += t; due += Math.max(0, t - (e.paid || 0)); } else open += t;
  }
  return {all, closed, paid, due, open, noprice};
}
const allGuests = () => S.groups.flatMap(g => g.guests.map(x => ({...x, cat: g.name})));
const sideOf = c => (c || '').split('-')[0].trim() || 'אחר';
const palette = ['#c2456b', '#b07d22', '#7a5ea8', '#2e7d5b', '#3a6ea5', '#b4533a', '#8a4f7d', '#4f7d7a'];
const colorOf = s => { let h = 0; for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return palette[h % palette.length]; };
const initials = n => { const w = String(n).replace(/[^\p{L}\s]/gu, ' ').trim().split(/\s+/); return (w[0]?.[0] || '') + (w[1]?.[0] || ''); };

/* ---------- rendering ---------- */
const kpi = (label, val, sub, dot, cls, hl) =>
  `<div class="kpi${hl ? ' hl' : ''}"><span>${dot ? `<i class="dot" style="background:${dot}"></i>` : ''}${esc(label)}</span><b class="${cls || ''}">${val}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</div>`;

function renderSummary() {
  const T = totals(), base = T.all || 1;
  const p = T.paid / base * 100, d = T.due / base * 100, o = T.open / base * 100;
  $('aPaid').setAttribute('stroke-dasharray', `${p} ${100 - p}`);
  $('aDue').setAttribute('stroke-dasharray', `${p + d} ${Math.max(0, 100 - p - d)}`);
  $('aOpen').setAttribute('stroke-dasharray', `${Math.min(100, p + d + o)} 100`);
  $('mTotal').textContent = money(T.all);
  $('mPct').textContent = `${Math.round(p)}% שולם`;
  $('ring').setAttribute('aria-label', `סה״כ מתוכנן ${money(T.all)}. שולם ${money(T.paid)}, נשאר לשלם על מה שנסגר ${money(T.due)}, טרם נסגר ${money(T.open)}.`);
  const port = S.settings.portions || 0, gift = S.settings.avgGift || 0;
  $('figs').innerHTML =
    kpi('שולם עד כה', M(T.paid), '', '#c8922e') +
    kpi('נשאר לשלם', M(T.due), 'לספקים שנסגרו', 'var(--rose)') +
    kpi('טרם נסגר', M(T.open), 'הערכת מחיר', 'var(--track2)') +
    kpi('עלות למנה', M(port ? T.all / port : 0), `לפי ${port} מנות`) +
    (T.noprice ? kpi('פריטים בלי מחיר', `<span class="num">${T.noprice}</span>`, 'לא נכללים בסכום') : '');
  const gifts = gift * port, bal = gifts - T.all;
  $('balFigs').innerHTML = kpi('מתנות צפויות', M(gifts), `${port} × ${money(gift)}`) +
    kpi(bal >= 0 ? 'רווח צפוי' : 'הפסד צפוי', M(Math.abs(bal)), 'מתנות פחות הוצאות', '', bal >= 0 ? 'pos' : 'neg', true);
  if (document.activeElement !== $('sPortions')) $('sPortions').value = port;
  if (document.activeElement !== $('sGift')) $('sGift').value = gift;

  const cats = {};
  for (const e of S.expenses) { const t = total(e); if (!t) continue; const c = cats[e.cat] || (cats[e.cat] = {t: 0, p: 0}); c.t += t; c.p += Math.min(t, e.paid || 0); }
  const rows = Object.entries(cats).sort((a, b) => b[1].t - a[1].t), mx = rows[0]?.[1].t || 1;
  $('catBars').innerHTML = rows.map(([c, v]) => `<li><span>${esc(c)}</span>${M(v.t)}<span class="bar" aria-hidden="true"><i class="p" style="width:${(v.p / mx * 100).toFixed(1)}%"></i><i class="t" style="width:${((v.t - v.p) / mx * 100).toFixed(1)}%"></i></span></li>`).join('') || '<li class="empty">עוד אין הוצאות עם מחיר</li>';

  const G = allGuests(); let q = 0, h = 0, k = 0, m = 0, y = 0, ans = 0; const side = {};
  for (const g of G) { q += g.q || 0; h += g.h || 0; k += g.k || 0; if (g.m) m += g.q || 0; if (g.e != null) { ans++; y += g.e; } const s = sideOf(g.cat); side[s] = (side[s] || 0) + (g.q || 0); }
  $('gsSub').textContent = `${G.length} רשומות · ` + Object.entries(side).map(([s, v]) => `${s} ${v}`).join(' · ');
  $('guestFigs').innerHTML = kpi('מוזמנים', `<span class="num">${q}</span>`, 'אנשים', '', '', true) +
    kpi(port >= q ? 'מנות פנויות' : 'חסרות מנות', `<span class="num">${Math.abs(port - q)}</span>`, `${port} מנות`, '', port >= q ? 'pos' : 'neg') +
    kpi('אישרו הגעה', `<span class="num">${y}</span>`, `${ans} רשומות ענו`) +
    kpi('בהתלבטות', `<span class="num">${m}</span>`, 'אנשים') +
    kpi('לחינה', `<span class="num">${h}</span>`) + kpi('ילדים', `<span class="num">${k}</span>`);
}

const pill = id => $(id).querySelector('[aria-checked=true]')?.dataset.v || '';
function renderExpenses() {
  const q = $('eQ').value.trim().toLowerCase(), f = pill('eF');
  const list = S.expenses.filter(e => {
    if (q && !`${e.cat} ${e.desc} ${e.notes}`.toLowerCase().includes(q)) return false;
    const ps = payState(e);
    if (f === 'due') return ps.k === 'due'; if (f === 'open') return e.status !== 'נסגר';
    if (f === 'done') return ps.k === 'done'; if (f === 'noprice') return total(e) == null; return true;
  });
  const by = new Map(); for (const e of list) { if (!by.has(e.cat)) by.set(e.cat, []); by.get(e.cat).push(e); }
  $('eCount').textContent = `${list.length} פריטים · סה״כ ${money(list.reduce((s, e) => s + (total(e) || 0), 0))}`;
  $('eList').innerHTML = [...by].map(([c, arr]) => `<section class="group"><div class="ghead"><h3>${esc(c)}</h3>${M(arr.reduce((s, e) => s + (total(e) || 0), 0))}</div><ul class="items">${arr.map(e => {
    const t = total(e), ps = payState(e), rest = e.status === 'נסגר' && t != null ? t - (e.paid || 0) : null, pct = t ? Math.min(100, (e.paid || 0) / t * 100) : 0;
    return `<li><button class="item" data-e="${esc(e.id)}" aria-label="עריכת ${esc(e.desc || c)}">
      <span class="top"><span class="t">${esc(e.desc || c)}</span><span class="chip ${ps.c}">${esc(ps.l)}</span></span>
      <span class="amt">${t == null ? '<span class="muted">חסר מחיר</span>' : esc(money(t))}</span>
      ${t ? `<span class="prog" aria-hidden="true"><i style="width:${pct.toFixed(1)}%"></i></span>` : ''}
      <span class="meta">${e.qty > 1 ? `<span>${esc(nf.format(e.qty))} × ${esc(money(e.price))}</span>` : ''}${e.paid ? `<span>שולם <b>${esc(money(e.paid))}</b></span>` : ''}${rest > 0 ? `<span>יתרה <b>${esc(money(rest))}</b></span>` : ''}${e.notes ? `<span>${esc(e.notes)}</span>` : ''}</span>
    </button></li>`;
  }).join('')}</ul></section>`).join('') || '<p class="empty">לא נמצאו הוצאות</p>';
}

const openCats = new Set();
function renderGuests() {
  const q = $('gQ').value.trim().toLowerCase(), f = pill('gF'), cur = pill('gSide');
  const sides = [...new Set(S.groups.map(g => sideOf(g.name)))];
  $('gSide').innerHTML = [['', 'שני הצדדים'], ...sides.map(s => [s, s])].map(([v, l]) => `<button role="radio" data-v="${esc(v)}" aria-checked="${v === cur}">${esc(l)}</button>`).join('');
  let n = 0, ppl = 0; const filtering = q || f;
  $('gList').innerHTML = S.groups.filter(g => !cur || sideOf(g.name) === cur).map(g => {
    const arr = g.guests.filter(x => {
      if (q && !`${x.n} ${x.ph}`.toLowerCase().includes(q)) return false;
      if (f === 'maybe') return x.m; if (f === 'henna') return x.h > 0; if (f === 'kids') return x.k > 0;
      if (f === 'yes') return x.e > 0; if (f === 'no') return x.e === 0; if (f === 'nores') return x.e == null; return true;
    });
    if (!arr.length && filtering) return '';
    const p = arr.reduce((s, x) => s + (x.q || 0), 0); n += arr.length; ppl += p;
    return `<details class="group" data-g="${esc(g.id)}" ${filtering || openCats.has(g.id) ? 'open' : ''}><summary><span class="l">${esc(g.name)}</span><span class="num">${p} אנשים</span></summary><ul class="items">${arr.map(x => `<li><button class="item" data-gid="${esc(g.id)}" data-h="${esc(x.id)}" aria-label="עריכת ${esc(x.n)}">
      <span class="person"><span class="av" style="background:${colorOf(x.n)}" aria-hidden="true">${esc(initials(x.n))}</span><span><span class="t">${esc(x.n)}</span><small>${esc(x.q)} ${x.q === 1 ? 'איש' : 'אנשים'}${x.ph ? ' · <span dir="ltr">' + esc(x.ph) + '</span>' : ''}</small></span></span>
      ${(x.h || x.k || x.m || x.e != null) ? `<span class="meta">${x.e != null ? `<span class="chip ${x.e > 0 ? 'c-done' : 'c-due'}">${x.e > 0 ? 'אישרו ' + esc(x.e) : 'לא מגיעים'}</span>` : ''}${x.h ? `<span class="chip c-dep">חינה ${esc(x.h)}</span>` : ''}${x.k ? `<span class="chip c-open">ילדים ${esc(x.k)}</span>` : ''}${x.m ? '<span class="chip c-rose">בהתלבטות</span>' : ''}</span>` : ''}
    </button></li>`).join('') || '<li class="empty">אין מוזמנים בקטגוריה</li>'}</ul></details>`;
  }).join('') || '<p class="empty">לא נמצאו מוזמנים</p>';
  $('gCount').textContent = `${n} רשומות · ${ppl} אנשים`;
}
let rq = 0;
function renderHeader() {
  const st = S.settings, names = [st.groom, st.bride].filter(Boolean).join(' & ');
  $('couple').textContent = names || 'החתונה שלנו';
  let cd = '';
  if (st.date) { const days = Math.ceil((new Date(st.date + 'T00:00:00') - new Date()) / 864e5); cd = days > 0 ? `עוד ${days} ימים לחתונה` : days === 0 ? 'היום החתונה! מזל טוב' : 'מזל טוב!'; }
  $('countdown').textContent = cd;
}
function renderAll() { cancelAnimationFrame(rq); rq = requestAnimationFrame(() => { renderHeader(); renderSummary(); renderExpenses(); renderGuests(); }); }

/* ---------- Supabase storage: one table "items" (id, kind, data) ---------- */
const kindOf = id => id.split('/')[0];
let demo = false;
async function save(id, data) {
  if (demo) { note('מצב תצוגה: השינוי לא נשמר'); return true; }
  const {error} = await sb.from('items').upsert({user_id: uid, id, kind: kindOf(id), data, updated_at: new Date().toISOString()}, {onConflict: 'user_id,id'});
  if (error) { note('השמירה נכשלה: ' + error.message, 5000); return false; }
  note('נשמר ✓'); return true;
}
async function remove(id) {
  if (demo) return true;
  const {error} = await sb.from('items').delete().eq('user_id', uid).eq('id', id);
  if (error) { note('המחיקה נכשלה: ' + error.message, 5000); return false; }
  return true;
}
function applyRow(r) {
  const k = r.kind, d = r.data || {}, key = r.id.split('/')[1];
  if (k === 'meta' && key === 'settings') S.settings = {...S.settings, ...d};
  else if (k === 'expenses') { const e = {...d, id: key}, i = S.expenses.findIndex(x => x.id === key); i >= 0 ? S.expenses[i] = e : S.expenses.push(e); S.expenses.sort((a, b) => (a.order || 0) - (b.order || 0)); }
  else if (k === 'guestgroups') { const g = {...d, id: key, guests: [...(d.guests || [])]}, i = S.groups.findIndex(x => x.id === key); i >= 0 ? S.groups[i] = g : S.groups.push(g); S.groups.sort((a, b) => (a.order || 0) - (b.order || 0)); }
}
function dropRow(id) {
  const [k, key] = id.split('/');
  if (k === 'expenses') S.expenses = S.expenses.filter(x => x.id !== key);
  if (k === 'guestgroups') S.groups = S.groups.filter(x => x.id !== key);
}
async function loadAll() {
  const rows = []; let from = 0;
  for (;;) {
    const {data, error} = await sb.from('items').select('id,kind,data').range(from, from + 999);
    if (error) throw error; rows.push(...data); if (data.length < 1000) break; from += 1000;
  }
  return rows;
}
/* ---------- Excel import (same layout as the original workbook) ---------- */
function sheetRows(ws) { return XLSX.utils.sheet_to_json(ws, {header: 1, defval: null, raw: true}); }
function findHeader(rows, must) {
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const r = (rows[i] || []).map(v => String(v ?? '').trim());
    if (must.every(m => r.includes(m))) return {i, col: n => r.findIndex(x => x === n || x.startsWith(n))};
  }
  return null;
}
const nz = v => { const x = num(v); return x == null ? null : x; };
const str = v => v == null ? '' : String(v).trim();
async function parseExcel(file) {
  if (!window.XLSX) throw new Error('רכיב קריאת האקסל לא נטען');
  const wb = XLSX.read(await file.arrayBuffer(), {type: 'array'});
  const out = {settings: {}, expenses: [], groups: []};
  const find = pre => wb.SheetNames.find(n => n.trim().startsWith(pre));
  // expenses
  const exName = find('רשימת הוצאות') || find('הוצאות');
  if (exName) {
    const rows = sheetRows(wb.Sheets[exName]), h = findHeader(rows, ['קטגוריה', 'תיאור']);
    if (h) {
      const c = {cat: h.col('קטגוריה'), desc: h.col('תיאור'), price: h.col('מחיר'), qty: h.col('כמות'), status: h.col('סטטוס'), paid: h.col('שולם'), notes: h.col('הערות')};
      const g = (r, k) => c[k] >= 0 ? r[c[k]] : null;
      for (const r of rows.slice(h.i + 1)) {
        if (!r || !(str(g(r, 'cat')) || str(g(r, 'desc')))) continue;
        const n = out.expenses.length + 1;
        out.expenses.push({id: 'e' + String(n).padStart(3, '0'), order: n, cat: str(g(r, 'cat')) || 'כללי', desc: str(g(r, 'desc')), price: nz(g(r, 'price')), qty: nz(g(r, 'qty')), status: str(g(r, 'status')) === 'נסגר' ? 'נסגר' : 'טרם נסגר', paid: nz(g(r, 'paid')) || 0, notes: str(g(r, 'notes'))});
      }
      for (const r of rows) for (let j = 0; j < (r || []).length; j++) if (str(r[j]).startsWith('מתנה ממוצעת')) { const v = nz(r[j + 1]); if (v) out.settings.avgGift = v; }
      const hall = out.expenses.find(e => e.cat.includes('אולם') && e.qty > 1); if (hall) out.settings.portions = hall.qty;
    }
  }
  // guests (+ any "בסימן שאלה" sheet, marked as undecided)
  const cats = new Map(), seen = new Set();
  const addGuest = (cat, gst) => { if (!cats.has(cat)) cats.set(cat, []); cats.get(cat).push(gst); };
  const gSheets = wb.SheetNames.filter(n => n.trim().startsWith('מוזמנים')).concat(wb.SheetNames.filter(n => n.trim().startsWith('בסימן שאלה')));
  for (const name of gSheets) {
    const maybeSheet = name.trim().startsWith('בסימן שאלה');
    const rows = sheetRows(wb.Sheets[name]), h = findHeader(rows, ['שם', 'קטגוריה']); if (!h) continue;
    const c = {n: h.col('שם'), cat: h.col('קטגוריה'), ph: h.col('מספר טלפון') >= 0 ? h.col('מספר טלפון') : h.col('טלפון'), q: h.col('כמות'), e: h.col('צפויים להגיע'), hn: h.col('חינה'), k: h.col('ילדים'), m: h.col('התלבטות')};
    const g = (r, k) => c[k] >= 0 ? r[c[k]] : null;
    for (const r of rows.slice(h.i + 1)) {
      const n = str(g(r || [], 'n')); if (!n) continue;
      const cat = str(g(r, 'cat')) || 'ללא קטגוריה', key = n + '|' + cat;
      if (maybeSheet && seen.has(key)) {if (true) { const x = cats.get(cat).find(x => x.n === n); if (x) x.m = true; } continue; }
      seen.add(key);
      addGuest(cat, {n, ph: str(g(r, 'ph')), q: nz(g(r, 'q')) ?? 1, e: nz(g(r, 'e')), h: nz(g(r, 'hn')) || 0, k: nz(g(r, 'k')) || 0, m: maybeSheet || !!str(g(r, 'm'))});
    }
  }
  [...cats].forEach(([name, guests], i) => out.groups.push({id: 'gc' + String(i).padStart(2, '0'), name, order: i, guests: guests.map((x, j) => ({id: `g${i}_${j}`, ...x}))}));
  return out;
}
async function replaceAll(d) {
  const now = new Date().toISOString(), row = (id, data) => ({user_id: uid, id, kind: kindOf(id), data, updated_at: now});
  const up = [row('meta/settings', d.settings), ...d.expenses.map(e => row('expenses/' + e.id, e)), ...d.groups.map(g => row('guestgroups/' + g.id, {name: g.name, order: g.order, guests: g.guests}))];
  let r = await sb.from('items').delete().eq('user_id', uid).neq('id', 'meta/settings'); if (r.error) throw r.error;
  for (let i = 0; i < up.length; i += 200) { r = await sb.from('items').upsert(up.slice(i, i + 200), {onConflict: 'user_id,id'}); if (r.error) throw r.error; }
}

/* ---------- expense dialog ---------- */
let editE = null;
function calcLine() {
  const p = num($('fPrice').value), q = num($('fQty').value), pd = num($('fPaid').value) || 0, t = p != null && q != null ? p * q : null;
  $('fCalc').textContent = t == null ? 'הזינו מחיר וכמות כדי לחשב סה״כ' : `סה״כ ${money(t)}` + ($('fStatus').value === 'נסגר' ? ` · נשאר לשלם ${money(Math.max(0, t - pd))}` : '');
}
function openE(id) {
  editE = id ? S.expenses.find(e => e.id === id) : null;
  const e = editE || {cat: '', desc: '', price: null, qty: 1, status: 'טרם נסגר', paid: 0, notes: ''};
  $('eDlgT').textContent = editE ? 'עריכת הוצאה' : 'הוצאה חדשה';
  $('catList').innerHTML = [...new Set(S.expenses.map(x => x.cat))].map(c => `<option value="${esc(c)}">`).join('');
  $('fCat').value = e.cat; $('fDesc').value = e.desc; $('fPrice').value = e.price ?? ''; $('fQty').value = e.qty ?? '';
  $('fStatus').value = e.status === 'נסגר' ? 'נסגר' : 'טרם נסגר'; $('fPaid').value = e.paid || ''; $('fNotes').value = e.notes || '';
  $('eDel').hidden = !editE; $('eDel').textContent = 'מחיקה'; $('eDel').dataset.sure = '';
  calcLine(); $('eDlg').showModal();
}
['fPrice', 'fQty', 'fPaid', 'fStatus'].forEach(i => $(i).addEventListener('input', calcLine));
$('eForm').addEventListener('submit', async ev => {
  ev.preventDefault();
  const base = editE || {id: 'e' + Date.now().toString(36), order: Math.max(0, ...S.expenses.map(x => x.order || 0)) + 1};
  const e = {...base, cat: $('fCat').value.trim() || 'כללי', desc: $('fDesc').value.trim(), price: num($('fPrice').value), qty: num($('fQty').value), status: $('fStatus').value, paid: num($('fPaid').value) || 0, notes: $('fNotes').value.trim()};
  $('eDlg').close();
  const i = S.expenses.findIndex(x => x.id === e.id); i >= 0 ? S.expenses[i] = e : S.expenses.push(e); renderAll();
  const {id, ...data} = e; await save('expenses/' + id, {...data, id});
});
$('eDel').addEventListener('click', async () => {
  const b = $('eDel');
  if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'בטוח? לחצו שוב'; return; }
  const id = editE.id; $('eDlg').close(); S.expenses = S.expenses.filter(x => x.id !== id); renderAll();
  if (await remove('expenses/' + id)) note('ההוצאה נמחקה');
});

/* ---------- guest dialog ---------- */
let editG = null;
function openG(gid, hid) {
  const grp = S.groups.find(g => g.id === gid);
  editG = grp && hid ? {gid, ...grp.guests.find(x => x.id === hid)} : null;
  const x = editG || {n: '', ph: '', q: 1, e: null, h: 0, k: 0, m: false, gid: gid || ''};
  $('gDlgT').textContent = editG ? 'עריכת מוזמן' : 'מוזמן חדש';
  $('gcatList').innerHTML = S.groups.map(g => `<option value="${esc(g.name)}">`).join('');
  $('hCat').value = S.groups.find(g => g.id === x.gid)?.name || '';
  $('hName').value = x.n; $('hPh').value = x.ph || ''; $('hQ').value = x.q ?? 1; $('hE').value = x.e ?? ''; $('hH').value = x.h || ''; $('hK').value = x.k || ''; $('hM').checked = !!x.m;
  $('gDel').hidden = !editG; $('gDel').textContent = 'מחיקה'; $('gDel').dataset.sure = '';
  $('gDlg').showModal();
}
const grpDoc = g => ({name: g.name, order: g.order, guests: g.guests});
$('gForm').addEventListener('submit', async ev => {
  ev.preventDefault();
  const cname = $('hCat').value.trim() || 'ללא קטגוריה';
  let to = S.groups.find(g => g.name.trim() === cname);
  if (!to) { to = {id: 'gc' + Date.now().toString(36), name: cname, order: Math.max(-1, ...S.groups.map(g => g.order || 0)) + 1, guests: []}; S.groups.push(to); }
  const x = {id: editG?.id || 'h' + Date.now().toString(36), n: $('hName').value.trim(), ph: $('hPh').value.trim(), q: num($('hQ').value) ?? 1, e: num($('hE').value), h: num($('hH').value) || 0, k: num($('hK').value) || 0, m: $('hM').checked};
  $('gDlg').close();
  const from = editG ? S.groups.find(g => g.id === editG.gid) : null;
  if (from && from !== to) { from.guests = from.guests.filter(y => y.id !== x.id); to.guests = [...to.guests, x]; }
  else { const i = to.guests.findIndex(y => y.id === x.id); to.guests = i >= 0 ? to.guests.map(y => y.id === x.id ? x : y) : [...to.guests, x]; }
  openCats.add(to.id); renderAll();
  if (await save('guestgroups/' + to.id, grpDoc(to)) && from && from !== to) await save('guestgroups/' + from.id, grpDoc(from));
});
$('gDel').addEventListener('click', async () => {
  const b = $('gDel');
  if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'בטוח? לחצו שוב'; return; }
  const g = S.groups.find(y => y.id === editG.gid); $('gDlg').close(); g.guests = g.guests.filter(y => y.id !== editG.id); renderAll();
  if (await save('guestgroups/' + g.id, grpDoc(g))) note('המוזמן נמחק');
});
document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => b.closest('dialog').close()));
document.querySelectorAll('dialog').forEach(d => d.addEventListener('click', ev => { if (ev.target === d) d.close(); }));

/* ---------- events ---------- */
$('eList').addEventListener('click', ev => { const b = ev.target.closest('[data-e]'); if (b) openE(b.dataset.e); });
$('gList').addEventListener('click', ev => { const b = ev.target.closest('[data-h]'); if (b) openG(b.dataset.gid, b.dataset.h); });
$('gList').addEventListener('toggle', ev => { const d = ev.target; if (d.dataset?.g) d.open ? openCats.add(d.dataset.g) : openCats.delete(d.dataset.g); }, true);
$('eAdd').addEventListener('click', () => openE(null));
$('gAdd').addEventListener('click', () => openG(null, null));
$('fab').addEventListener('click', () => current === 'guests' ? openG(null, null) : openE(null));
$('eQ').addEventListener('input', renderExpenses);
$('gQ').addEventListener('input', renderGuests);
for (const [id, fn] of [['eF', renderExpenses], ['gF', renderGuests], ['gSide', renderGuests]]) {
  $(id).addEventListener('click', ev => {
    const b = ev.target.closest('[role=radio]'); if (!b) return;
    $(id).querySelectorAll('[role=radio]').forEach(x => x.setAttribute('aria-checked', x === b)); fn();
  });
}
$('setForm').addEventListener('submit', async ev => {
  ev.preventDefault();
  S.settings = {...S.settings, portions: num($('sPortions').value) || 0, avgGift: num($('sGift').value) || 0};
  document.activeElement.blur(); renderSummary(); await save('meta/settings', S.settings);
});

/* tabs */
const tabs = ['summary', 'expenses', 'guests']; let current = 'summary';
function show(name) {
  if (!tabs.includes(name)) name = 'summary'; current = name;
  for (const t of tabs) { const on = t === name; $(t).hidden = !on; const b = $('t-' + t); b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; }
  $('fab').hidden = name === 'summary';
  $('fab').setAttribute('aria-label', name === 'guests' ? 'הוספת מוזמן' : 'הוספת הוצאה');
}
tabs.forEach((t, i) => {
  const b = $('t-' + t);
  b.addEventListener('click', () => { history.replaceState(null, '', '#' + t); show(t); scrollTo({top: 0}); });
  b.addEventListener('keydown', ev => {
    const d = ev.key === 'ArrowLeft' ? 1 : ev.key === 'ArrowRight' ? -1 : 0; if (!d) return;
    const n = tabs[(i + d + tabs.length) % tabs.length]; history.replaceState(null, '', '#' + n); show(n); $('t-' + n).focus();
  });
});
addEventListener('hashchange', () => show(location.hash.slice(1)));

/* text size */
let fs = 17; try { fs = Number(localStorage.getItem('fs')) || 17; } catch (e) {}
const setFs = v => { fs = Math.min(24, Math.max(14, v)); document.documentElement.style.setProperty('--fs', fs + 'px'); try { localStorage.setItem('fs', fs); } catch (e) {} };
setFs(fs); $('fsUp').addEventListener('click', () => setFs(fs + 1)); $('fsDown').addEventListener('click', () => setFs(fs - 1));

/* ---------- start ---------- */
const screen = n => { for (const x of ['login', 'setup', 'onboard', 'app']) $(x).hidden = x !== n; };
let parsed = null, channel = null;

/* login / signup */
let signup = false;
function setMode(up) {
  signup = up; $('mLogin').setAttribute('aria-selected', !up); $('mSignup').setAttribute('aria-selected', up);
  $('lPass2Wrap').hidden = !up; $('lSubmit').textContent = up ? 'יצירת חשבון' : 'כניסה';
  $('lPass').autocomplete = up ? 'new-password' : 'current-password'; $('lErr').textContent = '';
}
$('mLogin').addEventListener('click', () => setMode(false));
$('mSignup').addEventListener('click', () => setMode(true));
$('loginForm').addEventListener('submit', async ev => {
  ev.preventDefault(); const err = $('lErr'); err.textContent = '';
  const email = $('lEmail').value.trim(), pass = $('lPass').value;
  if (!email || !pass) { err.textContent = 'נא למלא אימייל וסיסמה'; return; }
  if (signup) {
    if (pass.length < 6) { err.textContent = 'הסיסמה צריכה להיות לפחות 6 תווים'; return; }
    if (pass !== $('lPass2').value) { err.textContent = 'הסיסמאות לא תואמות'; return; }
    const {data, error} = await sb.auth.signUp({email, password: pass});
    if (error) { err.textContent = error.message.includes('registered') ? 'האימייל הזה כבר רשום. נסו להתחבר.' : 'ההרשמה נכשלה: ' + error.message; return; }
    if (!data.session) { err.className = 'ok'; err.textContent = 'שלחנו לכם מייל אישור. אחרי האישור חזרו לכאן והתחברו.'; setMode(false); }
  } else {
    const {error} = await sb.auth.signInWithPassword({email, password: pass});
    if (error) err.textContent = error.message.includes('confirm') ? 'צריך לאשר את המייל לפני הכניסה' : 'אימייל או סיסמה שגויים';
  }
});

/* onboarding / profile */
function openProfile(first) {
  const st = S.settings; parsed = null;
  $('obTitle').textContent = first ? 'ברוכים הבאים!' : 'פרטי החתונה';
  $('obSub').textContent = first ? 'כמה פרטים קטנים ואתם בפנים' : 'אפשר לעדכן פרטים או לייבא קובץ אקסל מחדש';
  $('obSubmit').textContent = first ? 'יוצאים לדרך' : 'שמירה'; $('obBack').hidden = first;
  $('oGroom').value = st.groom || ''; $('oBride').value = st.bride || ''; $('oDate').value = st.date || '';
  $('oPortions').value = st.portions || ''; $('oGift').value = st.avgGift || '';
  $('oFile').value = ''; $('oFileName').textContent = 'בחירת קובץ אקסל'; $('oFileInfo').textContent = ''; $('obErr').textContent = '';
  screen('onboard'); $('oGroom').focus();
}
$('oFile').addEventListener('change', async () => {
  const f = $('oFile').files[0]; parsed = null; if (!f) return;
  $('oFileName').textContent = f.name; $('oFileInfo').textContent = 'קורא את הקובץ…';
  try {
    parsed = await parseExcel(f);
    const gc = parsed.groups.reduce((s, g) => s + g.guests.length, 0);
    if (!parsed.expenses.length && !gc) { parsed = null; $('oFileInfo').textContent = 'לא מצאתי בקובץ גיליון "רשימת הוצאות" או "מוזמנים".'; return; }
    $('oFileInfo').innerHTML = `<span class="ok">נמצאו ${parsed.expenses.length} הוצאות ו-${gc} רשומות מוזמנים ✓</span>` + (S.expenses.length || S.groups.length ? '<br>שימו לב: הייבוא יחליף את ההוצאות והמוזמנים הקיימים.' : '');
    if (parsed.settings.portions && !$('oPortions').value) $('oPortions').value = parsed.settings.portions;
    if (parsed.settings.avgGift && !$('oGift').value) $('oGift').value = parsed.settings.avgGift;
  } catch (e) { parsed = null; $('oFileInfo').textContent = 'לא הצלחתי לקרוא את הקובץ: ' + (e.message || e); }
});
$('obBack').addEventListener('click', () => screen('app'));
$('obForm').addEventListener('submit', async ev => {
  ev.preventDefault(); $('obErr').textContent = '';
  const settings = {...S.settings, groom: $('oGroom').value.trim(), bride: $('oBride').value.trim(), date: $('oDate').value || '', portions: num($('oPortions').value) || 0, avgGift: num($('oGift').value) || 0};
  const btn = $('obSubmit'); btn.disabled = true;
  try {
    if (demo) { S.settings = settings; if (parsed) { S.expenses = parsed.expenses; S.groups = parsed.groups; } }
    else {
      if (parsed) await replaceAll({...parsed, settings});
      const {error} = await sb.from('items').upsert({user_id: uid, id: 'meta/settings', kind: 'meta', data: settings, updated_at: new Date().toISOString()}, {onConflict: 'user_id,id'});
      if (error) throw error;
      S.settings = settings; if (parsed) { S.expenses = []; S.groups = []; (await loadAll()).forEach(applyRow); }
    }
    screen('app'); show(parsed ? 'summary' : location.hash.slice(1)); renderAll(); note(parsed ? 'הנתונים יובאו ✓' : 'נשמר ✓');
  } catch (e) { $('obErr').textContent = 'השמירה נכשלה: ' + (e.message || e); }
  btn.disabled = false;
});
$('profile').addEventListener('click', () => openProfile(false));

async function enterApp(session) {
  uid = session.user.id;
  S = {settings: {avgGift: 450, portions: 0}, expenses: [], groups: []};
  try { (await loadAll()).forEach(applyRow); } catch (err) { screen('app'); note('טעינת הנתונים נכשלה: ' + (err.message || err), 0); return; }
  const hasProfile = S.settings.groom || S.settings.bride;
  if (!hasProfile) { openProfile(true); } else { screen('app'); show(location.hash.slice(1)); renderAll(); }
  channel = sb.channel('items-' + uid).on('postgres_changes', {event: '*', schema: 'public', table: 'items', filter: 'user_id=eq.' + uid}, p => {
    if (p.eventType === 'DELETE') { if (p.old?.id && (!p.old.user_id || p.old.user_id === uid)) dropRow(p.old.id); } else applyRow(p.new);
    renderAll();
  }).subscribe();
}
function init() {
  const C = window.APP_CONFIG || {};
  if (C.DEMO) {
    demo = true; screen('app'); show(location.hash.slice(1)); $('logout').hidden = true;
    fetch('seed.json').then(r => r.json()).then(s => {
      S = {settings: {groom: 'נתנאל', bride: 'סיטאר', ...s.settings}, expenses: s.expenses, groups: s.groups}; renderAll();
      note('תצוגה מקדימה: אפשר לנסות הכל, שום דבר לא נשמר', 4000);
    });
    return;
  }
  if (!C.SUPABASE_URL || !C.SUPABASE_ANON_KEY || C.SUPABASE_URL.includes('YOUR')) { screen('setup'); return; }
  sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY);
  $('logout').addEventListener('click', () => sb.auth.signOut());
  let entered = false;
  sb.auth.onAuthStateChange((_e, session) => {
    if (session && !entered) { entered = true; setTimeout(() => enterApp(session), 0); }
    if (!session) { entered = false; uid = null; if (channel) sb.removeChannel(channel); channel = null; S = {settings: {}, expenses: [], groups: []}; screen('login'); }
  });
}
init();
})();
