// ================= 88 · supplier registry (company, commercial registration, VAT), materials & prices, excavation calculator =================
// Supplier credibility: a 10-digit commercial registration (CR) that has not expired, a copy of the CR on file and a manual check
// by the PM/admin → «موثوق». A 15-digit VAT number (starts and ends with 3) is recorded when given.
// Calculator: open cut (حفر مفتوح) or trench (شق / ترنش) → excavation, sand, backfill, subbase, concrete, asphalt and spoil removal,
// priced with the cheapest active supplier (or the default price) — approximate, to make ordering quick; the contract tables decide.
const canSupl = () => !!CUR && ['admin', 'pm'].includes(CUR.role);
const CR_RX = /^[1-7]\d{9}$/, VAT_RX = /^3\d{13}3$/;
function suplTrust(x) {
  const crOk = CR_RX.test(x.cr || ''); const exp = x.crExp ? daysTo(x.crExp) : null;
  if (!crOk) return { lvl: 'bad', t: 'بدون سجل تجاري' }; if (exp !== null && exp < 0) return { lvl: 'bad', t: 'السجل منتهٍ' };
  if (x.verified && x.crFile) return exp !== null && exp <= 30 ? { lvl: 'warn', t: 'موثوق — السجل ينتهي خلال ' + exp + ' يوم' } : { lvl: 'ok', t: 'موثوق' };
  return { lvl: 'warn', t: x.crFile ? 'بانتظار التحقق' : 'يحتاج صورة السجل والتحقق' };
}
const suplActive = () => (DB.suppliers || []).filter((x) => x.active !== false);
const matPrice = (k) => +((DB.matPrices || {})[k]) || 0; // in the data (not settings) so the PM can maintain it
function bestOffer(k) {
  const L = suplActive().filter((x) => (!x.kinds || !x.kinds.length || x.kinds.includes(k)) && x.prices && +x.prices[k] > 0 && suplTrust(x).lvl !== 'bad').sort((a, b) => a.prices[k] - b.prices[k]);
  return L[0] ? { price: +L[0].prices[k], sup: L[0] } : { price: matPrice(k), sup: null };
}

