(() => {
'use strict';
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const nf = new Intl.NumberFormat('he-IL', {maximumFractionDigits: 2});
const money = n => '₪' + nf.format(Math.round((n || 0) * 100) / 100);
const M = n => `<span class="num">${esc(money(n))}</span>`;
const num = v => { if (v === '' || v == null) return null; const x = Number(v); return isFinite(x) ? x : null; };

const blankS = () => ({settings: {avgGift: 450, portions: 0}, expenses: [], groups: [], seating: {tables: []}, timeline: {items: []}, tasks: [], invite: {}, gifts: {items: []}});
let S = blankS();
let sb = null, uid = null, toastT = 0, ro = false;
const note = (t, ms = 2600) => {
  const n = $('note'); n.textContent = t || ''; n.classList.toggle('ok', /✓/.test(t || ''));
  n.classList.remove('pop'); void n.offsetWidth; if (t) n.classList.add('pop');
  clearTimeout(toastT); if (t && ms) toastT = setTimeout(() => n.textContent = '', ms);
};

/* ---------- calculations (same logic as the Excel) ---------- */
const total = e => (e.price != null && e.qty != null) ? e.price * e.qty : null;
const paidOf = e => Array.isArray(e.pays) && e.pays.length ? e.pays.reduce((s, p) => s + (p.done ? (p.a || 0) : 0), 0) : (e.paid || 0);
function payState(e) {
  const t = total(e);
  if (e.status !== 'נסגר') return {k: 'open', l: 'טרם נסגר', c: 'c-open'};
  if (t == null) return {k: 'open', l: 'נסגר · חסר מחיר', c: 'c-open'};
  const p = paidOf(e);
  if (p >= t) return {k: 'done', l: 'שולם במלואו', c: 'c-done'};
  if (p > 0) return {k: 'due', l: 'שולמה מקדמה', c: 'c-dep'};
  return {k: 'due', l: 'טרם שולם', c: 'c-due'};
}
function totals() {
  let all = 0, closed = 0, paid = 0, due = 0, open = 0, noprice = 0;
  for (const e of S.expenses) {
    const t = total(e), pd = paidOf(e); paid += pd;
    if (t == null) { noprice++; continue; }
    all += t;
    if (e.status === 'נסגר') { closed += t; due += Math.max(0, t - pd); } else open += t;
  }
  return {all, closed, paid, due, open, noprice};
}
const allGuests = () => S.groups.flatMap(g => g.guests.map(x => ({...x, cat: g.name, gid: g.id})));
/* guest groups belong to a side (groom / bride). Old imported names look like "נתנאל- חברים":
   the prefix decides the side and the rest is the category label. */
function sideInfo(groups = S.groups, st = S.settings) {
  const pre = n => { const i = n.indexOf('-'); return i > 0 ? n.slice(0, i).trim() : ''; };
  const unknown = [];
  for (const g of groups) { if (g.side) continue; const p = pre(g.name); if (p && p !== (st.groom || '').trim() && p !== (st.bride || '').trim() && !unknown.includes(p)) unknown.push(p); }
  const map = new Map();
  for (const g of groups) {
    if (g.side) { map.set(g.id, {side: g.side, label: g.name}); continue; }
    const p = pre(g.name), rest = p ? g.name.slice(g.name.indexOf('-') + 1).trim() : g.name;
    let side = 'groom';
    if (p && p === (st.bride || '').trim()) side = 'bride';
    else if (p && p !== (st.groom || '').trim()) side = unknown.indexOf(p) === 1 ? 'bride' : 'groom';
    map.set(g.id, {side, label: p ? rest || g.name : g.name});
  }
  return map;
}
const sideName = sd => sd === 'bride' ? `צד הכלה${S.settings.bride ? ' · ' + S.settings.bride : ''}` : `צד החתן${S.settings.groom ? ' · ' + S.settings.groom : ''}`;
const sideShort = sd => sd === 'bride' ? (S.settings.bride || 'הכלה') : (S.settings.groom || 'החתן');
const palette = ['#c2456b', '#b07d22', '#7a5ea8', '#2e7d5b', '#3a6ea5', '#b4533a', '#8a4f7d', '#4f7d7a'];
const colorOf = s => { let h = 0; for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return palette[h % palette.length]; };
const initials = n => { const w = String(n).replace(/[^\p{L}\s]/gu, ' ').trim().split(/\s+/); return (w[0]?.[0] || '') + (w[1]?.[0] || ''); };

/* ---------- rendering ---------- */
/* kpi card; with `to` ("view|filter|search") it becomes a button that opens that list */
const kpi = (label, val, sub, dot, cls, hl, to) => {
  const tag = to ? 'button' : 'div', attr = to ? ` type="button" data-go="${esc(to)}"` : '';
  return `<${tag} class="kpi${hl ? ' hl' : ''}${to ? ' link-card' : ''}"${attr}><span>${dot ? `<i class="dot" style="background:${dot}"></i>` : ''}${esc(label)}${to ? '<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>' : ''}</span><b class="${cls || ''}">${val}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</${tag}>`;
};
const CAT_COLORS = ['#c2456b', '#c8922e', '#7a5ea8', '#2e8a7a', '#3a6ea5', '#d07a4f', '#8a4f7d', '#6b8f3a', '#b23a8a', '#4f7d9a'];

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
    kpi('שולם עד כה', M(T.paid), '', '#c8922e', '', false, 'expenses|done') +
    kpi('נשאר לשלם', M(T.due), 'לספקים שנסגרו', 'var(--rose)', '', false, 'expenses|due') +
    kpi('טרם נסגר', M(T.open), 'הערכת מחיר', 'var(--track2)', '', false, 'expenses|open') +
    kpi('עלות למנה', M(port ? T.all / port : 0), `לפי ${port} מנות`, '', '', false, 'expenses|') +
    (T.noprice ? kpi('פריטים בלי מחיר', `<span class="num">${T.noprice}</span>`, 'לא נכללים בסכום', '', '', false, 'expenses|noprice') : '');
  const gifts = gift * port, bal = gifts - T.all;
  const GG = allGifts(), rec = GG.rec, givers = GG.cnt, gp = GG.gp;
  const act = rec - T.all;
  $('balFigs').innerHTML = kpi('מתנות צפויות', M(gifts), `${port} × ${money(gift)}`) +
    kpi(bal >= 0 ? 'רווח צפוי' : 'הפסד צפוי', M(Math.abs(bal)), 'מתנות צפויות פחות הוצאות', '', bal >= 0 ? 'pos' : 'neg', true) +
    (rec ? kpi('מתנות שהתקבלו', M(rec), `${givers} מעטפות · ממוצע ${money(givers ? rec / givers : 0)} למעטפה`, '#c8922e', '', false, 'final|') +
      kpi(act >= 0 ? 'רווח בפועל' : 'חסר לכיסוי', M(Math.abs(act)), 'מתנות שהתקבלו פחות הוצאות', '', act >= 0 ? 'pos' : 'neg') : '');
  if (document.activeElement !== $('sPortions')) $('sPortions').value = port;
  if (document.activeElement !== $('sGift')) $('sGift').value = gift;

  renderCatChart(); renderEvMoney();

  const G = allGuests(), SI = sideInfo(); let q = 0, h = 0, k = 0, m = 0, y = 0, ans = 0; const side = {groom: 0, bride: 0};
  for (const g of G) { q += g.q || 0; h += g.h || 0; k += g.k || 0; if (g.m) m += g.q || 0; if (g.e != null) { ans++; y += g.e; } side[SI.get(g.gid)?.side || 'groom'] += g.q || 0; }
  $('gsSub').textContent = `${G.length} רשומות · ${sideShort('groom')} ${side.groom} · ${sideShort('bride')} ${side.bride}`;
  $('guestFigs').innerHTML = kpi('מוזמנים', `<span class="num">${q}</span>`, 'אנשים', '', '', true, 'guests|') +
    kpi(port >= q ? 'מנות פנויות' : 'חסרות מנות', `<span class="num">${Math.abs(port - q)}</span>`, `${port} מנות`, '', port >= q ? 'pos' : 'neg', false, 'seating|') +
    kpi('אישרו הגעה', `<span class="num">${y}</span>`, `${ans} רשומות ענו`, '', '', false, 'guests|yes') +
    kpi('בהתלבטות', `<span class="num">${m}</span>`, 'אנשים', '', '', false, 'guests|maybe') +
    eventsOf().filter(e => e.id !== 'wed').map(e => kpi(e.n, `<span class="num">${S.groups.reduce((s, g) => s + g.guests.reduce((a, x) => a + evCount(x, e.id), 0), 0)}</span>`, 'מוזמנים', '', '', false, 'guests||' + '' + '|ev:' + e.id)).join('') +
    kpi('ילדים', `<span class="num">${k}</span>`, '', '', '', false, 'guests|kids');
}

function renderCatChart() {
  const cats = {};
  for (const e of S.expenses) { const t = total(e); if (!t) continue; const c = cats[e.cat] || (cats[e.cat] = {t: 0, p: 0, items: []}); c.t += t; c.p += Math.min(t, paidOf(e)); c.items.push(e); }
  const rows = Object.entries(cats).sort((a, b) => b[1].t - a[1].t), sum = rows.reduce((s, [, v]) => s + v.t, 0) || 1;
  if (!rows.length) { $('catDonut').innerHTML = ''; $('catBars').innerHTML = '<li class="empty">עוד אין הוצאות עם מחיר</li>'; return; }
  // donut: the 7 biggest categories get their own colour, the rest are grouped as "אחר"
  const top = rows.slice(0, 7), rest = rows.slice(7), restT = rest.reduce((s, [, v]) => s + v.t, 0);
  const segs = top.map(([c, v], i) => ({c, t: v.t, col: CAT_COLORS[i]})); if (restT) segs.push({c: 'אחר', t: restT, col: 'var(--track2)'});
  let off = 0;
  const arcs = segs.map(sg => { const pct = sg.t / sum * 100, gap = segs.length > 1 ? Math.min(0.8, pct / 3) : 0;
    const a = `<circle cx="60" cy="60" r="46" pathLength="100" stroke="${sg.col}" stroke-dasharray="${Math.max(0, pct - gap).toFixed(2)} ${(100 - pct + gap).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}"><title>${esc(sg.c)}: ${Math.round(pct)}%</title></circle>`; off += pct; return a; }).join('');
  $('catDonut').innerHTML = `<svg viewBox="0 0 120 120" aria-hidden="true">${arcs}</svg><div class="mid"><span>${rows.length} קטגוריות</span><b>${esc('₪' + Math.round(sum).toLocaleString('he-IL'))}</b></div>`;
  $('catDonut').setAttribute('aria-label', 'חלוקת ההוצאות: ' + segs.map(sg => `${sg.c} ${Math.round(sg.t / sum * 100)}%`).join(', '));
  $('catBars').innerHTML = rows.map(([c, v], i) => {
    const pct = v.t / sum * 100, col = i < 7 ? CAT_COLORS[i] : 'var(--track2)';
    const vendor = v.items.length === 1 && v.items[0].desc && v.items[0].desc !== c ? v.items[0].desc : '';
    return `<li><button type="button" class="catrow" data-go="expenses||${esc(c)}">
      <span class="cname"><i class="dot" style="background:${col}"></i><span>${esc(c)}${vendor ? `<small class="vend">${esc(vendor)}</small>` : ''}</span></span>
      <span class="cval">${M(v.t)}<small dir="ltr">${pct < 1 ? '<1' : Math.round(pct)}%</small></span>
      <span class="cbar" aria-hidden="true"><i style="width:${pct.toFixed(1)}%;background:${col}"></i></span>
      ${v.p ? `<small class="cpaid">שולם ${esc(money(v.p))}${v.p >= v.t ? ' · הכל' : ''}</small>` : ''}</button></li>`;
  }).join('');
}

/* clicking a card or a category opens the matching list */
function goTo(to) {
  const [view, filter = '', search = ''] = to.split('|');
  const setPill = (id, v) => $(id) && $(id).querySelectorAll('[role=radio]').forEach(x => x.setAttribute('aria-checked', x.dataset.v === v));
  if (view === 'expenses') { const evp = (to.split('|')[3] || '').replace('ev:', ''); $('eQ').value = search; setPill('eF', filter); renderExpEvFilter(); setPill('eEv', evp); renderExpenses(); }
  if (view === 'guests') { const evp = (to.split('|')[3] || '').replace('ev:', ''); $('gQ').value = search; setPill('gF', filter); setPill('gSide', ''); renderEvFilter(); setPill('gEv', evp); renderGuests(); }
  goFrom(view);
}
document.addEventListener('click', ev => { const b = ev.target.closest('[data-go]'); if (b && !ev.target.closest('dialog')) goTo(b.dataset.go); });
$('ring').addEventListener('click', () => goTo('expenses|'));
$('ring').style.cursor = 'pointer';

const pill = id => $(id).querySelector('[aria-checked=true]')?.dataset.v || '';
function renderExpenses() {
  renderExpEvFilter();
  const q = $('eQ').value.trim().toLowerCase(), f = pill('eF'), evf = pill('eEv'), multi = !$('eEvWrap').hidden;
  const list = S.expenses.filter(e => {
    if (evf && expEv(e) !== evf) return false;
    if (q && !`${e.cat} ${e.desc} ${e.notes}`.toLowerCase().includes(q)) return false;
    const ps = payState(e);
    if (f === 'due') return ps.k === 'due'; if (f === 'open') return e.status !== 'נסגר';
    if (f === 'done') return ps.k === 'done'; if (f === 'noprice') return total(e) == null; return true;
  });
  const by = new Map(); for (const e of list) { if (!by.has(e.cat)) by.set(e.cat, []); by.get(e.cat).push(e); }
  $('eCount').textContent = `${evf ? expEvName(evf) + ' · ' : ''}${list.length} פריטים · סה״כ ${money(list.reduce((s, e) => s + (total(e) || 0), 0))}`;
  $('eList').innerHTML = [...by].map(([c, arr]) => `<section class="group"><div class="ghead"><h3>${esc(c)}</h3><span class="sumr">${M(arr.reduce((s, e) => s + (total(e) || 0), 0))}<button type="button" class="icon sm" data-xcat="${esc(c)}" aria-label="עריכת הקטגוריה ${esc(c)}">✎</button></span></div><ul class="items">${arr.map(e => {
    const t = total(e), ps = payState(e), pd = paidOf(e), rest = e.status === 'נסגר' && t != null ? t - pd : null, pct = t ? Math.min(100, pd / t * 100) : 0;
    const nextP = (e.pays || []).filter(p => !p.done).sort((a, b) => (a.d || '9').localeCompare(b.d || '9'))[0];
    return `<li><button class="item" data-e="${esc(e.id)}" aria-label="עריכת ${esc(e.desc || c)}">
      <span class="top"><span class="t">${esc(e.desc || c)}</span><span class="chip ${ps.c}">${esc(ps.l)}</span></span>
      <span class="amt">${t == null ? '<span class="muted">חסר מחיר</span>' : esc(money(t))}</span>
      ${t ? `<span class="prog" aria-hidden="true"><i style="width:${pct.toFixed(1)}%"></i></span>` : ''}
      <span class="meta">${multi && !evf && expEv(e) !== 'wed' ? `<span class="chip c-dep">${esc(expEvName(expEv(e)))}</span>` : ''}${e.qty > 1 ? `<span>${esc(nf.format(e.qty))} × ${esc(money(e.price))}</span>` : ''}${pd ? `<span>שולם <b>${esc(money(pd))}</b></span>` : ''}${rest > 0 ? `<span>יתרה <b>${esc(money(rest))}</b></span>` : ''}${nextP ? `<span>תשלום הבא <b>${esc(money(nextP.a))}</b>${nextP.day ? ' ביום האירוע' : nextP.d ? ' ב-' + esc(fmtD(nextP.d)) : ''}</span>` : ''}${e.cp ? `<span dir="ltr">${esc(e.cp)}</span>` : ''}${e.notes ? `<span>${esc(e.notes)}</span>` : ''}</span>
    </button></li>`;
  }).join('')}</ul></section>`).join('') || '<p class="empty">לא נמצאו הוצאות</p>';
  syncSel($('eSel'));
}

const openCats = new Set();
function guestRow(g, x) {
  const tb = seatOf().get(x.id);
  return `<li class="gli">${x.ph && !ro ? `<button type="button" class="wa-q" data-wa="${esc(g.id)}|${esc(x.id)}" aria-label="שליחת הזמנה ב-WhatsApp ל${esc(x.n)}"><svg><use href="#i-wa"/></svg></button>` : ''}<button class="item" data-gid="${esc(g.id)}" data-h="${esc(x.id)}" aria-label="עריכת ${esc(x.n)}">
      <span class="person"><span class="av" style="background:${colorOf(x.n)}" aria-hidden="true">${esc(initials(x.n))}</span><span><span class="t">${esc(x.n)}</span><small>${esc(x.q)} ${x.q === 1 ? 'איש' : 'אנשים'}${x.ph ? ' · <span dir="ltr">' + esc(x.ph) + '</span>' : ''}</small></span></span>
      ${(x.h || x.k || x.m || x.e != null || x.g > 0 || x.s || tb || evOf(x).some(id => id !== 'wed') || !evOf(x).includes('wed')) ? `<span class="meta">${tb ? `<span class="chip c-open">${esc(tb.name)}</span>` : ''}${x.s && x.e == null ? `<span class="chip c-open">${x.r ? `נשלחה תזכורת${x.rc > 1 ? ' ×' + x.rc : ''}` : 'נשלחה הזמנה'}</span>` : ''}${x.rt ? '<span class="chip c-gift">ענו בקישור</span>' : ''}${x.g > 0 ? `<span class="chip c-gift">מתנה ${esc(money(x.g))}</span>` : ''}${x.e != null ? `<span class="chip ${x.e > 0 ? 'c-done' : 'c-due'}">${x.e > 0 ? 'אישרו ' + esc(x.e) : 'לא מגיעים'}</span>` : ''}${evOf(x).filter(id => id !== 'wed').map(id => `<span class="chip c-dep">${esc(evName(id))}${id === 'henna' && x.h && x.h !== x.q ? ' ' + esc(x.h) : ''}</span>`).join('')}${evOf(x).includes('wed') ? '' : '<span class="chip c-open">בלי החתונה</span>'}${x.k ? `<span class="chip c-open">ילדים ${esc(x.k)}</span>` : ''}${x.m ? '<span class="chip c-rose">בהתלבטות</span>' : ''}</span>` : ''}
    </button></li>`;
}
function renderGuests() {
  renderEvFilter(); if (typeof syncMoreFilters === 'function') syncMoreFilters();
  const q = $('gQ').value.trim().toLowerCase(), f = pill('gF'), cur = pill('gSide'), evf = pill('gEv'), SI = sideInfo();
  $('gSide').innerHTML = [['', 'שני הצדדים'], ['groom', 'צד החתן'], ['bride', 'צד הכלה']].map(([v, l]) => `<button type="button" role="radio" data-v="${v}" aria-checked="${v === cur}">${esc(v ? sideShort(v) === 'החתן' || sideShort(v) === 'הכלה' ? l : l + ' · ' + sideShort(v) : l)}</button>`).join('');
  syncSel($('gSel'));
  let n = 0, ppl = 0; const filtering = q || f || evf;
  const html = (cur ? [cur] : ['groom', 'bride']).map(sd => {
    let sp = 0;
    const cats = S.groups.filter(g => SI.get(g.id)?.side === sd).map(g => {
      const arr = g.guests.filter(x => {
        if (q && !`${x.n} ${x.ph}`.toLowerCase().includes(q)) return false;
        if (evf && !evOf(x).includes(evf)) return false;
        if (f === 'maybe') return x.m; if (f === 'kids') return x.k > 0; if (f === 'remind') return x.s && x.e == null;
        if (f === 'yes') return x.e > 0; if (f === 'no') return x.e === 0; if (f === 'nores') return x.e == null;
        if (f === 'gift') return x.g > 0; if (f === 'nogift') return !(x.g > 0);
        if (f === 'unsent') return !x.s && x.e == null; if (f === 'noseat') return x.e !== 0 && !seatOf().has(x.id); return true;
      });
      if (!arr.length && filtering) return '';
      const p = arr.reduce((s, x) => s + (evf ? evCount(x, evf) : x.q || 0), 0), gs = arr.reduce((s, x) => s + (x.g || 0), 0); n += arr.length; ppl += p; sp += p;
      return `<details class="group" data-g="${esc(g.id)}" ${filtering || openCats.has(g.id) ? 'open' : ''}><summary><span class="l">${esc(SI.get(g.id).label)}</span><span class="sumr"><span class="num">${p} אנשים${gs ? ` · ${esc(money(gs))}` : ''}</span><button type="button" class="icon sm" data-cat="${esc(g.id)}" aria-label="עריכת הקטגוריה ${esc(SI.get(g.id).label)}">✎</button></span></summary><ul class="items">${arr.map(x => guestRow(g, x)).join('') || `<li class="empty">אין עדיין מוזמנים בקטגוריה. <button type="button" class="link" data-addin="${esc(g.id)}">הוספת מוזמן</button></li>`}</ul></details>`;
    }).join('');
    return `<section class="side" aria-label="${esc(sideName(sd))}"><div class="side-h"><h2><span class="sdot ${sd}"></span>${esc(sideName(sd))}</h2><span class="num muted">${sp} אנשים</span></div>
      ${cats || (filtering ? '<p class="empty">אין תוצאות בצד הזה</p>' : '<p class="empty">עדיין אין קטגוריות בצד הזה</p>')}
      <button type="button" class="btn ghost addcat" data-newcat="${sd}">+ קטגוריה חדשה ב${sd === 'bride' ? 'צד הכלה' : 'צד החתן'}</button></section>`;
  }).join('');
  $('gList').innerHTML = html;
  $('gCount').textContent = `${n} רשומות · ${ppl} אנשים`;
}
let rq = 0;
function renderHeader() {
  const st = S.settings, names = [st.groom, st.bride].filter(Boolean).join(' & ');
  $('couple').textContent = names;
  let cd = '';
  if (st.date) { const days = Math.ceil((new Date(st.date + 'T00:00:00') - new Date()) / 864e5); cd = days > 0 ? `עוד ${days} ימים לחתונה` : days === 0 ? 'היום החתונה! מזל טוב' : 'מזל טוב!'; }
  $('countdown').textContent = cd ? (names ? ' · ' : '') + cd : '';
}
function renderAll() {
  cancelAnimationFrame(rq);
  rq = requestAnimationFrame(() => {
    seatCache = null;
    for (const f of [applyHome, renderHeader, renderTop3, renderSummary, renderSoon, renderExpenses, renderGuests, renderSeating, renderMore, renderDay, renderTasks, renderVendors, renderInvite, renderSend, renderEnv, renderFinal]) {
      try { f(); } catch (e) { console.error(e); }
    }
    persistCache();
  });
}

/* ---------- Supabase storage: one table "items" (id, kind, data) ---------- */
const kindOf = id => id.split('/')[0];
let demo = false;
const isNetErr = e => !navigator.onLine || /fetch|network|load failed/i.test(e?.message || String(e || ''));
const qKey = () => 'wp-q-' + uid, cKey = () => 'wp-cache-' + uid;
function readQ() { try { return JSON.parse(localStorage.getItem(qKey()) || '[]'); } catch (e) { return []; } }
function writeQ(q) { try { localStorage.setItem(qKey(), JSON.stringify(q)); } catch (e) {} }
function enqueue(op) { const q = readQ().filter(x => x.id !== op.id); q.push(op); writeQ(q); }
let cacheT = 0;
function persistCache() {
  if (demo || ro || !uid) return;
  clearTimeout(cacheT); cacheT = setTimeout(() => { try { localStorage.setItem(cKey(), JSON.stringify(S)); } catch (e) {} }, 800);
}
async function flushQ() {
  if (demo || ro || !uid || !navigator.onLine) return;
  let q = readQ(); if (!q.length) return;
  while (q.length) {
    const op = q[0];
    const r = op.del ? await sb.from('items').delete().eq('user_id', uid).eq('id', op.id)
      : await sb.from('items').upsert({user_id: uid, id: op.id, kind: kindOf(op.id), data: op.data, updated_at: op.at}, {onConflict: 'user_id,id'});
    if (r.error) { if (isNetErr(r.error)) break; console.error(r.error); }
    q.shift(); writeQ(q);
  }
  if (!q.length) note('השינויים שנשמרו בלי קליטה סונכרנו ✓');
}
addEventListener('online', () => flushQ());
async function save(id, data) {
  if (ro) { note('צפייה בלבד: אי אפשר לשנות'); return false; }
  if (demo) { note('מצב תצוגה: השינוי לא נשמר'); return true; }
  const at = new Date().toISOString();
  if (!navigator.onLine) { enqueue({id, data, at}); note('אין קליטה. השינוי נשמר במכשיר ויסונכרן לבד'); return true; }
  const {error} = await sb.from('items').upsert({user_id: uid, id, kind: kindOf(id), data, updated_at: at}, {onConflict: 'user_id,id'});
  if (error) {
    if (isNetErr(error)) { enqueue({id, data, at}); note('אין קליטה. השינוי נשמר במכשיר ויסונכרן לבד'); return true; }
    note('השמירה נכשלה: ' + error.message, 5000); return false;
  }
  note('נשמר ✓'); return true;
}
async function remove(id) {
  if (ro) return false;
  if (demo) return true;
  if (!navigator.onLine) { enqueue({id, del: true}); return true; }
  const {error} = await sb.from('items').delete().eq('user_id', uid).eq('id', id);
  if (error) {
    if (isNetErr(error)) { enqueue({id, del: true}); return true; }
    note('המחיקה נכשלה: ' + error.message, 5000); return false;
  }
  return true;
}
function applyRow(r) {
  const k = r.kind, d = r.data || {}, key = r.id.split('/')[1];
  if (k === 'meta' && key === 'settings') S.settings = {...S.settings, ...d};
  else if (k === 'expenses') { const e = {...d, id: key}, i = S.expenses.findIndex(x => x.id === key); i >= 0 ? S.expenses[i] = e : S.expenses.push(e); S.expenses.sort((a, b) => (a.order || 0) - (b.order || 0)); }
  else if (k === 'guestgroups') { const g = {...d, id: key, guests: [...(d.guests || [])]}, i = S.groups.findIndex(x => x.id === key); i >= 0 ? S.groups[i] = g : S.groups.push(g); S.groups.sort((a, b) => (a.order || 0) - (b.order || 0)); }
  else if (k === 'meta' && key === 'seating') S.seating = {tables: [...(d.tables || [])], decor: {...(d.decor || {})}};
  else if (k === 'meta' && key === 'timeline') S.timeline = {items: [...(d.items || [])]};
  else if (k === 'meta' && key === 'invite') S.invite = {...d};
  else if (k === 'meta' && key === 'gifts') S.gifts = {items: [...(d.items || [])]};
  else if (k === 'tasks') { const t = {...d, id: key}, i = S.tasks.findIndex(x => x.id === key); i >= 0 ? S.tasks[i] = t : S.tasks.push(t); }
}
function dropRow(id) {
  const [k, key] = id.split('/');
  if (k === 'expenses') S.expenses = S.expenses.filter(x => x.id !== key);
  if (k === 'guestgroups') S.groups = S.groups.filter(x => x.id !== key);
  if (k === 'tasks') S.tasks = S.tasks.filter(x => x.id !== key);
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
    const c = {n: h.col('שם'), cat: h.col('קטגוריה'), ph: h.col('מספר טלפון') >= 0 ? h.col('מספר טלפון') : h.col('טלפון'), q: h.col('כמות'), e: h.col('צפויים להגיע'), hn: h.col('חינה'), k: h.col('ילדים'), m: h.col('התלבטות'), gf: h.col('מתנה')};
    const g = (r, k) => c[k] >= 0 ? r[c[k]] : null;
    for (const r of rows.slice(h.i + 1)) {
      const n = str(g(r || [], 'n')); if (!n) continue;
      const cat = str(g(r, 'cat')) || 'ללא קטגוריה', key = n + '|' + cat;
      if (maybeSheet && seen.has(key)) {if (true) { const x = cats.get(cat).find(x => x.n === n); if (x) x.m = true; } continue; }
      seen.add(key);
      addGuest(cat, {n, ph: str(g(r, 'ph')), q: nz(g(r, 'q')) ?? 1, e: nz(g(r, 'e')), h: nz(g(r, 'hn')) || 0, k: nz(g(r, 'k')) || 0, g: nz(g(r, 'gf')), m: maybeSheet || !!str(g(r, 'm'))});
    }
  }
  [...cats].forEach(([name, guests], i) => out.groups.push({id: 'gc' + String(i).padStart(2, '0'), name, order: i, guests: guests.map((x, j) => ({id: `g${i}_${j}`, ...x}))}));
  return out;
}
async function replaceAll(d) {
  const now = new Date().toISOString(), row = (id, data) => ({user_id: uid, id, kind: kindOf(id), data, updated_at: now});
  const up = [row('meta/settings', d.settings), ...d.expenses.map(e => row('expenses/' + e.id, e)), ...d.groups.map(g => row('guestgroups/' + g.id, {name: g.name, order: g.order, guests: g.guests}))];
  let r = await sb.from('items').delete().eq('user_id', uid).in('kind', ['expenses', 'guestgroups']); if (r.error) throw r.error;
  for (let i = 0; i < up.length; i += 200) { r = await sb.from('items').upsert(up.slice(i, i + 200), {onConflict: 'user_id,id'}); if (r.error) throw r.error; }
}

