// ================= 86 · follow-up center: reports, lab failures, returns from consultant / center, permits expired on the platform =================
// One list (DB.reports) for everything that has a deadline after the work is done:
//   lab   راسب المختبر URS           7 days from receipt
//   pdc   معاد من الاستشاري PDC       60 days from receipt
//   ripc  معاد من مركز المشاريع RIPC  60 days from receipt
//   b940  بلاغ البلدية 940            3 days
//   viol  مخالفة مركز المشاريع        7 days
//   exp   منتهية على المنصة           60 days from the permit's expiry date (created automatically from transactions)
// Alerts fire once per threshold (15, 7, 3, 0 days and overdue), never daily repeats.
const FU_MARKS = [15, 7, 3, 0];
const FU_BUCKETS = [['over', 'متأخرة'], ['d7', '7 أيام فأقل'], ['d15', '8 – 15 يوماً'], ['later', 'أكثر من 15 يوماً']];
const FU_ST = [['open', 'المفتوحة'], ['routed', 'الموجّهة'], ['resolved', 'المعالجة'], ['all', 'الكل']];
const fuDays = (r) => daysTo(r.due);
function fuBucket(r) { const d = fuDays(r); return d < 0 ? 'over' : d <= 7 ? 'd7' : d <= 15 ? 'd15' : 'later'; }
function fuPill(r) {
  if (r.st === 'resolved') return html`<span class="pill mutp">—</span>`;
  const d = fuDays(r); return html`<span class="pill ${d < 0 ? 'bad fu-over' : d <= 7 ? 'bad' : d <= 15 ? 'warn' : 'info'}">${d < 0 ? 'متأخر ' + -d + ' يوم' : d === 0 ? 'آخر يوم' : 'باقي ' + d + ' يوم'}</span>`;
}
const fuJob = (r) => (r.jobId ? DB.jobs.find((j) => j.id === r.jobId) : null);
const fuOffice = (r) => r.office || (fuJob(r) || {}).office || '';
function fuInScope(r) { if (scopeAll()) return true; const j = fuJob(r); if (j) return jobInScope(j); if (r.crewId) { const c = crewById(r.crewId); return !!c && crewInScope(c); } return can('notify'); }
function fuList() {
  const q = srchNorm(UI.repQ || ''); const kf = UI.repK || '', sf = UI.repSt || 'open', bf = UI.repB || '', of = UI.repOff || '', df = UI.repDist || '';
  return (DB.reports || []).filter(fuInScope).filter((r) => (!kf || r.kind === kf) && (sf === 'all' || (sf === 'open' ? r.st !== 'resolved' : r.st === sf)) && (!bf || (r.st !== 'resolved' && fuBucket(r) === bf)) && (!of || fuOffice(r) === of) && (!df || r.district === df)
    && (!q || srchNorm([r.baseNo, r.permit, r.district, r.note, r.kindName, r.crewId, fuOffice(r), r.txNo, r.labNo, r.consultant].join(' ')).includes(q)))
    .sort((a, b) => (a.st === 'resolved') - (b.st === 'resolved') || String(a.due).localeCompare(String(b.due)));
}
function fuText(r) {
  const j = fuJob(r);
  return '«ميدان» — ' + r.kindName + '\n' + (j ? flJobText(j) : 'الأساس ' + (r.baseNo || '—') + ' · الرخصة ' + (r.permit || '—') + (r.district ? ' · ' + r.district : '')) + (r.note ? '\n' + r.note : '') + '\nالمهلة حتى ' + r.due + ' (' + (fuDays(r) < 0 ? 'متأخر ' + -fuDays(r) + ' يوم' : 'باقي ' + fuDays(r) + ' يوم') + ')' + (r.lat ? '\nالموقع: https://maps.google.com/?q=' + r.lat + ',' + r.lng : j && flNav(j) ? '\nالملاحة: ' + flNav(j) : '');
}
function fuPeople(r) {
  const P = []; const c = r.crewId && crewById(r.crewId); if (c) { if (c.sup && c.sup.phone) P.push({ name: c.sup.name, phone: c.sup.phone, role: 'المراقب' }); if (c.eng && c.eng.phone) P.push({ name: c.eng.name, phone: c.eng.phone, role: 'المهندس' }); }
  if (r.to) flWho(r.to, [fuOffice(r)].filter(Boolean)).forEach((p) => { if (p.phone && !P.some((x) => x.phone === p.phone)) P.push({ name: p.name, phone: p.phone, role: FL_ROLES[r.to] || '' }); });
  return P;
}

