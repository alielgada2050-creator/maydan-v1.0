// ================= 99 · crew operations: loans between crews, crew dossier for the consultant, card gallery =================
// Loans (إعارة): a worker, a unit with its driver, or a supervisor goes to another crew until a date, then back.
//   request  → by the borrowing crew's supervisor/engineer (or PM/admin)
//   approve  → by the lending crew's engineer, or PM/admin/ops — the move happens on approval
//   return   → either engineer or PM/admin; overdue loans alert both engineers daily
const LOAN_KIND = { worker: 'عامل / فني', eq: 'معدة مع سائقها', sup: 'مراقب' };
const LOAN_ST = { req: ['بانتظار الموافقة', 'warn'], on: ['معار', 'ok'], back: ['أُعيد', 'mutp'], no: ['مرفوض', 'bad'] };
const loanBoss = () => CUR && ['admin', 'pm'].includes(CUR.role);
const crewEngIs = (c) => !!(c && c.eng && CUR && personIs(c.eng, CUR));
const crewSupIs = (c) => !!(c && c.sup && CUR && personIs(c.sup, CUR));
function loanItems(c, kind) {
  if (!c) return [];
  if (kind === 'eq') return (c.eq || []).filter((u) => !u.loan).map((u) => [String(u.id), u.kind + ' ' + u.code + (u.driver ? ' — ' + u.driver.name : ' — بدون سائق')]);
  if (kind === 'sup') return c.sup && c.sup.name && !c.supOut ? [['sup', c.sup.name + ' (' + supTag(c) + ')']] : [];
  return (c.workers || []).filter((w) => !w.loan).map((w) => [String(w.id), w.name + ' — ' + (w.role || 'عامل')]);
}
function loanDo(L) {
  const src = crewById(L.from), dst = crewById(L.to); if (!src || !dst) return 'الفرقة غير موجودة.';
  const tag = { id: L.id, from: src.id, until: L.until };
  if (L.kind === 'eq') { const i = src.eq.findIndex((u) => String(u.id) === String(L.item)); if (i < 0) return 'المعدة لم تعد في الفرقة.'; const u = src.eq.splice(i, 1)[0]; u.loan = tag; dst.eq.push(u); L.label = u.kind + ' ' + u.code; }
  else if (L.kind === 'sup') { if (!src.sup || src.supOut) return 'المراقب غير متاح.'; dst.workers.push({ id: uid('w'), name: src.sup.name, role: 'مراقب معار', phone: src.sup.phone, iqama: src.sup.iqama, empId: src.sup.empId, dyna: null, loan: tag }); src.supOut = { to: dst.id, until: L.until, loan: L.id }; L.label = src.sup.name; }
  else { const i = src.workers.findIndex((w) => String(w.id) === String(L.item)); if (i < 0) return 'العامل لم يعد في الفرقة.'; const w = src.workers.splice(i, 1)[0]; w.loan = tag; dst.workers.push(w); L.label = w.name; }
  L.st = 'on'; L.onTm = nowIso(); L.onBy = CUR.name; return '';
}
function loanBack(L) {
  const src = crewById(L.from), dst = crewById(L.to); if (!src || !dst) return 'الفرقة غير موجودة.';
  if (L.kind === 'eq') { const i = dst.eq.findIndex((u) => u.loan && u.loan.id === L.id); if (i >= 0) { const u = dst.eq.splice(i, 1)[0]; delete u.loan; src.eq.push(u); } }
  else { const i = dst.workers.findIndex((w) => w.loan && w.loan.id === L.id); if (i >= 0) { const w = dst.workers.splice(i, 1)[0]; if (L.kind === 'sup') delete src.supOut; else { delete w.loan; src.workers.push(w); } } else if (L.kind === 'sup') delete src.supOut; }
  L.st = 'back'; L.backTm = nowIso(); L.backBy = CUR.name; return '';
}
const loanPeople = (L) => [crewById(L.from), crewById(L.to)].filter(Boolean).flatMap((c) => crewPeople(c));
function loanTick() {
  const td = today(); if (DB.loanTick === td) return 0; DB.loanTick = td; let n = 0;
  (DB.loans || []).filter((L) => L.st === 'on' && L.until && L.until < td).forEach((L) => { notifyPeople('loan', loanPeople(L), 'انتهت مدة الإعارة: ' + L.label, 'من ' + L.from + ' إلى ' + L.to + ' — كان يجب الإرجاع ' + L.until); n++; });
  return n;
}
function loanAlerts(add) { const td = today(); (DB.loans || []).filter((L) => L.st === 'on' && L.until && L.until < td).forEach((L) => add('bad', 'إعارة متأخرة: ' + L.label, L.from + ' ← ' + L.to + ' — موعد الإرجاع ' + L.until, { crew: L.to })); }
function loanPanel(c) {
  const L = (DB.loans || []).filter((x) => (x.from === c.id || x.to === c.id) && (x.st === 'req' || x.st === 'on')); const canReq = loanBoss() || crewEngIs(c) || crewSupIs(c);
  if (!L.length && !canReq) return '';
  return html`<div class="card loanbox"><div class="row between" style="gap:8px;flex-wrap:wrap"><div><h2 style="font-size:17px;margin:0">الإعارة بين الفرق</h2><p class="t-mut" style="margin:2px 0 0;font-size:12.5px">استعارة عامل أو معدة أو مراقب من فرقة أخرى حتى تاريخ محدد، بموافقة مهندس الفرقة المُعيرة.</p></div>
    ${canReq ? html`<button class="btn sm pri" type="button" data-act="loan-new" data-id="${c.id}">+ طلب إعارة لهذه الفرقة</button>` : ''}</div>
    ${L.length ? html`<ul class="loanl">${L.map((x) => { const inC = x.to === c.id; const src = crewById(x.from); const canOk = x.st === 'req' && (loanBoss() || crewEngIs(src)); const canBack = x.st === 'on' && (loanBoss() || crewEngIs(src) || crewEngIs(crewById(x.to)));
      return html`<li class="${x.until && x.until < today() && x.st === 'on' ? 'late' : ''}"><span class="pill ${LOAN_ST[x.st][1]}">${LOAN_ST[x.st][0]}</span><div><b>${LOAN_KIND[x.kind]}: ${x.label || '—'}</b><small>${inC ? 'مستعار من ' + x.from : 'مُعار إلى ' + x.to} · حتى ${x.until || '—'} · طلب ${x.by}${x.note ? ' · ' + x.note : ''}</small></div>
        <span class="row" style="gap:6px">${canOk ? html`<button class="btn sm pri" type="button" data-act="loan-ok" data-id="${x.id}">موافقة</button><button class="btn sm ghost" type="button" data-act="loan-no" data-id="${x.id}">رفض</button>` : ''}${canBack ? html`<button class="btn sm" type="button" data-act="loan-back" data-id="${x.id}">إرجاع الآن</button>` : ''}</span></li>`; })}</ul>` : ''}</div>`;
}
function loanBadge(x) { return x && x.loan ? html`<span class="pill warn" title="إعارة">معار من ${x.loan.from}${x.loan.until ? ' حتى ' + x.loan.until : ''}</span>` : ''; }

