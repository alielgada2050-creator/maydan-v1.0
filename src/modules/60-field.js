// ================================================================
// Module: field documentation — multi-file uploads, pledge before closing/moving,
// site photos before leaving, documented returns (lab / consultant / RIPC), fonts.
// Loaded before the DB is created, so only declarations live at top level.
// ================================================================
const PLEDGE_FIELD = { k: 'pledge', label: 'أتعهد بصحة البيانات والمرفقات، وبأن الموقع مؤمَّن (حواجز وإنارة وأغطية) عند المغادرة', type: 'check', val: false, wide: true };
const PLEDGE_ERR = 'اختر «أتعهد» قبل الإغلاق أو النقل — يُسجَّل التعهد باسمك.';
const SITE_PHOTOS_MIN = 5;
const triName = (n) => String(n || '').trim().split(/\s+/).slice(0, 3).join(' ');

// attach several files (images / PDF / Word / Excel); images are geo-tagged
async function flAttachMany(j, kind, files, stage) {
  const ids = []; let geo = null; let noGeo = false;
  for (const f of files || []) {
    if (!f || !f.size) continue;
    const img = /^image\//.test(f.type); if (img && !geo && !noGeo) { geo = await geoNow(4000); if (!geo) noGeo = true; }
    const r = await flAttachAny(j, kind, f, { stage, geo: img ? geo : null }); if (typeof r === 'string') return r + ' (' + f.name + ')'; ids.push(r.id);
  }
  if (noGeo && ids.length) toast('حُفظت الصور دون موقع جغرافي — فعّل خدمة الموقع لتوثيقها.', 'err');
  return ids;
}
const FIELD_TYPES = /^(image\/(jpeg|png|webp|heic|heif)|application\/pdf|application\/vnd\.openxmlformats-officedocument\.(wordprocessingml\.document|spreadsheetml\.sheet))$/;
async function flAttachAny(j, kind, file, o) {
  if (!file || !file.size) return 'ملف فارغ.'; if (file.size > 15 * 1024 * 1024) return 'الملف أكبر من 15 ميجابايت.'; if (!FIELD_TYPES.test(file.type)) return 'المسموح: صور، PDF، Word، Excel.';
  o = o || {}; const stage = o.stage || j.stage || 'doc'; const name = flDocName(j, stage, file.name);
  let blob = file; try { blob = new File([file], name, { type: file.type }); } catch (e) { /* keep original */ }
  const doc = { id: uid('d'), type: kind, title: kind + ' — ' + (j.flow ? flFolderName(j) : j.title), crewId: j.crewId, taskId: j.id, workType: j.workType || '', person: CUR.name, exp: '', url: '', fileId: uid('f'), fileName: name, orig: safeName(file.name), mime: file.type, stage, geo: o.geo || null, size: file.size, form: null, tm: nowIso(), by: CUR.name };
  try { await filePut(doc.fileId, blob, j.id); } catch (e) { return 'تعذّر حفظ الملف.'; }
  DB.docs.unshift(doc); return doc;
}

