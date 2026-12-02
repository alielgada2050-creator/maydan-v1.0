// ================= 85 · Odoo transactions sheet («سلات» المعاملات) =================
// Imports the company's Odoo project.task export (CSV) into the field-transactions board using the Odoo pipeline
// (FL_SHEET). Rows without an id are extra permits of the record above them (Odoo one2many export).
// Merge key: the Odoo external id, else the transaction number. Re-importing updates stages and notes, never duplicates.
// Private builds may inject the CSV text as PRELOAD_SHEET (scripts/build.py --sheet=…); public builds keep null.
const PRELOAD_SHEET = null; /* private builds only */
const SHEET_STAGE = { 'الكشفيةالمسحالميداني': 'survey', 'ملحوظاتكشفيةالمسحالميداني': 'svnote', 'التصاريحرخصحفر': 'permit', 'حفروتمديد': 'digx', 'التنفيذ': 'exec', 'التطفياتlv': 'offlv', 'التطفياتmv': 'offmv', 'تقريرالمختبر': 'labr', 'تسليمpacللاستشاري': 'pac', 'كشفيةتكاليففعلية': 'cost', 'مغلقة': 'closed', 'منتهية': 'closed' };
const sheetKey = (s) => String(s || '').toLowerCase().replace(/[ىي]/g, 'ي').replace(/ه(\s|$)/g, 'ة$1').replace(/[\s()\-_]+/g, '');
function sheetStage(s) { return SHEET_STAGE[sheetKey(s)] || ''; }
// RFC 4180 CSV (quotes, commas and line breaks inside cells)
function csvParse(t) {
  const rows = []; let row = [], cell = '', q = false; t = String(t || '').replace(/^﻿/, '');
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; continue; }
    if (c === '"') q = true; else if (c === ',') { row.push(cell); cell = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}