// ---------- automatic: permits that expired on the platform (60 days to close) ----------
function fuPermitExp(j) { const L = [j.permitExp].concat((j.permits || []).map((p) => p.exp)).filter((x) => x && /^\d{4}-\d{2}-\d{2}$/.test(x)); return L.length ? L.sort().pop() : ''; }
function fuSync() {
  if (!DB || !Array.isArray(DB.jobs)) return 0; DB.reports = DB.reports || []; let n = 0; const td = today();
  const keys = new Set(DB.reports.map((r) => r.key).filter(Boolean));
  DB.jobs.forEach((j) => {
    if (j.stage === 'closed' || j.st === 'done') return; const pe = fuPermitExp(j); if (!pe || pe >= td) return; const key = 'exp:' + j.id + ':' + pe; if (keys.has(key)) return;
    DB.reports.unshift({ id: uid('rp'), key, kind: 'exp', kindName: FL_REPORT_KINDS.exp[0], jobId: j.id, baseNo: j.baseNo || '', permit: j.permit || ((j.permits || [])[0] || {}).no || '', txNo: j.txNo || '', district: j.district || '', office: j.office || '', crewId: j.crewId || '', lat: j.lat || null, lng: j.lng || null, note: 'انتهت الرخصة ' + pe + ' — يلزم الإغلاق على المنصة خلال 60 يوماً', recv: pe, due: addDays(60, pe), st: 'open', to: '', tm: nowIso(), by: 'النظام', src: 'auto' }); keys.add(key); n++;
  });
  return n;
}
// once per threshold, per item
function fuTick() {
  let n = fuSync(); const td = today();
  (DB.reports || []).forEach((r) => {
    if (r.st === 'resolved') return; const d = fuDays(r); r.al = r.al || {};
    const mark = d < 0 ? 'o' + Math.floor(-d / 7) : FU_MARKS.slice().reverse().find((m) => d <= m);
    if (mark === undefined || r.al[mark]) return;
    r.al[mark] = td; const j = fuJob(r);
    flNotify('report', ['permits_sup', 'civil'], r.kindName + ' — ' + (d < 0 ? 'متأخر ' + -d + ' يوم' : d === 0 ? 'آخر يوم في المهلة' : 'باقي ' + d + ' يوم'), fuText(r), j ? [j] : [], { prio: d <= 7 ? 1 : 2 }); n++;
  });
  return n;
}

// ---------- import / export ----------
const FU_COLS = { kind: ['النوع', 'نوع', 'kind', 'type', 'الحالة'], baseNo: ['رقم الأساس', 'الأساس', 'base', 'base no', 'baseno'], permit: ['رقم الرخصة', 'الرخصة', 'رقم التصريح', 'permit', 'permit no'], txNo: ['رقم المعاملة', 'أمر العمل', 'الرقم الموحد', 'work order', 'txno'],
  district: ['الحي', 'district', 'neighborhood'], office: ['المكتب', 'الفرع', 'office', 'branch'], recv: ['تاريخ الاستلام', 'تاريخ الإعادة', 'التاريخ', 'date', 'received'], due: ['المهلة', 'تاريخ المهلة', 'due', 'deadline'], permitExp: ['انتهاء الرخصة', 'تاريخ انتهاء الرخصة', 'permit expiry', 'expiry'],
  note: ['الملاحظة', 'الملاحظات', 'السبب', 'سبب الإعادة', 'note', 'notes', 'reason'], loc: ['الموقع', 'اللوكيشن', 'location', 'coordinates'], lat: ['lat', 'latitude', 'خط العرض'], lng: ['lng', 'lon', 'longitude', 'خط الطول'], crewId: ['الفرقة', 'crew'] };
