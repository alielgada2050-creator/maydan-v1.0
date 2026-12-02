// ================= 98 · work dashboard, profile export/share, staff moves, issuer/receiver support =================

// ---------- dashboard: transactions at a glance (Odoo baskets, permits, offices, engineers) ----------
function dashWork() {
  const J = jobsV().filter((j) => j.flow && j.stage !== 'closed'); if (!J.length) return '';
  const S = J.some((j) => j.pipe === 'sheet') ? FL_SHEET.filter((s) => s !== 'closed') : FL_FULL.filter((s) => s !== 'closed');
  const by = (f) => { const m = {}; J.forEach((j) => { const k = f(j) || '—'; m[k] = (m[k] || 0) + 1; }); return Object.entries(m).sort((a, b) => b[1] - a[1]); };
  const cnt = S.map((s) => [s, J.filter((j) => j.stage === s).length]); const tot = J.length;
  const pd = J.filter((j) => j.permitExp).map((j) => daysTo(j.permitExp));
  const pb = [['منتهية', pd.filter((n) => n < 0).length, 'bad'], ['خلال 5 أيام', pd.filter((n) => n >= 0 && n <= 5).length, 'bad'], ['خلال 14 يوماً', pd.filter((n) => n > 5 && n <= 14).length, 'warn'], ['سارية', pd.filter((n) => n > 14).length, 'ok']];
  const un = J.filter((j) => !j.crewId).length, hi = J.filter((j) => j.prio === 'high').length;
  const offices = by((j) => j.office).slice(0, 6), engs = by((j) => j.assignEng || (crewById(j.crewId) && crewById(j.crewId).eng && crewById(j.crewId).eng.name)).slice(0, 8); const mo = Math.max(1, ...offices.map((x) => x[1])), me = Math.max(1, ...engs.map((x) => x[1]));
  return html`<section class="card dwork" aria-label="المعاملات في لمحة">
    <div class="row between" style="gap:8px;flex-wrap:wrap"><div><h2 style="font-size:20px;margin:0">المعاملات المفتوحة <span class="dw-n">${tot}</span></h2><p class="t-mut" style="margin:2px 0 0;font-size:13px">توزيعها على السلات — اضغط أي سلة لفتحها في لوحة المعاملات.</p></div>
      <div class="row" style="gap:6px"><span class="dw-chip warn">${un} غير مُسندة</span><span class="dw-chip bad">${hi} أولوية مرتفعة</span><button class="btn sm" type="button" data-act="nav" data-v="flow">لوحة المعاملات</button></div></div>
    <div class="dw-pipe" role="list" style="--n:${cnt.length}">${cnt.map(([s, n]) => html`<button type="button" role="listitem" class="dw-st" data-act="dw-stage" data-k="${s}" style="--sc:${FL_COLORS[s]};--w:${Math.max(4, Math.round((n / tot) * 100))}" title="${FL_STAGES[s][0]}: ${n}"><b>${n}</b><span>${FL_STAGES[s][0]}</span><i aria-hidden="true"></i></button>`)}</div>
    <div class="dw-grid">
      <div class="dw-box"><h3>الرخص</h3><ul class="dw-perm">${pb.map(([l, n, c]) => html`<li class="dw-${c}"><b>${n}</b><span>${l}</span></li>`)}</ul><button class="btn sm ghost" type="button" data-act="nav" data-v="permits">تقرير الرخص الحرجة</button></div>
      <div class="dw-box"><h3>حسب المكتب</h3><ul class="dw-bars">${offices.map(([k, n]) => html`<li><span>${k}</span><i style="--w:${Math.round((n / mo) * 100)}" aria-hidden="true"></i><b>${n}</b></li>`)}</ul></div>
      <div class="dw-box"><h3>حسب المهندس</h3><ul class="dw-bars">${engs.map(([k, n]) => html`<li><span>${k}</span><i style="--w:${Math.round((n / me) * 100)}" aria-hidden="true"></i><b>${n}</b></li>`)}</ul></div>
    </div></section>`;
}