// ---------- person profile from any crew list (worker, driver, supervisor) ----------
function personEmp(p) { return (p && ((p.empId && empById(p.empId)) || empByIqama(p.iqama))) || null; }
function personTmp(c, p, role) { return { id: 'tmp-' + (p.id || p.iqama || p.name), name: p.name || '—', iqama: p.iqama || '', job: p.role || p.job || role || '', phone: p.phone || '', docs: p.docs || {}, branch: c.branch || '', tmp: true }; }

// certificate / card status chip next to every person in a crew — opens the profile where certificates are added and edited
function certChip(c, p, k, id) {
  const e = personEmp(p); if (!e) return html`<button type="button" class="cchip cc-na" data-act="pf-person" data-crew="${c.id}" data-k="${k}" data-id="${id || ''}">غير مسجل</button>`;
  const s = certSum(e); const D = FL_CARD_DOCS.map((t) => empDocState(e, t)).filter((x) => x.lvl !== 'na'); const bad = s.bad + D.filter((x) => x.lvl === 'bad' || x.lvl === 'miss').length, warn = s.warn + D.filter((x) => x.lvl === 'warn').length;
  return html`<button type="button" class="cchip ${bad ? 'cc-bad' : warn ? 'cc-warn' : 'cc-ok'}" data-act="pf-person" data-crew="${c.id}" data-k="${k}" data-id="${id || ''}" title="الشهادات والكروت">${bad ? bad + ' منتهية/ناقصة' : warn ? warn + ' قريبة الانتهاء' : 'الشهادات سارية'}</button>`;
}