/* ---------- expense dialog ---------- */
let editE = null;
let editPays = [];
function readPays() {
  editPays = [...$('payList').querySelectorAll('.payrow')].map((r, i) => ({id: editPays[i]?.id || 'p' + Date.now().toString(36) + i, a: num(r.querySelector('.pa').value) || 0, d: r.querySelector('.pd').value || '', done: r.querySelector('.pp').checked, day: r.querySelector('.py').checked, n: r.querySelector('.pn').value.trim()}));
}
function renderPays() {
  $('payList').innerHTML = editPays.map((p, i) => `<div class="payrow" data-i="${i}">
    <label class="pa-l"><span class="sr">סכום</span><input type="number" class="pa" min="0" step="any" inputmode="decimal" placeholder="סכום ₪" value="${p.a || ''}"></label>
    <label class="pd-l"><span class="sr">תאריך</span><input type="date" class="pd" value="${esc(p.d || '')}"></label>
    <label class="check"><input type="checkbox" class="pp" ${p.done ? 'checked' : ''}><span>שולם</span></label>
    <label class="check"><input type="checkbox" class="py" ${p.day ? 'checked' : ''}><span>ביום האירוע</span></label>
    <label class="pn-l"><span class="sr">הערה</span><input class="pn" placeholder="הערה (מקדמה, יתרה…)" value="${esc(p.n || '')}"></label>
    <button type="button" class="icon sm" data-rm="${i}" aria-label="מחיקת התשלום">✕</button></div>`).join('');
  $('fPaidWrap').hidden = editPays.length > 0;
}
$('payAdd').addEventListener('click', () => {
  readPays();
  const p = num($('fPrice').value), q = num($('fQty').value), t = p != null && q != null ? p * q : 0;
  const left = Math.max(0, t - editPays.reduce((s, x) => s + (x.a || 0), 0) - (editPays.length ? 0 : (num($('fPaid').value) || 0)));
  if (!editPays.length && num($('fPaid').value)) editPays.push({id: 'p' + Date.now().toString(36), a: num($('fPaid').value), d: '', done: true, day: false, n: 'שולם קודם'});
  editPays.push({id: 'p' + Date.now().toString(36) + 'n', a: left || '', d: '', done: false, day: false, n: ''});
  renderPays(); calcLine();
});
$('payList').addEventListener('click', ev => { const b = ev.target.closest('[data-rm]'); if (!b) return; readPays(); editPays.splice(+b.dataset.rm, 1); renderPays(); calcLine(); });
$('payList').addEventListener('input', () => { readPays(); calcLine(); });
function calcLine() {
  const p = num($('fPrice').value), q = num($('fQty').value), t = p != null && q != null ? p * q : null;
  const pd = editPays.length ? editPays.reduce((s, x) => s + (x.done ? x.a || 0 : 0), 0) : (num($('fPaid').value) || 0);
  const sched = editPays.reduce((s, x) => s + (x.a || 0), 0);
  $('fCalc').textContent = t == null ? 'הזינו מחיר וכמות כדי לחשב סה״כ' : `סה״כ ${money(t)} · שולם ${money(pd)}` + ($('fStatus').value === 'נסגר' ? ` · נשאר לשלם ${money(Math.max(0, t - pd))}` : '') + (editPays.length && Math.abs(sched - t) > 0.5 ? ` · שימו לב: סך התשלומים ${money(sched)}` : '');
}
function openE(id) {
  if (ro) return;
  editE = id ? S.expenses.find(e => e.id === id) : null;
  const e = editE || {cat: '', desc: '', price: null, qty: 1, status: 'טרם נסגר', paid: 0, notes: ''};
  $('eDlgT').textContent = editE ? 'עריכת הוצאה' : 'הוצאה חדשה';
  $('catList').innerHTML = [...new Set(S.expenses.map(x => x.cat))].map(c => `<option value="${esc(c)}">`).join('');
  $('fCat').value = e.cat; $('fDesc').value = e.desc; $('fPrice').value = e.price ?? ''; $('fQty').value = e.qty ?? '';
  $('fStatus').value = e.status === 'נסגר' ? 'נסגר' : 'טרם נסגר'; $('fPaid').value = e.paid || ''; $('fNotes').value = e.notes || '';
  $('fCn').value = e.cn || ''; $('fCp').value = e.cp || '';
  editPays = (e.pays || []).map(p => ({...p})); renderPays();
  editExpEv = editE ? expEv(e) : (pill('eEv') || 'wed'); renderExpEvChips();
  $('eDel').hidden = !editE; $('eDel').textContent = 'מחיקה'; $('eDel').dataset.sure = '';
  calcLine(); $('eDlg').showModal();
}
['fPrice', 'fQty', 'fPaid', 'fStatus'].forEach(i => $(i).addEventListener('input', calcLine));
$('eForm').addEventListener('submit', async ev => {
  ev.preventDefault();
  const base = editE || {id: 'e' + Date.now().toString(36), order: Math.max(0, ...S.expenses.map(x => x.order || 0)) + 1};
  const e = {...base, cat: $('fCat').value.trim() || 'כללי', desc: $('fDesc').value.trim(), price: num($('fPrice').value), qty: num($('fQty').value), status: $('fStatus').value, notes: $('fNotes').value.trim(), cn: $('fCn').value.trim(), cp: $('fCp').value.trim(), ev: editExpEv};
  readPays(); e.pays = editPays.filter(p => p.a > 0 || p.d); e.paid = e.pays.length ? paidOf(e) : (num($('fPaid').value) || 0);
  $('eDlg').close();
  const i = S.expenses.findIndex(x => x.id === e.id); i >= 0 ? S.expenses[i] = e : S.expenses.push(e); renderAll();
  const {id, ...data} = e; await save('expenses/' + id, {...data, id});
});
$('eDel').addEventListener('click', () => { const id = editE.id; $('eDlg').close(); delExpense(id); });

/* ---------- guest dialog ---------- */
let editG = null, gSideSel = 'groom';
const setSeg = (id, v) => $(id).querySelectorAll('[role=radio]').forEach(x => x.setAttribute('aria-checked', x.dataset.v === v));
function fillCatSelect(sd, selId) {
  const SI = sideInfo(), list = S.groups.filter(g => SI.get(g.id)?.side === sd);
  $('hCat').innerHTML = list.map(g => `<option value="${esc(g.id)}" ${g.id === selId ? 'selected' : ''}>${esc(SI.get(g.id).label)}</option>`).join('') + '<option value="__new">+ קטגוריה חדשה…</option>';
  if (!list.length) $('hCat').value = '__new';
  $('hNewWrap').hidden = $('hCat').value !== '__new';
}
function openG(gid, hid) {
  if (ro) return;
  const grp = S.groups.find(g => g.id === gid), SI = sideInfo();
  editG = grp && hid ? {gid, ...grp.guests.find(x => x.id === hid)} : null;
  const x = editG || {n: '', ph: '', q: 1, e: null, h: 0, k: 0, m: false, gid: gid || ''};
  $('gDlgT').textContent = editG ? 'עריכת מוזמן' : 'מוזמן חדש';
  gSideSel = SI.get(x.gid)?.side || pill('gSide') || 'groom';
  $('hSide').innerHTML = ['groom', 'bride'].map(v => `<button type="button" role="radio" data-v="${v}">${v === 'groom' ? 'צד החתן' : 'צד הכלה'}${S.settings[v] ? ' · ' + esc(S.settings[v]) : ''}</button>`).join('');
  setSeg('hSide', gSideSel); fillCatSelect(gSideSel, x.gid); $('hCatNew').value = '';
  $('hName').value = x.n; $('hPh').value = x.ph || ''; $('hQ').value = x.q ?? 1; $('hE').value = x.e ?? ''; $('hG').value = x.g ?? ''; $('hK').value = x.k || ''; $('hM').checked = !!x.m;
  editEv = editG ? [...evOf(x)] : ['wed', ...(pill('gEv') && pill('gEv') !== 'wed' ? [pill('gEv')] : [])]; renderEvChips();
  $('gDel').hidden = !editG; $('gDel').textContent = 'מחיקה'; $('gDel').dataset.sure = '';
  $('hRsvp').hidden = !editG;
  if (editG) {
    const parts = [];
    if (x.rt) parts.push(`ענו בקישור ב-${fmtD(String(x.rt).slice(0, 10))}: ${x.e > 0 ? 'מגיעים ' + x.e : 'לא מגיעים'}${x.rn ? ' · "' + x.rn + '"' : ''}`);
    else if (x.s) parts.push(`הזמנה נשלחה ב-${fmtD(String(x.s).slice(0, 10))}, עוד לא ענו בקישור`);
    else parts.push('עוד לא נשלחה הזמנה');
    if (!x.ph) parts.push('אין טלפון, אז WhatsApp ייפתח בלי נמען מוכן');
    $('hRsvpInfo').textContent = parts.join(' · ');
  }
  $('gDlg').showModal();
}
$('hSide').addEventListener('click', ev => { const b = ev.target.closest('[role=radio]'); if (!b) return; gSideSel = b.dataset.v; setSeg('hSide', gSideSel); fillCatSelect(gSideSel, ''); });
$('hCat').addEventListener('change', () => { $('hNewWrap').hidden = $('hCat').value !== '__new'; if (!$('hNewWrap').hidden) $('hCatNew').focus(); });
const grpDoc = g => { const i = sideInfo().get(g.id) || {side: g.side || 'groom', label: g.name}; g.side = i.side; g.name = i.label; return {name: g.name, side: g.side, order: g.order, guests: g.guests}; };
function newGroup(name, side) {
  const g = {id: 'gc' + Date.now().toString(36), name, side, order: Math.max(-1, ...S.groups.map(g => g.order || 0)) + 1, guests: []};
  S.groups.push(g); return g;
}
$('gForm').addEventListener('submit', async ev => {
  ev.preventDefault();
  let to;
  if ($('hCat').value === '__new') {
    const nm = $('hCatNew').value.trim(); if (!nm) { $('hCatNew').focus(); note('נא לכתוב שם לקטגוריה החדשה'); return; }
    const SI = sideInfo(); to = S.groups.find(g => SI.get(g.id).side === gSideSel && SI.get(g.id).label === nm) || newGroup(nm, gSideSel);
  } else to = S.groups.find(g => g.id === $('hCat').value);
  if (!to) return;
  const x = {id: editG?.id || 'h' + Date.now().toString(36), n: $('hName').value.trim(), ph: $('hPh').value.trim(), q: num($('hQ').value) ?? 1, e: num($('hE').value), g: num($('hG').value), k: num($('hK').value) || 0, m: $('hM').checked, ev: [...editEv]};
  x.h = editEv.includes('henna') ? (editG?.h > 0 ? editG.h : x.q) : 0;
  if (editG) for (const k of ['t', 's', 'rt', 'rn', 'r', 'rc', 'gt']) if (editG[k] != null) x[k] = editG[k];
  if (editG && num($('hE').value) !== editG.e) { delete x.rt; delete x.rn; }
  $('gDlg').close();
  const from = editG ? S.groups.find(g => g.id === editG.gid) : null;
  if (from && from !== to) { from.guests = from.guests.filter(y => y.id !== x.id); to.guests = [...to.guests, x]; }
  else { const i = to.guests.findIndex(y => y.id === x.id); to.guests = i >= 0 ? to.guests.map(y => y.id === x.id ? x : y) : [...to.guests, x]; }
  openCats.add(to.id);
  const docTo = grpDoc(to), docFrom = from && from !== to ? grpDoc(from) : null; renderAll();
  if (await save('guestgroups/' + to.id, docTo) && docFrom) await save('guestgroups/' + from.id, docFrom);
});
$('gDel').addEventListener('click', () => { const {gid, id} = editG; $('gDlg').close(); delGuest(gid, id); });

/* ---------- category dialog ---------- */
let editC = null, cSideSel = 'groom';
function openCat(gid, side) {
  if (ro) return;
  const SI = sideInfo(); editC = gid ? S.groups.find(g => g.id === gid) : null;
  cSideSel = editC ? SI.get(editC.id).side : (side || 'groom');
  $('cDlgT').textContent = editC ? 'עריכת קטגוריה' : 'קטגוריה חדשה';
  $('cName').value = editC ? SI.get(editC.id).label : '';
  $('cSide').innerHTML = ['groom', 'bride'].map(v => `<button type="button" role="radio" data-v="${v}">${v === 'groom' ? 'צד החתן' : 'צד הכלה'}${S.settings[v] ? ' · ' + esc(S.settings[v]) : ''}</button>`).join('');
  setSeg('cSide', cSideSel);
  $('cDel').hidden = !editC; $('cDel').dataset.sure = ''; $('cDel').textContent = 'מחיקת הקטגוריה'; $('cMove').hidden = !editC;
  $('cDlg').showModal();
}
$('cSide').addEventListener('click', ev => { const b = ev.target.closest('[role=radio]'); if (!b) return; cSideSel = b.dataset.v; setSeg('cSide', cSideSel); });
$('cForm').addEventListener('submit', async ev => {
  ev.preventDefault();
  const nm = $('cName').value.trim(); if (!nm) return;
  const g = editC || newGroup(nm, cSideSel);
  g.name = nm; g.side = cSideSel; $('cDlg').close(); openCats.add(g.id);
  const d = {name: g.name, side: g.side, order: g.order, guests: g.guests}; renderAll();
  await save('guestgroups/' + g.id, d);
});
$('cDel').addEventListener('click', async () => {
  const b = $('cDel'), cnt = editC.guests.length;
  if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = cnt ? `זה ימחק גם ${cnt} מוזמנים. לחצו שוב` : 'בטוח? לחצו שוב'; return; }
  const id = editC.id; $('cDlg').close(); S.groups = S.groups.filter(g => g.id !== id); renderAll();
  if (await remove('guestgroups/' + id)) note('הקטגוריה נמחקה');
});

document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => b.closest('dialog').close()));
document.querySelectorAll('dialog').forEach(d => d.addEventListener('click', ev => { if (ev.target === d) d.close(); }));

