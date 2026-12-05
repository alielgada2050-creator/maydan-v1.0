// ================= 87 · cluster linking: one visit per site — 21-day batches, re-survey alerts, excavation vs electrical =================
// Work orders 802 (LV network extension), 804 (MV substation), 402 / 360 need excavation; 801 (meters), 334 (automation)
// and faults are electrical. Every transaction can be switched between «حفر» and «كهرباء» for coordination.
// Linking key (any one is enough): same plan number, same station, same plot in the same plan, or within CL_NEAR km.
// Only transactions that are not dug yet are linked. Alerts fire once per pair.
const CL_DIG = ['802', '804', '402', '360'], CL_ELEC = ['801', '334'];
const CL_PRE = ['survey', 'svnote', 'permit', 'plan', 'gate', 'safety'];
const CL_KIND = { dig: 'حفريات', elec: 'كهرباء وعدادات' };
const CL_WIN = 21; const CL_NEAR = 0.35;
const woCode = (j) => (String(j.woType || '').match(/\d{3}/) || String(j.cert || '').match(/-(\d{3})\b/) || [])[1] || (String(j.woType || '').match(/\d{3}/) || [''])[0];
function clKind(j) {
  if (j.coordKind) return j.coordKind; const c = woCode(j); if (CL_DIG.includes(c)) return 'dig'; if (CL_ELEC.includes(c)) return 'elec';
  return j.workType === 'excav' || /حفر|حفرية|تمديد|كابل/.test((j.kind || '') + (j.title || '')) ? 'dig' : /عداد|كهرب|عطل|اتمتة|أتمتة/.test((j.kind || '') + (j.woType || '')) ? 'elec' : 'dig';
}
// plan / station / plot numbers written in the Odoo notes are read into the transaction (Arabic or Latin digits)
const CL_RX = { plan: /مخطط\s*(?:رقم)?\s*[:\-#]?\s*([0-9][0-9\/\-]{1,12})/, station: /(?:محط[ةه]|ميني\s*بيلر|S\/S|RMU)\s*(?:رقم)?\s*[:\-#]?\s*([A-Za-z]{0,3}[\-\s]?[0-9]{2,8})/i, plot: /قطع[ةه]\s*(?:رقم)?\s*[:\-#]?\s*([0-9]{1,6})/ };
const CL_DONE = new WeakMap();
function clEnrich(j) {
  const t = [j.title, j.kind, j.site].concat(Object.values(j.notes || {}), (j.log || []).map((l) => l.note)).filter(Boolean).join(' \n ').replace(/[٠-٩]/g, (c) => '٠١٢٣٤٥٦٧٨٩'.indexOf(c));
  if (CL_DONE.get(j) === t.length) return j; CL_DONE.set(j, t.length);
  Object.keys(CL_RX).forEach((k) => { if (!j[k]) { const m = t.match(CL_RX[k]); if (m) j[k] = m[1].replace(/\s+/g, '').slice(0, 20); } }); return j;
}
const clDate = (j) => j.surveyAt || j.date || j.planned || '';
const clPre = (j) => CL_PRE.includes(j.stage);
function clWhy(a, b) {
  const w = []; if (a.plan && a.plan === b.plan) w.push('نفس المخطط ' + a.plan); if (a.station && a.station === b.station) w.push('نفس المحطة ' + a.station); if (a.plot && a.plot === b.plot && a.plan === b.plan) w.push('نفس القطعة ' + a.plot);
  if (flHasXY(a) && flHasXY(b)) { const d = km(a, b); if (d <= CL_NEAR) w.push('على بُعد ' + Math.round(d * 1000) + ' م'); } return w;
}
// pairs of not-yet-dug transactions of the same coordination kind that should be executed in one visit
function clPairs(list) {
  const L = list.filter((j) => clPre(j)).map(clEnrich); const out = [];
  for (let i = 0; i < L.length; i++) for (let k = i + 1; k < L.length; k++) {
    const a = L[i], b = L[k]; if (clKind(a) !== clKind(b) || (a.link && a.link === b.link)) continue; const why = clWhy(a, b); if (!why.length) continue;
    const [x, y] = clDate(a) <= clDate(b) ? [a, b] : [b, a]; const gap = clDate(x) && clDate(y) ? Math.abs(daysTo(clDate(y)) - daysTo(clDate(x))) : 0;
    out.push({ key: [x.id, y.id].sort().join('|'), first: x, second: y, why, gap, kind: clKind(x) });
  }
  return out.sort((p, q) => q.gap - p.gap);
}
function clTick() {
  DB.clPairs = DB.clPairs || {}; let n = 0;
  clPairs(flJobs().filter(flActive)).forEach((p) => {
    if (DB.clPairs[p.key]) return; DB.clPairs[p.key] = today(); n++;
    flNotify('coord', ['permits_eng', p.kind === 'dig' ? 'civil' : 'elec'], 'معاملة تمت معاينتها سابقاً في نفس الموقع — نسّق لتنفيذهما معاً', clPairText(p), [p.first, p.second], { prio: 1 });
  });
  return n;
}
const clRef = (j) => (j.uid || j.txNo || j.baseNo || j.id) + (woCode(j) ? ' (' + woCode(j) + ')' : '');
function clPairText(p) { return '• ' + clRef(p.first) + ' — معاينة ' + (clDate(p.first) || '—') + ' · ' + (p.first.district || '') + '\n• ' + clRef(p.second) + ' — معاينة ' + (clDate(p.second) || '—') + '\nالسبب: ' + p.why.join('، ') + (p.gap ? '\nالفارق بين المعاينتين ' + p.gap + ' يوماً' : '') + '\nاربطهما ونفّذهما في زيارة واحدة بدل الحفر مرتين.'; }
// a cluster's transactions split into 21-day batches by survey date
function clBatches(jobs) {
  const S = jobs.slice().sort((a, b) => String(clDate(a)).localeCompare(String(clDate(b)))); const B = [];
  S.forEach((j) => { const d = clDate(j); const cur = B[B.length - 1]; if (cur && d && cur.from && daysTo(d) - daysTo(cur.from) < CL_WIN) cur.jobs.push(j); else B.push({ from: d, jobs: [j] }); });
  return B.map((b) => ({ ...b, to: b.from ? addDays(CL_WIN - 1, b.from) : '', exp: b.jobs.map((j) => j.permitExp).filter(Boolean).sort()[0] || '' }));
}
function clPanel(list) {
  const P = clPairs(list); if (!P.length) return html`<div class="card"><h2 style="font-size:17px;margin:0">تأصيل المعاملات</h2><p class="t-mut" style="margin:4px 0 0">لا توجد معاملات متكررة في نفس الموقع بانتظار الحفر.</p></div>`;
  return html`<div class="card clpairs"><div class="row between"><div><h2 style="font-size:17px;margin:0">تأصيل المعاملات — ${P.length} زوج في نفس الموقع</h2><p class="t-mut" style="margin:2px 0 0;font-size:12.5px">معاملات لم تُحفر بعد وتمت معاينتها في نفس المخطط أو المحطة أو القطعة أو على بُعد أقل من ${CL_NEAR * 1000} م — اربطها لتنفيذها في زيارة واحدة.</p></div>${UI.clAi && UI.clAi.busy ? html`<span class="t-mut">جارٍ البحث الذكي…</span>` : html`<button class="btn sm" type="button" data-act="cl-ai">بحث ذكي في الملاحظات</button>`}</div>
    ${UI.clAi && UI.clAi.text ? html`<div class="aiout">${UI.clAi.text}</div><p class="t-mut" style="font-size:12px">المصدر: ${UI.clAi.via}</p>` : ''}
    <ul class="clp">${P.slice(0, 30).map((p) => html`<li><span class="pill ${p.kind === 'dig' ? 'warn' : 'info'}">${CL_KIND[p.kind]}</span><div><b>${clRef(p.first)} ↔ ${clRef(p.second)}</b><small>${p.first.district || ''} · معاينة ${clDate(p.first) || '—'} و${clDate(p.second) || '—'}${p.gap ? ' (فارق ' + p.gap + ' يوم)' : ''}</small><small class="clwhy">${p.why.join(' · ')}</small></div>
      <span class="row" style="gap:4px">${can('notify') ? html`<button class="btn sm pri" type="button" data-act="cl-link" data-ids="${p.first.id + ',' + p.second.id}">ربط وتنفيذ معاً</button>` : ''}<button class="btn sm ghost" type="button" data-act="fl-open" data-id="${p.first.id}">فتح</button></span></li>`)}</ul></div>`;
}
async function clAi() {
  const L = flJobs().filter(flActive).filter(clPre).map(clEnrich).slice(0, 150); UI.clAi = { busy: true }; render();
  const data = L.map((j) => ({ id: clRef(j), wo: woCode(j), kind: CL_KIND[clKind(j)], district: j.district, plan: j.plan || '', station: j.station || '', plot: j.plot || '', survey: clDate(j), lat: j.lat ? +(+j.lat).toFixed(4) : null, lng: j.lng ? +(+j.lng).toFixed(4) : null, notes: Object.values(j.notes || {}).filter(Boolean).join(' | ').slice(0, 160) }));
  const sys = 'أنت منسق معاملات لمقاول كهرباء في الرياض. من القائمة، استخرج أزواجاً أو مجموعات من المعاملات التي يبدو أنها في نفس الموقع (نفس المخطط أو المحطة المجاورة أو رقم القطعة أو نفس الشارع في الملاحظات أو إحداثيات متقاربة جداً) ولم تُحفر بعد، لتنفيذها في زيارة واحدة. اكتب بالعربية نقاطاً قصيرة: المعاملات، سبب الربط، والإجراء. لا تختلق أرقاماً.';
  const a = await aiChat([{ role: 'system', content: sys }, { role: 'user', content: JSON.stringify(data).slice(0, 18000) }]);
  const P = clPairs(L); UI.clAi = a ? { text: a.text.slice(0, 5000), via: a.via } : { text: P.length ? P.slice(0, 12).map((p) => '• ' + clRef(p.first) + ' مع ' + clRef(p.second) + ': ' + p.why.join('، ')).join('\n') : 'لم يُعثر على معاملات متكررة.', via: 'مطابقة محلية لأرقام المخطط والمحطة والقطعة والمسافة (لا يوجد مزود ذكاء اصطناعي مضبوط)' };
  if (a) audit(CUR.name, 'بحث ذكي للتأصيل', a.via); render();
}
const CLUSTER_ACT = {
  'cl-kind': (d) => { UI.clKind = d.k; render(); }, 'cl-wo': (d) => { UI.clWo = d.k; render(); },
  'cl-ai': () => clAi(),
  'cl-link': (d) => {
    if (!need('notify')) return; const J = String(d.ids || '').split(',').map((id) => DB.jobs.find((j) => j.id === id)).filter(Boolean); if (J.length < 2) return;
    const crews = crewAssignOpts('— بدون تغيير —'); const date = J.map((j) => j.date).filter(Boolean).sort().pop() || today();
    openForm('ربط ' + J.length + ' معاملات للتنفيذ في زيارة واحدة', [{ k: 'date', label: 'موعد التنفيذ الموحّد', type: 'date', val: date < today() ? today() : date }, { k: 'crewId', label: 'الفرقة المنفذة للجميع', type: 'select', opts: crews, val: J[0].crewId || '', wide: true }, { k: 'note', label: 'ملاحظة التنسيق', type: 'textarea' }], (v) => {
      if (!validDate(v.date)) return 'تاريخ غير صالح.'; const g = J.find((j) => j.link) ? J.find((j) => j.link).link : uid('lk');
      J.forEach((j) => { j.link = g; j.date = v.date; if (v.crewId) j.crewId = v.crewId; flLog(j, j.stage, 'رُبطت للتنفيذ مع ' + J.filter((x) => x !== j).map(clRef).join('، ') + (v.note ? ' — ' + String(v.note).trim().slice(0, 200) : '')); jobTouch(j); });
      flNotify('coord', ['permits_eng', 'civil', 'elec'], 'تنفيذ موحّد ' + v.date + ': ' + J.map(clRef).join(' + '), J.map((j) => '• ' + clRef(j) + ' — ' + (j.district || '')).join('\n') + (v.note ? '\n' + v.note : ''), J, { prio: 1 });
      audit(CUR.name, 'ربط معاملات', J.map(clRef).join(' + ')); toast('رُبطت ' + J.length + ' معاملات للتنفيذ في ' + v.date + '.');
    }, { ok: 'ربط' });
  },
  'cl-unlink': (d) => { const j = DB.jobs.find((x) => x.id === d.id); if (!j || !need('notify')) return; delete j.link; flLog(j, j.stage, 'فك ربط التنفيذ الموحّد'); save(); render(); },
  'cl-setkind': (d) => { const j = DB.jobs.find((x) => x.id === d.id); if (!j || !jobCanEdit(j)) return; j.coordKind = clKind(j) === 'dig' ? 'elec' : 'dig'; flLog(j, j.stage, 'نوع التنسيق: ' + CL_KIND[j.coordKind]); save(); render(); },
};