// ---------- crew dossier for the consultant / supervising authority ----------
async function imgData(fid, max) {
  try { const b = await fileGet(fid); if (!b || !/^image\//.test(b.type || '')) return ''; const u = URL.createObjectURL(b); const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = u; });
    const k = Math.min(1, max / Math.max(im.width, im.height)); const cv = document.createElement('canvas'); cv.width = Math.round(im.width * k); cv.height = Math.round(im.height * k); cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height); URL.revokeObjectURL(u); return cv.toDataURL('image/jpeg', 0.72); } catch (e) { return ''; }
}
async function crewDossier(c, v) {
  const esc = (x) => String(x == null ? '' : x).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
  const iq = (x) => (v.iqFull ? x : maskIqama(x)) || '—';
  const people = [[c.eng, 'المهندس'], [c.sup, 'المراقب']].concat((c.workers || []).map((w) => [w, w.role || 'عامل']), (c.eq || []).filter((u) => u.driver).map((u) => [u.driver, 'سائق ' + u.kind + ' ' + u.code])).filter(([p]) => p && p.name);
  let h = '<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ملف الفرقة ' + esc(c.id) + '</title><style>body{font-family:Tajawal,Segoe UI,Arial,sans-serif;margin:24px;color:#0F172A;line-height:1.6}h1{margin:0;font-size:22px}h2{font-size:16px;margin:24px 0 8px;border-bottom:2px solid #0F172A;padding-bottom:4px}table{width:100%;border-collapse:collapse;font-size:13px}th,td{border:1px solid #CBD5E1;padding:6px 8px;text-align:start;vertical-align:top}th{background:#F1F5F9}.bad{color:#B91C1C;font-weight:700}.warn{color:#B45309;font-weight:700}.ok{color:#15803D}.head{border:1px solid #CBD5E1;border-radius:12px;padding:14px 16px;display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap}.p{border:1px solid #E2E8F0;border-radius:12px;padding:12px;margin:10px 0;page-break-inside:avoid}.p header{display:flex;gap:12px;align-items:center}.p header img{width:64px;height:64px;border-radius:10px;object-fit:cover}.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:8px;margin-top:8px}.cards figure{margin:0;border:1px solid #E2E8F0;border-radius:8px;overflow:hidden}.cards img{width:100%;display:block}.cards figcaption{font-size:12px;padding:4px 8px;background:#F8FAFC}small{color:#475569}@media print{body{margin:10mm}}</style></head><body>';
  h += '<div class="head"><div><h1>ملف الفرقة ' + esc(c.id) + ' — ' + esc(c.name) + '</h1><small>' + esc([TYPES[c.type] ? TYPES[c.type][0] : '', c.branch, c.site].filter(Boolean).join(' · ')) + '</small></div><div><b>' + esc((cfg().brand && cfg().brand.company) || '') + '</b><br><small>أُعد ' + esc(today()) + ' بواسطة ' + esc(CUR.name) + (v.to ? ' — إلى: ' + esc(v.to) : '') + '</small></div></div>';
  h += '<h2>الأفراد (' + people.length + ')</h2><table><tr><th>#</th><th>الاسم</th><th>الدور</th><th>رقم الإقامة</th><th>الشهادات</th><th>المستندات</th></tr>';
  people.forEach(([p, role], i) => { const e = personEmp(p); const s = e ? certSum(e) : null; const D = e ? FL_CARD_DOCS.map((t) => [t, empDocState(e, t)]).filter(([, x]) => x.lvl !== 'na') : [];
    h += '<tr><td>' + (i + 1) + '</td><td>' + esc(p.name) + '</td><td>' + esc(role) + (p.loan ? ' <small>(معار من ' + esc(p.loan.from) + ')</small>' : '') + '</td><td>' + esc(iq(p.iqama || (e && e.iqama))) + '</td><td>' + (s && s.n ? '<span class="' + certLvl(s) + '">' + s.ok + ' سارية من ' + s.n + (s.bad ? ' · ' + s.bad + ' منتهية' : '') + '</span>' : '—') + '</td><td>' + (D.length ? D.map(([t, x]) => '<span class="' + (x.lvl === 'miss' ? 'bad' : x.lvl) + '">' + esc(t) + '</span>').join('، ') : '—') + '</td></tr>'; });
  h += '</table>';
  if (v.eq && (c.eq || []).length) h += '<h2>المعدات (' + c.eq.length + ')</h2><table><tr><th>المعدة</th><th>اللوحة / الرقم</th><th>رقم الاستمارة</th><th>انتهاء الاستمارة</th><th>السائق</th><th>الحالة</th></tr>' + c.eq.map((u) => '<tr><td>' + esc(u.kind) + '</td><td>' + esc(u.code) + '</td><td>' + esc(u.regNo || '—') + '</td><td>' + esc(u.regExp || '—') + '</td><td>' + esc(u.driver ? u.driver.name : 'بدون سائق') + '</td><td>' + esc(ST[u.st] ? ST[u.st][0] : '') + '</td></tr>').join('') + '</table>';
  if (v.cards) {
    h += '<h2>الكروت والشهادات المرفقة</h2>'; let n = 0;
    for (const [p, role] of people) {
      const e = personEmp(p); const docs = Object.entries((e && e.docs) || p.docs || {}).filter(([, d]) => d && d.fileId); const certs = ((e && e.certs) || []).filter((x) => x.fileId); if (!docs.length && !certs.length) continue;
      let cards = ''; for (const [t, d] of docs.slice(0, 8)) { const src = await imgData(d.fileId, 1000); if (src) { cards += '<figure><img src="' + src + '" alt=""><figcaption>' + esc(t) + (d.exp ? ' — حتى ' + esc(d.exp) : '') + '</figcaption></figure>'; n++; } }
      for (const x of certs.slice(0, 8)) { const src = await imgData(x.fileId, 1000); if (src) { cards += '<figure><img src="' + src + '" alt=""><figcaption>' + esc(certLabel(x.code)) + ' — حتى ' + esc(x.exp || '—') + '</figcaption></figure>'; n++; } }
      if (cards) { const ph = e && (e.docs || {})[PHOTO_DOC]; const pp = ph && ph.fileId ? await imgData(ph.fileId, 200) : ''; h += '<section class="p"><header>' + (pp ? '<img src="' + pp + '" alt="">' : '') + '<div><b>' + esc(p.name) + '</b><br><small>' + esc(role) + ' · ' + esc(iq(p.iqama || (e && e.iqama))) + '</small></div></header><div class="cards">' + cards + '</div></section>'; }
    }
    if (!n) h += '<p><small>لا توجد صور كروت محفوظة على هذا الجهاز لأفراد الفرقة.</small></p>';
  }
  h += dlogDossier(c, esc);
  return h + '<p><small>مستند صادر من منصة ميدان. البيانات كما في المنصة وقت الإصدار.</small></p></body></html>';
}
function crewShare(id) {
  const c = crewById(id); if (!c) return; const full = canSearch() || crewEngIs(c);
  openForm('مشاركة ملف الفرقة ' + c.id + ' مع الاستشاري / جهة الإشراف', [
    { k: 'to', label: 'الجهة المستلمة', ph: 'مثال: استشاري المشروع، مركز مشاريع البنية التحتية', wide: true },
    { k: 'cards', type: 'check', label: 'صور الكروت والشهادات لكل فرد', val: true }, { k: 'eq', type: 'check', label: 'المعدات واستماراتها', val: true }].concat(full ? [{ k: 'iqFull', type: 'check', label: 'أرقام الإقامة كاملة (يطلبها الاستشاري عادة)', val: false }] : []).concat([
    { k: 'how', label: 'الإرسال', type: 'select', val: 'share', opts: [['share', 'مشاركة من الجهاز (واتساب، البريد، Drive…)'], ['dl', 'تنزيل الملف'], ['print', 'طباعة / حفظ PDF']] }]),
  async (v) => {
    toast('جارٍ تجهيز ملف الفرقة…'); const doc = await crewDossier(c, v); audit(CUR.name, 'مشاركة ملف فرقة', c.id + (v.to ? ' → ' + v.to : '') + (v.iqFull ? ' (إقامات كاملة)' : ''));
    const f = new File([doc], 'ملف الفرقة ' + safeName(c.id + ' ' + c.name) + '.html', { type: 'text/html' });
    if (v.how === 'print') { const w = window.open('', '_blank'); if (!w) return 'اسمح بالنوافذ المنبثقة للطباعة.'; w.document.write(doc); w.document.close(); setTimeout(() => { try { w.print(); } catch (e) { /* manual */ } }, 500); return; }
    if (v.how === 'share' && navigator.canShare && navigator.share && navigator.canShare({ files: [f] })) { try { await navigator.share({ title: 'ملف الفرقة ' + c.id, text: 'ملف الفرقة ' + c.id + ' — ' + c.name, files: [f] }); } catch (e) { /* cancelled */ } return; }
    download(f, f.name); if (v.how === 'share') toast('نُزّل الملف — أرفقه في واتساب أو البريد.');
  }, { ok: 'تجهيز' });
}

