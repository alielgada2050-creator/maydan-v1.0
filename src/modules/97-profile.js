// ================= 97 · animated profile card (click a person → full card with motion) =================
// One overlay at a time. Motion: backdrop fade 200 ms, card rises + scales from 0.96 (ease-out, 320 ms),
// sections stagger 45 ms, certificate ring fills, photo settles. prefers-reduced-motion → fades only (CSS).
let PF = null; // { id, url, back }
function pfRing(pct, lvl) {
  const r = 30, c = 2 * Math.PI * r; const off = c * (1 - Math.max(0, Math.min(1, pct)));
  return new Safe('<svg class="pf-ring r-' + lvl + '" viewBox="0 0 72 72" width="72" height="72" aria-hidden="true"><circle cx="36" cy="36" r="' + r + '" class="pf-ring-bg"/><circle cx="36" cy="36" r="' + r + '" class="pf-ring-fg" style="--c:' + c.toFixed(1) + ';--o:' + off.toFixed(1) + '"/></svg>');
}
function pfRow(k, v, i, ltr) { return v ? html`<div class="pf-row" style="--i:${i}"><dt>${k}</dt><dd${ltr ? new Safe(' class="ltr"') : ''}>${v}</dd></div>` : ''; }
function profileHtml(e) {
  const l = empLink(e); const s = certSum(e); const pct = s.n ? s.ok / s.n : 0; const lvl = certLvl(s); const dep = DEPTS[deptOf(e)];
  const docs = FL_CARD_DOCS.map((t) => [t, empDocState(e, t)]).filter(([, x]) => x.lvl !== 'na');
  const certs = (e.certs || []).slice().sort((a, b) => (a.exp || '').localeCompare(b.exp || ''));
  const ini = String(e.name || '؟').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join(' ');
  const iq = canSearch() ? e.iqama : maskIqama(e.iqama); let i = 0; const n = () => i++;
  return html`<div class="pf-back" data-act="pf-close" aria-hidden="true"></div>
  <section class="pf-card ${PF && PF.flip ? 'flip' : ''}" role="dialog" aria-modal="true" aria-labelledby="pf-name" tabindex="-1">
    <div class="pf-hero"><div class="pf-glow" aria-hidden="true"></div>
      <div class="pf-photo">${PF && PF.url ? html`<img src="${PF.url}" alt="صورة ${e.name}">` : html`<span class="pf-ini">${ini}</span>`}</div>
      <div class="pf-title"><h2 id="pf-name">${e.name}</h2><p>${[e.job, dep].filter(Boolean).join(' · ')}</p>
        <div class="pf-tags">${COMPANY[e.company] ? html`<span>${COMPANY[e.company]}</span>` : ''}${l ? html`<span>${l.crew.id} · ${l.role}</span>` : ''}${e.auth ? html`<span>تفويض ${e.auth.type}${e.auth.level ? ' · ' + e.auth.level : ''}</span>` : ''}</div></div>
      <button type="button" class="pf-x" data-act="pf-close" aria-label="إغلاق">${new Safe('<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>')}</button></div>
    <div class="pf-body">
      <div class="pf-sum" style="--i:${n()}">${pfRing(pct, lvl)}<div><b>${s.n ? Math.round(pct * 100) + '٪ من الشهادات سارية' : 'لا شهادات مسجلة'}</b><span>${s.bad ? s.bad + ' منتهية · ' : ''}${s.warn ? s.warn + ' قريبة الانتهاء · ' : ''}${s.ok} سارية</span></div></div>
      <dl class="pf-grid">${pfRow('رقم الإقامة', iq, n(), true)}${pfRow('الرقم الوظيفي', e.empNo, n(), true)}${pfRow('الجنسية', e.nat, n())}${pfRow('الفرع', e.branch || (l && l.crew.branch), n())}${pfRow('القسم', dep, n())}${pfRow('المهندس المسؤول', empEngineer(e), n())}${pfRow('الفرقة', l ? l.crew.id + ' — ' + l.crew.name : '', n())}${pfRow('الموقع', l && l.crew.site, n())}${pfRow('أرقام الأقفال', e.auth && e.auth.locks, n(), true)}${pfRow('الاسم بالإنجليزية', e.auth && e.auth.en, n(), true)}</dl>
      ${certs.length ? html`<h3 class="pf-h" style="--i:${n()}">الشهادات والدورات</h3><ul class="pf-certs">${certs.map((c) => { const st = certState(c); return html`<li class="pf-${st.lvl}" style="--i:${n()}"><i aria-hidden="true"></i><span>${certLabel(c.code)}</span><small>${c.exp || '—'}</small></li>`; })}</ul>` : ''}
      ${docs.length ? html`<h3 class="pf-h" style="--i:${n()}">المستندات</h3><ul class="pf-docs">${docs.map(([t, x]) => html`<li class="pf-${x.lvl}" style="--i:${n()}"><span>${t}</span><small>${x.lvl === 'miss' ? 'غير مرفق' : x.d && x.d.exp ? x.d.exp : 'مرفق'}</small></li>`)}</ul>` : ''}
      <div class="pf-acts" style="--i:${n()}"><button class="btn sm pri" type="button" data-act="pf-export" data-id="${e.id}">تصدير ومشاركة</button>${contactBtn('pf-' + e.id, e.name)}<button class="btn sm" type="button" data-act="q-sel" data-id="${e.id}">الشهادات بالتفصيل</button>${cardEditable(e) ? html`<button class="btn sm" type="button" data-act="emp-edit" data-id="${e.id}">تعديل الملف</button>` : ''}</div>${contactRow('pf-' + e.id, { iqama: e.iqama, phone: e.phone })}
    </div></section>`;
}
function profileMount() {
  let host = $('#pfhost'); if (!PF) { if (host) host.remove(); document.documentElement.classList.remove('pf-lock'); return; }
  const e = empById(PF.id); if (!e) { PF = null; return profileMount(); }
  if (!host) { host = document.createElement('div'); host.id = 'pfhost'; host.className = 'pfhost'; document.body.appendChild(host); }
  host.innerHTML = profileHtml(e).s; document.documentElement.classList.add('pf-lock');
  if (!PF.shown) { PF.shown = true; requestAnimationFrame(() => { host.classList.add('in'); const c = host.querySelector('.pf-card'); if (c) c.focus({ preventScroll: true }); }); } else host.classList.add('in');
}
async function profileOpen(id) {
  const e = empById(id); if (!e) return; if (PF && PF.url) URL.revokeObjectURL(PF.url);
  PF = { id, url: '', shown: false, back: document.activeElement }; profileMount();
  const ph = (e.docs || {})[PHOTO_DOC] || (e.docs || {})['صورة الإقامة']; if (ph && ph.fileId) { try { const b = await fileGet(ph.fileId); if (b && PF && PF.id === id && /^image\//.test(b.type || 'image/')) { PF.url = URL.createObjectURL(b); profileMount(); } } catch (err) { /* no photo */ } }
}
function profileClose() {
  const host = $('#pfhost'); const back = PF && PF.back; if (PF && PF.url) URL.revokeObjectURL(PF.url); PF = null;
  if (host) { host.classList.remove('in'); host.classList.add('out'); setTimeout(() => { host.remove(); document.documentElement.classList.remove('pf-lock'); }, 180); }
  if (back && back.focus) back.focus();
}
function profileKey(ev) { if (PF && ev.key === 'Escape') { ev.preventDefault(); profileClose(); } }
const PROFILE_ACT = {
  'pf-open': (d) => profileOpen(d.id),
  'pf-close': () => profileClose(),
};