// 24°42'44.7"N 46°47'05.2"E · 24.712, 46.784 · …/maps?q=24.7,46.7
function sheetLatLng(s) {
  s = decodeURIComponent(String(s || '').replace(/\+/g, ' '));
  const d = /(\d{1,2})°\s*(\d{1,2})'\s*([\d.]+)"?\s*([NS])[\s,]+(\d{1,3})°\s*(\d{1,2})'\s*([\d.]+)"?\s*([EW])/i.exec(s);
  if (d) { const v = (a, b, c, h) => (+a + b / 60 + c / 3600) * (/[SW]/i.test(h) ? -1 : 1); return [v(d[1], d[2], d[3], d[4]), v(d[5], d[6], d[7], d[8])]; }
  const m = /(-?\d{1,2}\.\d{3,})\s*,\s*(-?\d{1,3}\.\d{3,})/.exec(s); return m ? [+m[1], +m[2]] : null;
}
function sheetOffice(p) {
  p = String(p || ''); const m = /مكتب\s+([؀-ۿ]+)/.exec(p);
  if (m) return 'مكتب ' + m[1]; if (/صيان|طوارئ/.test(p)) return 'الصيانة والطوارئ'; if (/تعزيز/.test(p)) return 'مشاريع التعزيز'; if (/خارج/.test(p)) return 'خارج العقد الموحد'; return p.replace(/\(.*\)/, '').trim() || 'غير محدد';
}
const sheetBranch = (p) => { const m = /فرع\s*([؀-ۿ ]+?)\s*\)/.exec(String(p || '')); return m ? 'فرع ' + m[1].trim() : ''; };
const sheetBase = (s) => String(s || '').replace(/[ً-ٟ]/g, '').replace(/-{2,}/g, '-').replace(/\s+/g, '').trim();
// rows → records (one per Odoo task)
function sheetRecords(text) {
  const R = csvParse(text); if (!R.length) return { err: 'الملف فارغ.' };
  const H = R[0].map((h) => h.trim()); const col = (k) => H.findIndex((h) => h === k || h.startsWith(k));
  const need = ['id', 'name', 'stage_id']; if (need.some((k) => col(k) < 0)) return { err: 'هذا ليس تصدير معاملات أودو (أعمدة id و name و stage_id مطلوبة).' };
  const C = {}; ['id', 'priority', 'name', 'project_internal_code', 'stage_id', 'user_ids', 'project_id', 'region_id', 'lat_lang_location', 'start_date', 'planned_date_begin', 'project_achievement_certificat', 'work_order_type_id', 'permission_ids/permission_numb', 'permission_ids/sadad_number', 'permission_ids/renewal_number', 'permission_ids/drilling_length', 'electrical_work_note', 'civil_work_note', 'closure_note', 'coordination_note', 'survey_inspection_note', 'execution_site_notes', 'activity_ids'].forEach((k) => { C[k] = col(k); });
  const g = (r, k) => (C[k] >= 0 ? String(r[C[k]] || '').trim() : '');
  const out = []; let cur = null;
  R.slice(1).forEach((r) => {
    if (g(r, 'id')) {
      const wo = g(r, 'work_order_type_id'); const wm = /^(\d{3})\s*-\s*(.+)$/.exec(wo);
      cur = { odooId: g(r, 'id'), txNo: g(r, 'name'), baseNo: sheetBase(g(r, 'project_internal_code')), stageName: g(r, 'stage_id'), stage: sheetStage(g(r, 'stage_id')), prio: g(r, 'priority') === 'مرتفع' ? 'high' : '',
        assignEng: g(r, 'user_ids').split(',')[0].trim(), project: g(r, 'project_id'), district: g(r, 'region_id'), ll: sheetLatLng(g(r, 'lat_lang_location')), mapUrl: /^https:\/\/www\.google\.com\/maps\//.test(g(r, 'lat_lang_location')) ? g(r, 'lat_lang_location') : '',
        date: (g(r, 'start_date') || '').slice(0, 10), planned: (g(r, 'planned_date_begin') || '').slice(0, 10), cert: g(r, 'project_achievement_certificat'), woType: wm ? wm[1] : '', kind: (wm ? wm[2] : wo).trim() || 'معاملة أودو',
        notes: { elec: g(r, 'electrical_work_note'), civil: g(r, 'civil_work_note'), closure: g(r, 'closure_note'), coord: g(r, 'coordination_note'), survey: g(r, 'survey_inspection_note'), site: g(r, 'execution_site_notes') }, activity: g(r, 'activity_ids'), permits: [] };
      out.push(cur);
    }
    if (!cur) return;
    const p = { no: g(r, 'permission_ids/permission_numb'), sadad: g(r, 'permission_ids/sadad_number'), renewal: g(r, 'permission_ids/renewal_number'), len: parseFloat(g(r, 'permission_ids/drilling_length')) || 0 };
    if (p.no || p.sadad || p.len) cur.permits.push(p);
  });
  return { recs: out };
}
const SHEET_NOTE_L = { survey: 'ملاحظات المسح', site: 'ملاحظات موقع التنفيذ', civil: 'الأعمال المدنية', elec: 'الأعمال الكهربائية', coord: 'التنسيق', closure: 'الإغلاق' };
function sheetPlan(recs, jobs) {
  const byId = {}, byTx = {}; jobs.forEach((j) => { if (j.odooId) byId[j.odooId] = j; if (j.pipe === 'sheet' && j.txNo) byTx[j.txNo] = j; });
  const plan = { add: [], upd: [], moved: 0, unknown: 0 };
  recs.forEach((r) => { const j = byId[r.odooId] || byTx[r.txNo]; if (!r.stage) plan.unknown++; if (j) { plan.upd.push([j, r]); if (r.stage && r.stage !== j.stage) plan.moved++; } else plan.add.push(r); });
  return plan;
}
function sheetApply(d, recs, who) {
  const P = sheetPlan(recs, d.jobs); const tm = nowIso(); d.lists.offices = d.lists.offices || [];
  const fill = (j, r) => {
    Object.assign(j, { odooId: r.odooId, txNo: r.txNo, baseNo: r.baseNo || j.baseNo || '', kind: r.kind, woType: r.woType, office: sheetOffice(r.project), branch: sheetBranch(r.project) || j.branch || '', district: r.district || j.district || '', site: r.district || j.site || '',
      assignEng: r.assignEng, prio: r.prio, cert: r.cert, planned: r.planned, notes: r.notes, activity: r.activity, odooStage: r.stageName, mapUrl: r.mapUrl || j.mapUrl || '', permits: r.permits });
    if (r.ll) { j.lat = r.ll[0]; j.lng = r.ll[1]; }
    const first = r.permits.find((p) => p.no); if (first) j.permit = first.no; const L = r.permits.reduce((n, p) => n + p.len, 0); if (L) j.lengthM = Math.round(L);
    j.title = j.kind + ' — ' + (j.district || '') + ' (' + (j.txNo || j.baseNo) + ')';
    if (!d.lists.offices.includes(j.office)) d.lists.offices.push(j.office);
    if (j.district && !districtArea(j.district)) { d.lists.districts = d.lists.districts || []; if (!d.lists.districts.includes(j.district)) d.lists.districts.push(j.district.slice(0, 60)); }
  };
  P.add.forEach((r) => {
    const j = { id: uid('t'), title: '', permit: '', permitExp: '', site: '', crewId: '', dept: 'التنفيذ', date: r.date || today(), st: 'new', hold: null, reqs: [], close: null, doneAt: null, created: tm, workType: 'excav', sec: { no: '', date: '', by: '' }, data: {}, flow: true, pipe: 'sheet', stage: r.stage || 'survey', alerts: {}, log: [], gate: null, safety: { barrier: 'صبات خرسانية' }, permitType: 'اعتيادي' };
    fill(j, r); j.log.push({ tm, stage: j.stage, by: who, note: 'استيراد من أودو — ' + (r.stageName || '') }); if (typeof flEnsureUid === 'function') flEnsureUid(j, false, d.jobs); d.jobs.push(j);
  });
  P.upd.forEach(([j, r]) => { const was = j.stage; fill(j, r); j.pipe = 'sheet'; j.flow = true; if (r.stage && r.stage !== was) { j.stage = r.stage; j.log.push({ tm, stage: r.stage, by: who, note: 'تحديث من أودو: ' + (FL_STAGES[was] ? FL_STAGES[was][0] : was) + ' ← ' + r.stageName }); } });
  return { add: P.add.length, upd: P.upd.length, moved: P.moved, unknown: P.unknown };
}
function sheetMigrate(d) {
  if (!PRELOAD_SHEET || !d || !Array.isArray(d.jobs)) return d;
  const sig = String(PRELOAD_SHEET.length) + ':' + PRELOAD_SHEET.slice(-64); if (d.sheetGen === sig) return d;
  const R = sheetRecords(PRELOAD_SHEET); if (R.recs) { d.sheetImport = Object.assign({ tm: new Date().toISOString(), day: new Date().toLocaleDateString('en-CA'), src: 'build' }, sheetApply(d, R.recs, 'استيراد النسخة')); d.sheetGen = sig; }
  return d;
}
const canSheet = () => CUR && ['admin', 'pm', 'ops'].includes(CUR.role);
const sheetPipe = (J) => UI.flPipe || (J.some((j) => j.pipe === 'sheet') ? 'sheet' : 'field');
const flBoardCols = (J) => (sheetPipe(J) === 'sheet' ? FL_SHEET : FL_FULL);
function sheetBar(J) {
  const n = J.filter((j) => j.pipe === 'sheet').length; const p = sheetPipe(J);
  if (!n && !canSheet()) return '';
  return html`<div class="row sheetbar" style="gap:8px;flex-wrap:wrap;margin:6px 0 10px">${n ? html`<div class="chips" role="group" aria-label="نوع اللوحة"><button type="button" class="chip" data-act="fl-pipe" data-k="sheet" aria-pressed="${p === 'sheet'}">سلات أودو (${n})</button><button type="button" class="chip" data-act="fl-pipe" data-k="field" aria-pressed="${p === 'field'}">مراحل الميدان (${J.length - n})</button></div>` : ''}
    ${canSheet() ? html`<button class="btn" type="button" data-act="sheet-import">استيراد معاملات أودو (CSV)</button><button class="btn" type="button" data-act="perm-import">استيراد تصاريح أوامر العمل (CSV)</button>` : ''}${DB.sheetImport ? html`<span class="t-mut" style="font-size:12px">آخر استيراد: ${fmtD(DB.sheetImport.day || DB.sheetImport.tm.slice(0, 10))} — ${DB.sheetImport.add} جديدة، ${DB.sheetImport.upd} محدّثة</span>` : ''}</div>`;
}
function sheetInfo(j) {
  if (j.pipe !== 'sheet') return '';
  const N = Object.keys(SHEET_NOTE_L).filter((k) => j.notes && j.notes[k]);
  return html`<div class="sheetinfo"><dl><div><dt>المهندس في أودو</dt><dd>${j.assignEng || '—'}</dd></div><div><dt>المرحلة في أودو</dt><dd>${j.odooStage || '—'}</dd></div><div><dt>المكتب</dt><dd>${j.office || '—'}${j.branch ? ' · ' + j.branch : ''}</dd></div><div><dt>نوع أمر العمل</dt><dd>${j.woType ? j.woType + ' — ' : ''}${j.kind}</dd></div><div><dt>شهادة الإنجاز</dt><dd class="ltr">${j.cert || '—'}</dd></div><div><dt>الأولوية</dt><dd>${j.prio === 'high' ? 'مرتفعة' : 'عادية'}</dd></div>${j.permitState ? html`<div><dt>حالة الرخصة في أودو</dt><dd>${j.permitState}${j.permitExp ? ' — حتى ' + j.permitExp : ''}</dd></div>` : ''}</dl>${j.orphan ? html`<p class="alert note" style="margin:0">أمر العمل هذا جاء من ملف التصاريح ولا يوجد في شيت المعاملات — أكمل بياناته أو أعد استيراد الشيت.</p>` : ''}${jobCanEdit(j) ? html`<button class="btn sm" type="button" data-act="fl-note" data-id="${j.id}">+ ملاحظة</button>` : ''}
    ${(j.permits || []).length ? html`<div class="tblw"><table class="tbl"><thead><tr><th>رقم الرخصة</th><th>الحالة</th><th>من</th><th>حتى</th><th>رقم سداد</th><th>المبلغ (ر.س)</th><th>طول الحفر (م)</th></tr></thead><tbody>${j.permits.map((p) => html`<tr><td class="ltr">${p.no || '—'}</td><td>${p.state || '—'}</td><td class="ltr">${p.from || '—'}</td><td class="ltr">${p.exp || '—'}</td><td class="ltr">${p.sadad || '—'}</td><td>${p.amount ? p.amount.toLocaleString('ar-SA') : '—'}</td><td>${p.len || '—'}</td></tr>`)}</tbody></table></div>` : ''}
    ${N.length ? html`<ul class="sheetnotes">${N.map((k) => html`<li><b>${SHEET_NOTE_L[k]}:</b> ${j.notes[k]}</li>`)}</ul>` : ''}
    ${j.mapUrl ? html`<a class="btn sm" href="${j.mapUrl}" target="_blank" rel="noopener noreferrer">الموقع كما في أودو ↗</a>` : ''}</div>`;
}
const SHEET_ACT = {
  'fl-pipe': (d) => { UI.flPipe = d.k; UI.flMore = ''; render(); },
  'fl-more': (d) => { UI.flMore = d.k; render(); },
  'sheet-import': () => {
    if (!canSheet()) return toast('الاستيراد لمدير المنصة ومدير المشروع.', 'err');
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.csv,text/csv';
    inp.onchange = async () => {
      const f = inp.files && inp.files[0]; if (!f) return; if (f.size > 15 * 1024 * 1024) return toast('الملف أكبر من 15 ميجابايت.', 'err');
      const R = sheetRecords(await f.text()); if (R.err) return toast(R.err, 'err'); const P = sheetPlan(R.recs, DB.jobs);
      openForm('استيراد ' + R.recs.length + ' معاملة من أودو', [{ k: 'ok', type: 'check', label: P.add.length + ' معاملة جديدة، ' + P.upd.length + ' موجودة تُحدَّث (' + P.moved + ' تغيّرت مرحلتها)' + (P.unknown ? '، و' + P.unknown + ' بمرحلة غير معروفة تبدأ من «الكشفية»' : '') + '. أوافق على الاستيراد.' }], (v) => {
        if (!v.ok) return 'أكّد الموافقة أولاً.'; const r = sheetApply(DB, R.recs, CUR.name); DB.sheetImport = Object.assign({ tm: new Date().toISOString(), day: today(), src: f.name.slice(0, 80) }, r);
        audit(CUR.name, 'استيراد معاملات أودو', r.add + ' جديدة، ' + r.upd + ' محدّثة'); UI.flPipe = 'sheet'; toast('تم: ' + r.add + ' جديدة و' + r.upd + ' محدّثة.');
      }, { ok: 'استيراد' });
    };
    inp.click();
  },
};

