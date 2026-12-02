// ================= 90 · qualifications (courses, TUV, SEC authorization cards) + branch/crew structure =================
// Data: e.certs = [{ code, exp, src, fileId?, fileName?, by?, tm? }], e.auth = { type: A5|C5, net, level, permits, cardBranch, en, card, locks, site },
// e.folder = Google Drive folder of the employee's certificates, e.phoneForm = { site, link }, e.nat, e.company (asas|emaar).
// Private builds inject the HSE workbook as PRELOAD_CERTS (scripts/import_certs.py → scripts/build.py --certs=…); public builds keep null.
const PRELOAD_CERTS = null; /* private builds only */
const CERT_SOON = 60;
const CERT_LABEL = { OHS: 'دورة السلامة OHS', 'DSR&SI': 'قواعد السلامة DSR&SI', HIRA: 'تقييم المخاطر HIRA', SWPE: 'تصاريح العمل SWPE', SWPM: 'تصاريح العمل SWPM', COM: 'العامل المختص', HC: 'المواد الكيميائية الخطرة', LOTO: 'العزل والإقفال LOTO', BFF: 'إطفاء الحريق الأساسي',
  NG: 'الشبكة الوطنية NG', OH: 'الخطوط الهوائية', METERS: 'العدادات', 'CABLE 1KV': 'كابلات 1 ك.ف', 'CABLE 13.8KV': 'كابلات 13.8 ك.ف', 'CABLE 33KV': 'كابلات 33 ك.ف',
  'BHL-TUV': 'مشغل باكهو TUV', 'CO-TUV': 'مشغل رافعة TUV', 'BT-TUV': 'سلة هوائية / بوم TUV', 'TR-TUV': 'ترنشر TUV', 'FL-TUV': 'رافعة شوكية TUV', 'TRUCK-TUV': 'شاحنة TUV', 'WT-TUV': 'وايت ماء TUV', 'DT-TUV': 'قلاب TUV', 'RR-TUV': 'هراس TUV', 'BOB-TUV': 'بوبكات TUV', 'CM-TUV': 'خلاطة خرسانة TUV', 'MO-TUV': 'رافعة أفراد TUV', 'AC-TUV': 'قاطعة أسفلت TUV', 'FB-TUV': 'سطحة TUV' };
const CERT_GROUPS = { safety: 'دورات السلامة', tech: 'التأهيل الفني', tuv: 'شهادات المشغلين TUV' };
const certGroup = (code) => (/TUV$/.test(code) ? 'tuv' : ['NG', 'OH', 'METERS'].includes(code) || /^CABLE /.test(code) ? 'tech' : 'safety');
const certLabel = (code) => CERT_LABEL[code] || code;
const COMPANY = { asas: 'الأساس العريض', emaar: 'الإعمار المتمكن' };
function certState(c) {
  if (!c || !c.exp) return { lvl: 'na', n: null, t: 'بدون تاريخ' };
  const n = daysTo(c.exp); return n < 0 ? { lvl: 'bad', n, t: 'منتهية منذ ' + -n + ' يوم' } : n <= CERT_SOON ? { lvl: 'warn', n, t: 'تنتهي خلال ' + n + ' يوم' } : { lvl: 'ok', n, t: 'سارية' };
}
function certSum(e) { const s = { bad: 0, warn: 0, ok: 0, na: 0, n: 0 }; (e.certs || []).forEach((c) => { s[certState(c).lvl] += 1; s.n += 1; }); return s; }
const certLvl = (s) => (s.bad ? 'bad' : s.warn ? 'warn' : s.n ? 'ok' : 'na');
function certPill(e) {
  const s = certSum(e); if (!s.n && !e.auth) return '';
  return html`<span class="qpill ${certLvl(s)}" title="${s.bad} منتهية · ${s.warn} قريبة الانتهاء · ${s.ok} سارية">${s.n} شهادة${s.bad ? ' · ' + s.bad + ' منتهية' : s.warn ? ' · ' + s.warn + ' قريبة' : ''}</span>`;
}
// crew people → employee records
function crewEmps(c) {
  const out = []; [c.eng, c.sup].concat(c.workers || [], (c.eq || []).map((u) => u.driver)).filter(Boolean).forEach((p) => { const e = (p.empId && empById(p.empId)) || empByIqama(p.iqama); if (e && !out.includes(e)) out.push(e); });
  return out;
}