// ---------- site daily log (يومية الموقع) — the Procore "Daily Log": manpower, equipment, work done, delays, safety, photos ----------
const DLOG_WX = [['clear', 'صحو'], ['hot', 'حار جداً'], ['dust', 'غبار / رياح'], ['rain', 'أمطار'], ['other', 'أخرى']];
const dlogCan = (c) => !!c && (loanBoss() || crewEngIs(c) || crewSupIs(c));
function dlogPanel(c) {
  const L = (DB.dlog || []).filter((x) => x.crew === c.id).slice(-5).reverse(); const can = dlogCan(c); const td = L.find((x) => x.day === today());
  if (!L.length && !can) return '';
  return html`<div class="card dlogbox"><div class="row between" style="gap:8px;flex-wrap:wrap"><div><h2 style="font-size:17px;margin:0">يومية الموقع</h2><p class="t-mut" style="margin:2px 0 0;font-size:12.5px">العمالة والمعدات والأعمال المنفذة والتأخير وملاحظات السلامة لكل يوم — تُرفق في ملف الفرقة للاستشاري.</p></div>
    ${can ? html`<button class="btn sm ${td ? '' : 'pri'}" type="button" data-act="dlog-new" data-id="${c.id}">${td ? 'تحديث يومية اليوم' : '+ يومية اليوم'}</button>` : ''}</div>
    ${L.length ? html`<ul class="dlogl">${L.map((x) => html`<li><b>${x.day}</b><span class="pill mutp">${x.men} عمالة · ${x.eq} معدات</span>${x.delay ? html`<span class="pill warn">تأخير</span>` : ''}${x.safety ? html`<span class="pill bad">سلامة</span>` : ''}<div><span>${x.done || '—'}</span>${x.delay ? html`<small>التأخير: ${x.delay}</small>` : ''}${x.safety ? html`<small>السلامة: ${x.safety}</small>` : ''}<small>${(DLOG_WX.find((w) => w[0] === x.wx) || ['', ''])[1]} · ${(x.photos || []).length} صور · ${x.by}</small></div></li>`)}</ul>` : html`<p class="empty">لا توجد يوميات بعد.</p>`}</div>`;
}
function dlogDossier(c, esc) {
  const L = (DB.dlog || []).filter((x) => x.crew === c.id).slice(-7).reverse(); if (!L.length) return '';
  return '<h2>يومية الموقع (آخر ' + L.length + ' أيام)</h2><table><tr><th>اليوم</th><th>العمالة</th><th>المعدات</th><th>الأعمال المنفذة</th><th>التأخير</th><th>السلامة</th></tr>' + L.map((x) => '<tr><td>' + esc(x.day) + '</td><td>' + esc(x.men) + '</td><td>' + esc(x.eq) + '</td><td>' + esc(x.done) + '</td><td>' + esc(x.delay || '—') + '</td><td>' + esc(x.safety || '—') + '</td></tr>').join('') + '</table>';
}