function fuKindOf(t, dflt) { t = String(t || ''); if (FL_REPORT_KINDS[t]) return t; return /مختبر|راسب|URS/i.test(t) ? 'lab' : /استشار|PDC/i.test(t) ? 'pdc' : /مركز|RIPC/i.test(t) ? 'ripc' : /940|بلاغ/.test(t) ? 'b940' : /مخالف/.test(t) ? 'viol' : /منته|expired/i.test(t) ? 'exp' : dflt; }
function fuDate(v) {
  if (v == null || v === '') return ''; if (typeof v === 'number' || /^\d{5}(\.\d+)?$/.test(String(v))) { const n = Number(v); if (n > 20000 && n < 80000) return new Date(Date.UTC(1899, 11, 30) + n * 86400000).toISOString().slice(0, 10); }
  const s = String(v).trim().replace(/[٠-٩]/g, (c) => '٠١٢٣٤٥٦٧٨٩'.indexOf(c)); let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/); if (m) return m[1] + '-' + m[2].padStart(2, '0') + '-' + m[3].padStart(2, '0');
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/); return m ? m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0') : '';
}
function fuObjects(rows) {
  if (!rows.length) return []; if (!Array.isArray(rows[0])) return rows; const H = rows[0].map((h) => String(h || '').trim().toLowerCase());
  const idx = {}; Object.keys(FU_COLS).forEach((k) => { const i = H.findIndex((h) => FU_COLS[k].some((a) => h === a.toLowerCase())); if (i >= 0) idx[k] = i; });
  return rows.slice(1).map((r) => { const o = {}; Object.keys(idx).forEach((k) => { o[k] = r[idx[k]]; }); return o; });
}
function fuImport(objs, dflt) {
  const out = { add: 0, dup: 0, bad: 0 }; DB.reports = DB.reports || []; const have = new Set(DB.reports.map((r) => [r.kind, r.baseNo || r.permit, r.recv].join('|')));
  objs.slice(0, 5000).forEach((o) => {
    const kind = fuKindOf(o.kind, dflt); const K = FL_REPORT_KINDS[kind]; const baseNo = String(o.baseNo || '').trim().slice(0, 40), permit = String(o.permit || '').trim().slice(0, 40), txNo = String(o.txNo || '').trim().slice(0, 40);
    if (!K || (!baseNo && !permit && !txNo)) { out.bad++; return; }
    const pe = fuDate(o.permitExp); const recv = kind === 'exp' ? pe || fuDate(o.recv) : fuDate(o.recv) || today(); if (!recv) { out.bad++; return; }
    const k = [kind, baseNo || permit, recv].join('|'); if (have.has(k)) { out.dup++; return; } have.add(k);
    const j = DB.jobs.find((x) => (baseNo && x.baseNo === baseNo) || (permit && (x.permit === permit || (x.permits || []).some((p) => p.no === permit))) || (txNo && x.txNo === txNo));
    let lat = Number(o.lat), lng = Number(o.lng); const lm = String(o.loc || '').match(/(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/); if (lm) { lat = Number(lm[1]); lng = Number(lm[2]); }
    const ok = isFinite(lat) && isFinite(lng) && lat > 15 && lat < 33 && lng > 34 && lng < 56;
    DB.reports.unshift({ id: uid('rp'), kind, kindName: K[0], jobId: j ? j.id : '', baseNo: baseNo || (j && j.baseNo) || '', permit: permit || (j && j.permit) || '', txNo: txNo || (j && j.txNo) || '', district: String(o.district || (j && j.district) || '').trim().slice(0, 60), office: String(o.office || (j && j.office) || '').trim().slice(0, 60), crewId: String(o.crewId || (j && j.crewId) || '').trim().slice(0, 20),
      lat: ok ? lat : j && j.lat || null, lng: ok ? lng : j && j.lng || null, note: String(o.note || '').trim().slice(0, 500), recv, due: fuDate(o.due) || addDays(K[1], recv), st: 'open', to: '', tm: nowIso(), by: CUR.name, src: 'import' }); out.add++;
  });
  return out;
}
function fuRows(L) {
  return [['النوع', 'رقم الأساس', 'رقم الرخصة', 'رقم المعاملة', 'المكتب', 'الحي', 'الفرقة', 'تاريخ الاستلام', 'المهلة', 'الأيام المتبقية', 'الحالة', 'الملاحظة', 'الموقع']].concat(L.map((r) => [r.kindName, r.baseNo || '', r.permit || '', r.txNo || '', fuOffice(r), r.district || '', r.crewId || '', r.recv || '', r.due || '', r.st === 'resolved' ? '' : fuDays(r), r.st === 'resolved' ? 'تمت المعالجة' : r.st === 'routed' ? 'موجّه' : 'مفتوح', r.note || '', r.lat ? r.lat + ',' + r.lng : '']));
}

// ---------- view ----------
function viewReports() {
  const all = (DB.reports || []).filter(fuInScope); const open = all.filter((r) => r.st !== 'resolved'); const L = fuList(); const kf = UI.repK || '', bf = UI.repB || '', g = UI.repG || '';
  const offices = [...new Set(all.map(fuOffice).filter(Boolean))].sort(); const dists = [...new Set(all.map((r) => r.district).filter(Boolean))].sort();
  const groups = g ? L.reduce((a, r) => { const k = g === 'district' ? r.district || 'بدون حي' : g === 'office' ? fuOffice(r) || 'بدون مكتب' : g === 'kind' ? r.kindName : r.st === 'resolved' ? 'تمت المعالجة' : (FU_BUCKETS.find((b) => b[0] === fuBucket(r)) || [, ''])[1]; (a[k] = a[k] || []).push(r); return a; }, {}) : { '': L };
  const row = (r) => { const j = fuJob(r); const P = fuPeople(r); return html`<tr class="fu-${r.st === 'resolved' ? 'done' : fuBucket(r)}"><td><b>${r.kindName}</b>${r.src === 'auto' ? html`<br><small class="t-mut">تلقائي من المعاملة</small>` : ''}</td>
    <td class="ltr">${[r.baseNo, r.permit].filter(Boolean).join(' / ') || r.txNo || '—'}</td><td>${r.district || '—'}<br><small class="t-mut">${fuOffice(r)}</small>${r.lat ? html` <a class="btn sm ghost" href="${safeUrl('https://maps.google.com/?q=' + r.lat + ',' + r.lng)}" target="_blank" rel="noopener noreferrer">الخريطة</a>` : ''}</td>
    <td style="max-width:300px">${r.reason ? html`<b>${r.reason}</b><br>` : ''}${r.note || ''}${r.labNo || r.consultant ? html`<div class="t-mut" style="font-size:12px">${[r.labNo ? 'تقرير المختبر ' + r.labNo + (r.labType ? ' (' + r.labType + ')' : '') : '', r.consultant ? 'الاستشاري: ' + r.consultant + (r.consultantName ? ' — ' + r.consultantName : '') : ''].filter(Boolean).join(' · ')}</div>` : ''}${(r.files || []).length ? html`<div class="row" style="gap:4px;margin-top:4px">${r.files.map((fid, i) => html`<button class="btn sm" type="button" data-act="doc-file" data-id="${fid}">مرفق ${i + 1}</button>`)}</div>` : ''}</td><td class="ltr">${r.recv || ''}<br><b>${r.due}</b></td><td>${fuPill(r)}</td>
    <td>${r.crewId ? html`<span class="pill mutp">${r.crewId}</span>` : ''}<span class="pill ${r.st === 'resolved' ? 'ok' : r.st === 'routed' ? 'info' : 'warn'}">${r.st === 'resolved' ? 'تمت المعالجة' : r.st === 'routed' ? 'موجّه: ' + (FL_ROLES[r.to] || '') : 'مفتوح'}</span></td>
    <td><div class="row" style="gap:4px">${r.st !== 'resolved' && can('edit') ? html`<button class="btn sm" type="button" data-act="fu-assign" data-id="${r.id}">إسناد</button><select class="in fu-route" data-change="fu-route" data-id="${r.id}" aria-label="توجيه إلى"><option value="">توجيه إلى…</option>${['asphalt', 'lab', 'civil', 'permits_sup', 'hse'].filter((t) => FL_ROLES[t]).map((t) => html`<option value="${t}" ${r.to === t ? new Safe('selected') : ''}>${FL_ROLES[t]}</option>`)}</select><button class="btn sm pri" type="button" data-act="fl-rep-done" data-id="${r.id}">تمت</button>` : ''}${j ? html`<button class="btn sm" type="button" data-act="fl-goto" data-id="${j.id}">المعاملة</button>` : ''}${P.slice(0, 2).map((p) => contactLinks(p, fuText(r)))}</div></td></tr>`; };
  return html`<div class="ph"><div><h1 style="font-size:28px">البلاغات والمعادات والمنتهية</h1><p>متابعة الراسب في المختبر، والمعاد من الاستشاري والمركز (مهلة 60 يوماً)، والرخص المنتهية على المنصة (60 يوماً من تاريخ الانتهاء)، وبلاغات 940 والمخالفات — بتنبيه عند 15 و7 أيام.</p></div>
    <div class="row">${can('edit') ? html`<button class="btn pri" type="button" data-act="fl-rep" data-id="">+ تسجيل</button><button class="btn" type="button" data-act="fu-import">استيراد CSV / Excel / JSON</button>` : ''}<button class="btn" type="button" data-act="fu-export" data-k="xlsx">تصدير Excel</button><button class="btn ghost" type="button" data-act="fu-export" data-k="csv">CSV</button><button class="btn ghost" type="button" data-act="fu-export" data-k="json">JSON</button></div></div>
  <div class="flkpi">${Object.keys(FL_REPORT_KINDS).map((k) => html`<button type="button" class="flk ${kf === k ? 'on' : ''}" data-act="rep-k" data-k="${kf === k ? '' : k}"><span>${FL_REPORT_KINDS[k][0]}</span><b>${open.filter((r) => r.kind === k).length}</b></button>`)}</div>
  <div class="fu-bk" role="group" aria-label="المهلة المتبقية">${FU_BUCKETS.map(([k, t]) => html`<button type="button" class="fu-b fu-b-${k}" data-act="fu-f" data-k="repB" data-v="${bf === k ? '' : k}" aria-pressed="${bf === k}"><b>${open.filter((r) => fuBucket(r) === k).length}</b><span>${t}</span></button>`)}</div>
  <div class="card fu-tools"><div class="chips" role="group" aria-label="الحالة">${FU_ST.map(([k, t]) => html`<button type="button" class="chip" data-act="fu-f" data-k="repSt" data-v="${k}" aria-pressed="${(UI.repSt || 'open') === k}">${t}</button>`)}</div>
    <div class="row" style="gap:8px;flex-wrap:wrap"><label class="fu-sel"><span>المكتب</span><select class="in" data-change="fu-sel" data-k="repOff"><option value="">الكل</option>${offices.map((o) => html`<option ${UI.repOff === o ? new Safe('selected') : ''}>${o}</option>`)}</select></label>
      <label class="fu-sel"><span>الحي</span><select class="in" data-change="fu-sel" data-k="repDist"><option value="">الكل</option>${dists.map((o) => html`<option ${UI.repDist === o ? new Safe('selected') : ''}>${o}</option>`)}</select></label>
      <label class="fu-sel"><span>التجميع</span><select class="in" data-change="fu-sel" data-k="repG">${[['', 'بدون'], ['bucket', 'حسب الأيام المتبقية'], ['district', 'حسب الحي'], ['office', 'حسب المكتب'], ['kind', 'حسب النوع']].map(([k, t]) => html`<option value="${k}" ${g === k ? new Safe('selected') : ''}>${t}</option>`)}</select></label>
      <span class="t-mut" style="font-size:13px">${L.length} سجل${UI.repQ ? ' · بحث: ' + UI.repQ : ''}</span></div></div>
  ${Object.keys(groups).map((k) => html`${k ? html`<h2 class="fu-gh">${k} <span class="t-mut">(${groups[k].length})</span></h2>` : ''}<div class="tblw"><table class="fu-tbl"><thead><tr><th scope="col">النوع</th><th scope="col">الأساس / الرخصة</th><th scope="col">الحي والموقع</th><th scope="col">الملاحظة</th><th scope="col">الاستلام / المهلة</th><th scope="col">المتبقي</th><th scope="col">الحالة</th><th scope="col">إجراء وتواصل</th></tr></thead><tbody>${groups[k].slice(0, 300).map(row)}</tbody></table></div>`)}
  ${L.length ? '' : html`<p class="empty">لا سجلات مطابقة.</p>`}`;
}

// ---------- today's work priorities (dashboard): one ranked list from deadlines across the platform ----------
function workPriorities() {
  const P = []; const td = today();
  (DB.reports || []).filter(fuInScope).filter((r) => r.st !== 'resolved').forEach((r) => { const d = fuDays(r); if (d > 15) return; P.push({ sc: d < 0 ? 100 + Math.min(-d, 60) : d <= 7 ? 80 - d : 50 - d, lvl: d <= 7 ? 'bad' : 'warn', t: r.kindName + ' — ' + (r.baseNo || r.permit || r.txNo), sub: (r.district || '') + (r.crewId ? ' · ' + r.crewId : ' · غير مُسند'), pill: d < 0 ? 'متأخر ' + -d + ' يوم' : 'باقي ' + d + ' يوم', act: r.jobId ? ['fl-goto', r.jobId] : ['nav', 'reports'], who: fuPeople(r)[0], msg: fuText(r) }); });
  jobsV().filter((j) => j.permit && j.st !== 'done' && j.stage !== 'closed').forEach((j) => { const pd = flPermitDays(j); if (pd === null || pd >= 5) return; const c = crewById(j.crewId); P.push({ sc: 90 - pd, lvl: 'bad', t: 'الرخصة ' + j.permit + (pd < 0 ? ' منتهية والعمل قائم' : ' تنتهي قريباً'), sub: (j.district || '') + (c ? ' · ' + c.id : ''), pill: pd < 0 ? 'منتهية ' + -pd + ' يوم' : 'باقي ' + pd + ' يوم', act: ['fl-goto', j.id], who: c && c.sup, msg: '«ميدان» — الرخصة ' + j.permit + ' ' + (pd < 0 ? 'منتهية' : 'تنتهي ' + j.permitExp) + '\n' + flJobText(j) }); });
  jobsV().filter((j) => j.date === td && j.st !== 'done' && !j.crewId).forEach((j) => P.push({ sc: 70, lvl: 'warn', t: 'عمل اليوم بدون فرقة: ' + (j.uid || j.title || j.baseNo || ''), sub: j.district || '', pill: 'اليوم', act: ['fl-goto', j.id] }));
  (DB.loans || []).filter((L) => L.st === 'on' && L.until && L.until < td).forEach((L) => { const c = crewById(L.to); P.push({ sc: 60, lvl: 'warn', t: 'إعارة متأخرة: ' + L.label, sub: L.from + ' ← ' + L.to, pill: 'منذ ' + -daysTo(L.until) + ' يوم', act: ['nav-crew', L.to], who: c && c.eng, msg: '«ميدان» — انتهت إعارة ' + L.label + ' (' + L.until + ')، يرجى الإرجاع إلى ' + L.from }); });
  (DB.reqs || []).filter((r) => r.st === 'pending').slice(0, 3).forEach((r) => P.push({ sc: 40, lvl: 'info', t: 'طلب بانتظار الاعتماد', sub: r.name || r.title || '', pill: 'طلب', act: ['nav', 'users'] }));
  return P.sort((a, b) => b.sc - a.sc);
}
function prioPanel() {
  const P = workPriorities(); if (!P.length) return '';
  return html`<section class="card prio" aria-labelledby="prio-h"><div class="row between"><h2 id="prio-h" style="font-size:18px;margin:0">أولويات العمل اليوم</h2><span class="t-mut" style="font-size:12.5px">${P.length} بند مرتبة حسب الأقرب للمهلة</span></div>
    <ol class="prio-l">${P.slice(0, 8).map((x, i) => html`<li class="prio-${x.lvl}"><span class="prio-n">${i + 1}</span><div class="prio-t"><b>${x.t}</b><small>${x.sub}</small></div><span class="pill ${x.lvl}">${x.pill}</span><span class="row" style="gap:4px">${x.act[0] === 'nav' ? html`<button class="btn sm" type="button" data-act="nav" data-v="${x.act[1]}">فتح</button>` : html`<button class="btn sm" type="button" data-act="${x.act[0]}" data-id="${x.act[1]}">فتح</button>`}${x.who ? contactLinks(x.who, x.msg) : ''}</span></li>`)}</ol>
    ${P.length > 8 ? html`<button class="btn ghost sm" type="button" data-act="nav" data-v="reports">عرض كل المتابعات (${P.length})</button>` : ''}</section>`;
}

const FOLLOWUP_ACT = {
  'fu-f': (d) => { UI[d.k] = d.v || ''; render(); },
  'fu-assign': (d) => {
    const r = (DB.reports || []).find((x) => x.id === d.id); if (!r || !need('edit')) return;
    openForm('إسناد ' + r.kindName + ' — ' + (r.baseNo || r.permit), [{ k: 'crewId', label: 'الفرقة (المهندس ← المراقب)', type: 'select', opts: crewAssignOpts('— بدون —'), val: r.crewId || '', wide: true }, { k: 'note', label: 'ملاحظة', type: 'textarea', val: '' }], (v) => {
      r.crewId = v.crewId || ''; if (v.note && v.note.trim()) r.note = (r.note ? r.note + '\n' : '') + v.note.trim().slice(0, 300); if (r.st === 'open' && r.crewId) r.st = 'routed';
      const c = crewById(r.crewId); if (c) notifyPeople('report', crewPeople(c), r.kindName + ' مُسند لفرقتك', fuText(r), fuJob(r), { prio: fuDays(r) <= 7 ? 1 : 2 }); audit(CUR.name, 'إسناد بلاغ', (r.baseNo || r.permit) + ' → ' + (r.crewId || '—')); toast(c ? 'أُسند إلى ' + c.id + ' وأُبلغ المهندس والمراقب.' : 'أُلغي الإسناد.');
    }, { ok: 'إسناد' });
  },
  'fu-import': () => {
    if (!need('edit')) return;
    openForm('استيراد البلاغات والمعادات', [{ k: 'file', label: 'ملف CSV أو Excel (.xlsx) أو JSON — الصف الأول عناوين: النوع، رقم الأساس، رقم الرخصة، الحي، المكتب، تاريخ الاستلام، انتهاء الرخصة، الملاحظة، الموقع', type: 'file', wide: true },
      { k: 'kind', label: 'النوع الافتراضي إذا لم يُذكر في الملف', type: 'select', opts: Object.keys(FL_REPORT_KINDS).map((k) => [k, FL_REPORT_KINDS[k][0]]), val: 'pdc' }], async (v) => {
      const f = v.file && v.file.size ? v.file : null; if (!f) return 'اختر الملف.'; if (f.size > 15 * 1024 * 1024) return 'الملف أكبر من 15 ميجابايت.';
      let objs; try { objs = /\.json$/i.test(f.name) ? JSON.parse(await f.text()) : fuObjects(await readSheetFile(f)); if (objs && !Array.isArray(objs)) objs = objs.reports || objs.data || []; } catch (e) { return 'تعذّرت قراءة الملف.'; }
      if (!objs.length) return 'لا صفوف في الملف.'; const r = fuImport(objs, v.kind); if (!r.add && !r.dup) return 'لم يُتعرّف على أي صف — تحقق من عناوين الأعمدة (رقم الأساس أو الرخصة إلزامي).';
      audit(CUR.name, 'استيراد بلاغات', f.name + ': +' + r.add); toast('أُضيف ' + r.add + ' سجل' + (r.dup ? ' · ' + r.dup + ' مكرر تُجوهل' : '') + (r.bad ? ' · ' + r.bad + ' صف ناقص' : '') + '.'); UI.view = 'reports';
    }, { ok: 'استيراد' });
  },
  'fu-export': (d) => {
    const L = fuList(); const nm = 'البلاغات-والمعادات-' + today();
    if (d.k === 'json') return download(new Blob([JSON.stringify(L.map((r) => ({ kind: r.kind, kindName: r.kindName, baseNo: r.baseNo, permit: r.permit, txNo: r.txNo, office: fuOffice(r), district: r.district, crewId: r.crewId, recv: r.recv, due: r.due, daysLeft: r.st === 'resolved' ? null : fuDays(r), st: r.st, note: r.note, lat: r.lat, lng: r.lng })), null, 1)], { type: 'application/json' }), nm + '.json');
    const rows = fuRows(L); if (d.k === 'csv') return download(new Blob(['﻿' + rows.map((r) => r.map((c) => '"' + String(c == null ? '' : c).replace(/"/g, '""').replace(/^[=+\-@]/, "'$&") + '"').join(',')).join('\r\n')], { type: 'text/csv' }), nm + '.csv');
    download(toXlsx(rows, 'البلاغات'), nm + '.xlsx');
  },
};