// ---------- import (private build) ----------
function certsMigrate(d) {
  d.employees = d.employees || [];
  const P = PRELOAD_CERTS; if (!P || !Array.isArray(P.people) || d.certsGen === P.generated) return d;
  const byIq = {}; d.employees.forEach((e) => { if (e.iqama) byIq[e.iqama] = e; });
  let add = 0, upd = 0;
  P.people.forEach((p) => {
    if (!p.iqama) return; let e = byIq[p.iqama];
    if (!e) { e = { id: 'emp-c' + p.iqama, odooId: '', name: p.name || '—', iqama: p.iqama, job: p.job || '', branch: '', email: '', phone: '', empNo: p.empNo || '', managerIqama: '', docs: {} }; d.employees.push(e); byIq[p.iqama] = e; add++; } else upd++;
    const old = {}; (e.certs || []).forEach((c) => { old[c.code] = c; });
    e.certs = (p.certs || []).map((c) => { const o = old[c.code]; const keep = o && o.fileId && (o.exp || '') >= (c.exp || '') ? o : null; return Object.assign({}, c, keep ? { fileId: o.fileId, fileName: o.fileName, exp: o.exp } : o && o.fileId ? { fileId: o.fileId, fileName: o.fileName } : {}); });
    Object.keys(old).forEach((k) => { if (!e.certs.some((c) => c.code === k)) e.certs.push(old[k]); }); // keep manual additions
    ['nat', 'company', 'folder'].forEach((k) => { if (p[k]) e[k] = p[k]; });
    if (!e.job && p.job) e.job = p.job; if (!e.empNo && p.empNo) e.empNo = p.empNo;
    if (p.auth) e.auth = p.auth; if (p.phoneForm) e.phoneForm = p.phoneForm;
    if (!e.branch || /^فرع\s*\S?$/.test(e.branch)) { const site = (p.auth && p.auth.site) || (p.phoneForm && p.phoneForm.site) || ''; e.branch = /خرج/.test(site) ? 'فرع الخرج' : /وادي|وادى|دواسر/.test(site) ? 'فرع وادي الدواسر' : /رياض/.test(site) ? 'فرع الرياض' : e.branch || ''; }
    if (e.branch) e.branch = e.branch.replace('وادى', 'وادي');
  });
  d.certsGen = P.generated; d.certsImport = { tm: new Date().toISOString(), add, upd, total: P.people.length };
  return d;
}
// demo data so the views can be tried without the private workbook
function certsDemo(d) {
  const codes = [['OHS', 400], ['COM', 30], ['SWPE', -12], ['HIRA', 220], ['METERS', 700], ['BHL-TUV', 45], ['BOB-TUV', -40], ['CABLE 13.8KV', 300], ['DSR&SI', 9]];
  (d.employees || []).forEach((e, i) => {
    if (e.certs) return; const pick = codes.filter((x, k) => (i + k) % 3 === 0 || k === 0);
    e.certs = pick.map(([code, off], k) => ({ code, exp: addDays(off - (i % 5) * 7 + k), src: 'تجريبي' }));
    e.company = i % 6 === 5 ? 'emaar' : 'asas'; e.folder = '';
    if (/مراقب|مهندس|فني|كهرب/.test(e.job || '')) e.auth = { type: i % 2 ? 'A5' : 'C5', net: 'OHL/UG', level: 'LV/MV', permits: 'PTW,LOA - WAH,EXC,LOP', cardBranch: 'Riyadh', en: '', card: true, locks: i % 2 ? String(86890 + i) : '', site: 'الرياض' };
  });
  return d;
}

// ---------- alerts ----------
function certAlerts(add) {
  (DB.employees || []).forEach((e) => {
    if (!e.certs || !e.certs.length) return; const L = empLink(e); if (!L) return;
    const bad = e.certs.filter((c) => certState(c).lvl === 'bad'), warn = e.certs.filter((c) => certState(c).lvl === 'warn');
    if (bad.length) add('bad', 'شهادات منتهية: ' + e.name, L.crew.id + ' · ' + L.role + ' — ' + bad.map((c) => certLabel(c.code) + ' (' + c.exp + ')').join('، '), { crew: L.crew.id, emp: e.id });
    else if (warn.length) add('warn', 'شهادات تنتهي قريباً: ' + e.name, L.crew.id + ' · ' + L.role + ' — ' + warn.map((c) => certLabel(c.code) + ' (' + c.exp + ')').join('، '), { crew: L.crew.id, emp: e.id });
  });
}
// once a day: tell each crew engineer (and supervisor) about their people, and HR/admins about the totals
function certTick() {
  const td = today(); if (!DB.employees || DB.certTick === td) return 0; DB.certTick = td; let n = 0;
  DB.crews.forEach((c) => {
    const rows = []; crewEmps(c).forEach((e) => (e.certs || []).forEach((x) => { const s = certState(x); if ((s.lvl === 'bad' && s.n >= -1) || (s.lvl === 'warn' && [60, 30, 14, 7, 3, 1].includes(s.n))) rows.push(e.name + ': ' + certLabel(x.code) + ' — ' + s.t); }));
    if (rows.length) { notifyPeople('cert', crewPeople(c), 'شهادات تحتاج تجديد — ' + c.id, rows.join('\n')); n++; }
  });
  let bad = 0, warn = 0; DB.employees.forEach((e) => { const s = certSum(e); bad += s.bad; warn += s.warn; });
  if (bad + warn && DB.certSumTm !== td) { DB.certSumTm = td; DB.notifs.unshift({ id: uid('n'), tm: nowIso(), title: 'ملخص الشهادات: ' + bad + ' منتهية و' + warn + ' تنتهي خلال ' + CERT_SOON + ' يوماً', body: 'افتح «الشهادات والتأهيل» للتفاصيل والتجديد.', kind: 'sys', st: bad ? 'bad' : 'warn', recips: DB.users.filter((u) => ['admin', 'hr', 'pm'].includes(u.role)).map((u) => u.name) }); n++; }
  return n;
}

