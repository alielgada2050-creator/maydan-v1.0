// ================= 80 · global search (iqama · plate · istimara · unit number) =================
// Who: project manager, platform admin and HR (fleet/cars). Everyone else never sees the button or the view.
// What: one index over employees, crew people (engineer, supervisor, workers, drivers) and every unit
// (supervisor cars, equipment, dynas). Matching ignores spaces/dashes, Arabic-Indic digits and
// maps Saudi plate letters (أ ب ح د ر س ص ط ع ق ك ل م ن هـ و ى) to their Latin twins, so
// "أ ب ج 1234", "ABJ1234" and "١٢٣٤" all find the same car.
const SEARCH_ROLES = ['pm', 'admin', 'hr'];
const canSearch = () => !!CUR && SEARCH_ROLES.includes(CUR.role);
const PLATE_AR = { 'ا': 'a', 'أ': 'a', 'إ': 'a', 'آ': 'a', 'ب': 'b', 'ح': 'j', 'ج': 'j', 'د': 'd', 'ر': 'r', 'س': 's', 'ص': 'x', 'ط': 't', 'ع': 'e', 'ق': 'g', 'ك': 'k', 'ل': 'l', 'م': 'z', 'ن': 'n', 'ه': 'h', 'ـ': '', 'و': 'u', 'ى': 'v', 'ي': 'v' };
function srchNorm(s) {
  return String(s == null ? '' : s).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
    .replace(/[\s\-_/.,:|·]+/g, '').toLowerCase();
}
const srchPlate = (s) => srchNorm(s).replace(/[؀-ۿ]/g, (c) => (c in PLATE_AR ? PLATE_AR[c] : c));
// does query q hit any of the values? returns the label of the first field that matched (or '')
function srchHit(q, fields) {
  const a = srchNorm(q), b = srchPlate(q); if (!a) return '';
  for (const f of fields) { if (!f || f[1] == null || f[1] === '') continue; const v = String(f[1]); if (srchNorm(v).includes(a) || (b.length > 1 && srchPlate(v).includes(b))) return f[0]; }
  return '';
}
const SRCH_KIND = { emp: 'موظف', person: 'فرد بالفرقة', unit: 'معدة / سيارة', job: 'معاملة' };
function searchIndex() {
  const out = []; const seenIq = new Set(); const byKey = {};
  const crews = (typeof crewsV === 'function' ? crewsV() : DB.crews) || [];
  const roleOf = (c, p) => (c.eng === p ? 'مهندس' : c.sup === p ? 'مراقب' : p.role || 'عامل');
  crews.forEach((c) => {
    const people = [c.eng, c.sup].concat(c.workers || []).filter(Boolean);
    people.forEach((p) => {
      const key = p.empId || p.iqama || ''; const prev = key && byKey[key];
      if (prev) { if (!prev.crews.includes(c.id)) { prev.crews.push(c.id); prev.sub = prev.role + ' · ' + prev.crews.join('، '); } return; }
      if (p.iqama) seenIq.add(p.iqama); const role = roleOf(c, p);
      const it = { kind: 'person', title: p.name || '—', role, sub: role + ' · ' + c.id + ' ' + c.name, crew: c.id, crews: [c.id], iq: p.iqama || '', empId: p.empId || '', f: [['رقم الإقامة', p.iqama], ['الاسم', p.name], ['الجوال', p.phone]] };
      if (key) byKey[key] = it; out.push(it);
    });
    const units = [{ u: c.sup && c.sup.car, where: 'سيارة المراقب', drv: c.sup }].concat((c.eq || []).map((u) => ({ u, where: u.kind, drv: u.driver })), (c.workers || []).filter((w) => w.dyna).map((w) => ({ u: w.dyna, where: 'دينا', drv: w.dyna.driver || w })));
    units.forEach((x) => {
      const u = x.u; if (!u) return; if (x.drv && x.drv.iqama && x.where !== 'سيارة المراقب') seenIq.add(x.drv.iqama);
      out.push({ kind: 'unit', title: (u.kind || x.where) + ' ' + (u.code || ''), sub: x.where + ' · ' + c.id + (x.drv && x.drv.name ? ' · السائق ' + x.drv.name : ''), crew: c.id, code: u.code || '',
        f: [['رقم اللوحة / المعدة', u.code], ['رقم الاستمارة', u.regNo], ['رقم الهيكل', u.vin], ['إقامة السائق', x.drv && x.drv.iqama], ['السائق', x.drv && x.drv.name], ['الطراز', u.model]] });
    });
  });
  DB.jobs.filter((j) => j.flow && (typeof jobVisible !== 'function' || jobVisible(j))).forEach((j) => {
    out.push({ kind: 'job', title: (j.uid || j.txNo || j.id) + ' — ' + (j.kind || ''), sub: [j.district, j.office, FL_STAGES[j.stage] ? FL_STAGES[j.stage][0] : '', j.crewId ? 'الفرقة ' + j.crewId : 'غير مُسندة'].filter(Boolean).join(' · '), job: j.id, crew: j.crewId || '',
      f: [['الرقم الموحد', j.uid], ['رقم المعاملة', j.txNo], ['رقم الأساس', j.baseNo], ['أمر العمل', j.cert || j.woNo], ['رقم الرخصة', [j.permit].concat((j.permits || []).map((p) => p.no)).filter(Boolean).join(' ')], ['رقم سداد', (j.permits || []).map((p) => p.sadad).join(' ')], ['SAP', j.sapNo], ['المهندس', j.assignEng], ['الحي', j.district]] });
  });
  (DB.employees || []).filter((e) => typeof empInScope !== 'function' || empInScope(e)).forEach((e) => {
    if (e.iqama && seenIq.has(e.iqama)) return; // already listed with their crew
    const l = typeof empLink === 'function' ? empLink(e) : null;
    out.push({ kind: 'emp', title: e.name || '—', sub: (e.job || '') + (l ? ' · ' + l.crew.id : ' · غير مرتبط بفرقة'), crew: l ? l.crew.id : '', iq: e.iqama || '', empId: e.id, f: [['رقم الإقامة', e.iqama], ['الرقم الوظيفي', e.empNo], ['الاسم', e.name], ['الجوال', e.phone]] });
  });
  return out;
}
function searchRun(q, max) {
  if (!canSearch() || srchNorm(q).length < 2) return [];
  const r = []; for (const it of searchIndex()) { const hit = srchHit(q, it.f); if (hit) { r.push(Object.assign({ hit }, it)); if (max && r.length >= max) break; } }
  return r;
}
function searchRow(it) {
  const go = [];
  if (it.kind === 'job') { go.push(html`<button class="btn sm dark" type="button" data-act="srch-job" data-id="${it.job}">فتح المعاملة</button>`); const jj = DB.jobs.find((x) => x.id === it.job); if (jj && jobCanEdit(jj)) go.push(html`<button class="btn sm pri" type="button" data-act="srch-assign" data-id="${it.job}">${it.crew ? 'تغيير الفرقة' : 'إسناد فرقة'}</button>`); return html`<li class="srch-r"><span class="srch-k k-${it.kind}">${SRCH_KIND[it.kind]}</span><div class="srch-t"><b>${it.title}</b><small>${it.sub}</small><small class="srch-hit">طابق: ${it.hit}</small></div><div class="row">${go}</div></li>`; }
  if (it.kind === 'unit') go.push(html`<button class="btn sm dark" type="button" data-act="srch-eq" data-id="${it.code}">في سجل المعدات</button>`);
  (it.crews || (it.crew ? [it.crew] : [])).slice(0, 4).forEach((id, i, all) => go.push(html`<button class="btn sm" type="button" data-act="srch-crew" data-id="${id}">${all.length > 1 ? 'الفرقة ' + id : 'فتح الفرقة'}</button>`));
  if (it.kind !== 'unit' && it.empId && empById(it.empId)) go.push(html`<button class="btn sm" type="button" data-act="pf-open" data-id="${it.empId}">الملف التعريفي</button>`);
  if (it.kind !== 'unit' && (it.iq || it.empId) && canSeeCards()) go.push(html`<button class="btn sm" type="button" data-act="srch-card" data-id="${it.iq || it.title}">البطاقة</button>`);
  return html`<li class="srch-r"><span class="srch-k k-${it.kind}">${SRCH_KIND[it.kind]}</span><div class="srch-t"><b>${it.title}</b><small>${it.sub}</small><small class="srch-hit">طابق: ${it.hit}</small></div><div class="row">${go}</div></li>`;
}
// compact search box with live results — used in the search view, crews, equipment and team cards
// ONE search field for the whole platform (top bar): it filters the list on the current page and,
// for PM / admin / HR, also searches every employee, crew member, unit and transaction.
const TOPQ_KEYS = ['gQ', 'qQ', 'orgQ', 'cardQ', 'eqQ', 'txQ', 'empQ', 'flQ', 'taskQ', 'repQ'];
function setTopQ(v) { UI.topQ = v; TOPQ_KEYS.forEach((k) => { UI[k] = v; }); }
const TOPQ_PH = { cards: 'ابحث في بطاقات الفريق: اسم، إقامة، مهنة…', crews: 'ابحث في الفرق والأفراد والمعدات…', equip: 'ابحث في المعدات: لوحة، رقم، سائق…', flow: 'ابحث في المعاملات: أساس، رخصة، أمر عمل، حي…', reports: 'ابحث في البلاغات: أساس، رخصة، حي، فرقة…', users: 'ابحث في الموظفين والمستخدمين…', quals: 'ابحث في الشهادات…', org: 'ابحث في الهيكل…', tasks: 'ابحث في الأعمال…' };
const TOPQ_LIST = ['cards', 'crews', 'equip', 'flow', 'reports', 'users', 'quals', 'org', 'tasks', 'docs', 'search'];
function topSearch(row) {
  const q = UI.topQ || ''; const g = canSearch() && srchNorm(q).length >= 2 && UI.view !== 'search'; const res = g ? searchRun(q, 6) : [];
  return html`<div class="tq ${row ? 'tq-row' : ''}" role="search"><label class="sr" for="tq">بحث</label><span class="tq-in">${new Safe('<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>')}<input class="in" id="tq" type="search" autocomplete="off" inputmode="search" data-input="top-q" value="${q}" placeholder="${TOPQ_PH[UI.view] || (canSearch() ? 'بحث شامل: إقامة، لوحة، استمارة، أساس، رخصة، أمر عمل…' : 'بحث في هذه الصفحة…')}"><kbd aria-hidden="true">Ctrl K</kbd>${q ? html`<button type="button" class="tq-x" data-act="srch-clr" aria-label="مسح البحث">×</button>` : ''}</span>
    ${g ? (TOPQ_LIST.includes(UI.view) ? html`<p class="tq-n">${res.length ? html`${res.length >= 6 ? '6+' : res.length} نتيجة في كل المنصة <button class="btn ghost sm" type="button" data-act="nav" data-v="search">عرضها</button>` : ''}</p>` : html`<div class="tq-res">${res.length ? html`<ul class="srch-l">${res.map(searchRow)}</ul>${res.length >= 6 ? html`<button class="btn ghost sm" type="button" data-act="nav" data-v="search">كل النتائج</button>` : ''}` : html`<p class="muted">لا نتائج مطابقة.</p>`}</div>`) : ''}</div>`;
}
function searchBox(compact) {
  if (!canSearch()) return '';
  const q = UI.gQ || ''; const res = searchRun(q, compact ? 8 : 200);
  if (!compact) return html`<div class="srch">${srchNorm(q).length >= 2 ? html`<p class="muted srch-n" role="status">${res.length ? res.length + ' نتيجة' : 'لا نتائج مطابقة.'}</p><ul class="srch-l">${res.map(searchRow)}</ul>` : html`<p class="muted">اكتب في خانة البحث أعلى الصفحة (حرفان على الأقل).</p>`}</div>`;
  return html`<div class="srch ${compact ? 'srch-c' : ''}" role="search"><label class="sr" for="gq">بحث برقم الإقامة أو اللوحة أو الاستمارة</label>
    <div class="srch-in">${new Safe('<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>')}<input class="in" id="gq" type="search" autocomplete="off" inputmode="search" placeholder="رقم إقامة، لوحة، استمارة، معدة، أمر عمل، أساس، رخصة، أو الرقم الموحد…" value="${q}" data-input="g-q">${q ? html`<button class="btn ghost sm" type="button" data-act="srch-clr" aria-label="مسح البحث">مسح</button>` : ''}</div>
    ${srchNorm(q).length >= 2 ? html`<p class="muted srch-n" role="status">${res.length ? res.length + (compact && res.length >= 8 ? '+ نتيجة — افتح البحث الشامل للمزيد' : ' نتيجة') : 'لا نتائج مطابقة.'}${compact && res.length >= 8 ? html` <button class="btn ghost sm" type="button" data-act="nav" data-v="search">البحث الشامل</button>` : ''}</p><ul class="srch-l">${res.map(searchRow)}</ul>` : ''}</div>`;
}
function viewSearch() {
  if (!canSearch()) return html`<p class="alert note">البحث الشامل متاح لمدير المشروع ومدير المنصة والموارد البشرية.</p>`;
  return html`<div class="ph"><div><h1 style="font-size:28px">البحث الشامل</h1><p>ابحث برقم الإقامة أو رقم لوحة السيارة أو رقم الاستمارة أو رقم المعدة — في الموظفين وأفراد الفرق والمعدات والسيارات.</p></div></div>
  <div class="card">${searchBox(false)}<p class="muted" style="font-size:12px;margin-top:10px">تلميح: الأرقام العربية والإنجليزية سواء، والمسافات والشرطات تُتجاهل، وحروف اللوحة العربية تطابق نظيرتها اللاتينية (أ=A، ب=B، ح=J…). اختصار لوحة المفاتيح: Ctrl+K.</p></div>`;
}
const SEARCH_ACT = {
  'srch-clr': () => { setTopQ(''); render(); const n = $('#tq'); if (n) n.focus(); },
  'tq-focus': () => { navDrawer(false, true); const n = $('#tq'); if (n) { n.focus(); n.select(); } },
  'srch-crew': (d) => { UI.sel = d.id; UI.view = 'crews'; UI.move = null; render(); window.scrollTo(0, 0); },
  'srch-eq': (d) => { UI.eqFilter = 'all'; setTopQ(d.id || ''); UI.view = 'equip'; render(); window.scrollTo(0, 0); },
  'srch-job': (d) => { const j = DB.jobs.find((x) => x.id === d.id); if (!j) return; UI.flSel = j.id; UI.flPipe = j.pipe === 'sheet' ? 'sheet' : 'field'; UI.view = 'flow'; render(); window.scrollTo(0, 0); },
  'srch-assign': (d) => {
    const j = DB.jobs.find((x) => x.id === d.id); if (!j || !jobCanEdit(j)) return toast('لا تملك تعديل هذه المعاملة.', 'err');
    openForm('إسناد ' + (j.uid || j.txNo) + ' إلى فرقة', [{ k: 'crewId', label: 'الفرقة المنفذة (المهندس ← المراقب)', type: 'select', opts: crewAssignOpts('— بدون إسناد'), val: j.crewId || '', wide: true }, { k: 'note', label: 'ملاحظة للفرقة (اختياري)', type: 'textarea' }], (v) => {
      j.crewId = v.crewId || ''; if (v.note && v.note.trim()) j.log.push({ tm: nowIso(), stage: j.stage, by: CUR.name, note: v.note.trim().slice(0, 600) }); jobTouch(j); audit(CUR.name, 'إسناد معاملة', (j.uid || j.id) + ' → ' + (j.crewId || 'بدون')); toast(j.crewId ? 'أُسندت إلى ' + j.crewId + ' وسيُبلَّغ المهندس والمراقب.' : 'أُلغي الإسناد.');
    }, { ok: 'إسناد' });
  },
  'srch-card': (d) => { setTopQ(d.id || ''); UI.view = 'cards'; render(); window.scrollTo(0, 0); },
};
const SEARCH_ICON = 'M11 18a7 7 0 1 1 0-14 7 7 0 0 1 0 14zM20 20l-3.5-3.5';
function searchMbarBtn() {
  return html`<button type="button" class="mb-btn" data-act="tq-focus" aria-label="بحث">${new Safe('<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="' + SEARCH_ICON + '"/></svg>')}</button>`;
}
function searchKey(e) {
  if (!(e.ctrlKey || e.metaKey) || (e.key !== 'k' && e.key !== 'K') || !CUR) return;
  e.preventDefault(); const n = $('#tq'); if (n) { n.focus(); n.select(); }
}