const CREWOPS_ACT = {
  'dlog-new': (d) => {
    const c = crewById(d.id); if (!dlogCan(c)) return toast('اليومية لمراقب الفرقة أو مهندسها أو مدير المشروع.', 'err');
    const cur = (DB.dlog || []).find((x) => x.crew === c.id && x.day === today()) || {}; const men = (c.workers || []).length + (c.sup && !c.supOut ? 1 : 0); const eq = (c.eq || []).filter((u) => u.st === 'ok').length;
    openForm('يومية الموقع — ' + c.id + ' — ' + today(), [{ k: 'men', label: 'العمالة الحاضرة', type: 'number', val: cur.men != null ? cur.men : men }, { k: 'eq', label: 'المعدات العاملة', type: 'number', val: cur.eq != null ? cur.eq : eq }, { k: 'wx', label: 'الطقس', type: 'select', opts: DLOG_WX, val: cur.wx || 'clear' },
      { k: 'done', label: 'الأعمال المنفذة اليوم', type: 'textarea', val: cur.done || '', wide: true, req: true }, { k: 'delay', label: 'التأخير وأسبابه (إن وجد)', type: 'textarea', val: cur.delay || '', wide: true }, { k: 'safety', label: 'ملاحظات / حوادث السلامة (إن وجدت)', type: 'textarea', val: cur.safety || '', wide: true },
      { k: 'photos', label: 'صور الموقع (حتى 6)', type: 'files', wide: true }], async (v) => {
      const n = (x) => Math.max(0, Math.min(999, parseInt(x, 10) || 0)); const t = (x) => String(x || '').trim().slice(0, 600);
      const photos = (cur.photos || []).slice(); for (const f of (v.photos || []).slice(0, 6)) { if (!/^image\//.test(f.type) || f.size > 10 * 1024 * 1024) return 'الصور فقط وحتى 10 ميجابايت.'; const id = uid('f'); try { await filePut(id, f); photos.push(id); } catch (err) { return 'تعذّر حفظ الصورة.'; } }
      const x = Object.assign({ id: uid('dl'), crew: c.id, day: today() }, cur, { men: n(v.men), eq: n(v.eq), wx: v.wx, done: t(v.done), delay: t(v.delay), safety: t(v.safety), photos: photos.slice(-12), by: CUR.name, tm: nowIso() });
      DB.dlog = (DB.dlog || []).filter((y) => y.id !== x.id).concat([x]).slice(-3000); audit(CUR.name, 'يومية الموقع', c.id + ' ' + x.day);
      if (x.safety) notifyPeople('hse', crewPeople(c), 'ملاحظة سلامة في يومية ' + c.id, x.safety); toast('حُفظت يومية ' + c.id + '.');
    }, { ok: 'حفظ اليومية' });
  },
  'loan-new': (d) => {
    const dst = crewById(d.id); if (!dst || !(loanBoss() || crewEngIs(dst) || crewSupIs(dst))) return toast('الطلب لمراقب أو مهندس الفرقة أو مدير المشروع.', 'err');
    const others = DB.crews.filter((c) => c.id !== dst.id); if (!others.length) return toast('لا توجد فرق أخرى.', 'err');
    UI.loanF = UI.loanF || { from: others[0].id, kind: 'worker' };
    const opts = loanItems(crewById(UI.loanF.from), UI.loanF.kind);
    openForm('طلب إعارة إلى ' + dst.id, [{ k: 'from', label: 'من الفرقة', type: 'select', opts: others.map((c) => [c.id, c.id + ' — ' + (c.eng ? c.eng.name : '') + ' / ' + (c.sup ? c.sup.name : '')]), val: UI.loanF.from, wide: true }, { k: 'kind', label: 'النوع', type: 'select', opts: Object.entries(LOAN_KIND), val: UI.loanF.kind },
      { k: 'pick', label: 'المطلوب (بعد تغيير الفرقة أو النوع اضغط «إرسال» لتحديث القائمة)', type: 'select', opts: opts.length ? opts : [['', '— لا يوجد متاح، غيّر الفرقة أو النوع —']], val: opts[0] ? opts[0][0] : '', wide: true }, { k: 'until', label: 'حتى تاريخ', type: 'date', val: addDays(3) }, { k: 'note', label: 'السبب', type: 'textarea' }], (v) => {
      if (v.from !== UI.loanF.from || v.kind !== UI.loanF.kind) { UI.loanF = { from: v.from, kind: v.kind }; setTimeout(() => CREWOPS_ACT['loan-new'](d), 60); return; }
      if (!v.pick) return 'اختر المطلوب.'; if (!validDate(v.until) || v.until < today()) return 'تاريخ الإرجاع غير صحيح.';
      const src = crewById(v.from); const L = { id: uid('ln'), kind: v.kind, from: v.from, to: dst.id, item: v.pick, label: (loanItems(src, v.kind).find((x) => x[0] === v.pick) || [, ''])[1].split(' — ')[0], until: v.until, note: String(v.note || '').trim().slice(0, 200), by: CUR.name, tm: nowIso(), st: 'req' };
      if (loanBoss() || crewEngIs(src)) { const err = loanDo(L); if (err) return err; DB.loans = (DB.loans || []).concat([L]); UI.loanF = null; audit(CUR.name, 'إعارة', L.label + ': ' + L.from + ' → ' + L.to); notifyPeople('loan', loanPeople(L), 'إعارة: ' + L.label, L.from + ' → ' + L.to + ' حتى ' + L.until); toast('تمت الإعارة إلى ' + dst.id + ' حتى ' + L.until + '.'); return; }
      DB.loans = (DB.loans || []).concat([L]); UI.loanF = null;
      notifyPeople('loan', crewPeople(src).concat(DB.users.filter((u) => u.active !== false && ['pm', 'admin'].includes(u.role)).map((u) => ({ id: u.id, role: u.role, name: u.name, phone: u.phone || '' }))), 'طلب إعارة من ' + dst.id + ': ' + L.label, 'حتى ' + L.until + (L.note ? ' — ' + L.note : '')); audit(CUR.name, 'طلب إعارة', L.label + ' من ' + L.from); toast('أُرسل الطلب لمهندس ' + src.id + '.');
    }, { ok: 'إرسال' });
  },
  'loan-ok': (d) => { const L = (DB.loans || []).find((x) => x.id === d.id); if (!L || L.st !== 'req') return; if (!(loanBoss() || crewEngIs(crewById(L.from)))) return toast('الموافقة لمهندس الفرقة المُعيرة أو مدير المشروع.', 'err'); const err = loanDo(L); if (err) return toast(err, 'err'); audit(CUR.name, 'موافقة إعارة', L.label + ': ' + L.from + ' → ' + L.to); notifyPeople('loan', loanPeople(L), 'تمت الموافقة على الإعارة: ' + L.label, L.from + ' → ' + L.to + ' حتى ' + L.until); save(); render(); },
  'loan-no': (d) => { const L = (DB.loans || []).find((x) => x.id === d.id); if (!L || L.st !== 'req') return; if (!(loanBoss() || crewEngIs(crewById(L.from)))) return; L.st = 'no'; L.noBy = CUR.name; audit(CUR.name, 'رفض إعارة', L.label); notifyPeople('loan', crewPeople(crewById(L.to)), 'رُفض طلب الإعارة: ' + L.label, 'من ' + L.from); save(); render(); },
  'loan-back': (d) => { const L = (DB.loans || []).find((x) => x.id === d.id); if (!L || L.st !== 'on') return; if (!(loanBoss() || crewEngIs(crewById(L.from)) || crewEngIs(crewById(L.to)))) return; loanBack(L); audit(CUR.name, 'إرجاع إعارة', L.label + ' → ' + L.from); notifyPeople('loan', loanPeople(L), 'أُعيد ' + L.label + ' إلى ' + L.from, ''); save(); render(); },
  'crew-share': (d) => crewShare(d.id || UI.sel),
  'pf-person': (d) => {
    const c = crewById(d.crew); if (!c) return; let p = null, role = '';
    if (d.k === 'eng') { p = c.eng; role = 'المهندس'; } else if (d.k === 'sup') { p = c.sup; role = 'المراقب'; } else if (d.k === 'drv') { const u = (c.eq || []).find((x) => x.id === d.id); p = u && u.driver; role = u ? 'سائق ' + u.kind : 'سائق'; } else { p = (c.workers || []).find((w) => w.id === d.id); role = p ? p.role || 'عامل' : ''; }
    if (!p) return; const e = personEmp(p); if (e) return profileOpen(e.id); profileOpenTmp(personTmp(c, p, role));
  },
  'pf-img': (d) => { const it = PF && (PF.imgs || []).find((x) => x.k === d.k); if (!it) return; if (it.pdf) { window.open(it.url, '_blank', 'noopener'); return; } PF.zoom = it.k; profileMount(); },
  'pf-unzoom': () => { if (PF) { PF.zoom = ''; profileMount(); } },
};