// ---------- Odoo work.order.permission export: permits (+ PDF) linked to transactions by work-order number ----------
// work_order_id = "<transaction no>-<work-order type>" = the transaction's achievement-certificate id (j.cert).
function permRecords(text) {
  const R = csvParse(text); if (!R.length) return { err: 'الملف فارغ.' };
  const H = R[0].map((h) => h.trim()); const c = (k) => H.indexOf(k);
  if (c('work_order_id') < 0 || c('permission_number') < 0) return { err: 'هذا ليس تصدير تصاريح أوامر العمل من أودو (work_order_id و permission_number مطلوبان).' };
  const g = (r, k) => (c(k) >= 0 ? String(r[c(k)] || '').trim() : '');
  return { recs: R.slice(1).filter((r) => g(r, 'permission_number')).map((r) => { const wo = g(r, 'work_order_id'); const from = g(r, 'date_from').slice(0, 10); const days = parseInt(g(r, 'num_of_days'), 10) || 0;
    const exp = from && days ? new Date(Date.parse(from + 'T00:00:00Z') + days * 864e5).toISOString().slice(0, 10) : '';
    return { odooId: g(r, 'id'), wo, txNo: wo.split('-')[0], woType: wo.split('-')[1] || '', state: g(r, 'state'), days, from, exp, no: g(r, 'permission_number'), sadad: g(r, 'sadad_number'), amount: parseFloat(g(r, 'sadad_amount')) || 0, pub: g(r, 'publishing_code'), pdf: g(r, 'permission_doc'), renewal: g(r, 'renewal_notes'), note: g(r, 'excavation_note') }; }) };
}
function permFind(d, p) { return d.jobs.find((j) => j.cert && j.cert === p.wo) || d.jobs.find((j) => j.pipe === 'sheet' && j.txNo === p.txNo) || d.jobs.find((j) => j.permit && j.permit === p.no); }
function permPlan(d, recs) { let link = 0, make = 0, pdf = 0; recs.forEach((p) => { if (permFind(d, p)) link++; else make++; if (p.pdf) pdf++; }); return { link, make, pdf }; }
function permApplyData(d, recs, who) { // data only (no PDFs) — used by private builds at load
  const pend = []; let link = 0, make = 0; const tm = nowIso();
  for (const p of recs) { const r = permOne(d, p, who, tm); if (r.made) make++; else link++; pend.push([r.j, p]); }
  return { link, make, pend };
}
function permOne(d, p, who, tm) {
    let made = false; let j = permFind(d, p);
    if (!j) { made = true;
      j = { id: uid('t'), title: '', permit: '', permitExp: '', site: '', crewId: '', dept: 'التنفيذ', date: p.from || today(), st: 'new', hold: null, reqs: [], close: null, doneAt: null, created: tm, workType: 'excav', sec: { no: '', date: '', by: '' }, data: {}, flow: true, pipe: 'sheet', stage: 'permit', alerts: {}, log: [], gate: null, safety: { barrier: 'صبات خرسانية' }, permitType: 'اعتيادي',
        txNo: p.txNo, cert: p.wo, woType: p.woType, kind: 'أمر عمل ' + (p.woType || ''), office: 'غير محدد', notes: {}, permits: [], orphan: true };
      j.title = j.kind + ' (' + p.txNo + ')'; j.log.push({ tm, stage: 'permit', by: who, note: 'أُنشئت من تصريح أودو — أمر العمل غير موجود في شيت المعاملات' }); if (typeof flEnsureUid === 'function') flEnsureUid(j, false, d.jobs); d.jobs.push(j);
    }
    j.permits = (j.permits || []).filter((x) => x.no !== p.no).concat([{ no: p.no, sadad: p.sadad, renewal: p.renewal, len: ((j.permits || []).find((x) => x.no === p.no) || {}).len || 0, amount: p.amount, from: p.from, days: p.days, exp: p.exp, state: p.state, pub: p.pub }]);
    if (!j.permit || j.permit === p.no || (p.exp && (!j.permitExp || p.exp > j.permitExp))) { j.permit = p.no; j.permitExp = p.exp; j.permitIssued = p.from; j.permitState = p.state; }
    if (p.note) j.notes = Object.assign({}, j.notes, { coord: [j.notes && j.notes.coord, p.note].filter(Boolean).join(' · ') });
    j.log.push({ tm, stage: j.stage, by: who, note: 'تصريح ' + p.no + ' — ' + p.state + (p.exp ? ' حتى ' + p.exp : '') });
    return { j, made };
}
async function permApply(d, recs, who) {
  const tm = nowIso(); const R = permApplyData(d, recs, who); let files = 0;
  for (const [j, p] of R.pend) {
    if (p.pdf && !(j.gate && j.gate.fileId && j.gate.permitNo === p.no)) {
      try {
        const bin = atob(p.pdf.replace(/\s+/g, '')); const u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
        if (u8.length > 64 && String.fromCharCode(...u8.slice(0, 5)) === '%PDF-') {
          const f = new File([u8], 'رخصة ' + p.no + '.pdf', { type: 'application/pdf' }); const doc = await flAttachAny(j, 'رخصة الحفر', f, { stage: 'gate' });
          if (doc && doc.fileId) { j.gate = { mode: 'permit', fileId: doc.fileId, by: who, tm, permitNo: p.no }; files++; }
        }
      } catch (e) { /* bad pdf: keep the data */ }
    }
  }
  return { link: R.link, make: R.make, files };
}
const PRELOAD_PERM = null; /* private builds only: permits without their PDFs */
function permMigrate(d) {
  if (!PRELOAD_PERM || !d || !Array.isArray(d.jobs)) return d; const sig = String(PRELOAD_PERM.length) + ':' + PRELOAD_PERM.slice(-48); if (d.permGen === sig) return d;
  const R = permRecords(PRELOAD_PERM); if (R.recs) { const r = permApplyData(d, R.recs, 'استيراد النسخة'); d.permImport = { tm: new Date().toISOString(), n: R.recs.length, link: r.link, make: r.make, files: 0 }; d.permGen = sig; }
  return d;
}
SHEET_ACT['perm-import'] = () => {
  if (!canSheet()) return toast('الاستيراد لمدير المنصة ومدير المشروع.', 'err');
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.csv,text/csv';
  inp.onchange = async () => {
    const f = inp.files && inp.files[0]; if (!f) return; if (f.size > 80 * 1024 * 1024) return toast('الملف أكبر من 80 ميجابايت.', 'err');
    toast('جارٍ قراءة الملف…'); const R = permRecords(await f.text()); if (R.err) return toast(R.err, 'err'); const P = permPlan(DB, R.recs);
    openForm('استيراد ' + R.recs.length + ' تصريحاً من أودو', [{ k: 'ok', type: 'check', label: P.link + ' تُربط بمعاملات موجودة برقم أمر العمل، و' + P.make + ' أوامر عمل غير موجودة تُنشأ لها معاملات في سلة «التصاريح»، و' + P.pdf + ' ملف رخصة PDF يُرفق. أوافق.' }], async (v) => {
      if (!v.ok) return 'أكّد الموافقة أولاً.'; const r = await permApply(DB, R.recs, CUR.name); DB.permImport = Object.assign({ tm: new Date().toISOString(), src: f.name.slice(0, 80), n: R.recs.length }, r);
      audit(CUR.name, 'استيراد تصاريح أودو', r.link + ' مربوطة، ' + r.make + ' جديدة، ' + r.files + ' ملف'); UI.flPipe = 'sheet'; toast('تم: ' + r.link + ' مربوطة، ' + r.make + ' جديدة، ' + r.files + ' رخصة PDF مرفقة.');
    }, { ok: 'استيراد' });
  };
  inp.click();
};
// a note on any transaction (kept in its log, shown in the timeline)
SHEET_ACT['fl-note'] = (d) => {
  const j = DB.jobs.find((x) => x.id === d.id); if (!j || !jobCanEdit(j)) return toast('إضافة الملاحظات لمن يملك تعديل المعاملة.', 'err');
  openForm('ملاحظة على ' + (j.uid || j.txNo || j.id), [{ k: 'note', label: 'الملاحظة', type: 'textarea', wide: true }], (v) => { const n = String(v.note || '').trim(); if (n.length < 2) return 'اكتب الملاحظة.'; j.log.push({ tm: nowIso(), stage: j.stage, by: CUR.name, note: n.slice(0, 600) }); jobTouch(j); audit(CUR.name, 'ملاحظة على معاملة', (j.uid || j.id) + ': ' + n.slice(0, 80)); }, { ok: 'إضافة' });
};