// ---------- profile export: choose sections, print/PDF, share by WhatsApp or e-mail (with files where the device allows) ----------
function profileDoc(e, v) {
  const l = empLink(e); const esc = (x) => String(x == null ? '' : x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const row = (k, x) => (x ? '<tr><th>' + esc(k) + '</th><td>' + esc(x) + '</td></tr>' : '');
  let h = '<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>' + esc(e.name) + '</title><style>body{font-family:Tajawal,Segoe UI,Arial,sans-serif;margin:28px;color:#0F172A}h1{margin:0;font-size:24px}h2{font-size:16px;margin:22px 0 8px;border-bottom:2px solid #0F172A;padding-bottom:4px}table{width:100%;border-collapse:collapse;font-size:13px}th,td{border:1px solid #CBD5E1;padding:6px 8px;text-align:start}th{background:#F1F5F9;width:34%}.bad{color:#B91C1C;font-weight:700}.warn{color:#B45309;font-weight:700}.ok{color:#15803D}.head{display:flex;gap:16px;align-items:center}.ph{width:92px;height:92px;border-radius:16px;object-fit:cover;border:2px solid #0F172A}small{color:#64748B}@media print{body{margin:12mm}}</style></head><body>';
  h += '<div class="head">' + (v.photoUrl ? '<img class="ph" src="' + v.photoUrl + '" alt="">' : '') + '<div><h1>' + esc(e.name) + '</h1><div>' + esc([e.job, DEPTS[deptOf(e)], COMPANY[e.company]].filter(Boolean).join(' · ')) + '</div><small>' + esc((cfg().brand && cfg().brand.company) || '') + ' — ' + esc(today()) + '</small></div></div>';
  if (v.data) h += '<h2>البيانات الأساسية</h2><table>' + row('رقم الإقامة', v.iqFull ? e.iqama : maskIqama(e.iqama)) + row('الرقم الوظيفي', e.empNo) + row('الجنسية', e.nat) + row('الفرع', e.branch || (l && l.crew.branch)) + row('القسم', DEPTS[deptOf(e)]) + row('المهندس المسؤول', empEngineer(e)) + row('الفرقة', l ? l.crew.id + ' — ' + l.role : '') + row('الجوال', v.phone ? e.phone : '') + '</table>';
  if (v.auth && e.auth) { const A = e.auth; h += '<h2>بطاقة التفويض — الكهرباء السعودية</h2><table>' + row('نوع التعميد', A.type) + row('المستوى', A.level) + row('الشبكة', A.net) + row('التصاريح', A.permits) + row('فرع البطاقة', A.cardBranch) + row('أرقام الأقفال', A.locks) + row('الاسم بالإنجليزية', A.en) + '</table>'; }
  if (v.certs && (e.certs || []).length) h += '<h2>الشهادات والدورات</h2><table><tr><th>الدورة</th><th>تاريخ الانتهاء</th><th>الحالة</th></tr>' + e.certs.slice().sort((a, b) => (a.exp || '').localeCompare(b.exp || '')).map((c) => { const s = certState(c); return '<tr><td>' + esc(certLabel(c.code)) + '</td><td>' + esc(c.exp || '—') + '</td><td class="' + s.lvl + '">' + esc(s.t) + '</td></tr>'; }).join('') + '</table>';
  if (v.docs) { const D = FL_CARD_DOCS.map((t) => [t, empDocState(e, t)]).filter(([, x]) => x.lvl !== 'na'); if (D.length) h += '<h2>المستندات والكروت</h2><table><tr><th>المستند</th><th>الانتهاء</th><th>الحالة</th></tr>' + D.map(([t, x]) => '<tr><td>' + esc(t) + '</td><td>' + esc((x.d && x.d.exp) || '—') + '</td><td class="' + (x.lvl === 'miss' ? 'bad' : x.lvl) + '">' + (x.lvl === 'miss' ? 'غير مرفق' : x.lvl === 'bad' ? 'منتهي' : x.lvl === 'warn' ? 'قريب الانتهاء' : 'ساري') + '</td></tr>').join('') + '</table>'; }
  return h + '</body></html>';
}
function profileText(e, v) {
  const l = empLink(e); const L = ['ملف: ' + e.name, [e.job, DEPTS[deptOf(e)]].filter(Boolean).join(' · ')];
  if (v.data) L.push('الإقامة: ' + (v.iqFull ? e.iqama : maskIqama(e.iqama)), e.empNo ? 'الرقم الوظيفي: ' + e.empNo : '', l ? 'الفرقة: ' + l.crew.id + ' (' + l.role + ')' : '', empEngineer(e) ? 'المهندس المسؤول: ' + empEngineer(e) : '');
  if (v.auth && e.auth) L.push('التفويض: ' + e.auth.type + (e.auth.level ? ' · ' + e.auth.level : '') + (e.auth.locks ? ' · أقفال ' + e.auth.locks : ''));
  if (v.certs && (e.certs || []).length) { L.push('الشهادات:'); e.certs.forEach((c) => L.push('• ' + certLabel(c.code) + ' — ' + (c.exp || '—') + ' (' + certState(c).t + ')')); }
  if (v.docs) FL_CARD_DOCS.forEach((t) => { const x = empDocState(e, t); if (x.lvl !== 'na') L.push('• ' + t + ': ' + (x.lvl === 'miss' ? 'غير مرفق' : (x.d && x.d.exp) || 'مرفق')); });
  return L.filter(Boolean).join('\n');
}
async function profileFiles(e, v) {
  const out = []; const add = async (fid, name) => { if (!fid) return; try { const b = await fileGet(fid); if (b && b.size) out.push(new File([b], safeName(name), { type: b.type || 'application/octet-stream' })); } catch (err) { /* skip */ } };
  if (v.files) { for (const [t, d] of Object.entries(e.docs || {})) if (d && d.fileId) await add(d.fileId, e.name + ' - ' + t + '.' + (/(pdf)/.test(d.fileName || '') ? 'pdf' : 'jpg')); for (const c of e.certs || []) if (c.fileId) await add(c.fileId, e.name + ' - ' + certLabel(c.code) + (c.fileName && /\.pdf$/i.test(c.fileName) ? '.pdf' : '.jpg')); }
  return out;
}
function profileExport(id) {
  const e = empById(id); if (!e) return; if (PF) profileClose();
  const full = canSearch();
  openForm('تصدير ومشاركة ملف ' + e.name, [
    { k: 'data', type: 'check', label: 'البيانات الأساسية (الفرقة، القسم، المهندس)', val: true }, { k: 'certs', type: 'check', label: 'الشهادات والدورات', val: true },
    { k: 'docs', type: 'check', label: 'المستندات والكروت (الحالة والانتهاء)', val: true }, { k: 'auth', type: 'check', label: 'بطاقة التفويض A5/C5', val: !!e.auth },
    { k: 'files', type: 'check', label: 'إرفاق صور الكروت والشهادات المحفوظة (عند المشاركة)', val: false }, { k: 'photo', type: 'check', label: 'الصورة الشخصية في الملف', val: true },
    { k: 'phone', type: 'check', label: 'رقم الجوال', val: false }].concat(full ? [{ k: 'iqFull', type: 'check', label: 'رقم الإقامة كاملاً (بدون إخفاء)', val: false }] : []).concat([
    { k: 'how', label: 'الإرسال', type: 'select', val: 'share', opts: [['share', 'مشاركة (واتساب، البريد، Drive…) من الجهاز'], ['wa', 'واتساب — نص الملف'], ['mail', 'البريد الإلكتروني — نص الملف'], ['print', 'طباعة / حفظ PDF']] },
    { k: 'to', label: 'جوال أو بريد المستلم (اختياري)', ltr: true, ph: '05xxxxxxxx أو name@mail.com' }]),
  async (v) => {
    if (!v.data && !v.certs && !v.docs && !v.auth) return 'اختر قسماً واحداً على الأقل.';
    const ph = (e.docs || {})[PHOTO_DOC]; if (v.photo && ph && ph.fileId) { try { const b = await fileGet(ph.fileId); if (b) v.photoUrl = await new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => res(''); r.readAsDataURL(b); }); } catch (err) { /* none */ } }
    const txt = profileText(e, v); const to = String(v.to || '').trim(); audit(CUR.name, 'تصدير ملف موظف', e.name + ' · ' + v.how);
    if (v.how === 'print') { const w = window.open('', '_blank'); if (!w) return 'اسمح بالنوافذ المنبثقة للطباعة.'; w.document.write(profileDoc(e, v)); w.document.close(); setTimeout(() => { try { w.print(); } catch (err) { /* manual */ } }, 400); return; }
    if (v.how === 'wa') { const dg = to.replace(/\D/g, ''); const num = /^05\d{8}$/.test(dg) ? '966' + dg.slice(1) : /^9665\d{8}$/.test(dg) ? dg : ''; window.open(wa(num, txt), '_blank', 'noopener'); return; }
    if (v.how === 'mail') { location.href = 'mailto:' + (/@/.test(to) ? encodeURIComponent(to) : '') + '?subject=' + encodeURIComponent('ملف ' + e.name) + '&body=' + encodeURIComponent(txt); return; }
    const html = new File([profileDoc(e, v)], 'ملف ' + safeName(e.name) + '.html', { type: 'text/html' }); const files = [html].concat(await profileFiles(e, v));
    if (navigator.canShare && navigator.share && navigator.canShare({ files })) { try { await navigator.share({ title: 'ملف ' + e.name, text: txt, files }); } catch (err) { /* cancelled */ } return; }
    files.forEach((f, i) => setTimeout(() => download(f, f.name), i * 250)); toast('هذا المتصفح لا يدعم المشاركة المباشرة: نُزّلت الملفات لترفقها في واتساب أو البريد.');
  }, { ok: 'تصدير' });
}