// ---------- view: qualifications ----------
function qualsList() {
  const q = UI.qQ || '', st = UI.qSt || 'all', co = UI.qCo || 'all', g = UI.qG || 'all', cc = UI.qC || '';
  return (DB.employees || []).filter(empInScope).filter((e) => (e.certs && e.certs.length) || e.auth).filter((e) => {
    if (co !== 'all' && (e.company || 'asas') !== co) return false;
    const C = (e.certs || []).filter((c) => (g === 'all' || certGroup(c.code) === g) && (!cc || c.code === cc));
    if ((g !== 'all' || cc) && !C.length) return false;
    if (st === 'auth' && !e.auth) return false;
    if (st === 'bad' || st === 'warn' || st === 'ok') { if (!C.some((c) => certState(c).lvl === st)) return false; }
    if (q && !srchHit(q, [['n', e.name], ['i', e.iqama], ['e', e.empNo], ['j', e.job], ['a', e.auth && e.auth.en], ['l', e.auth && e.auth.locks]])) return false;
    return true;
  });
}
function viewQuals() {
  if (!canSeeCards()) return html`<p class="alert note">الشهادات والتأهيل لمدير المنصة ومدير المشروع والموارد البشرية والمهندس المسؤول عن الفرقة.</p>`;
  const all = (DB.employees || []).filter(empInScope).filter((e) => (e.certs && e.certs.length) || e.auth);
  let bad = 0, warn = 0, ok = 0, auth = 0; all.forEach((e) => { const s = certSum(e); bad += s.bad; warn += s.warn; ok += s.ok; if (e.auth) auth++; });
  const L = qualsList(); const page = UI.qPage || 0, per = 60; const rows = L.slice(page * per, page * per + per);
  const sel = UI.qSel && empById(UI.qSel);
  const codes = [...new Set(all.flatMap((e) => (e.certs || []).map((c) => c.code)))].sort();
  const chip = (k, v, l) => html`<button type="button" class="chip" aria-pressed="${(UI[k] || 'all') === v}" data-act="q-f" data-k="${k}" data-v="${v}">${l}</button>`;
  return html`<div class="ph"><div><h1 style="font-size:28px">الشهادات والتأهيل</h1><p>دورات السلامة، التأهيل الفني، شهادات المشغلين TUV، وبطاقات التفويض A5/C5 لكل موظف — مع التنبيه قبل الانتهاء بـ${CERT_SOON} يوماً.${DB.certsImport ? ' آخر استيراد: ' + fmtD(DB.certsImport.tm.slice(0, 10)) + ' (' + DB.certsImport.total + ' موظف).' : ''}</p></div>
    <div class="row"><button class="btn" type="button" data-act="q-csv">تصدير CSV</button>${['admin', 'hr', 'pm'].includes(CUR.role) ? html`<button class="btn dark" type="button" data-act="q-notify">إرسال التنبيهات الآن</button>` : ''}</div></div>
  <div class="q-kpis">${[['bad', 'منتهية', bad], ['warn', 'تنتهي خلال ' + CERT_SOON + ' يوماً', warn], ['ok', 'سارية', ok], ['auth', 'بطاقات تفويض A5/C5', auth]].map(([k, l, n]) => html`<button type="button" class="qk ${k}" data-act="q-f" data-k="qSt" data-v="${k}" aria-pressed="${UI.qSt === k}"><b>${n.toLocaleString('ar-SA')}</b><span>${l}</span></button>`)}</div>
  ${sel ? qualDetail(sel) : ''}
  <div class="card"><div class="q-filters">
    <div class="chips" role="group" aria-label="الحالة">${chip('qSt', 'all', 'الكل')}${chip('qSt', 'bad', 'منتهية')}${chip('qSt', 'warn', 'قريبة الانتهاء')}${chip('qSt', 'ok', 'سارية')}${chip('qSt', 'auth', 'لديه بطاقة تفويض')}</div>
    <div class="chips" role="group" aria-label="النوع">${chip('qG', 'all', 'كل الأنواع')}${Object.keys(CERT_GROUPS).map((k) => chip('qG', k, CERT_GROUPS[k]))}</div>
    <div class="chips" role="group" aria-label="الشركة">${chip('qCo', 'all', 'كل الشركات')}${Object.keys(COMPANY).map((k) => chip('qCo', k, COMPANY[k]))}</div>
    <div class="row" style="gap:8px;flex-wrap:wrap"><input class="in" type="search" data-input="q-q" value="${UI.qQ || ''}" placeholder="اسم، رقم إقامة، رقم وظيفي، رقم قفل…" aria-label="بحث في الشهادات" style="max-width:300px">
      <select class="in" data-change="q-code" aria-label="الدورة" style="max-width:260px"><option value="">كل الدورات</option>${codes.map((c) => html`<option value="${c}" ${UI.qC === c ? 'selected' : ''}>${certLabel(c)}</option>`)}</select></div></div>
  <p class="muted" role="status" style="margin:8px 2px">${L.length.toLocaleString('ar-SA')} موظف مطابق</p>
  <div class="tblw"><table class="tbl q-tbl"><thead><tr><th>الموظف</th><th>الإقامة</th><th>المهنة</th><th>الفرقة</th><th>الشهادات</th><th>أقرب انتهاء</th><th>التفويض</th><th></th></tr></thead><tbody>
  ${rows.map((e) => { const l = empLink(e); const nx = (e.certs || []).filter((c) => c.exp).sort((a, b) => a.exp.localeCompare(b.exp)).find((c) => certState(c).lvl !== 'ok') || (e.certs || []).filter((c) => c.exp).sort((a, b) => a.exp.localeCompare(b.exp))[0]; const ns = nx ? certState(nx) : null;
    return html`<tr class="${UI.qSel === e.id ? 'sel' : ''}"><td><button type="button" class="lnk" data-act="pf-open" data-id="${e.id}">${e.name}</button><div class="t-mut" style="font-size:12px">${COMPANY[e.company] || ''}${e.empNo ? ' · ' + e.empNo : ''}</div></td><td class="ltr">${canSearch() ? e.iqama : maskIqama(e.iqama)}</td><td>${e.job || '—'}</td><td>${l ? html`<button type="button" class="lnk" data-act="srch-crew" data-id="${l.crew.id}">${l.crew.id}</button> · ${l.role}` : '—'}</td>
      <td>${certPill(e)}</td><td>${nx ? html`<span class="q-exp ${ns.lvl}">${certLabel(nx.code)}<br><small>${nx.exp} · ${ns.t}</small></span>` : '—'}</td><td>${e.auth ? html`<span class="pill">${e.auth.type} · ${e.auth.level || ''}</span>` : '—'}</td>
      <td><button class="btn sm" type="button" data-act="q-sel" data-id="${e.id}">التفاصيل</button></td></tr>`; })}
  </tbody></table></div>
  ${L.length > per ? html`<div class="row between" style="margin-top:10px"><button class="btn sm" type="button" data-act="q-page" data-v="${page - 1}" ${page ? '' : 'disabled'}>السابق</button><span class="t-mut">صفحة ${page + 1} من ${Math.ceil(L.length / per)}</span><button class="btn sm" type="button" data-act="q-page" data-v="${page + 1}" ${(page + 1) * per < L.length ? '' : 'disabled'}>التالي</button></div>` : ''}
  </div>`;
}
function qualDetail(e) {
  const l = empLink(e); const E = cardEditable(e); const A = e.auth;
  const certs = (e.certs || []).slice().sort((a, b) => (certGroup(a.code) + a.code).localeCompare(certGroup(b.code) + b.code));
  return html`<section class="card qdet" id="qdet" aria-label="شهادات ${e.name}"><div class="row between" style="gap:10px;flex-wrap:wrap"><div><h2 style="font-size:20px;margin:0">${e.name}</h2>
    <p class="t-mut" style="margin:4px 0 0">${[e.job, e.nat, COMPANY[e.company], e.empNo ? 'رقم وظيفي ' + e.empNo : '', l ? l.crew.id + ' · ' + l.role : 'غير مرتبط بفرقة'].filter(Boolean).join(' · ')} · <span class="ltr">${canSearch() ? e.iqama : maskIqama(e.iqama)}</span></p></div>
    <div class="row">${e.folder && /^https:\/\/drive\.google\.com\//.test(e.folder) ? html`<a class="btn dark" href="${e.folder}" target="_blank" rel="noopener noreferrer">مجلد الشهادات على Drive ↗</a>` : ''}${E ? html`<button class="btn pri" type="button" data-act="q-add" data-id="${e.id}">+ شهادة / دورة</button>` : ''}<button class="btn ghost" type="button" data-act="q-sel" data-id="">إغلاق</button></div></div>
  ${A ? html`<div class="qauth"><b>بطاقة التفويض — الكهرباء السعودية</b><dl><div><dt>نوع التعميد</dt><dd>${A.type}</dd></div><div><dt>المستوى</dt><dd>${A.level || '—'}</dd></div><div><dt>الشبكة</dt><dd>${A.net || '—'}</dd></div><div><dt>التصاريح</dt><dd class="ltr">${A.permits || '—'}</dd></div><div><dt>فرع البطاقة</dt><dd>${A.cardBranch || '—'}</dd></div><div><dt>البطاقة</dt><dd>${A.card ? 'صادرة' : 'غير صادرة'}</dd></div><div><dt>أرقام الأقفال</dt><dd class="ltr">${A.locks || '—'}</dd></div><div><dt>الاسم بالإنجليزية</dt><dd class="ltr">${A.en || '—'}</dd></div></dl></div>` : ''}
  ${e.phoneForm ? html`<p class="t-mut" style="margin:8px 0">نموذج استلام الجوال: ${e.phoneForm.site || ''} ${e.phoneForm.link && /^https:\/\/drive\.google\.com\//.test(e.phoneForm.link) ? html`<a href="${e.phoneForm.link}" target="_blank" rel="noopener noreferrer">فتح ↗</a>` : ''}</p>` : ''}
  ${drivePanel(e)}
  ${Object.keys(CERT_GROUPS).map((g) => { const C = certs.filter((c) => certGroup(c.code) === g); return C.length ? html`<h3 class="qh">${CERT_GROUPS[g]}</h3><ul class="qlist">${C.map((c) => { const s = certState(c);
    return html`<li class="${s.lvl}"><i class="pc-dot" aria-hidden="true"></i><span class="qn">${certLabel(c.code)}</span><span class="qd">${c.exp || '—'}</span><span class="qs">${s.t}</span><span class="qa">${c.fileId ? html`<button type="button" class="btn sm" data-act="q-file" data-id="${e.id}" data-k="${c.code}">الملف</button>` : html`<span class="t-mut" style="font-size:12px">غير مرفق</span>`}${E ? html`<button type="button" class="btn sm ${s.lvl === 'bad' || s.lvl === 'warn' ? 'pri' : ''}" data-act="q-up" data-id="${e.id}" data-k="${c.code}">${s.lvl === 'bad' || s.lvl === 'warn' ? 'تجديد' : 'تحديث'}</button>` : ''}</span></li>`; })}</ul>` : ''; })}
  ${certs.length ? '' : html`<p class="t-mut">لا شهادات مسجلة.</p>`}</section>`;
}
function certCsv(L) {
  const esc = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"'; const rows = [['الاسم', 'الإقامة', 'الرقم الوظيفي', 'المهنة', 'الشركة', 'الفرقة', 'الدورة', 'تاريخ الانتهاء', 'الحالة']];
  L.forEach((e) => { const l = empLink(e); (e.certs || []).forEach((c) => rows.push([e.name, e.iqama, e.empNo, e.job, COMPANY[e.company] || '', l ? l.crew.id : '', certLabel(c.code), c.exp, certState(c).t])); });
  return new Blob(['﻿' + rows.map((r) => r.map(esc).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
}
function certForm(e, code) {
  const cur = (e.certs || []).find((c) => c.code === code) || {};
  const opts = Object.keys(CERT_LABEL).map((k) => [k, CERT_LABEL[k]]);
  openForm((code ? certLabel(code) : 'شهادة جديدة') + ' — ' + e.name, (code ? [] : [{ k: 'code', label: 'الدورة / الشهادة', type: 'select', opts, val: 'OHS' }]).concat([{ k: 'exp', label: 'تاريخ الانتهاء', type: 'date', val: cur.exp || '' }, { k: 'file', label: 'صورة الشهادة أو PDF (حتى 10 ميجابايت)', type: 'file', capture: true, wide: true }]), async (v) => {
    const k = code || v.code; if (!CERT_LABEL[k]) return 'اختر الدورة.'; const f = v.file && v.file.size ? v.file : null;
    if (!v.exp || !/^\d{4}-\d{2}-\d{2}$/.test(v.exp)) return 'أدخل تاريخ الانتهاء.';
    const x = Object.assign({}, cur, { code: k, exp: v.exp, src: 'المنصة', tm: nowIso(), by: CUR.name });
    if (f) { if (f.size > 10 * 1024 * 1024) return 'الملف أكبر من 10 ميجابايت.'; if (!ALLOWED_FILES[f.type] || /officedocument/.test(f.type)) return 'المسموح: صورة أو PDF.'; const old = cur.fileId; x.fileId = uid('f'); x.fileName = safeName(f.name); x.type = f.type; x.size = f.size; try { await filePut(x.fileId, f); } catch (err) { return 'تعذّر حفظ الملف.'; } if (old) fileDel(old); }
    e.certs = (e.certs || []).filter((c) => c.code !== k).concat([x]); audit(CUR.name, 'تحديث شهادة ' + certLabel(k), e.name); toast('حُفظت «' + certLabel(k) + '» لـ ' + e.name + '.');
  }, { ok: 'حفظ' });
}
const QUALS_ACT = {
  'q-f': (d) => { UI[d.k] = d.v === UI[d.k] && d.k === 'qSt' ? 'all' : d.v; UI.qPage = 0; render(); },
  'q-page': (d) => { UI.qPage = Math.max(0, +d.v || 0); render(); },
  'q-sel': (d) => { UI.qSel = d.id || null; if (d.id) UI.view = 'quals'; render(); const n = $('#qdet'); if (n) n.scrollIntoView({ block: 'start', behavior: 'smooth' }); },
  'q-add': (d) => { const e = empById(d.id); if (!e || !cardEditable(e)) return toast('التحديث للمهندس المسؤول أو الموارد البشرية أو مدير المشروع.', 'err'); certForm(e, ''); },
  'q-up': (d) => { const e = empById(d.id); if (!e || !cardEditable(e)) return toast('التحديث للمهندس المسؤول أو الموارد البشرية أو مدير المشروع.', 'err'); certForm(e, d.k); },
  'q-file': async (d) => { const e = empById(d.id); const c = e && (e.certs || []).find((x) => x.code === d.k); if (!c || !c.fileId) return; try { const b = await fileGet(c.fileId); if (!b) return toast('الملف غير موجود على هذا الجهاز.', 'err'); download(b, e.name + ' - ' + certLabel(c.code) + ' - ' + (c.fileName || 'file')); } catch (err) { toast('تعذّر قراءة الملف.', 'err'); } },
  'q-csv': () => { download(certCsv(qualsList()), 'الشهادات-' + today() + '.csv'); },
  'q-notify': () => { DB.certTick = ''; DB.certSumTm = ''; const n = certTick(); save(); toast(n ? 'أُرسلت التنبيهات إلى المهندسين والمراقبين والإدارة.' : 'لا توجد شهادات تحتاج تنبيه اليوم.'); render(); },
  'q-code': (d, el) => { UI.qC = el ? el.value : ''; UI.qPage = 0; render(); },
};

// ---------- view: branch / crew structure ----------
function orgTree() {
  const T = {}; const crews = typeof crewsV === 'function' ? crewsV() : DB.crews;
  crews.forEach((c) => {
    const b = c.branch || 'بدون فرع'; const B = (T[b] = T[b] || { name: b, engs: {}, crews: 0, jobs: 0, people: 0, cb: 0 });
    const ek = (c.eng && (c.eng.iqama || c.eng.name)) || '—'; const E = (B.engs[ek] = B.engs[ek] || { eng: c.eng, crews: [], jobs: 0, people: 0, cb: 0 });
    const J = jobsV().filter((j) => j.crewId === c.id && j.st !== 'done'); const emps = crewEmps(c); const cb = emps.filter((e) => certSum(e).bad).length;
    const ppl = 2 + (c.workers || []).length + (c.eq || []).filter((u) => u.driver).length;
    E.crews.push({ c, jobs: J, emps, cb, ppl }); E.jobs += J.length; E.people += ppl; E.cb += cb; B.crews++; B.jobs += J.length; B.people += ppl; B.cb += cb;
  });
  return T;
}
function viewOrg() {
  const T = orgTree(); const q = UI.orgQ || ''; const bf = UI.orgB || 'all';
  const branches = Object.keys(T).sort(); const pmOf = (b) => [...new Set((DB.projects || []).filter((p) => p.branch === b && p.manager).map((p) => p.manager).concat(DB.users.filter((u) => u.role === 'pm' && u.active !== false && ((u.scope || {}).offices || []).includes(b)).map((u) => u.name)))];
  const hit = (x) => !q || srchHit(q, [['c', x.c.id], ['c', x.c.name], ['e', x.c.eng && x.c.eng.name], ['s', x.c.sup && x.c.sup.name], ['s', x.c.site]]) || x.emps.some((e) => srchHit(q, [['n', e.name], ['i', e.iqama]]));
  return html`<div class="ph"><div><h1 style="font-size:28px">هيكل الفروع والفرق</h1><p>الفرع ← مدير المشروع ← المهندس ← المراقب ← الفنيون والمعدات، مع الأعمال المفتوحة وحالة الشهادات — والإسناد مباشرة باسم المهندس أو المراقب.</p></div></div>
  <div class="card"><div class="row" style="gap:8px;flex-wrap:wrap"><div class="chips" role="group" aria-label="الفرع"><button type="button" class="chip" aria-pressed="${bf === 'all'}" data-act="org-b" data-v="all">كل الفروع</button>${branches.map((b) => html`<button type="button" class="chip" aria-pressed="${bf === b}" data-act="org-b" data-v="${b}">${b} <span class="t-mut">${T[b].crews}</span></button>`)}</div>
    <input class="in" type="search" data-input="org-q" value="${q}" placeholder="اسم مهندس أو مراقب أو فني أو رقم فرقة…" aria-label="بحث في الهيكل" style="max-width:320px"></div></div>
  ${orgDeptPanel()}${orgPeople()}${supportPanel()}
  ${branches.filter((b) => bf === 'all' || b === bf).map((b) => { const B = T[b]; const engs = Object.values(B.engs).map((E) => Object.assign({}, E, { crews: E.crews.filter(hit) })).filter((E) => E.crews.length); if (!engs.length) return '';
    return html`<section class="orgb card"><header class="row between" style="gap:8px;flex-wrap:wrap"><div><h2 style="font-size:20px;margin:0">${b}</h2><p class="t-mut" style="margin:2px 0 0">مدير المشروع: ${pmOf(b).join('، ') || 'غير محدد'}</p></div>
      <div class="orgk"><span><b>${Object.keys(B.engs).length}</b> مهندس</span><span><b>${B.crews}</b> فرقة</span><span><b>${B.people}</b> فرد</span><span><b>${B.jobs}</b> عمل مفتوح</span>${B.cb ? html`<span class="bad"><b>${B.cb}</b> فرد بشهادات منتهية</span>` : ''}</div></header>
      ${engs.map((E) => html`<div class="orge"><div class="row between" style="gap:8px;flex-wrap:wrap"><div><b>${engNm(E.eng)}</b> <span class="t-mut">${E.eng && E.eng.phone ? '' : ''}${E.crews.length} فرقة · ${E.people} فرد · ${E.jobs} عمل مفتوح</span></div>${E.cb ? html`<span class="qpill bad">${E.cb} بشهادات منتهية</span>` : ''}</div>
        <ul class="orgs">${E.crews.map((x) => { const c = x.c; const tech = (c.workers || []).length; const drv = (c.eq || []).filter((u) => u.driver).length;
          return html`<li><div class="orgs-h"><b>${c.sup && c.sup.name ? supTag(c) : 'بدون مراقب'}</b><span class="t-mut">${c.sup ? c.sup.name : ''} · ${c.id} · ${c.site || ''}</span></div>
            <div class="orgs-k"><span>${tech} فني/عامل</span><span>${drv} سائق/مشغل</span><span>${x.jobs.length} عمل مفتوح</span>${x.cb ? html`<span class="bad">${x.cb} بشهادات منتهية</span>` : ''}${c.hold ? html`<span class="bad">متوقفة</span>` : ''}</div>
            ${x.jobs.length ? html`<div class="orgs-j">${x.jobs.slice(0, 4).map((j) => html`<button type="button" class="lnk" data-act="${j.flow ? 'fl-open' : 'task-open'}" data-id="${j.id}">${j.uid || j.id} · ${j.title || j.kind || ''}</button>`)}${x.jobs.length > 4 ? html`<span class="t-mut">+${x.jobs.length - 4}</span>` : ''}</div>` : ''}
            <div class="row" style="gap:6px"><button class="btn sm" type="button" data-act="srch-crew" data-id="${c.id}">فتح الفرقة</button>${can('edit') ? html`<button class="btn sm pri" type="button" data-act="org-assign" data-id="${c.id}">إسناد عمل لهذه الفرقة</button>` : ''}</div></li>`; })}</ul></div>`)}</section>`; })}`;
}
const engNm = (p) => (p && p.name ? (/^م[./ ]/.test(p.name) ? p.name : 'م. ' + p.name) : 'بدون مهندس');
// "م. فلان — مراقب كهرباء 2 · X-03 · فرع …" — used wherever a job is assigned to a crew
function crewAssignOpts(blank) {
  const C = DB.crews.slice().sort((a, b) => ((a.eng && a.eng.name) || '').localeCompare((b.eng && b.eng.name) || '', 'ar') || a.id.localeCompare(b.id));
  return [['', blank || '— بدون —']].concat(C.map((c) => { const n = jobsV().filter((j) => j.crewId === c.id && j.st !== 'done').length; return [c.id, engNm(c.eng) + ' ← ' + (c.sup && c.sup.name ? c.sup.name + ' (' + supTag(c) + ')' : 'بدون مراقب') + ' · ' + c.id + ' · ' + n + ' مفتوح']; }));
}
const ORG_ACT = {
  'org-b': (d) => { UI.orgB = d.v; render(); },
  'org-assign': (d) => {
    const c = crewById(d.id); if (!c || !need('edit')) return;
    const J = jobsV().filter((j) => j.st !== 'done' && j.crewId !== c.id && jobCanEdit(j)); if (!J.length) return toast('لا توجد أعمال مفتوحة يمكنك إسنادها.', 'err');
    openForm('إسناد عمل إلى ' + (c.eng ? engNm(c.eng) : c.id) + ' — ' + (c.sup ? c.sup.name : ''), [{ k: 'job', label: 'العمل / المعاملة', type: 'select', opts: J.map((j) => [j.id, (j.uid || j.id) + ' · ' + (j.title || j.kind || '') + (j.crewId ? ' (حالياً ' + j.crewId + ')' : ' (غير مُسند)')]), val: J[0].id, wide: true }], (v) => {
      const j = DB.jobs.find((x) => x.id === v.job); if (!j) return 'اختر العمل.'; if (!jobCanEdit(j)) return 'لا تملك تعديل هذا العمل.';
      j.crewId = c.id; audit(CUR.name, 'إسناد عمل', (j.uid || j.id) + ' → ' + c.id); toast('أُسند العمل إلى ' + c.id + ' وسيُبلَّغ المهندس والمراقب.');
    }, { ok: 'إسناد' });
  },
};

// ---------- departments + responsible engineer (HQ → branch → engineer → department → crew → people) ----------
const DEPTS = { civil: 'القسم المدني', elec: 'القسم الكهربائي', equip: 'قسم المعدات', om: 'التشغيل والصيانة' };
const DEPT_RULES = [['equip', /سائق|مشغل|ميكانيك|كرين|قلاب|سطحة|بوبكات|بويكات|جي سي بي|ونش|حفار|لودر|مدحلة|ديانة|operator|driver/i], ['elec', /كهرب|كابل|عداد|محول|موصل|خطوط هوائية|electric|cable/i], ['civil', /مدني|عامل|بناء|نجار|حداد|مساح|أسفلت|اسفلت|خرسان|مبلط|سباك|civil|labou?r/i]];
function autoDept(job) { const j = String(job || ''); const r = DEPT_RULES.find((x) => x[1].test(j)); return r ? r[0] : 'om'; }
const deptOf = (e) => (e && DEPTS[e.dept] ? e.dept : autoDept(e && e.job));
// the engineer a person reports to: set on the card, else the engineer of the crew they work in
function empEngineer(e) { if (e.engName) return e.engName; const l = empLink(e); return l && l.crew.eng ? l.crew.eng.name : ''; }
function engineerNames() {
  const S = new Map(); const add = (n, why) => { n = String(n || '').trim(); if (n && !S.has(normName(n))) S.set(normName(n), [n, why]); };
  DB.crews.forEach((c) => c.eng && add(c.eng.name, 'مهندس الفرقة ' + c.id));
  DB.users.filter((u) => u.role === 'eng' && u.active !== false).forEach((u) => add(u.name, 'مستخدم مهندس'));
  (DB.employees || []).filter((e) => /مهندس/.test(e.job || '')).forEach((e) => add(e.name, e.job));
  DB.jobs.forEach((j) => j.assignEng && add(j.assignEng, 'مهندس معاملات أودو'));
  return [...S.values()].sort((a, b) => normName(a[0]).localeCompare(normName(b[0]), 'ar'));
}
// a technician/worker belongs to one crew only (engineers and supervisors may lead several)
function workerCrew(p, exceptId) {
  return DB.crews.find((c) => c.id !== exceptId && (c.workers || []).some((w) => (p.empId && w.empId === p.empId) || (p.iqama && w.iqama === p.iqama) || (!p.iqama && !p.empId && p.name && normName(w.name) === normName(p.name))));
}
function deptSummary(list) {
  const T = {}; list.forEach((e) => { const b = e.branch || (empLink(e) && empLink(e).crew.branch) || 'بدون فرع'; const k = deptOf(e); T[b] = T[b] || { civil: 0, elec: 0, equip: 0, om: 0, n: 0 }; T[b][k]++; T[b].n++; });
  return T;
}
function orgDeptPanel() {
  const E = (DB.employees || []).filter(empInScope); if (!E.length) return '';
  const T = deptSummary(E); const B = Object.keys(T).sort((a, b) => T[b].n - T[a].n); const df = UI.orgD || '';
  const engs = {}; E.filter((e) => !df || deptOf(e) === df).forEach((e) => { const n = empEngineer(e) || '— بدون مهندس مسؤول'; engs[n] = (engs[n] || 0) + 1; });
  const EL = Object.entries(engs).sort((a, b) => b[1] - a[1]);
  return html`<section class="card orgdept"><div class="row between" style="gap:8px;flex-wrap:wrap"><div><h2 style="font-size:20px;margin:0">الأقسام حسب الفرع</h2><p class="t-mut" style="margin:2px 0 0">${E.length.toLocaleString('ar-SA')} موظفاً. القسم يُحدَّد تلقائياً من المهنة ويمكن تعديله من ملف الموظف.</p></div>
    <div class="row" style="gap:6px"><button class="btn sm" type="button" data-act="org-csv">تقرير CSV</button></div></div>
    <div class="chips" role="group" aria-label="القسم"><button type="button" class="chip" data-act="org-d" data-v="" aria-pressed="${!df}">كل الأقسام</button>${Object.keys(DEPTS).map((k) => html`<button type="button" class="chip" data-act="org-d" data-v="${k}" aria-pressed="${df === k}">${DEPTS[k]}</button>`)}</div>
    <div class="tblw"><table class="tbl"><thead><tr><th>الفرع</th>${Object.keys(DEPTS).map((k) => html`<th>${DEPTS[k]}</th>`)}<th>الإجمالي</th></tr></thead><tbody>${B.map((b) => html`<tr><td><b>${b}</b></td>${Object.keys(DEPTS).map((k) => html`<td class="${df === k ? 'hl' : ''}">${T[b][k] || '—'}</td>`)}<td><b>${T[b].n}</b></td></tr>`)}</tbody></table></div>
    <h3 style="font-size:15px;margin:14px 0 6px">الموظفون حسب المهندس المسؤول${df ? ' — ' + DEPTS[df] : ''}</h3>
    <ul class="orgengs">${EL.slice(0, 40).map(([n, c]) => html`<li><button type="button" class="lnk" data-act="org-e" data-v="${n}" aria-pressed="${UI.orgE === n}">${n}</button><b>${c}</b></li>`)}</ul>${EL.length > 40 ? html`<p class="t-mut">+${EL.length - 40} مهندساً آخر في تقرير CSV.</p>` : ''}</section>`;
}
function orgCsv() {
  const esc = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  const rows = [['الاسم', 'الإقامة', 'الرقم الوظيفي', 'المهنة', 'القسم', 'الفرع', 'المهندس المسؤول', 'الفرقة', 'الدور في الفرقة', 'الشركة']];
  (DB.employees || []).filter(empInScope).forEach((e) => { const l = empLink(e); rows.push([e.name, canSearch() ? e.iqama : maskIqama(e.iqama), e.empNo, e.job, DEPTS[deptOf(e)], e.branch || (l ? l.crew.branch : ''), empEngineer(e), l ? l.crew.id : '', l ? l.role : '', COMPANY[e.company] || '']); });
  return new Blob(['﻿' + rows.map((r) => r.map(esc).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
}
Object.assign(ORG_ACT, {
  'org-d': (d) => { UI.orgD = d.v || ''; render(); },
  'org-csv': () => download(orgCsv(), 'الهيكل-' + today() + '.csv'),
});