// ---------- returns: lab / consultant / RIPC / 940 / violations ----------
const LAB_TYPES = ['دمك الردم (Compaction)', 'سماكة الأسفلت (Core)', 'كثافة الأسفلت', 'جودة المواد', 'مستويات وتسوية', 'أخرى'];
const RETURN_REASONS = ['رسوب فحص الدمك', 'رسوب سماكة أو كثافة الأسفلت', 'هبوط أو تشققات في السفلتة', 'نقص صور أو مستندات', 'عدم مطابقة المخططات', 'مخلفات أو عدم تنظيف الموقع', 'غطاء أو منسوب غير مطابق', 'أخرى'];
const RETURN_TO_ASPHALT = ['lab', 'b940', 'viol'];
function flReportForm(d) {
  if (!need('edit')) return; const J = flJobs().filter(jobInScope).sort((a, b) => (a.stage === 'closed') - (b.stage === 'closed') || String(b.date).localeCompare(String(a.date)));
  const jl = (j) => (j.uid || j.baseNo) + ' · رخصة ' + (j.permit || '—') + ' · ' + j.district + (j.stage === 'closed' ? ' (منتهية)' : ' (' + FL_STAGES[j.stage][0] + ')');
  openForm('تسجيل بلاغ / معاد', [
    { k: 'kind', label: 'النوع', type: 'select', opts: Object.keys(FL_REPORT_KINDS).map((k) => [k, FL_REPORT_KINDS[k][0]]), val: d.k || 'lab' },
    { k: 'jobId', label: 'المعاملة والرخصة (الجارية والمنتهية)', type: 'select', opts: [['', '— غير مربوط —']].concat(J.map((j) => [j.id, jl(j)])), val: d.job || '', wide: true },
    { k: 'baseNo', label: 'رقم الأساس (إن لم تُربط)', ltr: true }, { k: 'permit', label: 'رقم الرخصة (إن لم تُربط)', ltr: true },
    { k: 'labNo', label: 'رقم تقرير المختبر', ltr: true }, { k: 'labType', label: 'نوع الفحص', type: 'select', opts: [['', '—']].concat(LAB_TYPES.map((x) => [x, x])) },
    { k: 'consultant', label: 'الاستشاري / الجهة', val: '' }, { k: 'consultantName', label: 'اسم المهندس المراجع', val: '' },
    { k: 'reason', label: 'سبب الإعادة أو الرسوب', type: 'select', opts: RETURN_REASONS.map((x) => [x, x]) },
    { k: 'district', label: 'الحي (إن لم تُربط)', type: 'combo', opts: districtOpts() }, { k: 'recv', label: 'تاريخ الاستلام (للمنتهية على المنصة: تاريخ انتهاء الرخصة)', type: 'date', val: today() },
    { k: 'crewId', label: 'إسناد إلى فرقة', type: 'select', opts: crewAssignOpts('— لاحقاً —'), val: '' }, { k: 'loc', label: 'الموقع (إحداثيات أو رابط خرائط Google)', ltr: true },
    { k: 'note', label: 'تفاصيل الملاحظة', type: 'textarea', wide: true },
    { k: 'files', label: 'تقرير المختبر والصور أو الملف المعاد', type: 'files', wide: true, hint: 'يمكن اختيار عدة ملفات معاً: صور، PDF، Word، Excel' },
    { k: 'toAsphalt', label: 'إرجاع المعاملة لقسم الأسفلت والإصلاحات (ولو كانت منتهية)', type: 'check', val: !['pdc', 'ripc'].includes(d.k || 'lab'), wide: true }
  ], async (v) => {
    const K = FL_REPORT_KINDS[v.kind]; if (!K) return 'اختر النوع.'; const j = J.find((x) => x.id === v.jobId); if (!j && !v.baseNo.trim() && !v.permit.trim()) return 'اربط المعاملة أو أدخل رقم الأساس/الرخصة.';
    if (v.kind === 'lab' && !v.labNo.trim()) return 'أدخل رقم تقرير المختبر.'; if (v.labNo && !/^[A-Za-z0-9\-\/ ]{2,30}$/.test(v.labNo.trim())) return 'رقم تقرير المختبر غير صالح.';
    const F = (v.files || []).filter((f) => f && f.size); if (v.kind === 'lab' && !F.length) return 'أرفق تقرير المختبر (صورة أو PDF).';
    let files = []; if (F.length) { if (!j) return 'اربط المعاملة لإرفاق الملفات بها.'; const r = await flAttachMany(j, 'معاد — ' + K[0], F, 'ret'); if (typeof r === 'string') return r; files = r; }
    const r = { id: uid('rp'), kind: v.kind, kindName: K[0], jobId: j ? j.id : '', baseNo: j ? j.baseNo : v.baseNo.trim(), permit: j ? j.permit : v.permit.trim(), district: j ? j.district : rememberDistrict(v.district),
      labNo: v.labNo.trim().slice(0, 30), labType: v.labType || '', consultant: v.consultant.trim().slice(0, 80), consultantName: v.consultantName.trim().slice(0, 80), reason: v.reason || '', files,
      note: String(v.note || '').trim().slice(0, 500), recv: v.recv || today(), due: addDays(K[1], v.recv || today()), st: v.crewId ? 'routed' : 'open', to: '', crewId: v.crewId || '', office: j ? j.office : '', tm: nowIso(), by: CUR.name };
    { const m = String(v.loc || '').match(/(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/); if (m) { r.lat = +m[1]; r.lng = +m[2]; } else if (j && j.lat) { r.lat = j.lat; r.lng = j.lng; } }
    DB.reports.unshift(r);
    if (j) {
      const was = j.stage; const why = K[0] + ' — ' + r.reason + (r.labNo ? ' · تقرير ' + r.labNo : '');
      if (v.toAsphalt) { j.qa = null; flSetStage(j, 'asphalt', 'إرجاع للأسفلت والإصلاحات: ' + why); r.st = 'routed'; r.to = 'asphalt'; flNotify('report', ['asphalt'], 'إصلاح مطلوب — ' + (j.uid || j.baseNo), flJobText(j) + '\n' + why + '\nالمهلة حتى ' + r.due, [j], { nav: flNav(j) }); }
      else if (v.kind === 'pdc' || v.kind === 'ripc') flSetStage(j, 'pdc', why);
      if (was === 'closed') flLog(j, 'asphalt', 'أُعيد فتح المعاملة المنتهية بسبب ' + K[0]);
    }
    flNotify('report', ['permits_sup', 'civil'], K[0] + (r.baseNo ? ' — ' + r.baseNo : ''), (j ? flJobText(j) + '\n' : '') + r.reason + (r.note ? '\n' + r.note : '') + '\nالمهلة حتى ' + r.due, j ? [j] : []);
    audit(CUR.name, 'تسجيل ' + K[0], (r.baseNo || r.permit) + (r.labNo ? ' · ' + r.labNo : '')); UI.view = 'reports';
  }, { ok: 'تسجيل' });
}

// ---------- site status before leaving: photos + securing + pledge ----------
function taskCloseForm(d) {
  const t = taskById(d.id); if (!t || !need('request')) return;
  const before = DB.docs.filter((x) => x.taskId === t.id && x.type === 'صور الموقع قبل المغادرة').length;
  openForm('تحديث حالة الموقع قبل المغادرة', [
    { k: 'finished', label: 'تم الانتهاء من جميع الأعمال في هذا الموقع', type: 'check', val: false, wide: true },
    { k: 'remaining', label: 'المتبقي في الموقع (إن لم يكتمل)', type: 'checks', list: 'remaining', val: t.close && !t.close.finished ? t.close.remaining : [] },
    { k: 'secured', label: 'الموقع المفتوح مؤمَّن: حواجز وإنارة ليلية وأغطية ولوحات تحذيرية', type: 'check', val: false, wide: true },
    { k: 'photos', label: 'صور الموقع قبل المغادرة (' + SITE_PHOTOS_MIN + ' صور على الأقل' + (before ? ' — مرفوع سابقاً ' + before : '') + ')', type: 'files', accept: 'image/*', wide: true, hint: 'اختر عدة صور معاً من الكاميرا أو المعرض — تُوثَّق بالموقع الجغرافي' },
    { k: 'note', label: 'ملاحظات', type: 'textarea' }, PLEDGE_FIELD
  ], async (v) => {
    if (!v.finished && !v.remaining.length) return 'حدّد ما تبقّى في الموقع، أو أكّد الانتهاء من الأعمال.'; if (v.finished && v.remaining.length) return 'لا يمكن تأكيد الانتهاء مع وجود بنود متبقية.';
    if (!v.finished && !v.secured) return 'أكّد تأمين الموقع المفتوح قبل المغادرة.';
    const P = (v.photos || []).filter((f) => f && f.size && /^image\//.test(f.type)); if (P.length + before < SITE_PHOTOS_MIN) return 'أرفق ' + SITE_PHOTOS_MIN + ' صور للموقع على الأقل (المرفق الآن ' + (P.length + before) + ').';
    if (!v.pledge) return PLEDGE_ERR;
    const ids = await flAttachMany(t, 'صور الموقع قبل المغادرة', P, 'close'); if (typeof ids === 'string') return ids;
    t.close = { tm: nowIso(), finished: v.finished, remaining: v.remaining, secured: !!v.secured || v.finished, photos: ids.length + before, pledge: { by: CUR.name, tm: nowIso() }, note: v.note.trim().slice(0, 400), by: CUR.name };
    if (v.finished) { t.st = 'done'; t.doneAt = nowIso(); if (!t.reqs.some((r) => r.type === SAFE_OUT)) t.reqs.push({ id: uid('rq'), type: SAFE_OUT, dept: REQ_DEPT[SAFE_OUT], due: today(), st: 'open', auto: true, tm: nowIso() }); toast('أُغلقت المهمة، وأُرسل طلب إزالة السلامة والإنارة لقسم السلامة.'); }
    else { if (t.st === 'new') t.st = 'prog'; toast('حُفظت حالة الموقع: متبقٍ ' + v.remaining.join('، ') + '.'); }
    audit(CUR.name, 'تحديث حالة الموقع مع تعهد', t.title + ': ' + (v.finished ? 'منتهٍ' : 'متبقٍ ' + v.remaining.join('، ')) + ' · ' + (ids.length + before) + ' صور');
  }, { ok: 'حفظ حالة الموقع', note: 'تُحفظ الصور في مجلد المعاملة ويُسجَّل التعهد باسمك ووقته.' });
}

// ---------- fonts ----------
const FONTS = [['plex', 'IBM Plex Sans Arabic', 'رسمي وواضح — الافتراضي'], ['tajawal', 'Tajawal', 'عصري ومضغوط — مناسب للجوال'], ['cairo', 'Cairo', 'عريض وسهل القراءة في الميدان']];
function fontPicker() {
  return html`<div class="card"><h2 style="font-size:17px">خط المنصة</h2><p class="t-mut" style="font-size:13px;margin:0">يُحفظ على هذا الجهاز لكل مستخدم.</p>
    <div class="fontpick" role="group" aria-label="اختيار الخط">${FONTS.map((f) => html`<button type="button" data-act="font" data-k="${f[0]}" aria-pressed="${FONT_K === f[0]}" style="font-family:'${f[1]}',system-ui,sans-serif"><b>ميدان — العمليات الميدانية 2026</b><span>${f[1]} · ${f[2]}</span></button>`)}</div></div>`;
}
Object.assign(FL_ACT, {
  'fl-rep': flReportForm, 'task-close': taskCloseForm,
  font: (d) => { if (!FONTS.some((f) => f[0] === d.k)) return; FONT_K = d.k; setPref('maydan_font', FONT_K); applyPrefs(); toast('الخط: ' + FONTS.find((f) => f[0] === d.k)[1]); render(); }
});

// ---------- new transaction from the permit PDF ----------
// Reads the permit file (text PDFs locally; AI provider refines when configured), fills the form,
// the user reviews and edits, then the file is attached to the transaction as its permit.
const AR_DIG = (s) => String(s || '').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
function isoDate(y, m, d) { y = +y; m = +m; d = +d; if (y < 2015 || y > 2040 || m < 1 || m > 12 || d < 1 || d > 31) return ''; return y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0'); }
function permitParse(raw) {
  const t = AR_DIG(raw).replace(/‏|‎/g, ''); const o = {}; const one = (re) => { const m = t.match(re); return m ? m[1].trim() : ''; };
  o.permit = one(/(?:رقم\s*(?:الرخصة|التصريح|رخصة\s*الحفر)|Permit\s*(?:No|Number|#)\.?)\s*[:：#\-]?\s*([A-Za-z0-9\-\/]{4,20})/i);
  o.baseNo = one(/(?:رقم\s*الأساس|Base\s*(?:No|Number)\.?)\s*[:\-]?\s*([A-Za-z]{0,3}\d{3,10})/i) || one(/\b(R\d{4,6})\b/);
  o.txNo = one(/(?:رقم\s*(?:المعاملة|السكيم)|Transaction\s*(?:No|Number)\.?|Scheme\s*(?:No)?\.?)\s*[:\-]?\s*(\d{6,12})/i);
  o.woNo = one(/(?:أمر\s*(?:العمل|الإسناد)|Work\s*Order|\bWO\b)\s*(?:No\.?|رقم)?\s*[:\-#]?\s*(\d{6,12})/i);
  o.sapNo = one(/\bSAP\b\s*(?:No\.?)?\s*[:\-#]?\s*(\d{6,12})/i);
  const num = (re) => { const v = one(re); return v ? +v : 0; };
  o.lengthM = num(/(?:الطول|طول\s*(?:الحفر|المسار)?|Length)[^\d\n]{0,20}(\d{1,5}(?:\.\d+)?)/i) || num(/(\d{1,5}(?:\.\d+)?)\s*(?:م\.?\s*ط|متر\s*طولي|متر|m\b|meters?)/i);
  o.widthM = num(/(?:العرض|عرض\s*الحفر|Width)[^\d\n]{0,15}(\d{1,2}(?:\.\d+)?)/i); o.depthM = num(/(?:العمق|عمق\s*الحفر|Depth)[^\d\n]{0,15}(\d{1,2}(?:\.\d+)?)/i);
  const xy = t.match(/(2[0-9]\.\d{3,8})\s*[,،\s]\s*(4[0-9]\.\d{3,8})/) || t.match(/(4[0-9]\.\d{3,8})\s*[,،\s]\s*(2[0-9]\.\d{3,8})/);
  if (xy) { const a = +xy[1], b = +xy[2]; o.lat = a < 30 ? a : b; o.lng = a < 30 ? b : a; }
  // dates: gregorian only (hijri years are ignored), the expiry is the labelled one, else the latest
  const D = []; const re = /(\d{4})[\-\/.](\d{1,2})[\-\/.](\d{1,2})|(\d{1,2})[\-\/.](\d{1,2})[\-\/.](\d{4})/g; let m;
  while ((m = re.exec(t))) { const d = m[1] ? isoDate(m[1], m[2], m[3]) : isoDate(m[6], m[5], m[4]); if (d) D.push({ d, i: m.index }); }
  const near = (lab) => { const k = t.search(lab); if (k < 0) return ''; const x = D.filter((z) => z.i > k && z.i - k < 80).sort((a, b) => a.i - b.i)[0]; return x ? x.d : ''; };
  o.permitExp = near(/تاريخ\s*(?:الانتهاء|انتهاء|النهاية)|ينتهي|نهاية\s*الرخصة|Expiry|Expiration|End\s*Date|Valid\s*(?:Until|To)/i) || (D.length > 1 ? D.map((z) => z.d).sort().pop() : '');
  o.date = near(/تاريخ\s*(?:البدء|البداية|الإصدار)|Start\s*Date|Issue\s*Date|From/i) || '';
  if (o.date && o.permitExp && o.date >= o.permitExp) o.date = '';
  const dl = districtList().filter((n) => n.length > 2 && t.includes(n)).sort((a, b) => b.length - a.length); if (dl.length) o.district = dl[0];
  if (/طارئ|Emergency/i.test(t)) o.permitType = 'طارئ';
  const K = [[/بايلوت|Pilot/i, 'تمديد كابلات البايلوت'], [/عداد|Meter/i, 'تركيب عدادات'], [/ميني\s*بيلر|Mini\s*Pillar/i, 'حفر مفتوح لتركيب ميني بيلر'], [/عطل|أعطال|Fault/i, 'صيانة أعطال جهد منخفض ومتوسط'], [/أسفلت|سفلتة|Asphalt/i, 'أسفلت وإعادة سفلتة'], [/كابل|Cable/i, 'تمديد كابلات']];
  const kk = K.find((x) => x[0].test(t)); if (kk && (DB.lists.flKinds || []).includes(kk[1])) o.kind = kk[1]; if (o.permitType === 'طارئ' && (DB.lists.flKinds || []).includes('حالة طارئة')) o.kind = 'حالة طارئة';
  Object.keys(o).forEach((k) => { if (o[k] === '' || o[k] === 0 || o[k] === undefined) delete o[k]; });
  return o;
}
async function permitAi(text) {
  const sys = 'استخرج من نص رخصة حفر (بلدي / مركز مشاريع البنية التحتية بالرياض) الحقول الموجودة فقط دون تخمين، وأعد JSON فقط: {"permit":"","permitExp":"YYYY-MM-DD","date":"YYYY-MM-DD","baseNo":"","txNo":"","woNo":"","district":"","lengthM":0,"widthM":0,"depthM":0,"lat":0,"lng":0,"permitType":"عادي|طارئ"}. التواريخ ميلادية فقط؛ إن كانت هجرية فقط اتركها فارغة.';
  try { const a = await aiChat([{ role: 'system', content: sys }, { role: 'user', content: String(text).slice(0, 12000) }]); if (!a) return null; const mm = a.text.match(/\{[\s\S]*\}/); if (!mm) return null; const o = JSON.parse(mm[0]); const out = {};
    ['permit', 'baseNo', 'txNo', 'woNo', 'district', 'permitType'].forEach((k) => { if (typeof o[k] === 'string' && o[k].trim()) out[k] = o[k].trim().slice(0, 60); });
    ['permitExp', 'date'].forEach((k) => { if (/^\d{4}-\d{2}-\d{2}$/.test(o[k] || '') && validDate(o[k])) out[k] = o[k]; });
    ['lengthM', 'widthM', 'depthM', 'lat', 'lng'].forEach((k) => { const n = +o[k]; if (n > 0 && n < 100000) out[k] = n; });
    if (out.lat && !(out.lat > 16 && out.lat < 33 && out.lng > 34 && out.lng < 56)) { delete out.lat; delete out.lng; } return { o: out, via: a.via }; } catch (e) { return null; }
}
const PERMIT_LABELS = { permit: 'رقم الرخصة', permitExp: 'تاريخ الانتهاء', date: 'تاريخ البدء', baseNo: 'رقم الأساس', txNo: 'رقم المعاملة', woNo: 'أمر العمل', sapNo: 'SAP', district: 'الحي', lengthM: 'الطول', widthM: 'العرض', depthM: 'العمق', lat: 'الإحداثيات', permitType: 'نوع الرخصة', kind: 'نوع العمل' };
function flNewForm(pre, file, note) {
  openForm('معاملة ميدانية جديدة', flJobFields(pre || {}), async (v) => { const e = flValidate(v); if (e) return e;
    const j = newTask({ flow: true, stage: 'plan', dept: 'التنفيذ', workType: 'excav', sec: { no: '', date: '', by: '' }, data: {}, alerts: {}, log: [], gate: null, safety: {} }); flApply(j, v); DB.jobs.push(j); flLog(j, 'plan', 'إنشاء المعاملة' + (file ? ' من ملف الرخصة' : ''));
    if (file) { const r = await flAttach(j, 'تصريح', file, { stage: 'gate' }); if (typeof r === 'string') toast('أُنشئت المعاملة، لكن تعذّر إرفاق ملف الرخصة: ' + r, 'err'); }
    const nb = flNeighbors(j, cfg().flow.r2).length; if (j.date === addDays(1) || j.date === today()) flCoordinate(j, 'd1'); audit(CUR.name, 'إنشاء معاملة ميدانية', flFolderName(j)); UI.view = 'flow'; UI.flSel = j.id;
    toast((file ? 'أُنشئت المعاملة وأُرفق ملف الرخصة.' : 'أُنشئت المعاملة.') + (nb ? ' يوجد ' + nb + ' معاملات في نفس النطاق.' : '')); }, { ok: 'إنشاء', note });
}
FL_ACT['fl-add'] = () => {
  if (!need('edit')) return;
  openForm('معاملة ميدانية جديدة — ملف الرخصة', [{ k: 'file', label: 'ملف الرخصة PDF (اختياري) — تُعبأ البيانات منه تلقائياً ثم تراجعها', type: 'file', accept: 'application/pdf,image/*', wide: true }], async (v) => {
    const f = v.file && v.file.size ? v.file : null; if (!f) { setTimeout(() => flNewForm({}, null), 60); return; }
    if (f.size > 10 * 1024 * 1024) return 'الملف أكبر من 10 ميجابايت.'; if (!/^(application\/pdf|image\/)/.test(f.type)) return 'المسموح: PDF أو صورة.';
    let text = ''; try { if (f.type === 'application/pdf') text = await pdfText(await f.arrayBuffer()); } catch (e) { text = ''; }
    const pre = text ? permitParse(text) : {}; let via = 'قراءة محلية للملف';
    if (text && text.length > 40) { const ai = await permitAi(text); if (ai) { Object.keys(ai.o).forEach((k) => { if (pre[k] === undefined) pre[k] = ai.o[k]; }); via += ' + ' + ai.via; } }
    const got = Object.keys(pre).filter((k) => PERMIT_LABELS[k]).map((k) => PERMIT_LABELS[k]);
    const note = got.length ? 'عُبئ من ملف الرخصة (' + via + '): ' + got.join('، ') + '. راجع كل الحقول قبل الإنشاء، ويمكن تعديلها لاحقاً.' : (f.type === 'application/pdf' ? 'لم تُقرأ بيانات من الملف (قد يكون ممسوحاً ضوئياً أو نصه مشفراً) — أدخل البيانات يدوياً، وسيُرفق الملف بالمعاملة كرخصة.' : 'الصورة تُرفق بالمعاملة كرخصة — أدخل البيانات يدوياً.');
    setTimeout(() => flNewForm(pre, f, note), 60);
  }, { ok: 'متابعة', note: 'ارفع ملف الرخصة لتعبئة رقمها وتاريخ انتهائها والحي والطول والإحداثيات تلقائياً، أو اضغط «متابعة» دون ملف للإدخال اليدوي. يُرفق الملف بالمعاملة ويستوفي بوابة الرخصة.' });
};