// ---------- staff moves: department / branch / engineer, one or many ----------
function staffMove(ids) {
  const E = ids.map(empById).filter(Boolean).filter(cardEditable); if (!E.length) return toast('لا تملك تعديل الموظفين المحددين.', 'err');
  openForm('نقل ' + (E.length === 1 ? E[0].name : E.length + ' موظفين'), [
    { k: 'dept', label: 'القسم', type: 'select', val: '', opts: [['', '— بدون تغيير']].concat(Object.keys(DEPTS).map((k) => [k, DEPTS[k]])) },
    { k: 'branch', label: 'الفرع', type: 'select', val: '', opts: [['', '— بدون تغيير']].concat(DB.branches.map((b) => [b, b])) },
    { k: 'engName', label: 'المهندس المسؤول', type: 'combo', opts: engineerNames(), val: '', ph: 'اتركه فارغاً بدون تغيير' },
    { k: 'note', label: 'سبب النقل', type: 'textarea' }], (v) => {
    if (!v.dept && !v.branch && !String(v.engName || '').trim()) return 'اختر قسماً أو فرعاً أو مهندساً.';
    const tm = nowIso();
    E.forEach((e) => { const from = [DEPTS[deptOf(e)], e.branch, empEngineer(e)].filter(Boolean).join(' / ');
      if (DEPTS[v.dept]) e.dept = v.dept; if (v.branch) e.branch = v.branch; if (String(v.engName || '').trim()) e.engName = v.engName.trim().slice(0, 80);
      e.moves = (e.moves || []).concat([{ tm, by: CUR.name, from, to: [DEPTS[deptOf(e)], e.branch, empEngineer(e)].filter(Boolean).join(' / '), note: String(v.note || '').trim().slice(0, 300) }]).slice(-20); });
    audit(CUR.name, 'نقل موظفين', E.length + ' → ' + [DEPTS[v.dept], v.branch, v.engName].filter(Boolean).join(' / ')); UI.orgSel = []; toast('نُقل ' + E.length + ' موظف.');
  }, { ok: 'نقل' });
}
function orgPeople() {
  const df = UI.orgD || '', en = UI.orgE || ''; const q = UI.orgQ || '';
  const E = (DB.employees || []).filter(empInScope).filter((e) => (!df || deptOf(e) === df) && (!en || (empEngineer(e) || '— بدون مهندس مسؤول') === en) && (!q || srchHit(q, [['n', e.name], ['i', e.iqama], ['j', e.job]])));
  const sel = new Set(UI.orgSel || []); const page = E.slice(0, 80);
  return html`<section class="card orgpeople"><div class="row between" style="gap:8px;flex-wrap:wrap"><div><h2 style="font-size:20px;margin:0">الموظفون${en ? ' — ' + en : ''}${df ? ' — ' + DEPTS[df] : ''}</h2><p class="t-mut" style="margin:2px 0 0;font-size:13px">${E.length.toLocaleString('ar-SA')} موظف. حدّد ثم انقل بين الأقسام والفروع والمهندسين.</p></div>
    <div class="row" style="gap:6px">${['admin', 'hr', 'pm'].includes(CUR.role) ? html`<button class="btn sm" type="button" data-act="emp-add">+ موظف</button>` : ''}<button class="btn sm pri" type="button" data-act="org-move" ${sel.size ? '' : 'disabled'}>نقل المحددين (${sel.size})</button>${en ? html`<button class="btn sm ghost" type="button" data-act="org-e" data-v="">كل المهندسين</button>` : ''}</div></div>
    <div class="tblw"><table class="tbl"><thead><tr><th><input type="checkbox" data-change="org-all" aria-label="تحديد الكل" ${page.length && page.every((e) => sel.has(e.id)) ? 'checked' : ''}></th><th>الموظف</th><th>المهنة</th><th>القسم</th><th>الفرع</th><th>المهندس المسؤول</th><th></th></tr></thead><tbody>
    ${page.map((e) => html`<tr><td><input type="checkbox" data-change="org-pick" data-id="${e.id}" aria-label="تحديد ${e.name}" ${sel.has(e.id) ? 'checked' : ''}></td><td><button type="button" class="lnk" data-act="pf-open" data-id="${e.id}">${e.name}</button></td><td>${e.job || '—'}</td><td>${DEPTS[deptOf(e)]}${e.dept ? '' : html` <small class="t-mut">(تلقائي)</small>`}</td><td>${e.branch || '—'}</td><td>${empEngineer(e) || '—'}</td><td><button class="btn sm" type="button" data-act="org-move1" data-id="${e.id}">نقل</button></td></tr>`)}</tbody></table></div>
    ${E.length > 80 ? html`<p class="t-mut">يعرض أول 80 — ضيّق بالقسم أو المهندس أو البحث.</p>` : ''}</section>`;
}