// ---------- calculator ----------
function calcState() { const Q = qcfg(); UI.calc = UI.calc || { type: 'trench', L: 100, W: Q.width, D: Q.depth, asph: true, tiles: true, waste: true, jobId: '' }; return UI.calc; }
function calcQty(c) {
  const Q = qcfg(); const L = Math.max(0, +c.L || 0), W = Math.max(0, +c.W || 0), D = Math.max(0, +c.D || 0); if (!L || !W || !D) return null;
  const AW = W + 2 * Q.overlap; const exc = L * W * D; const sand = L * W * Q.sandT; const conc = c.tiles ? L * W * Q.concT : 0;
  const sub = c.asph ? L * AW * Q.subT : 0; const asph = c.asph ? L * AW * Q.asphT * Q.density : 0; const top = c.asph ? L * W * (Q.subT + Q.asphT) : 0;
  const back = Math.max(0, exc - sand - conc - top);
  return { exc: r2(exc), sand: r2(sand * Q.comp), backfill: r2(back * Q.comp), subbase: r2(sub * Q.comp), concrete: r2(conc), asphalt: r2(asph), asphaltArea: r2(c.asph ? L * AW : 0), waste: c.waste ? r2(exc * Q.swell) : 0 };
}
function calcLines(c) {
  const q = calcQty(c); if (!q) return null;
  const L = ['sand', 'backfill', 'subbase', 'concrete', 'asphalt', 'waste'].filter((k) => q[k] > 0).map((k) => { const o = bestOffer(k); return { k, qty: q[k], unit: SUPPLY[k][1], price: o.price, sup: o.sup, total: r2(q[k] * o.price) }; });
  const sum = r2(L.reduce((a, x) => a + x.total, 0)); return { q, L, sum, vat: r2(sum * 0.15), all: r2(sum * 1.15) };
}
function calcTab() {
  const c = calcState(); const R = calcLines(c); const J = jobsV().filter((j) => j.st !== 'done').slice(0, 400); const missing = R ? R.L.filter((x) => !x.price).length : 0;
  const f = (k, label, step) => html`<label class="cfld"><span>${label}</span><input class="in ltr" type="number" inputmode="decimal" min="0" step="${step || '0.01'}" value="${c[k]}" data-change="calc" data-k="${k}"></label>`;
  return html`<div class="card calc"><div class="row between"><h2 style="font-size:18px;margin:0">حاسبة كميات الحفرية والتكلفة</h2><span class="t-mut" style="font-size:12.5px">حساب تقريبي سريع للطلب — يُعتمد على جداول العقد الموحد</span></div>
    <div class="seg" role="group" aria-label="نوع الحفر">${[['trench', 'حفر شق (ترنش) لتمديد الكابلات'], ['open', 'حفر مفتوح (غرف، وصلات، محطات)']].map(([k, t]) => html`<button type="button" class="segb" data-act="calc-type" data-k="${k}" aria-pressed="${c.type === k}">${t}</button>`)}</div>
    <div class="cgrid">${f('L', c.type === 'open' ? 'الطول (م)' : 'طول الحفرية (م)', '1')}${f('W', 'العرض (م)')}${f('D', 'العمق (م)')}
      <label class="ccheck"><input type="checkbox" data-change="calc" data-k="asph" ${c.asph ? new Safe('checked') : ''}> سطح مسفلت (صبيز + أسفلت)</label><label class="ccheck"><input type="checkbox" data-change="calc" data-k="tiles" ${c.tiles ? new Safe('checked') : ''}> بلاطات حماية خرسانية</label><label class="ccheck"><input type="checkbox" data-change="calc" data-k="waste" ${c.waste ? new Safe('checked') : ''}> إزالة ناتج الحفر</label></div>
    ${R ? html`<div class="cres"><div class="ckpi"><div><span>حجم الحفر</span><b>${R.q.exc} م³</b></div><div><span>مساحة السفلتة</span><b>${R.q.asphaltArea} م²</b></div><div><span>الإجمالي قبل الضريبة</span><b>${R.sum.toLocaleString('en')} ر.س</b></div><div><span>شامل ضريبة 15٪</span><b>${R.all.toLocaleString('en')} ر.س</b></div></div>
      <div class="tblw"><table><thead><tr><th scope="col">المادة</th><th scope="col">الكمية</th><th scope="col">سعر الوحدة</th><th scope="col">المورد</th><th scope="col">المبلغ</th></tr></thead><tbody>${R.L.map((x) => html`<tr><td><b>${SUPPLY[x.k][0]}</b></td><td class="ltr">${x.qty} ${x.unit}</td><td class="ltr">${x.price ? x.price + ' ر.س' : html`<span class="pill warn">بدون سعر</span>`}</td><td>${x.sup ? html`${x.sup.company || x.sup.name}` : html`<span class="t-mut">السعر الافتراضي</span>`}</td><td class="ltr"><b>${x.total.toLocaleString('en')}</b></td></tr>`)}
        <tr class="tot"><td colspan="4"><b>الإجمالي (قبل الضريبة)</b></td><td class="ltr"><b>${R.sum.toLocaleString('en')} ر.س</b></td></tr></tbody></table></div>
      ${missing ? html`<p class="alert wr">${missing} مواد بلا سعر — أضف الأسعار من «المواد والأسعار» أو في بيانات الموردين.</p>` : ''}
      <p class="t-mut" style="font-size:12px">الحساب: الحفر = الطول × العرض × العمق · الرمل = الطول × العرض × ${qcfg().sandT} م · الأسفلت = الطول × (العرض + ${qcfg().overlap * 2} م قص) × ${qcfg().asphT} م × ${qcfg().density} طن/م³ · الدفان = الحفر − الرمل − البلاطات − طبقات السطح · الدفان والرمل والصبيز × معامل دمك ${qcfg().comp} · المخلفات = الحفر × ${qcfg().swell}.</p>
      <div class="row" style="gap:8px;flex-wrap:wrap;align-items:flex-end"><label class="cfld" style="flex:1 1 280px"><span>إنشاء طلبات توريد لمعاملة</span><select class="in" data-change="calc" data-k="jobId"><option value="">— اختر المعاملة —</option>${J.map((j) => html`<option value="${j.id}" ${c.jobId === j.id ? new Safe('selected') : ''}>${jobRef(j)} · ${j.district || ''}</option>`)}</select></label>
        <button class="btn pri" type="button" data-act="calc-req" ${c.jobId ? '' : new Safe('disabled')}>طلب التوريد بهذه الكميات</button><button class="btn" type="button" data-act="calc-ai" ${UI.calcAi && UI.calcAi.busy ? new Safe('disabled') : ''}>${UI.calcAi && UI.calcAi.busy ? 'جارٍ المراجعة…' : 'مراجعة بالذكاء الاصطناعي'}</button><button class="btn ghost" type="button" data-act="calc-csv">تصدير Excel</button></div>
      ${UI.calcAi && UI.calcAi.text ? html`<div class="aiout">${UI.calcAi.text}</div><p class="t-mut" style="font-size:12px">المصدر: ${UI.calcAi.via}</p>` : ''}</div>` : html`<p class="empty">أدخل الطول والعرض والعمق.</p>`}</div>`;
}
function calcCheck(c, R) {
  const N = []; const Q = qcfg();
  if (c.type === 'trench' && (+c.W > 1.2)) N.push('عرض الشق أكبر من 1.2 م — راجع هل هو حفر مفتوح.'); if (c.type === 'trench' && +c.D < 0.8) N.push('عمق أقل من 0.8 م قد لا يطابق متطلبات دفن كابلات الجهد المنخفض.');
  if (+c.D > 1.8) N.push('عمق أكبر من 1.8 م يستلزم دعم جوانب الحفرية وتصريح سلامة.'); if (c.asph && R.q.asphalt / Math.max(1, +c.L) > 0.4) N.push('كمية الأسفلت لكل متر مرتفعة — تحقق من العرض وزيادة القص.');
  if (!c.asph) N.push('السطح غير مسفلت: لا صبيز ولا أسفلت — تأكد من متطلبات البلدية للإعادة.'); N.push('الكميات شاملة معامل دمك ' + Q.comp + ' للدفان والرمل والصبيز، والمخلفات بمعامل انتفاش ' + Q.swell + '.');
  return N.map((x) => '• ' + x).join('\n');
}
const SUPREG_ACT = {
  'calc-type': (d) => { const c = calcState(); const Q = qcfg(); c.type = d.k === 'open' ? 'open' : 'trench'; c.W = c.type === 'open' ? Q.openW : Q.width; c.D = c.type === 'open' ? Q.openD : Q.depth; UI.calcAi = null; render(); },
  'calc-req': () => {
    const c = calcState(); const j = DB.jobs.find((x) => x.id === c.jobId); const R = calcLines(c); if (!j || !R || !need('request')) return; if (!jobCanEdit(j)) return toast('الطلب لمسؤولي هذه المعاملة.', 'err');
    openForm('طلبات توريد — ' + jobRef(j), [{ k: 'kinds', label: 'المواد المطلوبة', type: 'checks', opts: R.L.map((x) => [x.k, SUPPLY[x.k][0] + ' — ' + x.qty + ' ' + x.unit]), val: R.L.map((x) => x.k) }, { k: 'due', label: 'مطلوب بتاريخ', type: 'date', val: today() }, { k: 'note', label: 'ملاحظة', type: 'textarea' }], (v) => {
      const K = [].concat(v.kinds || []); if (!K.length) return 'اختر مادة واحدة على الأقل.'; if (!validDate(v.due)) return 'تاريخ غير صالح.';
      K.forEach((k) => { const x = R.L.find((y) => y.k === k); if (!x) return; const s = { id: uid('su'), kind: k, qty: x.qty, est: x.qty, price: x.price, due: v.due, note: ('حاسبة: ' + (c.type === 'open' ? 'حفر مفتوح' : 'شق') + ' ' + c.L + '×' + c.W + '×' + c.D + ' م' + (v.note ? ' — ' + String(v.note).trim() : '')).slice(0, 300), st: 'req', by: CUR.name, tm: nowIso(), log: [], suggested: x.sup ? { id: x.sup.id, name: x.sup.company || x.sup.name } : null }; supList(j).push(s); });
      supNotify(j, { kind: K[0] }, 'طلبات توريد من الحاسبة', 'طلب ' + CUR.name + ': ' + K.map((k) => { const x = R.L.find((y) => y.k === k); return SUPPLY[k][0] + ' ' + x.qty + ' ' + x.unit; }).join(' · ') + '\nالتكلفة التقديرية ' + R.L.filter((x) => K.includes(x.k)).reduce((a, x) => a + x.total, 0).toLocaleString('en') + ' ر.س قبل الضريبة — بانتظار الاعتماد.', true);
      if (j.flow) flLog(j, j.stage, 'طلبات توريد من الحاسبة: ' + K.map((k) => SUPPLY[k][0]).join('، ')); audit(CUR.name, 'طلبات توريد من الحاسبة', jobRef(j)); UI.supTab = 'req'; toast('أُرسلت ' + K.length + ' طلبات للاعتماد.');
    }, { ok: 'إرسال' });
  },
  'calc-ai': async () => {
    const c = calcState(); const R = calcLines(c); if (!R) return; UI.calcAi = { busy: true }; render();
    const sys = 'أنت مهندس كميات لمقاول شبكات كهرباء أرضية في الرياض. راجع حساب كميات حفرية (رمل، دفان، صبيز، خرسانة، أسفلت، مخلفات) بإيجاز بالعربية: هل الأبعاد منطقية لنوع الحفر، وما الكميات التي قد تكون زائدة أو ناقصة، ونصائح لتقليل الهدر والتكلفة. لا تختلق أسعاراً.';
    const a = await aiChat([{ role: 'system', content: sys }, { role: 'user', content: JSON.stringify({ type: c.type === 'open' ? 'حفر مفتوح' : 'شق ترنش', L: +c.L, W: +c.W, D: +c.D, asphaltSurface: c.asph, tiles: c.tiles, params: qcfg(), quantities: R.q, cost: R.L.map((x) => ({ m: SUPPLY[x.k][0], qty: x.qty, unit: x.unit, price: x.price })) }) }], { tier: 'fast', maxTokens: 700 });
    UI.calcAi = a ? { text: a.text.slice(0, 3000), via: a.via } : { text: calcCheck(c, R), via: 'مراجعة محلية بقواعد تقريبية (لا يوجد مزود ذكاء اصطناعي مضبوط)' }; render();
  },
  'calc-csv': () => { const c = calcState(); const R = calcLines(c); if (!R) return; download(toXlsx([['المادة', 'الكمية', 'الوحدة', 'سعر الوحدة', 'المورد', 'المبلغ']].concat(R.L.map((x) => [SUPPLY[x.k][0], x.qty, x.unit, x.price, x.sup ? x.sup.company || x.sup.name : 'افتراضي', x.total]), [['الإجمالي', '', '', '', '', R.sum], ['ضريبة 15٪', '', '', '', '', R.vat], ['الإجمالي شامل الضريبة', '', '', '', '', R.all]]), 'الحاسبة'), 'حساب-كميات-' + (c.type === 'open' ? 'مفتوح' : 'شق') + '-' + c.L + 'م.xlsx'); },
  'supl-edit': (d) => {
    if (!canSupl()) return toast('سجل الموردين لمدير المشروع أو مدير المنصة.', 'err'); const x = (DB.suppliers || []).find((y) => y.id === d.id) || { kinds: [], prices: {} }; const isNew = !x.id;
    const K = Object.keys(SUPPLY).filter((k) => k !== 'safety');
    openForm(isNew ? 'مورد جديد' : 'تعديل المورد — ' + (x.company || x.name), [{ k: 'company', label: 'اسم الشركة / المؤسسة', val: x.company || '', req: true, wide: true }, { k: 'name', label: 'اسم المسؤول', val: x.name || '' }, { k: 'phone', label: 'الجوال', ltr: true, val: x.phone || '', ph: '05xxxxxxxx' },
      { k: 'cr', label: 'رقم السجل التجاري (10 أرقام)', ltr: true, val: x.cr || '' }, { k: 'crExp', label: 'تاريخ انتهاء السجل', type: 'date', val: x.crExp || '' }, { k: 'vat', label: 'الرقم الضريبي (اختياري — 15 رقماً)', ltr: true, val: x.vat || '' }, { k: 'city', label: 'المدينة', val: x.city || 'الرياض' },
      { k: 'no', label: 'رمز المورد لدينا (اختياري)', ltr: true, val: x.no || '' }, { k: 'kinds', label: 'المواد التي يوردها', type: 'checks', opts: Object.keys(SUPPLY).map((k) => [k, SUPPLY[k][0]]), val: x.kinds || [] }]
      .concat(K.map((k) => ({ k: 'p_' + k, label: 'سعر ' + SUPPLY[k][0] + ' (ر.س / ' + SUPPLY[k][1] + ')', type: 'number', ltr: true, val: (x.prices || {})[k] || '' })))
      .concat([{ k: 'crFile', label: 'صورة السجل التجاري (صورة أو PDF)', type: 'file', wide: true }, { k: 'verified', label: 'تحققتُ من السجل التجاري وسريانه لدى وزارة التجارة', type: 'check', val: !!x.verified, wide: true }]), async (v) => {
      const company = String(v.company || '').trim(); if (company.length < 2) return 'اكتب اسم الشركة.'; const cr = String(v.cr || '').replace(/\D/g, ''); const vat = String(v.vat || '').replace(/\D/g, ''); const ph = String(v.phone || '').replace(/\D/g, '');
      if (cr && !CR_RX.test(cr)) return 'رقم السجل التجاري يجب أن يكون 10 أرقام.'; if (vat && !VAT_RX.test(vat)) return 'الرقم الضريبي 15 رقماً يبدأ وينتهي بـ 3.'; if (ph && !/^9665\d{8}$/.test(normPhone(ph))) return 'رقم جوال سعودي غير صالح.'; if (v.crExp && !validDate(v.crExp)) return 'تاريخ غير صالح.';
      if (v.no && !/^[A-Za-z0-9\-]{1,20}$/.test(String(v.no).trim())) return 'رمز المورد: حروف لاتينية وأرقام.'; if (cr && (DB.suppliers || []).some((y) => y.id !== x.id && y.cr === cr)) return 'هذا السجل التجاري مسجل لمورد آخر.';
      if (v.verified && !cr) return 'لا يمكن التوثيق بدون رقم السجل التجاري.'; const prices = {}; for (const k of K) { const n = +v['p_' + k]; if (v['p_' + k] !== '' && v['p_' + k] != null && !(n >= 0 && n < 1e6)) return 'سعر غير صالح: ' + SUPPLY[k][0]; if (n > 0) prices[k] = r2(n); }
      const f = v.crFile && v.crFile.size ? v.crFile : null; let crFile = x.crFile || '';
      if (f) { if (f.size > 10 * 1024 * 1024 || !(/^image\//.test(f.type) || f.type === 'application/pdf')) return 'صورة أو PDF حتى 10 ميجابايت.'; const id = uid('f'); try { await filePut(id, f); } catch (e) { return 'تعذّر حفظ الملف.'; } if (crFile) fileDel(crFile); crFile = id; }
      Object.assign(x, { company: company.slice(0, 100), name: String(v.name || '').trim().slice(0, 80) || company.slice(0, 80), phone: ph ? normPhone(ph) : '', cr, crExp: v.crExp || '', vat, city: String(v.city || '').trim().slice(0, 40), no: String(v.no || '').trim() || cr, kinds: [].concat(v.kinds || []).filter((k) => SUPPLY[k]), prices, crFile });
      x.verified = v.verified ? (x.verified && x.verified.cr === cr ? x.verified : { by: CUR.name, tm: nowIso(), cr }) : null;
      if (isNew) { x.id = uid('sp'); x.active = true; x.tm = nowIso(); DB.suppliers = (DB.suppliers || []).concat([x]); } audit(CUR.name, isNew ? 'إضافة مورد' : 'تعديل مورد', company + (cr ? ' · سجل ' + cr : '')); toast(isNew ? 'أُضيف المورد.' : 'حُفظ المورد.');
    }, { ok: 'حفظ' });
  },
  'supl-toggle': (d) => { if (!canSupl()) return; const x = (DB.suppliers || []).find((y) => y.id === d.id); if (!x) return; x.active = x.active === false; audit(CUR.name, x.active ? 'تفعيل مورد' : 'إيقاف مورد', x.company || x.name); save(); render(); },
  'supl-file': async (d) => { const x = (DB.suppliers || []).find((y) => y.id === d.id); if (!x || !x.crFile) return; try { const b = await fileGet(x.crFile); if (!b) return toast('الملف غير محفوظ على هذا الجهاز.', 'err'); window.open(URL.createObjectURL(b), '_blank', 'noopener'); } catch (e) { toast('تعذّر فتح الملف.', 'err'); } },
  'mat-price': () => {
    if (!canSupl()) return toast('الأسعار لمدير المشروع أو مدير المنصة.', 'err'); const K = Object.keys(SUPPLY).filter((k) => k !== 'safety');
    openForm('الأسعار الافتراضية للمواد', K.map((k) => ({ k, label: SUPPLY[k][0] + ' (ر.س / ' + SUPPLY[k][1] + ')', type: 'number', ltr: true, val: matPrice(k) || '' })), (v) => {
      const o = {}; for (const k of K) { const n = +v[k]; if (v[k] !== '' && !(n >= 0 && n < 1e6)) return 'سعر غير صالح: ' + SUPPLY[k][0]; if (n > 0) o[k] = r2(n); } DB.matPrices = o; audit(CUR.name, 'تعديل أسعار المواد', JSON.stringify(o));
    }, { ok: 'حفظ', note: 'يُستخدم السعر الافتراضي عندما لا يوجد سعر من مورد موثوق.' });
  },
};
function supplierTab() {
  const S = (DB.suppliers || []).slice().sort((a, b) => (a.active === false) - (b.active === false) || String(a.company || a.name).localeCompare(String(b.company || b.name), 'ar'));
  const orders = (id) => DB.jobs.reduce((n, j) => n + (j.supply || []).filter((s) => s.supplier && s.supplier.id === id).length, 0);
  const trusted = S.filter((x) => x.active !== false && suplTrust(x).lvl === 'ok').length;
  return html`<div class="card"><div class="row between" style="flex-wrap:wrap;gap:8px"><div><h2 style="font-size:18px;margin:0">سجل الموردين</h2><p class="t-mut" style="margin:2px 0 0;font-size:12.5px">${S.length} مورد · ${trusted} موثوق (سجل تجاري ساري + صورة السجل + تحقق المدير)</p></div>${canSupl() ? html`<button class="btn pri" type="button" data-act="supl-edit" data-id="">+ مورد جديد</button>` : ''}</div>
    ${S.length ? html`<div class="suplist">${S.map((x) => { const t = suplTrust(x); return html`<article class="supc ${x.active === false ? 'off' : ''}"><div class="row between" style="gap:8px;align-items:flex-start"><div><b class="supc-n">${x.company || x.name}</b><small>${[x.name !== x.company ? x.name : '', x.city].filter(Boolean).join(' · ')}</small></div><span class="pill ${x.active === false ? 'mutp' : t.lvl}">${x.active === false ? 'موقوف' : t.t}</span></div>
      <dl class="supc-d"><div><dt>السجل التجاري</dt><dd class="ltr">${x.cr || '—'}${x.crExp ? ' · حتى ' + x.crExp : ''}</dd></div><div><dt>الرقم الضريبي</dt><dd class="ltr">${x.vat || '—'}</dd></div>${x.no && x.no !== x.cr ? html`<div><dt>رمز المورد</dt><dd class="ltr">${x.no}</dd></div>` : ''}<div><dt>المواد</dt><dd>${(x.kinds || []).map((k) => SUPPLY[k] ? SUPPLY[k][0] + (x.prices && x.prices[k] ? ' ' + x.prices[k] + ' ر.س' : '') : k).join('، ') || '—'}</dd></div><div><dt>الطلبات</dt><dd>${orders(x.id)}</dd></div></dl>
      <div class="row" style="gap:6px;flex-wrap:wrap">${contactLinks({ name: x.name || x.company, phone: x.phone })}${x.crFile ? html`<button class="btn sm ghost" type="button" data-act="supl-file" data-id="${x.id}">صورة السجل</button>` : ''}${canSupl() ? html`<button class="btn sm" type="button" data-act="supl-edit" data-id="${x.id}">تعديل</button><button class="btn sm ghost" type="button" data-act="supl-toggle" data-id="${x.id}">${x.active === false ? 'تفعيل' : 'إيقاف'}</button>` : ''}</div></article>`; })}</div>` : html`<p class="empty">لا موردين بعد.</p>`}</div>`;
}
function materialsTab() {
  const K = Object.keys(SUPPLY).filter((k) => k !== 'safety');
  return html`<div class="card"><div class="row between"><h2 style="font-size:18px;margin:0">المواد والأسعار</h2>${canSupl() ? html`<button class="btn" type="button" data-act="mat-price">تعديل الأسعار الافتراضية</button>` : ''}</div>
    <div class="tblw"><table><thead><tr><th scope="col">المادة</th><th scope="col">الاستخدام</th><th scope="col">الوحدة</th><th scope="col">السعر الافتراضي</th><th scope="col">أفضل عرض موثوق</th><th scope="col">الموردون</th></tr></thead><tbody>${K.map((k) => { const o = bestOffer(k); const n = suplActive().filter((x) => (x.kinds || []).includes(k)).length; return html`<tr><td><b>${SUPPLY[k][0]}</b></td><td>${SUPPLY[k][2]}</td><td>${SUPPLY[k][1]}</td><td class="ltr">${matPrice(k) ? matPrice(k) + ' ر.س' : '—'}</td><td>${o.sup ? html`<b class="ltr">${o.price} ر.س</b> — ${o.sup.company || o.sup.name}` : '—'}</td><td>${n}</td></tr>`; })}</tbody></table></div></div>`;
}