/* ---------- events ---------- */
$('eList').addEventListener('click', ev => {
  const x = ev.target.closest('[data-xcat]'); if (x) { openXCat(x.dataset.xcat); return; }
  const b = ev.target.closest('[data-e]'); if (b) openE(b.dataset.e);
});
$('gList').addEventListener('click', ev => {
  const c = ev.target.closest('[data-cat]'); if (c) { ev.preventDefault(); ev.stopPropagation(); openCat(c.dataset.cat); return; }
  const nc = ev.target.closest('[data-newcat]'); if (nc) { openCat(null, nc.dataset.newcat); return; }
  const ai = ev.target.closest('[data-addin]'); if (ai) { openG(ai.dataset.addin, null); return; }
  const wa = ev.target.closest('[data-wa]'); if (wa) { const [gid, hid] = wa.dataset.wa.split('|'); sendInvite(gid, hid); return; }
  const b = ev.target.closest('[data-h]'); if (b) openG(b.dataset.gid, b.dataset.h);
});
$('gList').addEventListener('toggle', ev => { const d = ev.target; if (d.dataset?.g) d.open ? openCats.add(d.dataset.g) : openCats.delete(d.dataset.g); }, true);
$('eAdd').addEventListener('click', () => openE(null));
$('gAdd').addEventListener('click', () => openG(null, null));
$('fab').addEventListener('click', () => (FAB[current] || (() => {}))());
$('eQ').addEventListener('input', renderExpenses);
$('gQ').addEventListener('input', renderGuests);
for (const [id, fn] of [['eF', renderExpenses], ['eEv', renderExpenses], ['gF', renderGuests], ['gSide', renderGuests], ['gEv', renderGuests]]) {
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

/* views + tabs: 5 tabs in the bar, the rest open from "עוד" */
const tabs = ['summary', 'expenses', 'guests', 'seating', 'more'];
const views = [...tabs, 'day', 'tasks', 'vendors', 'invite', 'send', 'env', 'final'];
const tabOf = v => tabs.includes(v) ? v : 'more';
let current = 'summary';
const FAB = {expenses: () => openE(null), guests: () => openG(null, null), seating: () => openTable(null), tasks: () => openTask(null), day: () => openTl(null), vendors: () => openE(null)};
function show(name) {
  if (!views.includes(name)) name = 'summary'; current = name;
  for (const v of views) $(v).hidden = v !== name;
  for (const t of tabs) { const on = t === tabOf(name), b = $('t-' + t); b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; }
  $('fab').hidden = ro || !FAB[name];
  if (name === 'invite' && typeof renderInvite === 'function') { invDraft = null; renderInvite(); }
  if (name === 'send' && typeof renderSend === 'function') renderSend();
  if (name === 'env' && typeof renderEnv === 'function') { renderEnv(); setTimeout(() => $('envQ').focus(), 50); }
  if (name === 'final' && typeof renderFinal === 'function') renderFinal();
  if (typeof updateBack === 'function') updateBack();
  $('fab').setAttribute('aria-label', {expenses: 'הוספת הוצאה', guests: 'הוספת מוזמן', seating: 'הוספת שולחן', tasks: 'הוספת משימה', day: 'הוספת פריט ללו״ז', vendors: 'הוספת ספק'}[name] || 'הוספה');
}
const go = v => { history.replaceState(null, '', '#' + v); show(v); scrollTo({top: 0}); };
/* "back" button: remembers where you came from (and the scroll position) when you open a list from a card */
const VIEW_NAMES = {summary: 'סיכום', expenses: 'הוצאות', guests: 'מוזמנים', seating: 'הושבה', more: 'עוד', day: 'יום האירוע', tasks: 'משימות', vendors: 'ספקים', invite: 'הזמנה', send: 'שליחה רציפה', env: 'מעטפות', final: 'סיכום כספי'};
let backTo = null;
function goFrom(view) { backTo = {v: current, y: scrollY}; go(view); }
function updateBack() {
  const b = $('backBtn'); if (!b) return;
  b.hidden = !backTo || backTo.v === current;
  if (backTo) b.lastElementChild.textContent = 'חזרה ל' + VIEW_NAMES[backTo.v];
}
$('backBtn').addEventListener('click', () => {
  const b = backTo; backTo = null; if (!b) return;
  history.replaceState(null, '', '#' + b.v); show(b.v); requestAnimationFrame(() => scrollTo({top: b.y}));
});
tabs.forEach((t, i) => {
  const b = $('t-' + t);
  b.addEventListener('click', () => { backTo = null; go(t); });
  b.addEventListener('keydown', ev => {
    const d = ev.key === 'ArrowLeft' ? 1 : ev.key === 'ArrowRight' ? -1 : 0; if (!d) return;
    const n = tabs[(i + d + tabs.length) % tabs.length]; go(n); $('t-' + n).focus();
  });
});
addEventListener('hashchange', () => { const h = location.hash.slice(1); if (views.includes(h)) { show(h); scrollTo({top: 0}); } });

/* text size */
let fs = 17; try { fs = Number(localStorage.getItem('fs')) || 17; } catch (e) {}
const setFs = v => { fs = Math.min(24, Math.max(14, v)); document.documentElement.style.setProperty('--fs', fs + 'px'); try { localStorage.setItem('fs', fs); } catch (e) {} };
setFs(fs); $('fsUp').addEventListener('click', () => setFs(fs + 1)); $('fsDown').addEventListener('click', () => setFs(fs - 1));

/* ---------- shared helpers ---------- */
function fmtD(d, long) {
  if (!d) return '';
  const dt = new Date(String(d).slice(0, 10) + 'T00:00:00'); if (isNaN(dt)) return '';
  return dt.toLocaleDateString('he-IL', long ? {weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'} : {day: 'numeric', month: 'numeric', year: '2-digit'});
}
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const addDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const uidGen = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const telOf = p => String(p || '').replace(/[^\d+]/g, '');
function waNum(p) { let d = String(p || '').replace(/\D/g, ''); if (d.startsWith('00')) d = d.slice(2); if (d.startsWith('0')) d = '972' + d.slice(1); return d.length >= 11 ? d : ''; }
const waUrl = (p, text) => `https://wa.me/${waNum(p)}?text=${encodeURIComponent(text)}`;
async function copyText(t) { try { await navigator.clipboard.writeText(t); note('הועתק ✓'); } catch (e) { note('לא הצלחתי להעתיק. הקישור: ' + t, 8000); } }
const guestById = id => { for (const g of S.groups) { const x = g.guests.find(y => y.id === id); if (x) return {g, x}; } return null; };
const seatCount = x => x.e != null ? x.e : (x.q || 0);

/* ---------- payments soon (summary) ---------- */
function upcomingPays(days) {
  const lim = addDays(days), out = [];
  for (const e of S.expenses) for (const p of e.pays || []) if (!p.done && p.d && p.d <= lim) out.push({e, p});
  return out.sort((a, b) => a.p.d.localeCompare(b.p.d));
}
function payLine(e, p, a) {
  const late = p && p.d && p.d < todayStr();
  return `<li class="prow${late ? ' late' : ''}"><span><b>${esc(e.desc || e.cat)}</b><small>${esc(e.cat)}${p?.n ? ' · ' + esc(p.n) : ''}${p?.d ? ' · ' + (late ? 'באיחור, ' : '') + esc(fmtD(p.d)) : ''}${p?.day ? ' · ביום האירוע' : ''}</small></span>
    <span class="num">${esc(money(p ? p.a : a))}</span>${ro ? '' : p ? `<button type="button" class="btn ghost sm payok" data-paydone="${esc(e.id)}|${esc(p.id)}">✓ שולם</button>` : `<button type="button" class="btn ghost sm payok" data-openexp="${esc(e.id)}">פתיחה</button>`}</li>`;
}
function renderSoon() {
  const pays = upcomingPays(30), lim = addDays(30);
  const showT = !S.settings.hideTasks; $('soonTasks').checked = showT; $('soonTglWrap').hidden = ro;
  $('soonSub').textContent = showT ? 'תשלומים ומשימות ל-30 הימים הקרובים, כולל מה שבאיחור' : 'תשלומים ל-30 הימים הקרובים, כולל מה שבאיחור (המשימות מוסתרות)';
  const tasks = showT ? S.tasks.filter(t => !t.done && t.d && t.d <= lim).sort((a, b) => a.d.localeCompare(b.d)).slice(0, 8) : [];
  $('soon').innerHTML = (pays.length ? `<h3>תשלומים</h3><ul class="plist">${pays.map(({e, p}) => payLine(e, p)).join('')}</ul>` : '') +
    (tasks.length ? `<h3>משימות</h3><ul class="plist">${tasks.map(taskRow).join('')}</ul>` : '') ||
    (showT ? '<p class="empty">אין תשלומים או משימות עם תאריך בחודש הקרוב. מוסיפים תשלומים בחלון של כל הוצאה, ומשימות בלשונית "עוד".</p>' : '<p class="empty">אין תשלומים בחודש הקרוב.</p>');
}
$('soonTasks').addEventListener('change', async () => {
  if (ro) return; S.settings = {...S.settings, hideTasks: !$('soonTasks').checked}; renderSoon();
  await save('meta/settings', S.settings);
});
async function markPaid(eid, pid) {
  const e = S.expenses.find(x => x.id === eid), p = e?.pays?.find(x => x.id === pid); if (!e || !p) return;
  p.done = true; p.pd = todayStr(); e.paid = paidOf(e); renderAll();
  const {id, ...data} = e; await save('expenses/' + id, {...data, id});
}
document.addEventListener('click', ev => {
  const b = ev.target.closest('[data-paydone]'); if (b) { const [e, p] = b.dataset.paydone.split('|'); markPaid(e, p); return; }
  const o = ev.target.closest('[data-openexp]'); if (o) { openE(o.dataset.openexp); return; }
  const k = ev.target.closest('[data-ktoggle]'); if (k) { toggleTask(k.dataset.ktoggle); return; }
  const ko = ev.target.closest('[data-kopen]'); if (ko) { openTask(ko.dataset.kopen); return; }
});

/* ---------- WhatsApp invitation + RSVP link ---------- */
const DEFAULT_MSG = 'שלום {שם},\nשמחים להזמין אתכם לחתונה של {חתן} ו{כלה}!\n📅 {תאריך}\n🕖 קבלת פנים: {שעה}\n📍 {מקום}\n\nנשמח שתאשרו הגעה כאן:\n{קישור}';
function newToken() {
  const a = crypto.getRandomValues(new Uint8Array(18));
  return btoa(String.fromCharCode(...a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
const rsvpLink = t => `${location.origin}${location.pathname.replace(/index\.html$/, '')}?r=${t}`;
function fillMsg(x, link, rem) {
  const st = S.settings, v = {'שם': x.n, 'חתן': st.groom, 'כלה': st.bride, 'תאריך': fmtD(st.date, true), 'שעה': st.time, 'מקום': st.venue, 'קישור': link};
  return ((rem ? st.msg2 || DEFAULT_MSG2 : st.msg) || DEFAULT_MSG).split('\n').filter(line => !/\{([^}]+)\}/.test(line) || [...line.matchAll(/\{([^}]+)\}/g)].every(m => v[m[1]])).map(line => line.replace(/\{([^}]+)\}/g, (m, k) => v[k] ?? m)).join('\n');
}
function ensureToken(g, x) {
  if (x.t) return {tok: x.t, changed: false};
  x.t = newToken(); return {tok: x.t, changed: true};
}
function sendInvite(gid, hid, kind) {
  if (ro || demo && !gid) return;
  const g = S.groups.find(y => y.id === gid), x = g?.guests.find(y => y.id === hid); if (!x) return;
  const {tok} = ensureToken(g, x);
  const rem = kind === 'rem' || (kind == null && x.s && x.e == null);
  const url = waUrl(x.ph, fillMsg(x, rsvpLink(tok), rem));
  const w = window.open(url, '_blank'); if (!w) location.href = url;
  if (rem) { x.r = new Date().toISOString(); x.rc = (x.rc || 0) + 1; } else x.s = new Date().toISOString();
  renderAll();
  save('guestgroups/' + g.id, grpDoc(g));
}
$('hWa').addEventListener('click', () => { if (editG) { $('gDlg').close(); sendInvite(editG.gid, editG.id); } });
$('hLink').addEventListener('click', async () => {
  if (!editG) return;
  const g = S.groups.find(y => y.id === editG.gid), x = g?.guests.find(y => y.id === editG.id); if (!x) return;
  const {tok, changed} = ensureToken(g, x); editG.t = tok;
  await copyText(rsvpLink(tok));
  if (changed) save('guestgroups/' + g.id, grpDoc(g));
});

/* ---------- seating ---------- */
let seatCache = null;
function seatOf() {
  if (seatCache) return seatCache;
  seatCache = new Map();
  for (const t of S.seating.tables || []) for (const id of t.gs || []) seatCache.set(id, t);
  return seatCache;
}
function tablePeople(t) { let n = 0; for (const id of t.gs || []) { const r = guestById(id); if (r) n += seatCount(r.x); } return n; }
function renderSeating() {
  const tables = S.seating.tables || [], so = seatOf();
  let seated = 0, coming = 0, unseated = 0, cap = 0;
  for (const g of S.groups) for (const x of g.guests) { const c = seatCount(x); if (!c) continue; coming += c; if (so.has(x.id)) seated += c; else unseated += c; }
  for (const t of tables) cap += t.cap || 0;
  $('seatFigs').innerHTML = kpi('שולחנות', `<span class="num">${tables.length}</span>`, `${cap} מקומות`) +
    kpi('יושבים', `<span class="num">${seated}</span>`, `מתוך ${coming} אנשים`, '', '', true) +
    kpi('בלי שולחן', `<span class="num">${unseated}</span>`, 'אנשים', '', unseated ? 'neg' : 'pos') +
    kpi('מקומות פנויים', `<span class="num">${Math.max(0, cap - seated)}</span>`);
  $('tList').innerHTML = tables.map(t => {
    const n = tablePeople(t), c = t.cap || 0, pct = c ? Math.min(100, n / c * 100) : 0, over = c && n > c;
    const names = (t.gs || []).map(id => guestById(id)?.x.n).filter(Boolean);
    return `<button type="button" class="tcard${over ? ' over' : ''}" data-table="${esc(t.id)}" aria-label="${esc(t.name)}: ${n} מתוך ${c}">
      <span class="tname">${esc(t.name)}${t.tag ? `<small class="ttag">${esc(t.tag)}</small>` : ''}</span><span class="tnum">${n}<small>/${c}</small></span>
      <span class="prog"><i style="width:${pct.toFixed(0)}%"></i></span>
      <small class="tnames">${esc(names.slice(0, 4).join(', '))}${names.length > 4 ? ` ועוד ${names.length - 4}` : ''}</small></button>`;
  }).join('') || '<p class="empty">עדיין אין שולחנות. לחצו "+ כמה שולחנות" כדי ליצור את כולם בבת אחת.</p>';
  renderMap();
}
let editT = null;
function openTable(id) {
  if (ro) return;
  const t = id ? S.seating.tables.find(x => x.id === id) : null;
  editT = t ? {...t, gs: [...(t.gs || [])]} : {id: uidGen('t'), name: 'שולחן ' + ((S.seating.tables || []).length + 1), cap: 12, gs: [], isNew: true};
  $('tDlgT').textContent = t ? 'עריכת שולחן' : 'שולחן חדש';
  $('tName').value = editT.name; $('tCap').value = editT.cap || ''; $('tQ').value = '';
  $('tDel').hidden = !t; $('tDel').dataset.sure = ''; $('tDel').textContent = 'מחיקת השולחן';
  renderTableDlg(); $('tDlg').showModal();
}
function renderTableDlg() {
  const n = editT.gs.reduce((s, id) => s + (guestById(id) ? seatCount(guestById(id).x) : 0), 0), c = num($('tCap').value) || 0;
  $('tCalc').textContent = `${n} אנשים מתוך ${c} מקומות` + (c && n > c ? ' · השולחן מלא מדי' : c ? ` · ${c - n} פנויים` : '');
  $('tSeated').innerHTML = editT.gs.map(id => { const r = guestById(id); if (!r) return ''; return `<li class="prow"><span><b>${esc(r.x.n)}</b><small>${esc(sideInfo().get(r.g.id)?.label || '')}</small></span><span class="num">${seatCount(r.x)}</span><button type="button" class="icon sm" data-unseat="${esc(id)}" aria-label="הוצאת ${esc(r.x.n)} מהשולחן">✕</button></li>`; }).join('') || '<li class="empty">עוד אין מוזמנים בשולחן</li>';
  const q = $('tQ').value.trim().toLowerCase(), so = seatOf(), SI = sideInfo(), list = [];
  for (const g of S.groups) for (const x of g.guests) {
    const other = so.has(x.id) && so.get(x.id).id !== editT.id ? so.get(x.id) : null;
    if (editT.gs.includes(x.id) || !seatCount(x) || (other && !q)) continue;
    if (q && !`${x.n} ${SI.get(g.id)?.label}`.toLowerCase().includes(q)) continue;
    list.push({g, x, other}); if (list.length >= 40) break;
  }
  list.sort((a, b) => !!a.other - !!b.other);
  $('tPick').innerHTML = list.map(({g, x, other}) => `<li class="prow"><span><b>${esc(x.n)}</b><small>${esc(SI.get(g.id)?.label || '')}${other ? ' · יושב ב' + esc(other.name) : ''}</small></span><span class="num">${seatCount(x)}</span><button type="button" class="btn ghost sm" data-seat="${esc(x.id)}">${other ? 'העברה לכאן' : '+ הושבה'}</button></li>`).join('') || '<li class="empty">אין מוזמנים שמתאימים לחיפוש</li>';
}
$('tQ').addEventListener('input', renderTableDlg);
$('tCap').addEventListener('input', renderTableDlg);
$('tDlg').addEventListener('click', ev => {
  const a = ev.target.closest('[data-seat]'); if (a) { editT.gs.push(a.dataset.seat); renderTableDlg(); return; }
  const r = ev.target.closest('[data-unseat]'); if (r) { editT.gs = editT.gs.filter(x => x !== r.dataset.unseat); renderTableDlg(); }
});
async function saveSeating() { seatCache = null; renderAll(); await save('meta/seating', {tables: S.seating.tables, decor: S.seating.decor || {}}); }
$('tForm').addEventListener('submit', async ev => {
  ev.preventDefault();
  const t = {id: editT.id, name: $('tName').value.trim() || editT.name, cap: num($('tCap').value) || 0, gs: editT.gs, ...(editT.tag ? {tag: editT.tag} : {}), ...(editT.x != null ? {x: editT.x, y: editT.y} : {})};
  // a guest sits at one table only
  for (const o of S.seating.tables) if (o.id !== t.id) o.gs = (o.gs || []).filter(id => !t.gs.includes(id));
  const i = S.seating.tables.findIndex(x => x.id === t.id); i >= 0 ? S.seating.tables[i] = t : S.seating.tables.push(t);
  $('tDlg').close(); await saveSeating();
});
$('tDel').addEventListener('click', () => { const id = editT.id; $('tDlg').close(); delTable(id); });
$('tList').addEventListener('click', ev => { const b = ev.target.closest('[data-table]'); if (b) openTable(b.dataset.table); });
$('tAdd').addEventListener('click', () => openTable(null));
/* ---------- hall map (sketch) ---------- */
const MAP_W = 1000;
let seatView = 'cards', mapZoom = 1;
try { seatView = localStorage.getItem('wp-seatview') || 'cards'; mapZoom = +localStorage.getItem('wp-mapzoom') || 1; } catch (e) {}
const DECOR_DEF = {stage: {x: 380, y: 30, w: 240, h: 80, n: 'במה / חופה'}, floor: {x: 330, y: 150, w: 340, h: 260, n: 'רחבת ריקודים'}, bar: {x: 40, y: 40, w: 160, h: 70, n: 'בר'}};
const decorOf = () => { const d = S.seating.decor || {}; return Object.fromEntries(Object.entries(DECOR_DEF).map(([k, v]) => [k, {...v, ...(d[k] || {})}])); };
const tRad = t => 34 + Math.min(t.cap || 10, 30) * 0.7;
const tNum = t => (String(t.name).match(/\d+/) || [''])[0] || String(t.name).slice(0, 3);
function tableSide(t) {
  const SI = sideInfo(), c = {groom: 0, bride: 0};
  for (const id of t.gs || []) { const r = guestById(id); if (r) c[SI.get(r.g.id)?.side || 'groom'] += seatCount(r.x); }
  return c.bride > c.groom ? 'bride' : c.groom ? 'groom' : '';
}
// place tables that have no spot yet (or all of them): groom side on the right, bride side on the left
function layoutTables(all) {
  const ts = S.seating.tables || [], D = decorOf(), top = D.floor.y + D.floor.h + 130;
  const free = all ? ts : ts.filter(t => t.x == null);
  if (!free.length) return false;
  const taken = all ? [] : ts.filter(t => t.x != null).map(t => [t.x, t.y]);
  const cols = {groom: [560, 680, 800, 920], bride: [440, 320, 200, 80]};
  // spots beside the dance floor first, then rows below it
  const spots = {groom: [], bride: []};
  for (let y = D.floor.y + 50; y < D.floor.y + D.floor.h; y += 120) { spots.groom.push([800, y], [920, y]); spots.bride.push([200, y], [80, y]); }
  for (let r = 0; r < 60; r++) { const y = top + r * 120; for (const s of ['groom', 'bride']) for (const x of cols[s]) spots[s].push([x, y]); }
  const near = (x, y) => taken.some(([a, b]) => Math.abs(a - x) < 100 && Math.abs(b - y) < 100);
  let alt = 0;
  for (const t of free) {
    const s = tableSide(t) || (alt++ % 2 ? 'bride' : 'groom');
    const list = spots[s]; let p;
    while (list.length && near(...(p = list.shift())));
    if (!p) p = [500, top + taken.length * 20];
    t.x = p[0]; t.y = p[1]; taken.push(p);
  }
  return true;
}
function mapPalette(light) {
  if (light) return {bg: '#ffffff', ink: '#2a1d24', muted: '#8b7680', line: '#e8dce1', rose: '#c2456d', gold: '#c8922e', track: '#f3eaee', decor: '#f6eef1', over: '#c62828'};
  const cs = getComputedStyle(document.documentElement), v = n => cs.getPropertyValue(n).trim();
  return {bg: v('--solid'), ink: v('--ink'), muted: v('--muted'), line: v('--line'), rose: v('--rose'), gold: v('--gold'), track: v('--track'), decor: v('--track'), over: '#e0475e'};
}
function mapSvg(light) {
  const P = mapPalette(light), D = decorOf(), ts = S.seating.tables || [];
  const H = Math.max(900, ...ts.map(t => (t.y || 0) + 130), ...Object.values(D).map(d => d.y + d.h + 40));
  const deco = Object.entries(D).map(([k, d]) => `<g class="mdec" data-md="${k}" transform="translate(${d.x} ${d.y})"><rect width="${d.w}" height="${d.h}" rx="18" fill="${P.decor}" stroke="${P.line}" stroke-width="3" ${k === 'floor' ? `stroke-dasharray="12 8"` : ''}/><text x="${d.w / 2}" y="${d.h / 2 + 9}" text-anchor="middle" font-size="26" font-weight="700" fill="${P.muted}">${esc(d.n)}</text></g>`).join('');
  const tbl = ts.map(t => {
    const n = tablePeople(t), c = t.cap || 0, r = tRad(t), full = c && n >= c, over = c && n > c, s = tableSide(t);
    const fill = over ? P.over : full ? P.rose : n ? P.gold : P.bg, txt = n ? '#fff' : P.ink;
    const pct = c ? Math.min(1, n / c) : 0, circ = 2 * Math.PI * (r + 7);
    return `<g class="mtbl" data-mt="${esc(t.id)}" transform="translate(${t.x} ${t.y})">
      <circle r="${r + 7}" fill="none" stroke="${P.track}" stroke-width="6"/>
      <circle r="${r + 7}" fill="none" stroke="${s === 'bride' ? P.rose : P.gold}" stroke-width="6" stroke-dasharray="${(pct * circ).toFixed(1)} ${circ.toFixed(1)}" transform="rotate(-90)"/>
      <circle r="${r}" fill="${fill}" stroke="${n ? 'none' : P.line}" stroke-width="3"/>
      <text y="-2" text-anchor="middle" font-size="${tNum(t).length > 2 ? 24 : 30}" font-weight="800" fill="${txt}">${esc(tNum(t))}</text>
      <text y="26" text-anchor="middle" font-size="19" font-weight="600" fill="${txt}" opacity=".9">${n}/${c}</text></g>`;
  }).join('');
  const legend = light ? `<text x="${MAP_W / 2}" y="${H - 20}" text-anchor="middle" font-size="22" fill="${P.muted}">${esc(sideShort('groom'))}: ימין · ${esc(sideShort('bride'))}: שמאל · ${ts.length} שולחנות</text>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${MAP_W} ${H}" width="${MAP_W}" height="${H}" font-family="Heebo, Arial, sans-serif" direction="rtl">
    <rect width="${MAP_W}" height="${H}" fill="${light ? '#fff' : 'none'}"/>
    <text x="${MAP_W * .75}" y="${D.floor.y + D.floor.h + 55}" text-anchor="middle" font-size="22" font-weight="700" fill="${P.gold}">צד ${esc(sideShort('groom'))}</text>
    <text x="${MAP_W * .25}" y="${D.floor.y + D.floor.h + 55}" text-anchor="middle" font-size="22" font-weight="700" fill="${P.rose}">צד ${esc(sideShort('bride'))}</text>
    ${deco}${tbl}${legend}</svg>`;
}
function renderMap() {
  document.querySelectorAll('#seatView [role=radio]').forEach(b => b.setAttribute('aria-checked', b.dataset.v === seatView));
  $('tList').hidden = seatView === 'map'; $('mapWrap').hidden = seatView !== 'map';
  if (seatView !== 'map' || mapDrag) return;
  if (!(S.seating.tables || []).length) { $('mapBox').innerHTML = '<p class="empty">עדיין אין שולחנות. אפשר להשתמש ב"הושבה אוטומטית" או להוסיף שולחנות.</p>'; return; }
  if (layoutTables(false)) { saveSeatingQuiet(); }
  $('mapBox').innerHTML = mapSvg(false);
  const svg = $('mapBox').querySelector('svg'); svg.removeAttribute('height'); svg.style.width = (mapZoom * 100) + '%';
  $('mapZoomV').textContent = Math.round(mapZoom * 100) + '%';
}
let saveQT = 0;
function saveSeatingQuiet() { clearTimeout(saveQT); saveQT = setTimeout(() => save('meta/seating', {tables: S.seating.tables, decor: S.seating.decor || {}}), 400); }
let mapDrag = null;
$('mapBox').addEventListener('pointerdown', ev => {
  const g = ev.target.closest('[data-mt],[data-md]'); if (!g || ro) return;
  const svg = g.ownerSVGElement, m = svg.getScreenCTM().inverse(), p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(m);
  const tr = g.transform.baseVal.consolidate().matrix;
  mapDrag = {g, svg, m, sx: p.x, sy: p.y, ox: tr.e, oy: tr.f, moved: false, id: ev.pointerId};
  g.setPointerCapture(ev.pointerId); ev.preventDefault();
});
$('mapBox').addEventListener('pointermove', ev => {
  if (!mapDrag || ev.pointerId !== mapDrag.id) return;
  const p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(mapDrag.m), dx = p.x - mapDrag.sx, dy = p.y - mapDrag.sy;
  if (!mapDrag.moved && Math.hypot(dx, dy) < 8) return;
  mapDrag.moved = true; mapDrag.g.classList.add('drag');
  mapDrag.nx = Math.round(Math.max(0, Math.min(MAP_W, mapDrag.ox + dx)) / 10) * 10; mapDrag.ny = Math.round(Math.max(0, mapDrag.oy + dy) / 10) * 10;
  mapDrag.g.setAttribute('transform', `translate(${mapDrag.nx} ${mapDrag.ny})`);
});
const mapUp = ev => {
  if (!mapDrag || ev.pointerId !== mapDrag.id) return; const d = mapDrag; mapDrag = null; d.g.classList.remove('drag');
  if (!d.moved) { if (d.g.dataset.mt) openTable(d.g.dataset.mt); else if (d.g.dataset.md) renameDecor(d.g.dataset.md); return; }
  if (d.g.dataset.mt) { const t = S.seating.tables.find(x => x.id === d.g.dataset.mt); if (t) { t.x = d.nx; t.y = d.ny; } }
  else { S.seating.decor = {...(S.seating.decor || {}), [d.g.dataset.md]: {...((S.seating.decor || {})[d.g.dataset.md] || {}), x: d.nx, y: d.ny}}; }
  saveSeatingQuiet(); renderMap();
};
$('mapBox').addEventListener('pointerup', mapUp); $('mapBox').addEventListener('pointercancel', mapUp);
function renameDecor(k) {
  const cur = decorOf()[k], n = prompt('שם האזור (למשל: במה, חופה, בר, כניסה)', cur.n); if (n == null) return;
  S.seating.decor = {...(S.seating.decor || {}), [k]: {...((S.seating.decor || {})[k] || {}), n: n.trim() || DECOR_DEF[k].n}}; saveSeatingQuiet(); renderMap();
}
$('seatView').addEventListener('click', ev => { const b = ev.target.closest('[role=radio]'); if (!b) return; seatView = b.dataset.v; try { localStorage.setItem('wp-seatview', seatView); } catch (e) {} renderMap(); });
const setZoom = z => { mapZoom = Math.max(1, Math.min(3, z)); try { localStorage.setItem('wp-mapzoom', mapZoom); } catch (e) {} renderMap(); };
$('mapZin').addEventListener('click', () => setZoom(mapZoom + .5));
$('mapZout').addEventListener('click', () => setZoom(mapZoom - .5));
$('mapRe').addEventListener('click', async () => {
  if (ro) return; const before = JSON.parse(JSON.stringify(S.seating.tables));
  layoutTables(true); S.seating.decor = {}; await saveSeating();
  undoToast('המפה סודרה מחדש', async () => { S.seating.tables = before; await saveSeating(); });
});
function mapPng(cb) {
  const svgTxt = mapSvg(true), img = new Image();
  img.onload = () => { const k = 2, c = document.createElement('canvas'); c.width = img.width * k; c.height = img.height * k; const x = c.getContext('2d'); x.scale(k, k); x.drawImage(img, 0, 0); cb(c.toDataURL('image/png')); };
  img.onerror = () => note('לא הצלחתי ליצור תמונה');
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgTxt);
}
function tableListHtml() {
  return (S.seating.tables || []).map(t => `<div class="pt"><b>${esc(t.name)}</b> (${tablePeople(t)}/${t.cap || 0}) ${t.tag ? '· ' + esc(t.tag) : ''}<br>${(t.gs || []).map(id => guestById(id)).filter(Boolean).map(r => esc(r.x.n) + (seatCount(r.x) > 1 ? ' ×' + seatCount(r.x) : '')).join(', ')}</div>`).join('');
}
$('mapPng').addEventListener('click', () => mapPng(url => { const a = document.createElement('a'); a.href = url; a.download = 'מפת-הושבה.png'; document.body.appendChild(a); a.click(); a.remove(); note('התמונה ירדה ✓'); }));
$('mapPdf').addEventListener('click', () => mapPng(url => {
  const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;width:0;height:0;border:0;opacity:0'; document.body.appendChild(f);
  const st = S.settings;
  f.contentDocument.write(`<!doctype html><html dir="rtl" lang="he"><head><meta charset="utf-8"><title>מפת הושבה</title><style>body{font-family:Heebo,Arial,sans-serif;margin:0;color:#2a1d24}h1{font-size:20px;margin:0 0 8px}img{width:100%;max-height:96vh;object-fit:contain}.list{columns:2;column-gap:24px;font-size:11px}.pt{break-inside:avoid;margin:0 0 8px}@page{size:A4;margin:12mm}.pb{break-before:page}</style></head><body><h1>מפת הושבה · ${esc(st.groom || '')} ו${esc(st.bride || '')}${st.date ? ' · ' + esc(fmtD(st.date)) : ''}</h1><img src="${url}"><div class="pb"><h1>מי יושב איפה</h1><div class="list">${tableListHtml()}</div></div></body></html>`);
  f.contentDocument.close();
  f.contentWindow.onafterprint = () => setTimeout(() => f.remove(), 500);
  setTimeout(() => { f.contentWindow.focus(); f.contentWindow.print(); }, 300);
}));

/* ---------- automatic seating ---------- */
function autoSeat({who, mode, cap, knight}) {
  const SI = sideInfo(), keep = mode === 'fill';
  const tables = keep ? (S.seating.tables || []).map(t => ({...t, gs: [...(t.gs || [])]})) : [];
  const taken = new Set(tables.flatMap(t => t.gs));
  const cnt = x => who === 'yes' ? (x.e > 0 ? x.e : 0) : seatCount(x);
  const used = t => t.gs.reduce((s, id) => { const r = guestById(id); return s + (r ? seatCount(r.x) : 0); }, 0);
  const sideOfT = new Map(); for (const t of tables) { const r = t.gs.map(guestById).find(Boolean); if (r) sideOfT.set(t.id, SI.get(r.g.id)?.side); }
  let tn = tables.reduce((m, t) => Math.max(m, +(String(t.name).match(/\d+/) || [0])[0]), 0);
  const fresh = (c, side, tag) => { const t = {id: uidGen('t') + tables.length, name: "שולחן " + (++tn), cap: c, gs: [], tag}; tables.push(t); sideOfT.set(t.id, side); return t; };
  const free = t => (t.cap || 0) - used(t);
  // categories, groom side first, biggest parties first inside each
  const cats = S.groups.map(g => ({g, side: SI.get(g.id)?.side || 'groom', label: SI.get(g.id)?.label || g.name,
    ps: g.guests.filter(x => !taken.has(x.id) && cnt(x) > 0).map(x => ({x, c: cnt(x)})).sort((a, b) => b.c - a.c)}))
    .filter(c => c.ps.length).sort((a, b) => (a.side === 'bride') - (b.side === 'bride') || (a.g.order || 0) - (b.g.order || 0));
  let seated = 0, people = 0;
  const bestFit = (c, side) => tables.filter(t => sideOfT.get(t.id) === side && free(t) >= c).sort((a, b) => free(a) - free(b))[0];
  for (const cat of cats) {
    const tot = cat.ps.reduce((s, p) => s + p.c, 0); people += tot;
    const tcap = knight && /חבר/.test(cat.label) && tot > cap ? Math.min(24, tot) : cap;
    // whole category fits one table: keep it together
    if (tot <= tcap) { const t = bestFit(tot, cat.side) || fresh(tcap, cat.side, cat.label); cat.ps.forEach(p => t.gs.push(p.x.id)); seated += tot; continue; }
    // split: fill new tables for this category, then place leftovers where they fit
    const mine = [];
    for (const p of cat.ps) {
      let t = mine.filter(m => free(m) >= p.c).sort((a, b) => free(a) - free(b))[0];
      if (!t) { const rest = cat.ps.filter(q => !taken.has(q.x.id)).reduce((s, q) => s + q.c, 0);
        t = rest < tcap * .5 ? bestFit(p.c, cat.side) : null;
        if (!t) { t = fresh(Math.max(tcap, p.c), cat.side, cat.label); mine.push(t); } }
      t.gs.push(p.x.id); taken.add(p.x.id); seated += p.c;
    }
  }
  return {tables, seated, people, added: tables.length - (keep ? (S.seating.tables || []).length : 0)};
}
const aOpt = () => ({who: pill('aWho') || 'all', mode: pill('aMode') || 'fill', cap: Math.max(2, num($('aCap').value) || 12), knight: $('aKnight').checked});
function aPreview() {
  const r = autoSeat(aOpt());
  $('aCalc').textContent = r.people ? `יושבו ${r.people} אנשים · ${aOpt().mode === 'all' ? r.tables.length + ' שולחנות בסך הכל' : r.added > 0 ? 'ייפתחו ' + r.added + ' שולחנות חדשים' : 'בלי שולחנות חדשים'}` : 'אין מוזמנים שצריך להושיב';
}
['aWho', 'aMode'].forEach(id => $(id).addEventListener('click', ev => { const b = ev.target.closest('[role=radio]'); if (!b) return; $(id).querySelectorAll('[role=radio]').forEach(x => x.setAttribute('aria-checked', x === b)); aPreview(); }));
$('aCap').addEventListener('input', aPreview); $('aKnight').addEventListener('change', aPreview);
$('tAuto').addEventListener('click', () => { if (ro) return; const mode = (S.seating.tables || []).some(t => (t.gs || []).length) ? 'fill' : 'all'; $('aMode').querySelectorAll('[role=radio]').forEach(x => x.setAttribute('aria-checked', x.dataset.v === mode)); aPreview(); $('aDlg').showModal(); });
$('aForm').addEventListener('submit', async ev => {
  ev.preventDefault(); const r = autoSeat(aOpt()); $('aDlg').close();
  if (!r.people) { note('אין מוזמנים שצריך להושיב'); return; }
  const before = JSON.parse(JSON.stringify(S.seating.tables || []));
  S.seating.tables = r.tables; await saveSeating();
  undoToast(`הושבו ${r.people} אנשים ב-${r.tables.length} שולחנות ✓`, async () => { S.seating.tables = before; await saveSeating(); });
});
$('tBulk').addEventListener('click', () => { if (!ro) $('bDlg').showModal(); });
$('bForm').addEventListener('submit', async ev => {
  ev.preventDefault();
  const n = Math.min(200, num($('bN').value) || 0), cap = num($('bCap').value) || 12, start = S.seating.tables.length;
  for (let i = 1; i <= n; i++) S.seating.tables.push({id: uidGen('t') + i, name: 'שולחן ' + (start + i), cap, gs: []});
  $('bDlg').close(); await saveSeating();
});

/* ---------- tasks ---------- */
const TASK_TEMPLATE = [[12, 'קביעת תקציב כללי'], [12, 'בחירת אולם וסגירת תאריך'], [10, 'סגירת צלם סטילס ווידאו'], [10, 'סגירת די-ג׳יי / להקה'], [9, 'בחירת שמלת כלה'],
  [6, 'פתיחת תיק נישואין ברבנות'], [6, 'בחירת רב לחופה'], [6, 'הדרכת חתנים וכלות'], [4, 'עיצוב והדפסת הזמנות'], [4, 'בחירת חברת אישורי הגעה'], [4, 'סגירת עיצוב האולם'],
  [3, 'קניית טבעות נישואין'], [3, 'חליפה לחתן'], [3, 'ניסיון איפור ושיער'], [2, 'שליחת הזמנות למוזמנים'], [2, 'סידור רכב והסעות'],
  [1, 'סגירת מספר מנות סופי באולם'], [1, 'סידורי הושבה'], [1, 'טעימות באולם'], [1, 'מדידה אחרונה לשמלה'], [0.25, 'אישור סופי מול כל הספקים'], [0.25, 'הכנת מעטפות תשלום לספקים'], [0.25, 'הכנת תיק ליום החתונה']];
function taskRow(t) {
  const late = !t.done && t.d && t.d < todayStr();
  return `<li class="krow${t.done ? ' done' : ''}${late ? ' late' : ''}"><button type="button" class="kbox" data-ktoggle="${esc(t.id)}" role="checkbox" aria-checked="${!!t.done}" aria-label="${esc(t.t)}">${t.done ? '✓' : ''}</button>
    <button type="button" class="ktxt" data-kopen="${esc(t.id)}"><span>${esc(t.t)}</span>${t.d ? `<small>${late ? 'באיחור · ' : ''}${esc(fmtD(t.d))}</small>` : ''}${t.n ? `<small>${esc(t.n)}</small>` : ''}</button></li>`;
}
function renderTasks() {
  const td = todayStr(), wk = addDays(7), mo = addDays(31), open = S.tasks.filter(t => !t.done).sort((a, b) => (a.d || '9').localeCompare(b.d || '9') || (a.order || 0) - (b.order || 0));
  const groups = [['באיחור', open.filter(t => t.d && t.d < td)], ['השבוע', open.filter(t => t.d && t.d >= td && t.d <= wk)], ['החודש', open.filter(t => t.d && t.d > wk && t.d <= mo)],
    ['בהמשך', open.filter(t => t.d && t.d > mo)], ['בלי תאריך', open.filter(t => !t.d)]];
  const done = S.tasks.filter(t => t.done);
  $('kList').innerHTML = groups.filter(g => g[1].length).map(([h, l]) => `<section class="kgroup"><h3>${h} <span class="muted">${l.length}</span></h3><ul class="klist">${l.map(taskRow).join('')}</ul></section>`).join('') +
    (done.length ? `<details class="kgroup"><summary><h3>בוצעו <span class="muted">${done.length}</span></h3></summary><ul class="klist">${done.map(taskRow).join('')}</ul></details>` : '') +
    (!S.tasks.length ? `<div class="empty"><p>עוד אין משימות.</p>${ro ? '' : `<button type="button" class="btn pri" id="kTemplate">הוספת ${TASK_TEMPLATE.length} משימות מומלצות</button><p class="muted sm">${S.settings.date ? 'התאריכים יחושבו לפי תאריך החתונה.' : 'כדאי להגדיר קודם תאריך חתונה, ואז המשימות יקבלו תאריכים.'}</p>`}</div>` : '');
}
async function toggleTask(id) {
  if (ro) return;
  const t = S.tasks.find(x => x.id === id); if (!t) return;
  t.done = !t.done; renderAll(); const {id: i, ...d} = t; await save('tasks/' + i, d);
}
let editK = null;
function openTask(id) {
  if (ro) return;
  editK = id ? S.tasks.find(x => x.id === id) : null;
  const t = editK || {t: '', d: '', n: '', done: false};
  $('kDlgT').textContent = editK ? 'עריכת משימה' : 'משימה חדשה';
  $('kT').value = t.t; $('kD').value = t.d || ''; $('kN').value = t.n || ''; $('kDone').checked = !!t.done;
  $('kDel').hidden = !editK; $('kDel').dataset.sure = ''; $('kDel').textContent = 'מחיקה';
  $('kDlg').showModal();
}
$('kForm').addEventListener('submit', async ev => {
  ev.preventDefault();
  const t = {...(editK || {id: uidGen('k'), order: S.tasks.length}), t: $('kT').value.trim(), d: $('kD').value || '', n: $('kN').value.trim(), done: $('kDone').checked};
  const i = S.tasks.findIndex(x => x.id === t.id); i >= 0 ? S.tasks[i] = t : S.tasks.push(t);
  $('kDlg').close(); renderAll(); const {id, ...d} = t; await save('tasks/' + id, d);
});
$('kDel').addEventListener('click', () => { const id = editK.id; $('kDlg').close(); delTask(id); });
$('kQuick').addEventListener('submit', async ev => {
  ev.preventDefault(); if (ro) return;
  const title = $('kqT').value.trim(); if (!title) return;
  const t = {id: uidGen('k'), t: title, d: $('kqD').value || '', n: '', done: false, order: S.tasks.length};
  S.tasks.push(t); $('kqT').value = ''; $('kqD').value = ''; renderAll(); const {id, ...d} = t; await save('tasks/' + id, d);
});
$('kList').addEventListener('click', async ev => {
  if (!ev.target.closest('#kTemplate')) return;
  const wd = S.settings.date ? new Date(S.settings.date + 'T00:00:00') : null;
  const list = TASK_TEMPLATE.map(([m, title], i) => {
    let d = '';
    if (wd) { const x = new Date(wd); if (m < 1) x.setDate(x.getDate() - Math.round(m * 28)); else x.setMonth(x.getMonth() - m); d = `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; }
    return {id: uidGen('k') + i, t: title, d, n: '', done: false, order: i};
  });
  S.tasks.push(...list); renderAll();
  if (demo) return;
  const now = new Date().toISOString();
  const {error} = await sb.from('items').upsert(list.map(({id, ...d}) => ({user_id: uid, id: 'tasks/' + id, kind: 'tasks', data: d, updated_at: now})), {onConflict: 'user_id,id'});
  if (error) { for (const {id, ...d} of list) enqueue({id: 'tasks/' + id, data: d, at: now}); note('נשמר במכשיר ויסונכרן כשתחזור הקליטה'); } else note(`נוספו ${list.length} משימות ✓`);
});

/* ---------- event day: timeline, payments of the day, vendor phones ---------- */
const TL_TEMPLATE = [['12:00', 'התארגנות כלה'], ['13:00', 'התארגנות חתן'], ['16:00', 'צילומי זוג'], ['18:00', 'הגעה לאולם'], ['19:00', 'קבלת פנים'], ['20:30', 'חופה וקידושין'],
  ['21:00', 'כניסה לאולם וריקוד ראשון'], ['21:30', 'מנה ראשונה'], ['22:00', 'ריקודים'], ['23:30', 'קינוח ועוגה'], ['00:30', 'סיום ותשלום לספקים']];
function dayPays() {
  const out = [], wd = S.settings.date;
  for (const e of S.expenses) {
    if (e.pays?.length) { for (const p of e.pays) if (!p.done && (p.day || (wd && p.d === wd))) out.push({e, p}); }
    else { const t = total(e), rest = t != null ? t - paidOf(e) : 0; if (e.status === 'נסגר' && rest > 0 && /ביום האירוע|ביום החתונה/.test(e.notes || '')) out.push({e, p: null, a: rest}); }
  }
  return out;
}
function vendorLine(e) {
  return `<li class="prow"><span><b>${esc(e.desc || e.cat)}</b><small>${esc(e.cat)}${e.cn ? ' · ' + esc(e.cn) : ''}</small></span>${e.cp ? `<a class="btn ghost sm" href="tel:${esc(telOf(e.cp))}" aria-label="חיוג ל${esc(e.desc || e.cat)}"><svg><use href="#i-phone"/></svg><span dir="ltr">${esc(e.cp)}</span></a>${waNum(e.cp) ? `<a class="btn ghost sm" href="https://wa.me/${waNum(e.cp)}" target="_blank" rel="noopener" aria-label="WhatsApp ל${esc(e.desc || e.cat)}"><svg><use href="#i-wa"/></svg></a>` : ''}` : (ro ? '' : `<button type="button" class="btn ghost sm" data-openexp="${esc(e.id)}">+ טלפון</button>`)}</li>`;
}
function renderDay() {
  const st = S.settings;
  let cd = 'הגדירו תאריך חתונה בפרטי החתונה';
  if (st.date) { const days = Math.ceil((new Date(st.date + 'T00:00:00') - new Date()) / 864e5); cd = days > 0 ? `עוד ${days} ימים` : days === 0 ? 'היום! מזל טוב' : 'מזל טוב!'; }
  const coming = S.groups.reduce((s, g) => s + g.guests.reduce((a, x) => a + (x.e > 0 ? x.e : 0), 0), 0);
  $('dayHero').innerHTML = `<b class="big">${esc(cd)}</b><span>${esc(fmtD(st.date, true))}${st.time ? ' · קבלת פנים ' + esc(st.time) : ''}${st.venue ? ' · ' + esc(st.venue) : ''}</span><span class="muted">${coming} אישרו הגעה · ${(S.seating.tables || []).length} שולחנות</span>`;
  const items = [...(S.timeline.items || [])].sort((a, b) => tlKey(a.tm) - tlKey(b.tm));
  $('tlList').innerHTML = items.map(i => `<li><button type="button" class="tlitem" data-tl="${esc(i.id)}"><span class="tm">${esc(i.tm)}</span><span><b>${esc(i.t)}</b>${i.n ? `<small>${esc(i.n)}</small>` : ''}</span></button></li>`).join('') ||
    `<li class="empty">עוד אין לו״ז.${ro ? '' : ' <button type="button" class="link" id="tlTemplate">הוספת לו״ז לדוגמה</button>'}</li>`;
  const dp = dayPays(), sum = dp.reduce((s, x) => s + (x.p ? x.p.a || 0 : x.a), 0);
  $('dayPays').innerHTML = dp.map(x => payLine(x.e, x.p, x.a)).join('') + (dp.length ? `<li class="prow total"><span><b>סה״כ לשלם ביום האירוע</b></span><span class="num">${esc(money(sum))}</span></li>` : '<li class="empty">אין תשלומים שמסומנים ליום האירוע</li>');
  const vs = S.expenses.filter(e => e.cp);
  $('dayVendors').innerHTML = vs.map(vendorLine).join('') || '<li class="empty">עוד לא נשמרו טלפונים של ספקים. מוסיפים אותם בחלון של כל הוצאה.</li>';
}
const tlKey = tm => { const [h, m] = String(tm || '0:0').split(':').map(Number); return ((h < 5 ? h + 24 : h) * 60) + (m || 0); };
let editL = null;
function openTl(id) {
  if (ro) return;
  editL = id ? S.timeline.items.find(x => x.id === id) : null;
  const i = editL || {tm: '', t: '', n: ''};
  $('lDlgT').textContent = editL ? 'עריכת פריט' : 'פריט חדש בלו״ז';
  $('lTm').value = i.tm; $('lT').value = i.t; $('lN').value = i.n || '';
  $('lDel').hidden = !editL; $('lDel').dataset.sure = ''; $('lDel').textContent = 'מחיקה';
  $('lDlg').showModal();
}
async function saveTl() { renderAll(); await save('meta/timeline', {items: S.timeline.items}); }
$('lForm').addEventListener('submit', async ev => {
  ev.preventDefault();
  const it = {id: editL?.id || uidGen('l'), tm: $('lTm').value, t: $('lT').value.trim(), n: $('lN').value.trim()};
  const i = S.timeline.items.findIndex(x => x.id === it.id); i >= 0 ? S.timeline.items[i] = it : S.timeline.items.push(it);
  $('lDlg').close(); await saveTl();
});
$('lDel').addEventListener('click', () => { const id = editL.id; $('lDlg').close(); delTl(id); });
$('tlAdd').addEventListener('click', () => openTl(null));
$('tlList').addEventListener('click', async ev => {
  const b = ev.target.closest('[data-tl]'); if (b) { openTl(b.dataset.tl); return; }
  if (ev.target.closest('#tlTemplate')) { S.timeline.items = TL_TEMPLATE.map(([tm, t], i) => ({id: uidGen('l') + i, tm, t, n: ''})); await saveTl(); }
});

/* ---------- vendors ---------- */
function renderVendors() {
  const q = $('vQ').value.trim().toLowerCase();
  const list = S.expenses.filter(e => !q || `${e.desc} ${e.cat} ${e.cn} ${e.cp}`.toLowerCase().includes(q));
  const withP = list.filter(e => e.cp), without = list.filter(e => !e.cp);
  const card = e => { const t = total(e), rest = e.status === 'נסגר' && t != null ? t - paidOf(e) : null;
    return `<li class="vcard"><div class="vtop"><span><b>${esc(e.desc || e.cat)}</b><small>${esc(e.cat)}${e.cn ? ' · ' + esc(e.cn) : ''}</small></span>${ro ? '' : `<button type="button" class="icon sm" data-openexp="${esc(e.id)}" aria-label="עריכת ${esc(e.desc || e.cat)}">✎</button>`}</div>
      <div class="vact">${e.cp ? `<a class="btn ghost sm" href="tel:${esc(telOf(e.cp))}"><svg><use href="#i-phone"/></svg><span dir="ltr">${esc(e.cp)}</span></a>${waNum(e.cp) ? `<a class="btn ghost sm" href="https://wa.me/${waNum(e.cp)}" target="_blank" rel="noopener"><svg><use href="#i-wa"/></svg>WhatsApp</a>` : ''}` : ''}${rest > 0 ? `<span class="chip c-due">יתרה ${esc(money(rest))}</span>` : t != null && e.status === 'נסגר' ? '<span class="chip c-done">שולם</span>' : ''}</div></li>`; };
  $('vList').innerHTML = `<ul class="vlist">${withP.map(card).join('') || '<li class="empty">עוד אין ספקים עם טלפון</li>'}</ul>` +
    (without.length ? `<details class="kgroup"><summary><h3>בלי טלפון <span class="muted">${without.length}</span></h3></summary><ul class="vlist">${without.map(card).join('')}</ul></details>` : '');
}
$('vQ').addEventListener('input', renderVendors);

/* ---------- more ---------- */
function renderMore() {
  const openT = S.tasks.filter(t => !t.done).length, late = S.tasks.filter(t => !t.done && t.d && t.d < todayStr()).length;
  const tiles = [
    ['send', 'i-wa', 'שליחה רציפה', (() => { let a = 0, b = 0; for (const g of S.groups) for (const x of g.guests) if (x.e == null && waNum(x.ph)) { if (!x.s) a++; else b++; } return `${a} לא קיבלו הזמנה · ${b} לא ענו`; })()],
    ['env', 'i-gift', 'רישום מעטפות', 'רישום מהיר של מתנות בערב'],
    ['final', 'i-chart', 'סיכום כספי', 'הוצאות מול מתנות, רווח או הפסד'],
    ['invite', 'i-mail', 'הזמנה לחתונה', S.invite?.updated ? 'ההזמנה מוכנה · עריכה והורדה' : 'עיצוב הזמנה או העלאת הזמנה מוכנה'],
    ['day', 'i-cal', 'יום האירוע', 'לו״ז, תשלומים ביום האירוע וטלפונים'],
    ['tasks', 'i-check', 'משימות', openT ? `${openT} פתוחות${late ? ` · ${late} באיחור` : ''}` : 'צ׳קליסט לקראת החתונה'],
    ['vendors', 'i-phone', 'ספקים וטלפונים', `${S.expenses.filter(e => e.cp).length} ספקים עם טלפון`],
    ['export', 'i-down', 'ייצוא לאקסל', 'כל הנתונים בקובץ אחד'],
    ...(ro ? [] : [['homeedit', 'i-home', 'עריכת מסך הבית', 'מה מופיע ובאיזה סדר']]),
    ['appear', 'i-sun', 'מראה וגודל טקסט', {auto: 'אוטומטי לפי הטלפון', light: 'בהיר', dark: 'כהה'}[theme] + ` · טקסט ${Math.round(fs / 17 * 100)}%`],
    ...(ro ? [] : [['share', 'i-share', 'שיתוף לצפייה', S.settings.share ? 'השיתוף פעיל' : 'קישור להורים, בלי עריכה'], ['profile', 'i-gear', 'פרטי החתונה', 'שמות, תאריך, מקום, נוסח הזמנה וייבוא'], ['logout', 'i-out', 'יציאה', '']])];
  $('moreTiles').innerHTML = tiles.map(([k, ic, t, sub]) => `<button type="button" class="tile" data-tile="${k}"><svg><use href="#${ic}"/></svg><b>${esc(t)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</button>`).join('');
}
$('moreTiles').addEventListener('click', ev => {
  const b = ev.target.closest('[data-tile]'); if (!b) return;
  const k = b.dataset.tile;
  if (['day', 'tasks', 'vendors', 'invite', 'send', 'env', 'final'].includes(k)) goFrom(k);
  else if (k === 'export') exportXlsx();
  else if (k === 'appear') openAppear();
  else if (k === 'homeedit') openHomeEdit();
  else if (k === 'share') openShare();
  else if (k === 'profile') openProfile(false);
  else if (k === 'logout' && sb) sb.auth.signOut();
});

/* ---------- export to Excel ---------- */
function exportXlsx() {
  if (!window.XLSX) { note('רכיב האקסל לא נטען. נסו שוב כשיש קליטה'); return; }
  const SI = sideInfo(), so = seatOf(), wb = XLSX.utils.book_new();
  const sheet = (name, rows, widths) => { const ws = XLSX.utils.aoa_to_sheet(rows); ws['!cols'] = widths.map(w => ({wch: w})); XLSX.utils.book_append_sheet(wb, ws, name); };
  sheet('רשימת הוצאות', [['קטגוריה', 'תיאור', 'מחיר ליחידה', 'כמות', 'סטטוס', 'שולם', 'סה"כ', 'יתרת תשלום', 'הערות', 'איש קשר', 'טלפון', 'אירוע'],
    ...S.expenses.map(e => { const t = total(e), pd = paidOf(e); return [e.cat, e.desc, e.price, e.qty, e.status, pd, t, e.status === 'נסגר' && t != null ? t - pd : null, e.notes, e.cn || '', e.cp || '', expEvName(expEv(e))]; })], [14, 24, 12, 8, 10, 10, 10, 12, 30, 14, 14, 12]);
  sheet('תשלומים', [['ספק', 'קטגוריה', 'סכום', 'תאריך', 'שולם', 'ביום האירוע', 'הערה'],
    ...S.expenses.flatMap(e => (e.pays || []).map(p => [e.desc || e.cat, e.cat, p.a, p.d, p.done ? 'כן' : 'לא', p.day ? 'כן' : '', p.n || '']))], [22, 14, 10, 12, 8, 12, 24]);
  const gRows = [['שם', 'קטגוריה', 'מספר טלפון', 'כמות', 'צפויים להגיע', 'חינה', 'ילדים', 'התלבטות', 'מתנה', 'שולחן', 'אירועים', 'הערה מהאורח']];
  for (const g of S.groups) { const i = SI.get(g.id); for (const x of g.guests) gRows.push([x.n, `${sideShort(i.side)}- ${i.label}`, x.ph || '', x.q, x.e, x.h || null, x.k || null, x.m ? '?' : '', x.g || null, so.get(x.id)?.name || '', evOf(x).map(evName).join(', '), x.rn || '']); }
  sheet('מוזמנים', gRows, [24, 26, 14, 7, 12, 7, 7, 9, 9, 12, 20, 26]);
  if (S.gifts?.items?.length) sheet('מעטפות בלי שם', [['שם / הערה', 'סכום', 'זמן'], ...S.gifts.items.map(i => [i.n || '', i.a, i.at])], [24, 10, 22]);
  sheet('הושבה', [['שולחן', 'מקומות', 'מוזמן', 'אנשים'], ...(S.seating.tables || []).flatMap(t => (t.gs || []).map(id => { const r = guestById(id); return r ? [t.name, t.cap, r.x.n, seatCount(r.x)] : null; }).filter(Boolean))], [12, 8, 26, 8]);
  sheet('משימות', [['משימה', 'תאריך יעד', 'בוצע', 'הערות'], ...S.tasks.map(t => [t.t, t.d, t.done ? 'כן' : 'לא', t.n || ''])], [32, 12, 8, 30]);
  sheet('לו"ז יום החתונה', [['שעה', 'מה קורה', 'פרטים'], ...[...(S.timeline.items || [])].sort((a, b) => tlKey(a.tm) - tlKey(b.tm)).map(i => [i.tm, i.t, i.n || ''])], [8, 28, 34]);
  wb.Workbook = {Views: [{RTL: true}]};
  XLSX.writeFile(wb, `WedPlan-${todayStr()}.xlsx`);
  note('הקובץ ירד ✓');
}

/* ---------- view-only sharing ---------- */
const shareLink = t => `${location.origin}${location.pathname.replace(/index\.html$/, '')}?v=${t}`;
function openShare() {
  const t = S.settings.share;
  $('shBody').innerHTML = t ? `<p class="calc" dir="ltr">${esc(shareLink(t))}</p>
    <div class="acts left"><button type="button" class="btn pri" id="shCopy">העתקת הקישור</button><a class="btn wa" href="https://wa.me/?text=${encodeURIComponent('הקישור לצפייה בתכנון החתונה שלנו: ' + shareLink(t))}" target="_blank" rel="noopener"><svg><use href="#i-wa"/></svg>שליחה ב-WhatsApp</a></div>
    <p class="muted sm">ביטול השיתוף מנתק את הקישור. אם תיצרו קישור חדש, הוא יהיה שונה.</p>
    <div class="acts left"><button type="button" class="btn ghost danger" id="shOff">ביטול השיתוף</button></div>` :
    `<div class="acts left"><button type="button" class="btn pri" id="shOn">יצירת קישור לצפייה</button></div>`;
  $('shDlg').showModal();
}
$('shDlg').addEventListener('click', async ev => {
  if (ev.target.closest('#shCopy')) { copyText(shareLink(S.settings.share)); return; }
  if (ev.target.closest('#shOn')) { S.settings = {...S.settings, share: newToken()}; await save('meta/settings', S.settings); openShare(); renderMore(); return; }
  if (ev.target.closest('#shOff')) { const {share, ...rest} = S.settings; S.settings = rest; await save('meta/settings', S.settings); $('shDlg').close(); renderMore(); note('השיתוף בוטל'); }
});

/* ---------- expense categories: rename / delete ---------- */
let editX = null;
function openXCat(cat) {
  if (ro) return;
  editX = cat; const n = S.expenses.filter(e => e.cat === cat).length;
  $('xName').value = cat; $('xInfo').textContent = `${n} הוצאות בקטגוריה. שינוי השם יחול על כולן. שם של קטגוריה קיימת יאחד ביניהן.`;
  $('xDel').dataset.sure = ''; $('xDel').textContent = 'מחיקת הקטגוריה';
  $('xDlg').showModal();
}
async function saveMany(list) { for (const e of list) { const {id, ...data} = e; await save('expenses/' + id, {...data, id}); } }
$('xForm').addEventListener('submit', async ev => {
  ev.preventDefault();
  const nm = $('xName').value.trim(); if (!nm || nm === editX) { $('xDlg').close(); return; }
  const list = S.expenses.filter(e => e.cat === editX); list.forEach(e => e.cat = nm);
  $('xDlg').close(); renderAll(); await saveMany(list); note('שם הקטגוריה עודכן ✓');
});
$('xDel').addEventListener('click', async () => {
  const b = $('xDel'), list = S.expenses.filter(e => e.cat === editX);
  if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = `זה ימחק ${list.length} הוצאות. לחצו שוב`; return; }
  $('xDlg').close(); S.expenses = S.expenses.filter(e => e.cat !== editX); renderAll();
  for (const e of list) await remove('expenses/' + e.id);
  note('הקטגוריה נמחקה');
});

/* ---------- guest categories: move up / down ---------- */
async function moveCat(dir) {
  if (!editC) return;
  const SI = sideInfo(), side = SI.get(editC.id).side, sibs = S.groups.filter(g => SI.get(g.id).side === side);
  const i = sibs.indexOf(editC), j = i + dir; if (j < 0 || j >= sibs.length) return;
  sibs.forEach((g, k) => g.order = k); const other = sibs[j];
  [editC.order, other.order] = [other.order, editC.order];
  S.groups.sort((a, b) => (SI.get(a.id).side === SI.get(b.id).side ? (a.order || 0) - (b.order || 0) : 0));
  const da = grpDoc(editC), db = grpDoc(other); renderAll();
  await save('guestgroups/' + editC.id, da); await save('guestgroups/' + other.id, db);
}
$('cUp').addEventListener('click', () => moveCat(-1));
$('cDown').addEventListener('click', () => moveCat(1));

/* ---------- public RSVP page (?r=token) ---------- */
async function initRsvp(tok) {
  screen('rsvp');
  const box = $('rsvpBox');
  box.innerHTML = '<img class="logo-lg" src="logo-mark.svg" alt="" width="96" height="72"><p class="muted">טוען…</p>';
  const {data, error} = await sb.rpc('rsvp_get', {tok});
  if (error || !data) { box.innerHTML = '<img class="logo-lg" src="logo-mark.svg" alt="" width="96" height="72"><h1>הקישור לא נמצא</h1><p class="muted">ייתכן שהוא הועתק חלקית. בקשו מהזוג לשלוח אותו שוב.</p>'; return; }
  const d = data, answered = d.e != null && d.rt;
  const draw = (msg) => {
    const inv = d.inv ? {...invDefaults(), ...d.inv} : null, st = {groom: d.groom, bride: d.bride, date: d.date, time: d.time, venue: d.venue};
    box.innerHTML = `${inv ? (inv.mode === 'upload' && inv.img ? `<img class="rsvp-inv" src="${esc(inv.img)}" alt="ההזמנה לחתונה">` : '<canvas class="rsvp-inv" id="rsvpInv" width="1080" height="1350" role="img" aria-label="ההזמנה לחתונה"></canvas>') : '<img class="logo-lg" src="logo-mark.svg" alt="" width="96" height="72">'}
      <h1>${esc(d.groom || '')}${d.groom && d.bride ? ' & ' : ''}${esc(d.bride || '')} מתחתנים!</h1>
      <p class="rsvp-when">${esc(fmtD(d.date, true))}${hebDate(d.date) ? `<br><small>${esc(hebDate(d.date))}</small>` : ''}${d.time ? `<br>קבלת פנים ${esc(d.time)}` : ''}${d.venue ? `<br>${esc(d.venue)}` : ''}</p>
      <p class="rsvp-hi">שלום ${esc(d.n)}, נשמח לדעת אם תגיעו</p>
      ${msg ? `<p class="calc">${esc(msg)}</p>` : ''}
      <form id="rsvpForm" class="rsvp-form">
        <div class="seg" role="radiogroup" aria-label="האם תגיעו" id="rsvpYes">
          <button type="button" role="radio" data-v="1" aria-checked="${d.e == null || d.e > 0}">מגיעים 🎉</button>
          <button type="button" role="radio" data-v="0" aria-checked="${d.e === 0}">לא נוכל להגיע</button>
        </div>
        <label id="rsvpCntWrap">כמה תהיו?<div class="stepper"><button type="button" class="icon" data-step="-1" aria-label="פחות">−</button><input type="number" id="rsvpCnt" min="1" max="30" inputmode="numeric" value="${d.e > 0 ? d.e : d.q || 1}"><button type="button" class="icon" data-step="1" aria-label="יותר">+</button></div></label>
        <label>רוצים להוסיף משהו? (רשות)<textarea id="rsvpNote" rows="2" maxlength="300">${esc(d.rn || '')}</textarea></label>
        <button class="btn pri wide" type="submit">${d.rt ? 'עדכון התשובה' : 'שליחת התשובה'}</button>
        <p class="err" id="rsvpErr" role="alert"></p>
      </form>`;
    if (inv && box.querySelector('#rsvpInv')) loadInvFonts().then(() => drawInvite(box.querySelector('#rsvpInv'), inv, st));
    const yes = () => box.querySelector('#rsvpYes [aria-checked=true]')?.dataset.v !== '0';
    const sync = () => { box.querySelector('#rsvpCntWrap').hidden = !yes(); };
    box.querySelector('#rsvpYes').addEventListener('click', ev => { const b = ev.target.closest('[role=radio]'); if (!b) return; box.querySelectorAll('#rsvpYes [role=radio]').forEach(x => x.setAttribute('aria-checked', x === b)); sync(); });
    box.querySelector('.stepper').addEventListener('click', ev => { const b = ev.target.closest('[data-step]'); if (!b) return; const i = box.querySelector('#rsvpCnt'); i.value = Math.min(30, Math.max(1, (num(i.value) || 1) + +b.dataset.step)); });
    sync();
    box.querySelector('#rsvpForm').addEventListener('submit', async ev => {
      ev.preventDefault();
      const coming = yes() ? Math.min(30, Math.max(1, num(box.querySelector('#rsvpCnt').value) || 1)) : 0, noteTxt = box.querySelector('#rsvpNote').value.trim();
      const r = await sb.rpc('rsvp_set', {tok, coming, note: noteTxt});
      if (r.error || !r.data) { box.querySelector('#rsvpErr').textContent = 'לא הצלחנו לשמור. נסו שוב בעוד רגע.'; return; }
      d.e = coming; d.rn = noteTxt; d.rt = new Date().toISOString();
      draw(coming ? `תודה! רשמנו ${coming} ${coming === 1 ? 'מגיע' : 'מגיעים'}. מחכים לראות אתכם ❤️` : 'תודה שעדכנתם. נתגעגע!');
    });
  };
  draw(answered ? `כבר עניתם: ${d.e > 0 ? d.e + ' מגיעים' : 'לא מגיעים'}. אפשר לעדכן כאן.` : '');
}

/* ---------- view-only page (?v=token) ---------- */
async function initShared(tok) {
  ro = true; document.body.classList.add('ro'); $('roBadge').hidden = false;
  screen('app'); show(location.hash.slice(1));
  const load = async () => {
    const {data, error} = await sb.rpc('share_get', {tok});
    if (error) { note('אין חיבור. מנסה שוב…', 4000); return; }
    if (!data || !data.length) { screen('rsvp'); $('rsvpBox').innerHTML = '<img class="logo-lg" src="logo-mark.svg" alt="" width="96" height="72"><h1>הקישור לא פעיל</h1><p class="muted">ייתכן שהשיתוף בוטל. בקשו קישור חדש.</p>'; return; }
    S = blankS(); data.forEach(r => applyRow(typeof r === 'string' ? JSON.parse(r) : r)); renderAll();
  };
  await load(); setInterval(load, 60000);
}

/* ---------- wedding invitation: designer, upload, download ---------- */
const INV_THEMES = {
  wine: {name: 'בורדו וזהב', bg: '#fbf6f1', ink: '#5a1630', acc: '#b0812a', soft: '#f1dde1', mute: '#8a6670'},
  sage: {name: 'ירוק מרווה', bg: '#f6f7f1', ink: '#2f4a3a', acc: '#a8873f', soft: '#dce6d6', mute: '#6b7d70'},
  navy: {name: 'כחול לילה', bg: '#f6f6f9', ink: '#1d2a4a', acc: '#b38c34', soft: '#dfe4f0', mute: '#69728a'},
  blush: {name: 'ורוד עדין', bg: '#fdf5f4', ink: '#7a3446', acc: '#c49a5c', soft: '#f7dde0', mute: '#9a7179'},
};
const INV_TPLS = {classic: 'קלאסי', floral: 'פרחוני', arch: 'קשת מודרנית'};
const invDefaults = () => ({mode: 'design', tpl: 'classic', theme: 'wine', open: 'בשמחה ובהודיה לה׳', gp: '', bp: '', line: 'שמחים להזמינכם להשתתף בשמחת נישואי ילדינו', chup: '', addr: '', close: 'נשמח לראותכם בשמחתנו'});
const invOf = () => ({...invDefaults(), ...(S.invite || {})});

/* Hebrew date in letters, e.g. י״ב בסיוון תשפ״ז */
function gem(n) {
  const ones = ['', 'א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט'], tens = ['', 'י', 'כ', 'ל', 'מ', 'נ', 'ס', 'ע', 'פ', 'צ'], hund = ['', 'ק', 'ר', 'ש', 'ת', 'תק', 'תר', 'תש', 'תת', 'תתק'];
  let s = hund[Math.floor(n / 100)] || ''; n %= 100;
  if (n === 15) s += 'טו'; else if (n === 16) s += 'טז'; else s += tens[Math.floor(n / 10)] + ones[n % 10];
  return s.length > 1 ? s.slice(0, -1) + '״' + s.slice(-1) : s + '׳';
}
function hebDate(d) {
  if (!d) return '';
  try {
    const p = new Intl.DateTimeFormat('he-IL-u-ca-hebrew', {day: 'numeric', month: 'long', year: 'numeric'}).formatToParts(new Date(d + 'T12:00:00'));
    const get = t => p.find(x => x.type === t)?.value || '';
    return `${gem(+get('day'))} ב${get('month').replace(/^ב/, '')} ${gem(+get('year') % 1000)}`;
  } catch (e) { return ''; }
}

/* one drawing routine for preview, thumbnails, download and the guests' RSVP page */
const SERIF = '"Frank Ruhl Libre", "David", serif', SANS = 'Heebo, Arial, sans-serif';
function wrapText(ctx, text, maxW) {
  const words = String(text).split(/\s+/), lines = []; let cur = '';
  for (const w of words) { const t = cur ? cur + ' ' + w : w; if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; }
  if (cur) lines.push(cur); return lines;
}
function drawRings(ctx, x, y, u, col) {
  ctx.save(); ctx.strokeStyle = col; ctx.lineWidth = 5 * u;
  ctx.beginPath(); ctx.arc(x - 20 * u, y, 30 * u, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(x + 20 * u, y, 30 * u, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(x + 20 * u, y - 44 * u); ctx.lineTo(x + 27 * u, y - 37 * u); ctx.lineTo(x + 20 * u, y - 30 * u); ctx.lineTo(x + 13 * u, y - 37 * u); ctx.closePath(); ctx.fill();
  ctx.restore();
}
function sprig(ctx, x, y, ang, s, stem, leaf, berry) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang); ctx.scale(s, s);
  ctx.strokeStyle = stem; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(90, -10, 190, -60); ctx.stroke();
  for (let i = 0; i < 7; i++) {
    const t = (i + 1) / 8, px = 190 * t, py = -60 * t * t - 10 * t * (1 - t) * 2;
    for (const side of [-1, 1]) {
      ctx.save(); ctx.translate(px, py); ctx.rotate(side * 0.75 - 0.25); ctx.fillStyle = leaf; ctx.globalAlpha = 0.85 - i * 0.05;
      ctx.beginPath(); ctx.ellipse(side * 14, 0, 20 - i, 7.5 - i * 0.4, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
  }
  ctx.fillStyle = berry; ctx.globalAlpha = 0.9;
  for (const [bx, by, r] of [[196, -64, 7], [178, -74, 5], [205, -48, 5]]) { ctx.beginPath(); ctx.arc(bx, by, r, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
}
function drawInvite(canvas, inv, st) {
  const ctx = canvas.getContext('2d'), W = canvas.width, H = canvas.height, u = W / 1080;
  const T = INV_THEMES[inv.theme] || INV_THEMES.wine, tpl = inv.tpl || 'classic';
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H); ctx.direction = 'rtl'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  let ink = T.ink, acc = T.acc, mute = T.mute, box = {x: 120 * u, y: 150 * u, w: 840 * u, h: 1060 * u};
  if (tpl === 'arch') {
    ctx.fillStyle = T.ink; ctx.fillRect(0, 0, W, H);
    // arch window
    const ax = 120 * u, aw = 840 * u, ay = 110 * u, ah = 1150 * u, r = aw / 2;
    ctx.fillStyle = T.bg; ctx.beginPath(); ctx.moveTo(ax, ay + r); ctx.arc(ax + r, ay + r, r, Math.PI, 0); ctx.lineTo(ax + aw, ay + ah); ctx.lineTo(ax, ay + ah); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = acc; ctx.lineWidth = 2 * u; const i2 = 22 * u, r2 = r - i2;
    ctx.beginPath(); ctx.moveTo(ax + i2, ay + r); ctx.arc(ax + r, ay + r, r2, Math.PI, 0); ctx.lineTo(ax + aw - i2, ay + ah - i2); ctx.lineTo(ax + i2, ay + ah - i2); ctx.closePath(); ctx.stroke();
    ctx.fillStyle = acc; ctx.font = `600 ${26 * u}px ${SANS}`; ctx.fillText('♦', W / 2, ay + ah + 60 * u);
    box = {x: ax + 70 * u, y: ay + 160 * u, w: aw - 140 * u, h: ah - 240 * u};
    drawRings(ctx, W / 2, ay + 105 * u, u * 0.9, acc);
  } else {
    ctx.fillStyle = T.bg; ctx.fillRect(0, 0, W, H);
    if (tpl === 'floral') {
      for (const [cx, cy, rr] of [[W, 0, 520], [0, H, 560], [W * 0.1, 0, 260]]) {
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rr * u); g.addColorStop(0, T.soft); g.addColorStop(1, T.bg + '00');
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      }
      sprig(ctx, W - 10 * u, 40 * u, Math.PI * 0.86, u * 1.15, T.mute, T.ink + 'cc', acc);
      sprig(ctx, W - 40 * u, 10 * u, Math.PI * 0.68, u * 0.85, T.mute, acc, T.ink);
      sprig(ctx, 10 * u, H - 40 * u, -Math.PI * 0.14, u * 1.15, T.mute, T.ink + 'cc', acc);
      sprig(ctx, 40 * u, H - 10 * u, -Math.PI * 0.32, u * 0.85, T.mute, acc, T.ink);
      box = {x: 150 * u, y: 250 * u, w: 780 * u, h: 860 * u};
    } else {
      ctx.strokeStyle = acc; ctx.lineWidth = 3 * u; ctx.strokeRect(44 * u, 44 * u, W - 88 * u, H - 88 * u);
      ctx.lineWidth = 1.2 * u; ctx.strokeRect(62 * u, 62 * u, W - 124 * u, H - 124 * u);
      for (const [cx, cy] of [[62, 62], [W / u - 62, 62], [62, H / u - 62], [W / u - 62, H / u - 62]]) { ctx.fillStyle = acc; ctx.beginPath(); ctx.arc(cx * u, cy * u, 6 * u, 0, Math.PI * 2); ctx.fill(); }
      drawRings(ctx, W / 2, 175 * u, u, acc);
      box = {x: 130 * u, y: 250 * u, w: 820 * u, h: 990 * u};
    }
  }
  // text stack
  const groom = st.groom || 'החתן', bride = st.bride || 'הכלה';
  const dateL = st.date ? new Date(st.date + 'T12:00:00').toLocaleDateString('he-IL', {weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'}) : '';
  const timeL = [st.time ? `קבלת פנים ${st.time}` : '', inv.chup ? `חופה ${inv.chup}` : ''].filter(Boolean).join('  ·  ');
  let k = 1, items, nameSize, oneLine;
  for (;;) {
    items = [];
    const add = (txt, font, color, size, extra) => { if (txt) items.push({txt, font, color, size: size * u * k, ...extra}); };
    const F = (w, sz, fam) => `${w} ${sz * u * k}px ${fam}`;
    add(inv.open, F(500, 30, SANS), acc, 30);
    if (inv.gp || inv.bp) items.push({parents: true, size: 34 * u * k});
    add(inv.line, F(500, 40, SERIF), ink, 40, {wrap: true});
    items.push({names: true});
    items.push({divider: true, size: 30 * u * k});
    add(dateL, F(700, 46, SERIF), ink, 46);
    add(hebDate(st.date), F(400, 32, SANS), mute, 32);
    add(timeL, F(500, 34, SANS), ink, 34);
    add(st.venue, F(700, 54, SERIF), ink, 54);
    add(inv.addr, F(400, 30, SANS), mute, 30);
    add(inv.close, `italic ${F(500, 38, SERIF)}`, acc, 38);
    nameSize = 128 * u * k; ctx.font = `900 ${nameSize}px ${SERIF}`;
    oneLine = ctx.measureText(`${groom} & ${bride}`).width <= box.w;
    for (const it of items) {
      if (it.names) it.h = oneLine ? nameSize * 1.15 : nameSize * 2.7;
      else if (it.parents) it.h = it.size * 1.4;
      else if (it.divider) it.h = it.size;
      else { ctx.font = it.font; it.lines = it.wrap ? wrapText(ctx, it.txt, box.w) : [it.txt]; it.h = it.lines.length * it.size * 1.35; }
    }
    const need = items.reduce((s, it) => s + it.h, 0) + 20 * u * (items.length - 1);
    if (need <= box.h || k <= 0.55) break;
    k -= 0.04;
  }
  const sum = items.reduce((s, it) => s + it.h, 0), gap = Math.max(14 * u, Math.min(58 * u, (box.h - sum) / (items.length + 1)));
  let y = box.y + Math.max(0, (box.h - sum - gap * (items.length - 1)) / 2);
  const cx = box.x + box.w / 2;
  for (const it of items) {
    if (it.names) {
      ctx.fillStyle = ink; ctx.font = `900 ${nameSize}px ${SERIF}`;
      if (oneLine) {
        // draw groom, & , bride so the ampersand can take the accent colour
        ctx.font = `900 ${nameSize}px ${SERIF}`; const wg = ctx.measureText(groom).width, wb = ctx.measureText(bride).width;
        ctx.font = `500 ${nameSize * 0.7}px ${SERIF}`; const wa = ctx.measureText(' & ').width, tot = wg + wa + wb;
        const base = y + nameSize * 0.92; let right = cx + tot / 2;
        ctx.textAlign = 'right'; ctx.font = `900 ${nameSize}px ${SERIF}`; ctx.fillStyle = ink; ctx.fillText(groom, right, base); right -= wg;
        ctx.font = `500 ${nameSize * 0.7}px ${SERIF}`; ctx.fillStyle = acc; ctx.fillText(' & ', right, base); right -= wa;
        ctx.font = `900 ${nameSize}px ${SERIF}`; ctx.fillStyle = ink; ctx.fillText(bride, right, base); ctx.textAlign = 'center';
      } else {
        ctx.fillText(groom, cx, y + nameSize * 0.92);
        ctx.fillStyle = acc; ctx.font = `500 ${nameSize * 0.6}px ${SERIF}`; ctx.fillText('&', cx, y + nameSize * 1.62);
        ctx.fillStyle = ink; ctx.font = `900 ${nameSize}px ${SERIF}`; ctx.fillText(bride, cx, y + nameSize * 2.55);
      }
    } else if (it.parents) {
      ctx.font = `500 ${it.size}px ${SANS}`; ctx.fillStyle = ink;
      const base = y + it.size;
      if (inv.gp && inv.bp) { ctx.textAlign = 'right'; ctx.fillText(inv.gp, box.x + box.w, base); ctx.textAlign = 'left'; ctx.fillText(inv.bp, box.x, base); ctx.textAlign = 'center'; }
      else ctx.fillText(inv.gp || inv.bp, cx, base);
    } else if (it.divider) {
      const my = y + it.size / 2; ctx.strokeStyle = acc; ctx.lineWidth = 1.5 * u;
      ctx.beginPath(); ctx.moveTo(cx - 150 * u, my); ctx.lineTo(cx - 18 * u, my); ctx.moveTo(cx + 18 * u, my); ctx.lineTo(cx + 150 * u, my); ctx.stroke();
      ctx.fillStyle = acc; ctx.beginPath(); ctx.moveTo(cx, my - 8 * u); ctx.lineTo(cx + 8 * u, my); ctx.lineTo(cx, my + 8 * u); ctx.lineTo(cx - 8 * u, my); ctx.closePath(); ctx.fill();
    } else {
      ctx.font = it.font; ctx.fillStyle = it.color;
      it.lines.forEach((l, i) => ctx.fillText(l, cx, y + it.size * (1 + i * 1.35)));
    }
    y += it.h + gap;
  }
}
let invFontsReady = null;
function loadInvFonts() {
  if (!invFontsReady) invFontsReady = Promise.all(['900 64px "Frank Ruhl Libre"', '500 40px "Frank Ruhl Libre"', '700 40px "Frank Ruhl Libre"', '500 30px Heebo', '400 30px Heebo'].map(f => document.fonts?.load(f).catch(() => {}))).catch(() => {});
  return invFontsReady;
}

/* editor */
let invDraft = null;
function renderInvite() {
  if (!$('invite') || $('invite').hidden && invDraft) return;
  if (!invDraft) invDraft = invOf();
  const d = invDraft;
  $('invMode').querySelectorAll('[role=radio]').forEach(b => b.setAttribute('aria-checked', b.dataset.v === d.mode));
  $('invDesign').hidden = d.mode !== 'design'; $('invUpload').hidden = d.mode !== 'upload';
  const useImg = d.mode === 'upload' && d.img;
  $('invImg').hidden = !useImg; $('invCanvas').hidden = !!useImg;
  if (useImg) $('invImg').src = d.img;
  $('invUpEmpty').hidden = !!d.img;
  for (const [k, v] of Object.entries({iOpen: 'open', iGp: 'gp', iBp: 'bp', iLine: 'line', iChup: 'chup', iAddr: 'addr', iClose: 'close'})) if (document.activeElement !== $(k)) $(k).value = d[v] || '';
  $('invTpl').innerHTML = Object.entries(INV_TPLS).map(([k, n]) => `<button type="button" class="tplbtn" role="radio" aria-checked="${d.tpl === k}" data-tpl="${k}"><canvas width="216" height="270" data-thumb="${k}"></canvas><span>${esc(n)}</span></button>`).join('');
  $('invTheme').innerHTML = Object.entries(INV_THEMES).map(([k, t]) => `<button type="button" class="sw" role="radio" aria-checked="${d.theme === k}" data-theme="${k}" aria-label="${esc(t.name)}" title="${esc(t.name)}"><i style="background:${t.ink}"></i><i style="background:${t.acc}"></i></button>`).join('');
  loadInvFonts().then(() => {
    if (!useImg) drawInvite($('invCanvas'), d, S.settings);
    $('invTpl').querySelectorAll('[data-thumb]').forEach(c => drawInvite(c, {...d, tpl: c.dataset.thumb}, S.settings));
  });
}
function invRead() {
  for (const [k, v] of Object.entries({iOpen: 'open', iGp: 'gp', iBp: 'bp', iLine: 'line', iChup: 'chup', iAddr: 'addr', iClose: 'close'})) invDraft[v] = $(k).value.trim();
}
$('invForm').addEventListener('input', () => { invRead(); loadInvFonts().then(() => drawInvite($('invCanvas'), invDraft, S.settings)); });
$('invForm').addEventListener('submit', ev => ev.preventDefault());
$('invMode').addEventListener('click', ev => { const b = ev.target.closest('[role=radio]'); if (!b) return; invRead(); invDraft.mode = b.dataset.v; renderInvite(); });
$('invTpl').addEventListener('click', ev => { const b = ev.target.closest('[data-tpl]'); if (!b) return; invRead(); invDraft.tpl = b.dataset.tpl; renderInvite(); });
$('invTheme').addEventListener('click', ev => { const b = ev.target.closest('[data-theme]'); if (!b) return; invRead(); invDraft.theme = b.dataset.theme; renderInvite(); });
$('invProfile').addEventListener('click', () => openProfile(false));
$('invFile').addEventListener('change', async () => {
  const f = $('invFile').files[0]; if (!f) return;
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(f); });
    const sc = Math.min(1, 1400 / Math.max(img.width, img.height)), c = document.createElement('canvas');
    c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    invRead(); invDraft.img = c.toDataURL('image/jpeg', 0.85); invDraft.mode = 'upload'; renderInvite();
    note('התמונה נטענה. לחצו "שמירה" כדי לשמור');
  } catch (e) { note('לא הצלחתי לקרוא את התמונה'); }
});
$('invSave').addEventListener('click', async () => {
  if (ro) return; invRead(); S.invite = {...invDraft, updated: new Date().toISOString()};
  await save('meta/invite', S.invite);
});
async function invBlob() {
  const d = invDraft || invOf();
  if (d.mode === 'upload' && d.img) return await (await fetch(d.img)).blob();
  await loadInvFonts(); const c = document.createElement('canvas'); c.width = 1080; c.height = 1350; drawInvite(c, d, S.settings);
  return await new Promise(r => c.toBlob(r, 'image/png'));
}
$('invDl').addEventListener('click', async () => {
  const b = await invBlob(), a = document.createElement('a'); a.href = URL.createObjectURL(b);
  a.download = `הזמנה-${S.settings.groom || ''}-${S.settings.bride || ''}.${b.type.includes('png') ? 'png' : 'jpg'}`; document.body.appendChild(a); a.click(); a.remove();
});
$('invShare').addEventListener('click', async () => {
  const b = await invBlob(), file = new File([b], `invitation.${b.type.includes('png') ? 'png' : 'jpg'}`, {type: b.type});
  if (navigator.canShare && navigator.canShare({files: [file]})) { try { await navigator.share({files: [file], title: 'הזמנה לחתונה'}); } catch (e) {} }
  else { note('השיתוף לא נתמך בדפדפן הזה. הורידו את התמונה ושלחו אותה'); }
});

/* ---------- events (wedding, henna, shabbat chatan…) ---------- */
function eventsOf() {
  if (Array.isArray(S.settings.events) && S.settings.events.length) return S.settings.events;
  const ev = [{id: 'wed', n: 'חתונה', d: S.settings.date || '', v: S.settings.venue || ''}];
  if (S.groups.some(g => g.guests.some(x => x.h > 0))) ev.push({id: 'henna', n: 'חינה', d: '', v: ''});
  return ev;
}
// which events a guest is invited to; old records (no `ev`) = wedding, plus henna when the henna count is set
const evOf = x => Array.isArray(x.ev) ? x.ev : ['wed', ...(x.h > 0 ? ['henna'] : [])];
const evCount = (x, id) => id === 'henna' && !Array.isArray(x.ev) ? (x.h || 0) : (evOf(x).includes(id) ? (x.q || 0) : 0);
// which event an expense belongs to; old records = wedding, 'gen' = general (not tied to one event)
const expEv = e => e.ev === 'gen' ? 'gen' : (e.ev && eventsOf().some(x => x.id === e.ev) ? e.ev : 'wed');
const expEvName = id => id === 'gen' ? 'כללי' : evName(id);
function expEvList() { return [...eventsOf().map(e => [e.id, e.n]), ['gen', 'כללי']]; }
function renderExpEvFilter() {
  const evs = eventsOf(), cur = pill('eEv'), used = new Set(S.expenses.map(expEv));
  $('eEvWrap').hidden = evs.length < 2 && !used.has('gen');
  $('eEv').innerHTML = [['', 'כל האירועים'], ...expEvList().filter(([id]) => id !== 'gen' || used.has('gen'))].map(([v, l]) => `<button type="button" role="radio" data-v="${esc(v)}" aria-checked="${v === cur}">${esc(l)}</button>`).join('');
}
let editExpEv = 'wed';
function renderExpEvChips() {
  $('fEvWrap').hidden = eventsOf().length < 2 && editExpEv !== 'gen';
  $('fEv').innerHTML = expEvList().map(([id, n]) => `<button type="button" class="evchip" role="radio" aria-checked="${editExpEv === id}" data-ev="${esc(id)}">${editExpEv === id ? '✓ ' : ''}${esc(n)}</button>`).join('');
}
$('fEv').addEventListener('click', ev => { const b = ev.target.closest('[data-ev]'); if (!b) return; editExpEv = b.dataset.ev; renderExpEvChips(); });
function renderEvMoney() {
  const evs = expEvList().filter(([id]) => id !== 'gen' || S.expenses.some(e => expEv(e) === 'gen'));
  if (evs.length < 2) { $('evMoney').innerHTML = ''; return; }
  const rows = evs.map(([id, n]) => {
    const l = S.expenses.filter(e => expEv(e) === id); let all = 0, paid = 0, due = 0;
    for (const e of l) { const t = total(e) || 0, pd = paidOf(e); all += t; paid += pd; if (e.status === 'נסגר') due += Math.max(0, t - pd); }
    return {id, n, all, paid, due, c: l.length};
  });
  const max = Math.max(1, ...rows.map(r => r.all));
  $('evMoney').innerHTML = `<h3 class="evmh">לפי אירוע</h3><ul class="evm">${rows.map(r => `<li><button type="button" class="evmrow" data-go="expenses|||ev:${esc(r.id)}"><span class="evmn"><b>${esc(r.n)}</b><small>${r.c} פריטים${r.due ? ' · נשאר לשלם ' + esc(money(r.due)) : ''}</small></span><span class="num">${esc(money(r.all))}</span><span class="rbar sm"><i style="width:${(r.all / max * 100).toFixed(1)}%"></i></span></button></li>`).join('')}</ul>`;
}
const evName = id => eventsOf().find(e => e.id === id)?.n || id;
function renderEvFilter() {
  const evs = eventsOf(), cur = pill('gEv');
  $('gEvWrap').hidden = evs.length < 2;
  $('gEv').innerHTML = [['', 'כל האירועים'], ...evs.map(e => [e.id, e.n])].map(([v, l]) => `<button type="button" role="radio" data-v="${esc(v)}" aria-checked="${v === cur}">${esc(l)}</button>`).join('');
}
let editEv = [];
function renderEvChips() {
  $('hEv').innerHTML = eventsOf().map(e => `<button type="button" class="evchip" role="checkbox" aria-checked="${editEv.includes(e.id)}" data-ev="${esc(e.id)}">${editEv.includes(e.id) ? '✓ ' : ''}${esc(e.n)}</button>`).join('');
}
$('hEv').addEventListener('click', ev => {
  const b = ev.target.closest('[data-ev]'); if (!b) return;
  const id = b.dataset.ev; editEv = editEv.includes(id) ? editEv.filter(x => x !== id) : [...editEv, id]; renderEvChips();
});
/* events editor inside "פרטי החתונה" */
let evDraft = [];
function renderEvEditor() {
  $('oEvents').innerHTML = evDraft.map((e, i) => `<div class="evrow" data-i="${i}">
    <label class="grow">שם האירוע<input class="evn" value="${esc(e.n)}" ${e.id === 'wed' ? 'readonly' : ''} placeholder="למשל: שבת חתן"></label>
    <label>תאריך<input type="date" class="evd" value="${esc(e.d || '')}" ${e.id === 'wed' ? 'disabled title="תאריך החתונה נקבע למעלה"' : ''}></label>
    <label class="grow">מקום<input class="evv" value="${esc(e.v || '')}" ${e.id === 'wed' ? 'disabled' : ''}></label>
    ${e.id === 'wed' ? '<span class="muted sm">האירוע הראשי</span>' : `<button type="button" class="icon sm" data-evrm="${i}" aria-label="מחיקת ${esc(e.n)}">✕</button>`}</div>`).join('');
}
function readEvEditor() {
  evDraft = [...$('oEvents').querySelectorAll('.evrow')].map((r, i) => ({...evDraft[i], n: r.querySelector('.evn').value.trim() || evDraft[i].n, d: r.querySelector('.evd').value || '', v: r.querySelector('.evv').value.trim()}));
}
$('oEvAdd').addEventListener('click', () => { readEvEditor(); evDraft.push({id: uidGen('ev'), n: '', d: '', v: ''}); renderEvEditor(); $('oEvents').querySelector('.evrow:last-child .evn')?.focus(); });
$('oEvents').addEventListener('click', ev => { const b = ev.target.closest('[data-evrm]'); if (!b) return; readEvEditor(); evDraft.splice(+b.dataset.evrm, 1); renderEvEditor(); });
$('oEvPreset').addEventListener('click', ev => {
  const b = ev.target.closest('[data-preset]'); if (!b) return; readEvEditor();
  if (!evDraft.some(e => e.n === b.dataset.preset)) evDraft.push({id: b.dataset.preset === 'חינה' ? 'henna' : uidGen('ev'), n: b.dataset.preset, d: '', v: ''});
  renderEvEditor();
});

/* ---------- sequential WhatsApp sending (invites + reminders) ---------- */
const DEFAULT_MSG2 = 'היי {שם}, רק מזכירים 🙂\nנשמח לדעת אם תגיעו לחתונה של {חתן} ו{כלה}\n📅 {תאריך}\n\nאפשר לאשר כאן בלחיצה:\n{קישור}';
const sendSkip = new Set();
let sendMode = 'inv';
function sendQueue() {
  const side = pill('sSide'), evf = $('sEv').value, SI = sideInfo(), out = [];
  let noPhone = 0;
  for (const g of S.groups) {
    if (side && SI.get(g.id)?.side !== side) continue;
    for (const x of g.guests) {
      if (x.e != null) continue;                       // already answered
      if (evf && !evOf(x).includes(evf)) continue;
      if (sendMode === 'inv' ? x.s : !x.s) continue;   // invites: not sent yet · reminders: sent, still no answer
      if (sendMode === 'rem' && Date.now() - new Date(x.r || x.s) < 2 * 864e5) continue; // last message was less than 2 days ago
      if (!waNum(x.ph)) { noPhone++; continue; }
      if (sendSkip.has(x.id)) continue;
      out.push({g, x});
    }
  }
  return {list: out, noPhone};
}
function renderSend() {
  if ($('send').hidden) return;
  $('sMode').querySelectorAll('[role=radio]').forEach(b => b.setAttribute('aria-checked', b.dataset.v === sendMode));
  const evs = eventsOf(), curEv = $('sEv').value;
  $('sEvWrap').hidden = evs.length < 2;
  $('sEv').innerHTML = '<option value="">כל האירועים</option>' + evs.map(e => `<option value="${esc(e.id)}" ${e.id === curEv ? 'selected' : ''}>${esc(e.n)}</option>`).join('');
  const {list, noPhone} = sendQueue(), SI = sideInfo();
  const done = S.groups.reduce((s, g) => s + g.guests.filter(x => sendMode === 'inv' ? x.s : x.r).length, 0);
  $('sStats').innerHTML = kpi(sendMode === 'inv' ? 'נשארו לשלוח' : 'מחכים לתזכורת', `<span class="num">${list.length}</span>`, 'רשומות עם טלפון', '', '', true) +
    kpi(sendMode === 'inv' ? 'כבר נשלחו' : 'קיבלו תזכורת', `<span class="num">${done}</span>`) + kpi('בלי טלפון', `<span class="num">${noPhone}</span>`, 'לא ייכללו');
  const c = list[0];
  if (!c) {
    $('sCard').innerHTML = `<div class="empty"><p><b>${sendMode === 'inv' ? 'כל ההזמנות נשלחו 🎉' : 'אין כרגע למי לשלוח תזכורת'}</b></p><p class="muted sm">${sendSkip.size ? `דילגת על ${sendSkip.size}. ` : ''}${sendMode === 'inv' ? 'אפשר לעבור ל"תזכורות" למי שעוד לא ענה.' : 'תזכורת נשלחת למי שקיבל הזמנה ועוד לא ענה, אם עברו לפחות יומיים מההודעה האחרונה שקיבל.'}</p>${sendSkip.size ? '<button type="button" class="btn ghost" id="sReset">להחזיר את מי שדילגתי</button>' : ''}</div>`;
    return;
  }
  const {g, x} = c, info = SI.get(g.id);
  const msg = fillMsg(x, rsvpLink(x.t || '…'), sendMode === 'rem');
  $('sCard').innerHTML = `<p class="muted sm">${list.length === 1 ? 'אחרון בתור' : `1 מתוך ${list.length}`}</p>
    <div class="sperson"><span class="av lg" style="background:${colorOf(x.n)}" aria-hidden="true">${esc(initials(x.n))}</span>
      <div><h2>${esc(x.n)}</h2><p class="muted">${esc(sideShort(info.side))} · ${esc(info.label)} · ${esc(x.q)} ${x.q === 1 ? 'איש' : 'אנשים'}</p><p dir="ltr" class="sphone">${esc(x.ph)}</p>
      ${x.s ? `<p class="muted sm">הזמנה נשלחה ב-${esc(fmtD(String(x.s).slice(0, 10)))}${x.r ? ` · תזכורת אחרונה ${esc(fmtD(String(x.r).slice(0, 10)))}` : ''}</p>` : ''}</div></div>
    <details class="msgprev"><summary>ההודעה שתישלח</summary><pre>${esc(msg)}</pre></details>
    <button type="button" class="btn wa big" id="sGo"><svg><use href="#i-wa"/></svg>${sendMode === 'inv' ? 'שליחת הזמנה' : 'שליחת תזכורת'} ל${esc(x.n.split(' ')[0])}</button>
    <div class="acts"><button type="button" class="btn ghost" id="sSkip">דילוג</button><button type="button" class="btn ghost" id="sMark">סימון שנשלח בלי לשלוח</button></div>
    <p class="muted sm">אחרי השליחה ב-WhatsApp חזרו לכאן. האורח הבא כבר יחכה.</p>`;
  $('sCard').dataset.cur = g.id + '|' + x.id;
}
function markSent(gid, hid, kind) {
  const g = S.groups.find(y => y.id === gid), x = g?.guests.find(y => y.id === hid); if (!x) return;
  const now = new Date().toISOString();
  if (kind === 'rem') { x.r = now; x.rc = (x.rc || 0) + 1; } else x.s = now;
  ensureToken(g, x); renderAll(); save('guestgroups/' + g.id, grpDoc(g));
}
$('sCard').addEventListener('click', ev => {
  const cur = $('sCard').dataset.cur; if (!cur) return; const [gid, hid] = cur.split('|');
  if (ev.target.closest('#sGo')) { sendInvite(gid, hid, sendMode === 'rem' ? 'rem' : 'inv'); return; }
  if (ev.target.closest('#sSkip')) { sendSkip.add(hid); renderSend(); return; }
  if (ev.target.closest('#sMark')) { markSent(gid, hid, sendMode === 'rem' ? 'rem' : 'inv'); return; }
  if (ev.target.closest('#sReset')) { sendSkip.clear(); renderSend(); }
});
$('sMode').addEventListener('click', ev => { const b = ev.target.closest('[role=radio]'); if (!b) return; sendMode = b.dataset.v; sendSkip.clear(); renderSend(); });
$('sSide').addEventListener('click', ev => { const b = ev.target.closest('[role=radio]'); if (!b) return; $('sSide').querySelectorAll('[role=radio]').forEach(x => x.setAttribute('aria-checked', x === b)); renderSend(); });
$('sEv').addEventListener('change', renderSend);
$('gSend').addEventListener('click', () => goFrom('send'));

/* ---------- envelopes: fast gift entry on the night ---------- */
let envPick = null;
function allGifts() {
  let rec = 0, cnt = 0, gp = 0;
  for (const g of S.groups) for (const x of g.guests) if (x.g > 0) { rec += x.g; cnt++; gp += x.q || 0; }
  const extra = (S.gifts?.items || []).reduce((s, i) => s + (i.a || 0), 0), xc = (S.gifts?.items || []).length;
  return {rec: rec + extra, named: rec, extra, cnt: cnt + xc, xc, gp};
}
function renderEnv() {
  if ($('env').hidden) return;
  const G = allGifts();
  $('envStats').innerHTML = kpi('סך המתנות', M(G.rec), `${G.cnt} מעטפות`, '#c8922e', '', true) + kpi('ממוצע למעטפה', M(G.cnt ? G.rec / G.cnt : 0)) + (G.xc ? kpi('בלי שם / לא ברשימה', M(G.extra), `${G.xc} מעטפות`) : '');
  const q = $('envQ').value.trim().toLowerCase(), SI = sideInfo();
  let res = [];
  if (q) for (const g of S.groups) for (const x of g.guests) if (`${x.n} ${SI.get(g.id)?.label} ${x.ph}`.toLowerCase().includes(q)) { res.push({g, x}); if (res.length >= 8) break; }
  $('envRes').innerHTML = q ? (res.map(({g, x}) => `<li><button type="button" class="prow pick" data-envp="${esc(g.id)}|${esc(x.id)}"><span><b>${esc(x.n)}</b><small>${esc(sideShort(SI.get(g.id).side))} · ${esc(SI.get(g.id).label)}</small></span>${x.g > 0 ? `<span class="chip c-gift">${esc(money(x.g))}</span>` : '<span class="muted sm">אין עדיין</span>'}</button></li>`).join('') ||
    '<li class="empty">לא נמצא ברשימה. אפשר לרשום כ"מעטפה בלי שם" למטה.</li>') : '';
  const p = envPick && guestById(envPick.hid);
  $('envForm').hidden = !p;
  if (p) {
    $('envWho').textContent = p.x.n;
    $('envHad').textContent = p.x.g > 0 ? `כבר רשום ${money(p.x.g)}. הסכום החדש יחליף אותו, או סמנו "הוספה".` : '';
    $('envAddWrap').hidden = !(p.x.g > 0);
  }
  // recent (named with time stamp + unnamed)
  const recent = [];
  for (const g of S.groups) for (const x of g.guests) if (x.gt && x.g > 0) recent.push({t: x.gt, n: x.n, a: x.g, gid: g.id, hid: x.id});
  for (const i of S.gifts?.items || []) recent.push({t: i.at, n: i.n || 'בלי שם', a: i.a, xid: i.id});
  recent.sort((a, b) => String(b.t).localeCompare(String(a.t)));
  $('envRecent').innerHTML = recent.slice(0, 12).map(r => `<li class="prow"><span><b>${esc(r.n)}</b><small>${esc(new Date(r.t).toLocaleTimeString('he-IL', {hour: '2-digit', minute: '2-digit'}))}</small></span><span class="num">${esc(money(r.a))}</span><button type="button" class="icon sm" data-envundo="${esc(r.xid ? 'x|' + r.xid : r.gid + '|' + r.hid)}" aria-label="ביטול הרישום של ${esc(r.n)}">↶</button></li>`).join('') || '<li class="empty">עוד לא נרשמו מעטפות</li>';
}
$('envQ').addEventListener('input', () => { envPick = null; renderEnv(); });
$('envRes').addEventListener('click', ev => {
  const b = ev.target.closest('[data-envp]'); if (!b) return; const [gid, hid] = b.dataset.envp.split('|');
  envPick = {gid, hid}; $('envAmt').value = ''; $('envAdd').checked = false; renderEnv(); $('envAmt').focus();
});
$('envQuick').addEventListener('click', ev => { const b = ev.target.closest('[data-amt]'); if (!b) return; $('envAmt').value = b.dataset.amt; $('envAmt').focus(); });
$('envForm').addEventListener('submit', async ev => {
  ev.preventDefault(); if (ro || !envPick) return;
  const a = num($('envAmt').value); if (!(a > 0)) { $('envAmt').focus(); return; }
  const g = S.groups.find(y => y.id === envPick.gid), x = g?.guests.find(y => y.id === envPick.hid); if (!x) return;
  x.g = $('envAdd').checked && x.g > 0 ? x.g + a : a; x.gt = new Date().toISOString();
  envPick = null; $('envQ').value = ''; renderAll(); renderEnv(); $('envQ').focus();
  note(`נרשם ${money(x.g)} · ${x.n}`);
  await save('guestgroups/' + g.id, grpDoc(g));
});
$('envCancel').addEventListener('click', () => { envPick = null; renderEnv(); $('envQ').focus(); });
$('envNoName').addEventListener('submit', async ev => {
  ev.preventDefault(); if (ro) return;
  const a = num($('envXA').value); if (!(a > 0)) { $('envXA').focus(); return; }
  S.gifts = {items: [...(S.gifts?.items || []), {id: uidGen('x'), n: $('envXN').value.trim(), a, at: new Date().toISOString()}]};
  $('envXA').value = ''; $('envXN').value = ''; renderAll(); renderEnv(); note(`נרשם ${money(a)}`);
  await save('meta/gifts', S.gifts);
});
$('envRecent').addEventListener('click', async ev => {
  const b = ev.target.closest('[data-envundo]'); if (!b || ro) return;
  const [a, c] = b.dataset.envundo.split('|');
  if (a === 'x') { S.gifts = {items: (S.gifts?.items || []).filter(i => i.id !== c)}; renderAll(); renderEnv(); await save('meta/gifts', S.gifts); }
  else { const g = S.groups.find(y => y.id === a), x = g?.guests.find(y => y.id === c); if (!x) return; delete x.g; delete x.gt; renderAll(); renderEnv(); await save('guestgroups/' + g.id, grpDoc(g)); }
  note('הרישום בוטל');
});

/* ---------- final money summary ---------- */
function renderFinal() {
  if ($('final').hidden) return;
  const T = totals(), G = allGifts(), SI = sideInfo(), net = G.rec - T.all;
  let came = 0, invited = 0; const bySide = {groom: 0, bride: 0};
  for (const g of S.groups) for (const x of g.guests) { invited += x.q || 0; if (x.e > 0) came += x.e; if (x.g > 0) bySide[SI.get(g.id)?.side || 'groom'] += x.g; }
  const heads = came || S.settings.portions || 0;
  $('finHero').innerHTML = `<span class="muted">${net >= 0 ? 'יצאתם ברווח של' : 'המתנות לא כיסו'}</span><b class="${net >= 0 ? 'pos' : 'neg'}">${esc(money(Math.abs(net)))}</b><span class="muted sm">${net >= 0 ? 'אחרי כל ההוצאות' : 'מסך ההוצאות'} · מתנות ${esc(money(G.rec))} מול הוצאות ${esc(money(T.all))}</span>`;
  $('finFigs').innerHTML = kpi('סך ההוצאות', M(T.all), `${S.expenses.length} הוצאות`, '', '', false, 'expenses|') +
    kpi('שולם', M(T.paid), '', '#c8922e', '', false, 'expenses|done') +
    kpi('נשאר לשלם', M(T.due + T.open), T.open ? `כולל ${money(T.open)} שלא נסגרו` : '', 'var(--rose)', T.due + T.open ? 'neg' : 'pos', false, 'expenses|due') +
    kpi('סך המתנות', M(G.rec), `${G.cnt} מעטפות`, '#c8922e', '', true, 'env|') +
    kpi('ממוצע למעטפה', M(G.cnt ? G.rec / G.cnt : 0)) +
    kpi('מתנה ממוצעת לאיש', M(G.gp ? G.named / G.gp : 0), 'מתוך מי שנתנו מתנה רשומה') +
    kpi('עלות לאורח', M(heads ? T.all / heads : 0), came ? `לפי ${came} שאישרו הגעה` : `לפי ${heads} מנות`) +
    kpi('מתנות צד החתן', M(bySide.groom), sideShort('groom')) + kpi('מתנות צד הכלה', M(bySide.bride), sideShort('bride')) +
    (G.extra ? kpi('מעטפות בלי שם', M(G.extra), `${G.xc} מעטפות`) : '');
  // gifts by category, biggest first
  const cats = new Map();
  for (const g of S.groups) { const s = g.guests.reduce((a, x) => a + (x.g || 0), 0), n = g.guests.filter(x => x.g > 0).length; if (s) cats.set(g.id, {l: `${sideShort(SI.get(g.id).side)} · ${SI.get(g.id).label}`, s, n}); }
  const rows = [...cats.values()].sort((a, b) => b.s - a.s), mx = rows[0]?.s || 1;
  $('finCats').innerHTML = rows.map(r => `<li class="catrow static"><span class="cname"><span>${esc(r.l)}<small class="vend">${r.n} מעטפות</small></span></span><span class="cval">${M(r.s)}</span><span class="cbar" aria-hidden="true"><i style="width:${(r.s / mx * 100).toFixed(1)}%;background:#c8922e"></i></span></li>`).join('') || '<li class="empty">עוד לא נרשמו מתנות. רושמים אותן ב"רישום מעטפות".</li>';
  const open = S.expenses.filter(e => { const t = total(e); return t != null && t - paidOf(e) > 0; }).sort((a, b) => (total(b) - paidOf(b)) - (total(a) - paidOf(a)));
  $('finOpen').innerHTML = open.map(e => `<li class="prow"><span><b>${esc(e.desc || e.cat)}</b><small>${esc(e.cat)}${e.status !== 'נסגר' ? ' · טרם נסגר' : ''}</small></span><span class="num">${esc(money(total(e) - paidOf(e)))}</span>${ro ? '' : `<button type="button" class="btn ghost sm" data-openexp="${esc(e.id)}">פתיחה</button>`}</li>`).join('') || '<li class="empty">הכל שולם ✓</li>';
}
$('finExport').addEventListener('click', () => exportXlsx());

/* ---------- undo after delete ---------- */
let undoT = 0, undoFn = null;
function undoToast(text, fn) {
  undoFn = fn; $('undoTxt').textContent = text; $('undoBar').hidden = false;
  $('undoBar').classList.remove('in'); void $('undoBar').offsetWidth; $('undoBar').classList.add('in');
  clearTimeout(undoT); undoT = setTimeout(() => { $('undoBar').hidden = true; undoFn = null; }, 6500);
}
$('undoBtn').addEventListener('click', async () => { const f = undoFn; undoFn = null; $('undoBar').hidden = true; clearTimeout(undoT); if (f) { await f(); note('שוחזר ✓'); } });
async function delExpense(id) {
  const i = S.expenses.findIndex(x => x.id === id); if (i < 0 || ro) return;
  const e = S.expenses[i]; S.expenses.splice(i, 1); renderAll(); remove('expenses/' + id);
  undoToast(`נמחקה ההוצאה "${e.desc || e.cat}"`, async () => { S.expenses.splice(i, 0, e); renderAll(); const {id: k, ...d} = e; await save('expenses/' + k, {...d, id: k}); });
}
async function delGuest(gid, hid) {
  const g = S.groups.find(y => y.id === gid); if (!g || ro) return;
  const i = g.guests.findIndex(y => y.id === hid); if (i < 0) return;
  const x = g.guests[i]; g.guests = g.guests.filter(y => y.id !== hid); renderAll(); save('guestgroups/' + g.id, grpDoc(g));
  undoToast(`נמחק/ה ${x.n}`, async () => { g.guests.splice(i, 0, x); renderAll(); await save('guestgroups/' + g.id, grpDoc(g)); });
}
async function delTask(id) {
  const i = S.tasks.findIndex(x => x.id === id); if (i < 0 || ro) return;
  const t = S.tasks[i]; S.tasks.splice(i, 1); renderAll(); remove('tasks/' + id);
  undoToast(`נמחקה המשימה "${t.t}"`, async () => { S.tasks.splice(i, 0, t); renderAll(); const {id: k, ...d} = t; await save('tasks/' + k, d); });
}
async function delTl(id) {
  const i = S.timeline.items.findIndex(x => x.id === id); if (i < 0 || ro) return;
  const it = S.timeline.items[i]; S.timeline.items.splice(i, 1); await saveTl();
  undoToast(`נמחק "${it.t}" מהלו״ז`, async () => { S.timeline.items.splice(i, 0, it); await saveTl(); });
}
async function delTable(id) {
  const i = S.seating.tables.findIndex(x => x.id === id); if (i < 0 || ro) return;
  const t = S.seating.tables[i]; S.seating.tables.splice(i, 1); await saveSeating();
  undoToast(`נמחק ${t.name}`, async () => { S.seating.tables.splice(i, 0, t); await saveSeating(); });
}
async function markExpensePaid(id) {
  const e = S.expenses.find(x => x.id === id), t = e && total(e); if (!e || ro) return;
  if (t == null) { note('להוצאה הזו אין מחיר, אז אי אפשר לסמן אותה כשולמה'); return; }
  const before = JSON.parse(JSON.stringify(e));
  e.status = 'נסגר';
  if (e.pays?.length) { e.pays.forEach(p => { if (!p.done) { p.done = true; p.pd = todayStr(); } }); const s = e.pays.reduce((a, p) => a + (p.a || 0), 0); if (s < t) e.pays.push({id: uidGen('p'), a: t - s, d: todayStr(), done: true, day: false, n: 'השלמה'}); }
  e.paid = t; renderAll(); { const {id: k, ...d} = e; save('expenses/' + k, {...d, id: k}); }
  undoToast(`"${e.desc || e.cat}" סומנה כשולמה`, async () => { const i = S.expenses.findIndex(x => x.id === id); S.expenses[i] = before; renderAll(); const {id: k, ...d} = before; await save('expenses/' + k, {...d, id: k}); });
}

/* ---------- swipe on list items (left = delete, right = second action) ---------- */
let swipedAt = 0;
function swipeable(container, itemSel, getActions) {
  let st = null;
  container.addEventListener('pointerdown', ev => {
    if (ro || ev.pointerType === 'mouse') return;
    const it = ev.target.closest(itemSel); if (!it || !container.contains(it)) return;
    st = {it, li: it.parentElement, x: ev.clientX, y: ev.clientY, dx: 0, on: false, acts: getActions(it)};
  });
  container.addEventListener('pointermove', ev => {
    if (!st) return;
    const dx = ev.clientX - st.x, dy = ev.clientY - st.y;
    if (!st.on) { if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { st = null; return; } if (Math.abs(dx) < 12) return; st.on = true; st.li.classList.add('swiping'); }
    const allowed = dx < 0 ? st.acts.left : st.acts.right; if (!allowed) { st.it.style.transform = ''; return; }
    st.dx = Math.max(-160, Math.min(160, dx)); st.it.style.transform = `translateX(${st.dx}px)`;
    st.li.dataset.sw = dx < 0 ? 'left' : 'right'; st.li.dataset.swl = (dx < 0 ? st.acts.left : st.acts.right).label;
    st.li.classList.toggle('armed', Math.abs(st.dx) > 90);
  });
  const end = () => {
    if (!st) return; const s = st; st = null;
    if (s.on) swipedAt = Date.now();
    s.it.style.transition = 'transform .2s'; s.it.style.transform = '';
    setTimeout(() => { s.it.style.transition = ''; s.li.classList.remove('swiping', 'armed'); delete s.li.dataset.sw; }, 220);
    if (Math.abs(s.dx) > 90) { const a = s.dx < 0 ? s.acts.left : s.acts.right; if (a) setTimeout(a.run, 120); }
  };
  container.addEventListener('pointerup', end); container.addEventListener('pointercancel', end);
  container.addEventListener('click', ev => { if (Date.now() - swipedAt < 400) { ev.stopPropagation(); ev.preventDefault(); } }, true);
}
swipeable($('gList'), '.item[data-h]', it => ({left: {label: 'מחיקה', run: () => delGuest(it.dataset.gid, it.dataset.h)}}));
swipeable($('eList'), '.item[data-e]', it => ({left: {label: 'מחיקה', run: () => delExpense(it.dataset.e)}, right: {label: 'סימון כשולם', run: () => markExpensePaid(it.dataset.e)}}));
swipeable($('kList'), '.ktxt[data-kopen]', it => ({left: {label: 'מחיקה', run: () => delTask(it.dataset.kopen)}, right: {label: 'בוצע', run: () => toggleTask(it.dataset.kopen)}}));

/* ---------- list filters: 4 main ones, the rest behind "עוד סינונים" ---------- */
function syncMoreFilters() {
  const panel = $('gF'), open = panel.classList.contains('showall') || !!panel.querySelector('.xf[aria-checked=true]');
  panel.classList.toggle('expanded', open);
  const act = panel.querySelector('.xf[aria-checked=true]');
  $('gMoreF').textContent = open ? 'פחות סינונים ▴' : 'עוד סינונים ▾'; $('gMoreF').setAttribute('aria-expanded', open);
  if (act && !panel.classList.contains('showall')) panel.classList.add('showall');
}
$('gMoreF').addEventListener('click', ev => { ev.stopPropagation(); const p = $('gF'); if (p.classList.contains('expanded') && !p.querySelector('.xf[aria-checked=true]')) p.classList.remove('showall'); else p.classList.add('showall'); syncMoreFilters(); });

/* ---------- cards / rows view ---------- */
let listView = 'cards'; try { listView = localStorage.getItem('wp-view') || 'cards'; } catch (e) {}
function applyView() {
  document.body.classList.toggle('rows', listView === 'rows');
  document.querySelectorAll('.viewtgl [role=radio]').forEach(b => b.setAttribute('aria-checked', b.dataset.view === listView));
}
document.querySelectorAll('.viewtgl').forEach(t => t.addEventListener('click', ev => { const b = ev.target.closest('[data-view]'); if (!b) return; listView = b.dataset.view; try { localStorage.setItem('wp-view', listView); } catch (e) {} applyView(); }));
applyView();

/* ---------- home: top numbers, readiness, welcome, folding sections ---------- */
function countUp(el, to, fmt) {
  const from = +(el.dataset.v || 0); el.dataset.v = to;
  if (from === to || matchMedia('(prefers-reduced-motion: reduce)').matches) { el.textContent = fmt(to); return; }
  const t0 = performance.now(), dur = 700;
  const step = now => { const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3); el.textContent = fmt(from + (to - from) * e); if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
function readiness() {
  const parts = [];
  const priced = S.expenses.filter(e => total(e) != null || e.status === 'נסגר');
  if (priced.length) parts.push({l: 'ספקים שנסגרו', a: priced.filter(e => e.status === 'נסגר').length, b: priced.length, go: 'expenses|open'});
  let ph = 0, sent = 0, inv = 0, ans = 0, coming = 0, seated = 0;
  const so = seatOf();
  for (const g of S.groups) for (const x of g.guests) { inv++; if (x.ph) ph++; if (x.s || x.e != null) sent++; if (x.e != null) ans++; const c = seatCount(x); if (x.e > 0) { coming += c; if (so.has(x.id)) seated += c; } }
  if (inv) parts.push({l: 'הזמנות שנשלחו', a: sent, b: inv, go: 'guests|unsent'});
  if (sent) parts.push({l: 'אורחים שענו', a: ans, b: sent, go: 'guests|nores'});
  if (S.tasks.length) parts.push({l: 'משימות שבוצעו', a: S.tasks.filter(t => t.done).length, b: S.tasks.length, go: 'tasks|'});
  if (coming) parts.push({l: 'מגיעים שהושבו', a: seated, b: coming, go: 'seating|'});
  const pct = parts.length ? Math.round(parts.reduce((s, p) => s + p.a / p.b, 0) / parts.length * 100) : 0;
  return {pct, parts};
}
function renderTop3() {
  const empty = !S.expenses.length && !S.groups.some(g => g.guests.length);
  $('welcome').hidden = !empty || ro; $('top3').hidden = empty && !ro;
  const T = totals(); let inv = 0, yes = 0;
  for (const g of S.groups) for (const x of g.guests) { inv += x.q || 0; if (x.e > 0) yes += x.e; }
  const days = S.settings.date ? Math.ceil((new Date(S.settings.date + 'T00:00:00') - new Date()) / 864e5) : null;
  if (!$('t3').dataset.built) {
    $('t3').innerHTML = `<button type="button" class="t3i" data-go="expenses|due"><span>נשאר לשלם</span><b id="t3a">₪0</b><small id="t3as"></small></button>
      <button type="button" class="t3i" data-go="guests|yes"><span>אישרו הגעה</span><b id="t3b">0</b><small id="t3bs"></small></button>
      <button type="button" class="t3i" data-go="day|"><span>ימים לחתונה</span><b id="t3c">—</b><small id="t3cs"></small></button>`;
    $('t3').dataset.built = '1';
  }
  const whole = v => '₪' + Math.round(v).toLocaleString('he-IL'), int = v => Math.round(v).toLocaleString('he-IL');
  countUp($('t3a'), T.due, whole); $('t3as').textContent = T.open ? `ועוד ${money(T.open)} שלא נסגרו` : 'לספקים שנסגרו';
  countUp($('t3b'), yes, int); $('t3bs').textContent = `מתוך ${inv} מוזמנים`;
  if (days == null) { $('t3c').textContent = '—'; $('t3cs').textContent = 'הגדירו תאריך'; } else { countUp($('t3c'), Math.max(0, days), int); $('t3cs').textContent = days > 0 ? fmtD(S.settings.date) : days === 0 ? 'היום! מזל טוב' : 'מזל טוב!'; }
  const R = readiness();
  $('ready').hidden = !R.parts.length;
  $('readyLabel').textContent = `מוכנים ב-${R.pct}%`; $('readyBar').style.width = R.pct + '%';
  $('readyList').innerHTML = R.parts.map(p => `<li><button type="button" class="rrow" data-go="${esc(p.go)}"><span>${esc(p.l)}</span><span class="num">${p.a} מתוך ${p.b}</span><span class="rbar sm"><i style="width:${(p.a / p.b * 100).toFixed(0)}%"></i></span></button></li>`).join('');
}
$('wImport').addEventListener('click', () => openProfile(false));
$('wExp').addEventListener('click', () => openE(null));
$('wGuest').addEventListener('click', () => openG(null, null));
document.querySelectorAll('details.fold').forEach(d => {
  try { d.open = localStorage.getItem('wp-fold-' + d.dataset.fold) === '1'; } catch (e) {}
  d.addEventListener('toggle', () => { try { localStorage.setItem('wp-fold-' + d.dataset.fold, d.open ? '1' : '0'); } catch (e) {} if (d.open && d.dataset.fold === 'cats') renderCatChart(); });
});

/* ---------- appearance: theme + text size ---------- */
let theme = 'auto'; try { theme = localStorage.getItem('wp-theme') || 'auto'; } catch (e) {}
function applyTheme() {
  if (theme === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = theme;
  $('apTheme').querySelectorAll('[role=radio]').forEach(b => b.setAttribute('aria-checked', b.dataset.v === theme));
  const dark = theme === 'dark' || (theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelectorAll('meta[name=theme-color]').forEach(m => m.setAttribute('content', dark ? '#141016' : '#fbf7f5'));
}
$('apTheme').addEventListener('click', ev => { const b = ev.target.closest('[role=radio]'); if (!b) return; theme = b.dataset.v; try { localStorage.setItem('wp-theme', theme); } catch (e) {} applyTheme(); renderMore(); });
applyTheme();
function openAppear() { $('fsVal').textContent = Math.round(fs / 17 * 100) + '%'; $('apDlg').showModal(); }
['fsUp', 'fsDown'].forEach(id => $(id).addEventListener('click', () => setTimeout(() => { $('fsVal').textContent = Math.round(fs / 17 * 100) + '%'; }, 0)));

/* ---------- global search ---------- */
function openSearch() { $('qIn').value = ''; renderSearch(); $('qDlg').showModal(); setTimeout(() => $('qIn').focus(), 30); }
function renderSearch() {
  const q = $('qIn').value.trim().toLowerCase(), SI = sideInfo();
  if (!q) { $('qRes').innerHTML = '<p class="muted sm">מחפשים בבת אחת במוזמנים, בהוצאות ובספקים, במשימות, בלו״ז ובשולחנות.</p>'; return; }
  const has = (...v) => v.filter(Boolean).join(' ').toLowerCase().includes(q), sec = [];
  const views = Object.entries(VIEW_NAMES).filter(([, n]) => n.includes(q)).map(([v, n]) => `<li><button type="button" class="prow pick" data-qgo="${v}"><span><b>${esc(n)}</b><small>מעבר למסך</small></span></button></li>`);
  if (views.length) sec.push(['מסכים', views]);
  const gs = []; for (const g of S.groups) for (const x of g.guests) if (has(x.n, x.ph, SI.get(g.id)?.label)) { gs.push(`<li><button type="button" class="prow pick" data-qg="${esc(g.id)}|${esc(x.id)}"><span><b>${esc(x.n)}</b><small>${esc(sideShort(SI.get(g.id).side))} · ${esc(SI.get(g.id).label)}${x.ph ? ' · ' + esc(x.ph) : ''}</small></span>${x.e != null ? `<span class="chip ${x.e > 0 ? 'c-done' : 'c-due'}">${x.e > 0 ? 'אישרו ' + esc(x.e) : 'לא מגיעים'}</span>` : ''}</button></li>`); if (gs.length >= 8) break; }
  if (gs.length) sec.push(['מוזמנים', gs]);
  const es = S.expenses.filter(e => has(e.desc, e.cat, e.cn, e.cp, e.notes)).slice(0, 8).map(e => `<li><button type="button" class="prow pick" data-qe="${esc(e.id)}"><span><b>${esc(e.desc || e.cat)}</b><small>${esc(e.cat)}${e.cn ? ' · ' + esc(e.cn) : ''}</small></span><span class="num">${total(e) != null ? esc(money(total(e))) : ''}</span></button></li>`);
  if (es.length) sec.push(['הוצאות וספקים', es]);
  const ks = S.tasks.filter(t => has(t.t, t.n)).slice(0, 6).map(t => `<li><button type="button" class="prow pick" data-qk="${esc(t.id)}"><span><b>${esc(t.t)}</b><small>${t.done ? 'בוצע' : t.d ? esc(fmtD(t.d)) : 'משימה'}</small></span></button></li>`);
  if (ks.length) sec.push(['משימות', ks]);
  const ls = (S.timeline.items || []).filter(i => has(i.t, i.n, i.tm)).slice(0, 6).map(i => `<li><button type="button" class="prow pick" data-ql="${esc(i.id)}"><span><b>${esc(i.tm)} · ${esc(i.t)}</b><small>לו״ז יום החתונה</small></span></button></li>`);
  if (ls.length) sec.push(['לו״ז', ls]);
  const ts = (S.seating.tables || []).filter(t => has(t.name)).slice(0, 6).map(t => `<li><button type="button" class="prow pick" data-qt="${esc(t.id)}"><span><b>${esc(t.name)}</b><small>${tablePeople(t)} מתוך ${t.cap || 0} מקומות</small></span></button></li>`);
  if (ts.length) sec.push(['שולחנות', ts]);
  $('qRes').innerHTML = sec.map(([h, l]) => `<h3>${h}</h3><ul class="plist">${l.join('')}</ul>`).join('') || '<p class="empty">לא נמצא כלום</p>';
}
$('qIn').addEventListener('input', renderSearch);
$('qRes').addEventListener('click', ev => {
  const b = ev.target.closest('button'); if (!b) return; $('qDlg').close();
  if (b.dataset.qgo) goFrom(b.dataset.qgo);
  else if (b.dataset.qg) { const [g, h] = b.dataset.qg.split('|'); openG(g, h); }
  else if (b.dataset.qe) openE(b.dataset.qe);
  else if (b.dataset.qk) openTask(b.dataset.qk);
  else if (b.dataset.ql) openTl(b.dataset.ql);
  else if (b.dataset.qt) openTable(b.dataset.qt);
});
$('qOpen').addEventListener('click', openSearch);

/* ---------- clear filter dropdowns (built from the pill groups, which keep the state) ---------- */
function syncSel(box) {
  const parts = box.dataset.src.split(',').map(x => x.split(':'));
  if (!box.dataset.built) {
    box.innerHTML = parts.map(([id, l]) => `<label class="fs" data-for="${id}"><span>${l}</span><select data-src="${id}" aria-label="${l}"></select></label>`).join('') + '<button type="button" class="fclear" hidden>ניקוי</button>';
    box.dataset.built = '1';
    box.addEventListener('change', ev => {
      const sel = ev.target.closest('select'); if (!sel) return;
      const b = $(sel.dataset.src).querySelector(`[role=radio][data-v="${CSS.escape(sel.value)}"]`); if (b) b.click();
    });
    box.querySelector('.fclear').addEventListener('click', () => {
      parts.forEach(([id]) => { const b = $(id).querySelector('[role=radio][data-v=""]'); if (b) $(id).querySelectorAll('[role=radio]').forEach(x => x.setAttribute('aria-checked', x === b)); });
      (box.id === 'gSel' ? renderGuests : renderExpenses)();
    });
  }
  let active = 0;
  for (const [id] of parts) {
    const src = $(id), wrap = src.closest('.pillsrc[hidden]'), lab = box.querySelector(`[data-for="${id}"]`), sel = lab.querySelector('select');
    lab.hidden = !!wrap;
    const SHORT = {'שני הצדדים': 'שניהם', 'כל האירועים': 'הכל', 'כולם': 'הכל'};
    const opts = [...src.querySelectorAll('[role=radio]')].map(b => [b.dataset.v, id === 'gSide' && b.dataset.v ? 'צד ' + sideShort(b.dataset.v) : (SHORT[b.textContent.trim()] || b.textContent.trim())]);
    const html = opts.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('');
    if (sel.dataset.h !== html) { sel.innerHTML = html; sel.dataset.h = html; }
    const cur = src.querySelector('[aria-checked=true]')?.dataset.v || ''; sel.value = cur;
    lab.classList.toggle('on', !!cur); if (cur && !lab.hidden) active++;
  }
  box.querySelector('.fclear').hidden = !active;
  box.style.setProperty('--n', [...box.querySelectorAll('.fs')].filter(l => !l.hidden).length);
}
document.querySelectorAll('.swipehint').forEach(p => {
  let seen = false; try { seen = localStorage.getItem('wp-tip-swipe') === '1'; } catch (e) {}
  if (seen || matchMedia('(hover:hover) and (pointer:fine)').matches) return;
  p.hidden = false; p.insertAdjacentHTML('beforeend', ' <button type="button" class="tipx" aria-label="הסתרת הטיפ">הבנתי</button>');
  p.querySelector('.tipx').addEventListener('click', () => { document.querySelectorAll('.swipehint').forEach(x => x.hidden = true); try { localStorage.setItem('wp-tip-swipe', '1'); } catch (e) {} });
});

/* ---------- customizable home screen ---------- */
const HB = {top: 'המספרים הגדולים ופס ההתקדמות', soon: 'בקרוב: תשלומים ומשימות', money: 'איפה אנחנו עומדים בכסף', guests: 'מוזמנים בקצרה', gifts: 'מתנות מול הוצאות', cats: 'לאן הולך הכסף'};
const HB_DEF = Object.keys(HB);
function homeCfg() {
  const c = S.settings.home || {}, order = (c.order || []).filter(k => HB[k]);
  for (const k of HB_DEF) if (!order.includes(k)) order.push(k);
  return {order, hidden: (c.hidden || []).filter(k => HB[k])};
}
function applyHome() {
  const {order, hidden} = homeCfg(), sec = $('summary'), btn = $('homeEdit');
  for (const k of order) { const el = sec.querySelector(`[data-hb="${k}"]`); if (el) { sec.insertBefore(el, btn); el.classList.toggle('hbhide', hidden.includes(k)); } }
  btn.hidden = ro;
}
let hbDraft = null;
function renderHbList() {
  $('hbList').innerHTML = hbDraft.order.map((k, i) => `<li class="hbrow${hbDraft.hidden.includes(k) ? ' off' : ''}">
    <div class="hbarrows"><button type="button" class="icon sm" data-hbup="${i}" aria-label="להזיז למעלה" ${i ? '' : 'disabled'}>▲</button><button type="button" class="icon sm" data-hbdn="${i}" aria-label="להזיז למטה" ${i < hbDraft.order.length - 1 ? '' : 'disabled'}>▼</button></div>
    <span class="hbname">${esc(HB[k])}</span>
    <label class="tgl"><input type="checkbox" data-hbon="${k}" ${hbDraft.hidden.includes(k) ? '' : 'checked'} aria-label="הצגת ${esc(HB[k])}"></label></li>`).join('');
}
function openHomeEdit() { if (ro) return; const c = homeCfg(); hbDraft = {order: [...c.order], hidden: [...c.hidden]}; renderHbList(); $('hbDlg').showModal(); }
$('hbList').addEventListener('click', ev => {
  const u = ev.target.closest('[data-hbup]'), d = ev.target.closest('[data-hbdn]'), o = hbDraft.order;
  if (u) { const i = +u.dataset.hbup; [o[i - 1], o[i]] = [o[i], o[i - 1]]; renderHbList(); $('hbList').querySelector(`[data-hbup="${Math.max(1, i - 1)}"]`)?.focus(); }
  if (d) { const i = +d.dataset.hbdn; [o[i + 1], o[i]] = [o[i], o[i + 1]]; renderHbList(); $('hbList').querySelector(`[data-hbdn="${Math.min(o.length - 2, i + 1)}"]`)?.focus(); }
});
$('hbList').addEventListener('change', ev => { const c = ev.target.closest('[data-hbon]'); if (!c) return; const k = c.dataset.hbon; hbDraft.hidden = c.checked ? hbDraft.hidden.filter(x => x !== k) : [...hbDraft.hidden, k]; renderHbList(); });
$('hbReset').addEventListener('click', () => { hbDraft = {order: [...HB_DEF], hidden: []}; renderHbList(); });
$('hbForm').addEventListener('submit', async ev => {
  ev.preventDefault(); $('hbDlg').close();
  S.settings = {...S.settings, home: {order: hbDraft.order, hidden: hbDraft.hidden}}; applyHome(); note('מסך הבית עודכן ✓');
  await save('meta/settings', S.settings);
});
$('homeEdit').addEventListener('click', openHomeEdit);

/* ---------- start ---------- */
const screen = n => { for (const x of ['login', 'setup', 'onboard', 'app', 'reset', 'rsvp']) $(x).hidden = x !== n; };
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

$('lForgot').addEventListener('click', async () => {
  const err = $('lErr'), email = $('lEmail').value.trim(); err.className = 'err';
  if (!email) { err.textContent = 'כתבו קודם את האימייל שלכם בשדה למעלה'; $('lEmail').focus(); return; }
  const {error} = await sb.auth.resetPasswordForEmail(email, {redirectTo: location.origin + location.pathname});
  if (error) { err.textContent = 'לא הצלחנו לשלוח: ' + error.message; return; }
  err.className = 'ok'; err.textContent = 'אם האימייל רשום, נשלח אליו קישור לבחירת סיסמה חדשה. בדקו גם בספאם.';
});
let recovering = false, entered = false;
$('resetForm').addEventListener('submit', async ev => {
  ev.preventDefault(); const err = $('rErr'), p = $('rPass').value;
  if (p.length < 6) { err.textContent = 'הסיסמה צריכה להיות לפחות 6 תווים'; return; }
  if (p !== $('rPass2').value) { err.textContent = 'הסיסמאות לא תואמות'; return; }
  const {data, error} = await sb.auth.updateUser({password: p});
  if (error) { err.textContent = 'לא הצלחנו לעדכן: ' + error.message; return; }
  recovering = false; history.replaceState(null, '', location.pathname);
  note('הסיסמה עודכנה ✓'); const {data: s2} = await sb.auth.getSession(); if (s2.session && !entered) { entered = true; enterApp(s2.session); }
});

/* onboarding / profile */
function openProfile(first) {
  const st = S.settings; parsed = null;
  $('obTitle').textContent = first ? 'ברוכים הבאים!' : 'פרטי החתונה';
  $('obSub').textContent = first ? 'כמה פרטים קטנים ואתם בפנים' : 'אפשר לעדכן פרטים או לייבא קובץ אקסל מחדש';
  $('obSubmit').textContent = first ? 'יוצאים לדרך' : 'שמירה'; $('obBack').hidden = first;
  $('oGroom').value = st.groom || ''; $('oBride').value = st.bride || ''; $('oDate').value = st.date || '';
  $('oPortions').value = st.portions || ''; $('oGift').value = st.avgGift || '';
  $('oTime').value = st.time || ''; $('oVenue').value = st.venue || ''; $('oMsg').value = st.msg || DEFAULT_MSG; $('oMsg2').value = st.msg2 || DEFAULT_MSG2;
  evDraft = eventsOf().map(e => ({...e})); renderEvEditor();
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
$('oMsgReset').addEventListener('click', () => { $('oMsg').value = DEFAULT_MSG; $('oMsg2').value = DEFAULT_MSG2; });
$('obForm').addEventListener('submit', async ev => {
  ev.preventDefault(); $('obErr').textContent = '';
  const settings = {...S.settings, groom: $('oGroom').value.trim(), bride: $('oBride').value.trim(), date: $('oDate').value || '', portions: num($('oPortions').value) || 0, avgGift: num($('oGift').value) || 0, time: $('oTime').value || '', venue: $('oVenue').value.trim(), msg: $('oMsg').value.trim() === DEFAULT_MSG ? '' : $('oMsg').value.trim(), msg2: $('oMsg2').value.trim() === DEFAULT_MSG2 ? '' : $('oMsg2').value.trim()};
  readEvEditor(); settings.events = evDraft.filter(e => e.n).map(e => e.id === 'wed' ? {...e, d: settings.date, v: settings.venue} : e);
  const btn = $('obSubmit'); btn.disabled = true;
  try {
    if (demo) { S.settings = settings; if (parsed) { const SI = sideInfo(parsed.groups, settings); parsed.groups.forEach(g => { const i = SI.get(g.id); g.side = i.side; g.name = i.label; }); S.expenses = parsed.expenses; S.groups = parsed.groups; } }
    else {
      if (parsed) { const SI = sideInfo(parsed.groups, settings); parsed.groups.forEach(g => { const i = SI.get(g.id); g.side = i.side; g.name = i.label; }); await replaceAll({...parsed, settings}); }
      const {error} = await sb.from('items').upsert({user_id: uid, id: 'meta/settings', kind: 'meta', data: settings, updated_at: new Date().toISOString()}, {onConflict: 'user_id,id'});
      if (error) throw error;
      S.settings = settings; if (parsed) { S = blankS(); (await loadAll()).forEach(applyRow); }
    }
    screen('app'); show(parsed ? 'summary' : location.hash.slice(1)); renderAll(); note(parsed ? 'הנתונים יובאו ✓' : 'נשמר ✓');
  } catch (e) { $('obErr').textContent = 'השמירה נכשלה: ' + (e.message || e); }
  btn.disabled = false;
});
$('profile').addEventListener('click', () => openProfile(false));

async function enterApp(session) {
  uid = session.user.id;
  S = blankS();
  let fromCache = false;
  try { const c = JSON.parse(localStorage.getItem(cKey()) || 'null'); if (c && c.settings) { S = {...blankS(), ...c}; fromCache = true; screen('app'); show(location.hash.slice(1)); renderAll(); } } catch (e) {}
  try {
    await flushQ();
    const rows = await loadAll(); S = blankS(); rows.forEach(applyRow);
    for (const op of readQ()) { if (op.del) dropRow(op.id); else applyRow({id: op.id, kind: kindOf(op.id), data: op.data}); }
  } catch (err) {
    if (fromCache) { note('אין קליטה: מוצגים הנתונים האחרונים מהמכשיר. שינויים יסונכרנו כשתחזור הקליטה', 6000); }
    else { screen('app'); note('טעינת הנתונים נכשלה: ' + (err.message || err), 0); return; }
  }
  const hasProfile = S.settings.groom || S.settings.bride;
  if (!hasProfile) { openProfile(true); } else { screen('app'); show(location.hash.slice(1)); renderAll(); }
  channel = sb.channel('items-' + uid).on('postgres_changes', {event: '*', schema: 'public', table: 'items', filter: 'user_id=eq.' + uid}, p => {
    if (p.eventType === 'DELETE') { if (p.old?.id && (!p.old.user_id || p.old.user_id === uid)) dropRow(p.old.id); } else applyRow(p.new);
    renderAll();
  }).subscribe();
  setInterval(() => { if (readQ().length) flushQ(); }, 30000);
}
function init() {
  const C = window.APP_CONFIG || {};
  if (C.DEMO) {
    demo = true; screen('app'); show(location.hash.slice(1)); $('logout').hidden = true;
    fetch('seed.json').then(r => r.json()).then(s => {
      S = {...blankS(), settings: {groom: 'נתנאל', bride: 'סיטאר', date: addDays(201), time: '19:00', venue: 'גני הצבי', ...s.settings}, expenses: s.expenses, groups: s.groups}; renderAll();
      note('תצוגה מקדימה: אפשר לנסות הכל, שום דבר לא נשמר', 4000);
    });
    return;
  }
  if (!C.SUPABASE_URL || !C.SUPABASE_ANON_KEY || C.SUPABASE_URL.includes('YOUR')) { screen('setup'); return; }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  const qs = new URLSearchParams(location.search);
  recovering = /type=recovery/.test(location.hash);
  sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY);
  if (qs.get('r')) { initRsvp(qs.get('r')); return; }
  if (qs.get('v')) { initShared(qs.get('v')); return; }
  $('logout').addEventListener('click', () => sb.auth.signOut());
  sb.auth.onAuthStateChange((ev, session) => {
    if (ev === 'PASSWORD_RECOVERY') recovering = true;
    if (session && recovering) { screen('reset'); return; }
    if (session && !entered) { entered = true; setTimeout(() => enterApp(session), 0); }
    if (!session) { entered = false; uid = null; if (channel) sb.removeChannel(channel); channel = null; S = blankS(); screen('login'); }
  });
}
init();
})();