// ---------- support requests: an engineer short of a permit issuer / receiver asks for one ----------
const SUP_KIND = { issuer: 'مصدر تصاريح (Issuer)', receiver: 'مستلم تصاريح (Receiver)' };
function authCandidates(kind) {
  const re = kind === 'issuer' ? /issu|مصدر|PTW/i : /receiv|مستلم|LOA/i;
  return (DB.employees || []).filter((e) => (e.auth && (re.test(e.auth.permits || '') || re.test(e.auth.type || ''))) || (e.authCat && re.test(e.authCat)) || (kind === 'issuer' ? e.authCat === 'issuer' : e.authCat === 'receiver'))
    .map((e) => { const l = empLink(e); return [e.id, e.name + ' — ' + (e.auth ? e.auth.type + ' ' + (e.auth.level || '') : '') + (l ? ' · ' + l.crew.id : '') + (empEngineer(e) ? ' · م. ' + normName(empEngineer(e)) : '')]; });
}
function supportPanel() {
  const R = (DB.supportReqs || []).slice().sort((a, b) => b.tm.localeCompare(a.tm)); const open = R.filter((r) => r.st === 'open');
  return html`<section class="card orgsupport"><div class="row between" style="gap:8px;flex-wrap:wrap"><div><h2 style="font-size:20px;margin:0">طلبات الدعم: مصدر / مستلم</h2><p class="t-mut" style="margin:2px 0 0;font-size:13px">المهندس الذي ينقصه مصدر أو مستلم تصاريح يطلب دعماً، ويختار مدير المشروع أو مهندس آخر شخصاً مؤهلاً.</p></div>
    ${can('edit') || ['pm', 'admin'].includes(CUR.role) ? html`<button class="btn sm pri" type="button" data-act="sup-req-new">+ طلب دعم</button>` : ''}</div>
    ${R.length ? html`<ul class="supl">${R.slice(0, 20).map((r) => html`<li class="${r.st}"><div><b>${SUP_KIND[r.kind]}</b> · ${r.by} <span class="t-mut">· ${fmtD(r.date)}${r.site ? ' · ' + r.site : ''}</span>${r.note ? html`<p>${r.note}</p>` : ''}${r.st === 'done' ? html`<p class="ok">أُسند: <b>${r.person}</b> — بواسطة ${r.doneBy}</p>` : r.st === 'no' ? html`<p class="t-mut">اعتُذر: ${r.reason || ''}</p>` : ''}</div>
      ${r.st === 'open' && ['admin', 'pm', 'eng'].includes(CUR.role) ? html`<div class="row" style="gap:6px"><button class="btn sm pri" type="button" data-act="sup-req-fill" data-id="${r.id}">إسناد شخص</button><button class="btn sm ghost" type="button" data-act="sup-req-no" data-id="${r.id}">اعتذار</button></div>` : html`<span class="pill ${r.st === 'done' ? 'ok' : r.st === 'open' ? 'warn' : 'mutp'}">${r.st === 'done' ? 'مُسند' : r.st === 'open' ? 'مفتوح' : 'مغلق'}</span>`}</li>`)}</ul>` : html`<p class="t-mut">لا توجد طلبات${open.length ? '' : ' مفتوحة'}.</p>`}</section>`;
}
const WORK_ACT = {
  'dw-stage': (d) => { UI.flPipe = FL_SHEET.includes(d.k) ? 'sheet' : 'field'; UI.view = 'flow'; render(); setTimeout(() => { const c = document.querySelector('.board .col[data-k="' + d.k + '"]'); if (c) c.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); }, 60); },
  'pf-export': (d) => profileExport(d.id),
  'org-move': () => staffMove(UI.orgSel || []),
  'org-move1': (d) => staffMove([d.id]),
  'org-e': (d) => { UI.orgE = d.v || ''; UI.orgSel = []; render(); },
  'sup-req-new': () => openForm('طلب دعم مصدر / مستلم', [{ k: 'kind', label: 'المطلوب', type: 'select', opts: Object.entries(SUP_KIND), val: 'issuer' }, { k: 'date', label: 'تاريخ الحاجة', type: 'date', val: today() }, { k: 'site', label: 'الموقع / المعاملة', ph: 'رقم المعاملة أو الحي' }, { k: 'note', label: 'تفاصيل', type: 'textarea' }], (v) => {
    if (!validDate(v.date)) return 'اختر التاريخ.'; const r = { id: uid('sr'), kind: v.kind, date: v.date, site: String(v.site || '').trim().slice(0, 80), note: String(v.note || '').trim().slice(0, 400), by: CUR.name, byId: CUR.id, tm: nowIso(), st: 'open' };
    DB.supportReqs = (DB.supportReqs || []).concat([r]); notifyPeople('support', DB.users.filter((u) => ['pm', 'admin', 'eng'].includes(u.role) && u.id !== CUR.id && u.active !== false).map((u) => ({ name: u.name, phone: u.phone, uid: u.id })), 'طلب دعم: ' + SUP_KIND[r.kind] + ' — ' + CUR.name, [r.date, r.site, r.note].filter(Boolean).join(' · '));
    audit(CUR.name, 'طلب دعم', SUP_KIND[r.kind]); toast('أُرسل الطلب لمدير المشروع والمهندسين.');
  }, { ok: 'إرسال' }),
  'sup-req-fill': (d) => { const r = (DB.supportReqs || []).find((x) => x.id === d.id); if (!r) return; const C = authCandidates(r.kind);
    openForm('إسناد ' + SUP_KIND[r.kind] + ' لـ ' + r.by, [C.length ? { k: 'emp', label: 'من المؤهلين في السجل (' + C.length + ')', type: 'select', opts: [['', '— اختر —']].concat(C), val: '', wide: true } : null, { k: 'name', label: 'أو اكتب الاسم', type: 'combo', opts: engineerNames(), val: '' }].filter(Boolean), (v) => {
      const e = v.emp && empById(v.emp); const n = e ? e.name : String(v.name || '').trim(); if (!n) return 'اختر الشخص.'; Object.assign(r, { st: 'done', person: n, personId: e ? e.id : '', doneBy: CUR.name, doneTm: nowIso() });
      const u = DB.users.find((x) => x.id === r.byId); if (u) notifyPeople('support', [{ name: u.name, phone: u.phone, uid: u.id }], 'تم إسناد ' + SUP_KIND[r.kind], n + ' — ' + r.date + (r.site ? ' · ' + r.site : ''));
      audit(CUR.name, 'إسناد دعم', SUP_KIND[r.kind] + ' → ' + n); toast('أُسند ' + n + ' وأُبلغ ' + r.by + '.');
    }, { ok: 'إسناد' }); },
  'sup-req-no': (d) => { const r = (DB.supportReqs || []).find((x) => x.id === d.id); if (!r) return; openForm('اعتذار عن الطلب', [{ k: 'reason', label: 'السبب', type: 'textarea' }], (v) => { Object.assign(r, { st: 'no', reason: String(v.reason || '').trim().slice(0, 200), doneBy: CUR.name }); audit(CUR.name, 'اعتذار عن طلب دعم', r.by); }, { ok: 'حفظ' }); },
};
function workChange(k, el) {
  if (k === 'org-pick') { const s = new Set(UI.orgSel || []); if (el.checked) s.add(el.dataset.id); else s.delete(el.dataset.id); UI.orgSel = [...s]; render(); return true; }
  if (k === 'org-all') { const ids = [...document.querySelectorAll('[data-change="org-pick"]')].map((x) => x.dataset.id); UI.orgSel = el.checked ? ids : []; render(); return true; }
  return false;
}
