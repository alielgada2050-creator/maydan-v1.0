// ================= 95 · certificate files from Google Drive (server mode) + date reading with minimal tokens =================
// The server lists/streams files of the employee's Drive folder (read-only, scoped). Reading a PDF:
// 1) text is extracted in the browser (pdfText) — free; 2) local rules find course + expiry — free;
// 3) only if nothing is found, a short excerpt (≤ 2,500 chars of the lines with dates/keywords) goes to the AI gateway
//    (free models first, Claude only as the server's last resort). Suggestions are applied only after review.
const CERT_KW = [
  ['OHS', /\bOHS\b|occupational\s+health|الصحة\s+والسلامة\s+المهنية/i], ['DSR&SI', /DSR\s*&?\s*SI|safety\s+rules/i], ['HIRA', /\bHIRA\b|hazard\s+identification/i],
  ['SWPE', /SWP\s*-?\s*E\b|work\s+permit.*(executor|engineer)/i], ['SWPM', /SWP\s*-?\s*M\b/i], ['COM', /competent/i], ['HC', /hazardous\s+chemical/i], ['LOTO', /\bLOTO\b|lock\s*-?\s*out/i],
  ['BFF', /fire\s+fight/i], ['NG', /national\s+grid/i], ['OH', /over\s*head/i], ['METERS', /\bmeters?\b/i], ['CABLE 33KV', /33\s*kv/i], ['CABLE 13.8KV', /13\.8\s*kv/i], ['CABLE 1KV', /\b1\s*kv/i],
  ['BHL-TUV', /back\s*hoe/i], ['CO-TUV', /crane/i], ['BT-TUV', /bucket\s+truck|boom\s+truck/i], ['TR-TUV', /trencher/i], ['FL-TUV', /fork\s*lift/i], ['WT-TUV', /water\s+truck/i], ['DT-TUV', /dump\s+truck/i],
  ['RR-TUV', /road\s+roller/i], ['BOB-TUV', /bob\s*cat|skid\s+steer/i], ['CM-TUV', /concrete\s+mix/i], ['MO-TUV', /man\s*-?\s*lift/i], ['AC-TUV', /asphalt\s+cutter/i], ['FB-TUV', /flat\s*bed/i],
];
const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
function dateScan(t) {
  const out = []; const push = (y, m, d, i) => { y = +y; m = +m; d = +d; if (y < 100) y += 2000; if (y >= 2015 && y <= 2045 && m >= 1 && m <= 12 && d >= 1 && d <= 31) out.push({ v: y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0'), i }); };
  let m; const A = /(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/g; while ((m = A.exec(t))) push(m[1], m[2], m[3], m.index);
  const B = /\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})\b/g; while ((m = B.exec(t))) push(m[3], m[2], m[1], m.index);
  const C = /\b(\d{1,2})[\s-]*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s,-]*(\d{4})/gi; while ((m = C.exec(t))) push(m[3], MON[m[2].toLowerCase().slice(0, 3)], m[1], m.index);
  const D = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{1,2}),?\s+(\d{4})/gi; while ((m = D.exec(t))) push(m[3], MON[m[1].toLowerCase().slice(0, 3)], m[2], m.index);
  return out.sort((a, b) => a.i - b.i);
}
// local, zero-token extraction: for each course keyword take the expiry date that follows it (or the latest date in the window)
function certExtract(text) {
  const t = String(text || '').normalize('NFKC'); const res = {};
  const D = dateScan(t); if (!D.length) return [];
  const H = []; CERT_KW.forEach(([code, re]) => { const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g'); let m; while ((m = g.exec(t))) H.push({ code, i: m.index }); });
  H.sort((a, b) => a.i - b.i);
  H.forEach((h, k) => {
    const nx = H.slice(k + 1).find((x) => x.code !== h.code); const end = Math.min(nx ? nx.i : Infinity, h.i + 700);
    const win = D.filter((d) => d.i > h.i && d.i < end); if (!win.length) return;
    const before = (d) => t.slice(Math.max(0, d.i - 40), d.i).split(/\n/).pop().split(/\d{4}/).pop();
    const exp = win.filter((d) => /expir|valid\s*(until|till|to|thru)|انتهاء|صالح/i.test(before(d)));
    const pick = exp.length ? exp[exp.length - 1] : win.filter((d) => !/issu|إصدار|date\s+of\s+(birth|training)|from/i.test(before(d))).reduce((a, b) => (!a || b.v > a.v ? b : a), null);
    if (pick && (!res[h.code] || pick.v > res[h.code].exp)) res[h.code] = { code: h.code, exp: pick.v, via: 'قراءة محلية' };
  });
  return Object.values(res);
}
function certExcerpt(text) {
  const keep = String(text || '').split(/\n+/).filter((l) => /\d{1,4}[-/.]\d{1,2}[-/.]\d{2,4}|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|expir|valid|course|certif|training|tuv|operator|انتهاء|دورة|شهادة/i.test(l));
  return keep.join('\n').replace(/[ \t]+/g, ' ').slice(0, 2500);
}
async function certAiExtract(text) {
  const ex = certExcerpt(text); if (ex.length < 20) return [];
  const sys = 'Extract training certificates from the text. Reply ONLY with JSON array: [{"code":"…","exp":"YYYY-MM-DD"}]. Allowed codes: ' + Object.keys(CERT_LABEL).join(', ') + '. Use the expiry/valid-until date. No prose.';
  const a = await aiChat([{ role: 'system', content: sys }, { role: 'user', content: ex }], { tier: 'fast', maxTokens: 300 }); if (!a) return [];
  try { const m = a.text.match(/\[[\s\S]*\]/); const arr = JSON.parse(m ? m[0] : '[]'); return arr.filter((x) => CERT_LABEL[x.code] && /^\d{4}-\d{2}-\d{2}$/.test(x.exp)).slice(0, 20).map((x) => ({ code: x.code, exp: x.exp, via: a.via })); } catch (e) { return []; }
}
function driveFolderId(e) { const m = /folders\/([A-Za-z0-9_-]{10,80})/.exec(e.folder || ''); return m ? m[1] : ''; }
async function driveBlob(fid, id) {
  const r = await fetch('/api/drive/file?folder=' + encodeURIComponent(fid) + '&id=' + encodeURIComponent(id), { credentials: 'same-origin', headers: { 'X-Requested-With': 'maydan' } });
  if (!r.ok) { let j = null; try { j = await r.json(); } catch (e) { /* none */ } throw new Error((j && j.error) || 'HTTP ' + r.status); } return r.blob();
}
function drivePanel(e) {
  const fid = driveFolderId(e); if (!fid) return '';
  if (!CLOUD || !CLOUD.drive) return html`<p class="t-mut" style="font-size:12.5px;margin:8px 0">عرض ملفات المجلد وقراءة التواريخ منها يعمل في وضع الخادم بعد ربط Google Drive (القراءة فقط). حالياً افتح المجلد من الزر.</p>`;
  const D = UI.qDrive && UI.qDrive.emp === e.id ? UI.qDrive : null; const E = cardEditable(e);
  return html`<div class="qdrive"><div class="row between"><b>ملفات المجلد على Google Drive</b>${D && D.busy ? html`<span class="t-mut">جارٍ التحميل…</span>` : html`<button class="btn sm" type="button" data-act="q-drive" data-id="${e.id}">${D ? 'تحديث' : 'عرض الملفات'}</button>`}</div>
    ${D && D.err ? html`<p class="alert err" style="margin:8px 0">${D.err}</p>` : ''}
    ${D && D.files ? html`<ul class="qfiles">${D.files.map((f) => html`<li><span class="qn">${f.name}</span><span class="t-mut">${f.size ? Math.round(f.size / 1024).toLocaleString('ar-SA') + ' ك.ب' : ''}</span><span class="qa"><button class="btn sm" type="button" data-act="q-dfile" data-id="${e.id}" data-k="${f.id}">تنزيل</button>${E && /pdf/.test(f.type) ? html`<button class="btn sm pri" type="button" data-act="q-dread" data-id="${e.id}" data-k="${f.id}">قراءة التواريخ</button>` : ''}</span></li>`)}${D.files.length ? '' : html`<li class="t-mut">المجلد فارغ.</li>`}</ul>` : ''}
    ${D && D.sug ? html`<div class="qsug"><b>تواريخ مقترحة من «${D.sug.name}»</b> <span class="t-mut">(${D.sug.via})</span>${D.sug.list.length ? html`<ul class="qlist">${D.sug.list.map((x, k) => { const cur = (e.certs || []).find((c) => c.code === x.code); const st = certState(x);
      return html`<li class="${st.lvl}"><i class="pc-dot" aria-hidden="true"></i><span class="qn">${certLabel(x.code)}</span><span class="qd">${x.exp}</span><span class="qs">${cur ? 'الحالي: ' + (cur.exp || '—') : 'غير مسجلة'}</span><span class="qa"><button class="btn sm pri" type="button" data-act="q-sugok" data-id="${e.id}" data-k="${k}">اعتماد وإرفاق</button></span></li>`; })}</ul><button class="btn sm" type="button" data-act="q-sugall" data-id="${e.id}">اعتماد الكل</button>` : html`<p class="t-mut">لم يُعثر على تواريخ واضحة. الملف قد يكون صوراً ممسوحة — راجع الشهادة وحدّث التاريخ يدوياً.</p>`}</div>` : ''}</div>`;
}
async function certApply(e, x, blob, name) {
  const cur = (e.certs || []).find((c) => c.code === x.code) || {};
  const it = Object.assign({}, cur, { code: x.code, exp: x.exp, src: 'Drive', tm: nowIso(), by: CUR.name });
  if (blob) { const old = cur.fileId; it.fileId = uid('f'); it.fileName = safeName(name || 'certificate.pdf'); it.type = blob.type || 'application/pdf'; it.size = blob.size; await filePut(it.fileId, blob); if (old) fileDel(old); }
  e.certs = (e.certs || []).filter((c) => c.code !== x.code).concat([it]); audit(CUR.name, 'تحديث شهادة من Drive ' + certLabel(x.code), e.name);
}
const DRIVE_ACT = {
  'q-drive': async (d) => {
    const e = empById(d.id); if (!e) return; const fid = driveFolderId(e); UI.qDrive = { emp: e.id, busy: true }; render();
    try { const r = await api('/drive/folder?id=' + encodeURIComponent(fid)); UI.qDrive = { emp: e.id, files: r.files || [] }; } catch (err) { UI.qDrive = { emp: e.id, err: err.message || 'تعذّر الوصول إلى Drive.' }; }
    render();
  },
  'q-dfile': async (d) => { const e = empById(d.id); const f = UI.qDrive && (UI.qDrive.files || []).find((x) => x.id === d.k); if (!e || !f) return; try { download(await driveBlob(driveFolderId(e), f.id), e.name + ' - ' + f.name); } catch (err) { toast(err.message, 'err'); } },
  'q-dread': async (d) => {
    const e = empById(d.id); const f = UI.qDrive && (UI.qDrive.files || []).find((x) => x.id === d.k); if (!e || !f || !cardEditable(e)) return;
    const D = UI.qDrive; D.busy = true; render();
    try {
      const blob = await driveBlob(driveFolderId(e), f.id); let text = ''; try { text = await pdfText(await blob.arrayBuffer()); } catch (err) { text = ''; }
      let list = certExtract(text); let via = 'قراءة محلية — بدون استهلاك توكنز';
      if (!list.length && text) { list = await certAiExtract(text); via = list.length ? 'الذكاء الاصطناعي على مقتطف مختصر · ' + (list[0].via || '') : 'لا نتائج'; }
      D.sug = { name: f.name, via, list, blob, file: f.name };
    } catch (err) { D.err = err.message; }
    D.busy = false; render();
  },
  'q-sugok': async (d) => { const e = empById(d.id); const S = UI.qDrive && UI.qDrive.sug; const x = S && S.list[+d.k]; if (!e || !x || !cardEditable(e)) return; try { await certApply(e, x, S.blob, S.file); S.list.splice(+d.k, 1); save(); toast('اعتُمدت «' + certLabel(x.code) + '» حتى ' + x.exp + ' وأُرفق الملف.'); } catch (err) { toast('تعذّر الحفظ.', 'err'); } render(); },
  'q-sugall': async (d) => { const e = empById(d.id); const S = UI.qDrive && UI.qDrive.sug; if (!e || !S || !cardEditable(e)) return; try { for (const x of S.list) await certApply(e, x, S.blob, S.file); toast('اعتُمدت ' + S.list.length + ' شهادات.'); S.list = []; save(); } catch (err) { toast('تعذّر الحفظ.', 'err'); } render(); },
};
