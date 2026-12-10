"use strict";

const EDITION = "2026-2027";
const STATUS = { y: "مطابق", p: "جزئي", n: "غير مطابق", x: "لا ينطبق" };
const ACTION = { todo: "مفتوح", doing: "قيد التنفيذ", done: "مكتمل" };
const RECORD_FIELDS = ["state", "evidence", "reason", "task", "owner", "due", "action"];
const META_FIELDS = ["school", "date", "reviewer"];

for (const [type, guide] of Object.entries(STANDARDS)) {
  guide.items = guide.rows.map(([legacy, page, domain, group, text], index) => ({
    legacy, page, domain, group, text, id: `${type}-${String(index + 1).padStart(3, "0")}`
  }));
  guide.domains = [...new Set(guide.items.map(item => item.domain))];
}

const storageKey = type => `jahziya:${EDITION}:${type}`;
const legacyKey = type => type === "pub" ? "jahziya26_pub" : "jahziya26";
const empty = () => ({ meta: { school: "", date: "", reviewer: "" }, records: {} });
const memory = new Map();
let type = "pub";
try {
  if (localStorage.getItem("jz_type") === "pri") type = "pri";
} catch {}
let data;
let pendingConfirmation;
const guide = () => STANDARDS[type];
const requiresAction = record => record.state === "p" || record.state === "n";
const excluded = record => record.state === "x" && Boolean(record.reason?.trim());
const evaluated = record => record.state === "y" || requiresAction(record);
const labelFor = record => STATUS[record.state] || "لم يُقيَّم";
const recordFor = item => data.records[item.id] || {};
const object = value => value !== null && typeof value === "object" && !Array.isArray(value);

function validateData(payload, selectedType) {
  if (!object(payload) || !object(payload.meta) || !object(payload.records)) throw new Error();
  const cleaned = empty();
  for (const field of META_FIELDS) {
    const value = payload.meta[field] ?? "";
    if (typeof value !== "string" || value.length > 180 || (field === "date" && value && !validDate(value))) throw new Error();
    cleaned.meta[field] = value;
  }
  const ids = new Set(STANDARDS[selectedType].items.map(item => item.id));
  for (const [id, record] of Object.entries(payload.records)) {
    if (!ids.has(id) || !object(record)) throw new Error();
    const cleanedRecord = {};
    for (const field of RECORD_FIELDS) {
      const value = record[field] ?? "";
      if (typeof value !== "string" || value.length > 2000) throw new Error();
      if (!value) continue;
      if (field === "state" && !Object.hasOwn(STATUS, value)) throw new Error();
      if (field === "action" && !Object.hasOwn(ACTION, value)) throw new Error();
      if (field === "due" && !validDate(value)) throw new Error();
      cleanedRecord[field] = value;
    }
    cleaned.records[id] = cleanedRecord;
  }
  return cleaned;
}

function readData(selectedType) {
  if (memory.has(selectedType)) return memory.get(selectedType);
  try {
    const stored = localStorage.getItem(storageKey(selectedType));
    if (stored !== null) return validateData(JSON.parse(stored), selectedType);
    const prior = JSON.parse(localStorage.getItem(legacyKey(selectedType)) || "{}");
    const migrated = empty();
    for (const item of STANDARDS[selectedType].items) {
      const state = prior?.st?.[item.legacy];
      const note = prior?.nt?.[item.legacy];
      const record = {};
      if (Object.hasOwn(STATUS, state)) record.state = state;
      if (typeof note === "string" && note) {
        const field = state === "x" ? "reason" : state === "p" || state === "n" ? "task" : "evidence";
        record[field] = note.slice(0, 2000);
      }
      if (Object.keys(record).length) migrated.records[item.id] = record;
    }
    return migrated;
  } catch {
    $("#saved").textContent = "تعذّر قراءة الحفظ المحلي. يمكنك تنزيل نسخة من التقييم الحالي.";
    return empty();
  }
}

function writeData(next) {
  data = next;
  try {
    localStorage.setItem(storageKey(type), JSON.stringify(next));
    memory.delete(type);
    $("#saved").textContent = "حُفظ على هذا المتصفح";
  } catch {
    memory.set(type, next);
    $("#saved").textContent = "تعذّر الحفظ المحلي. نزّل نسخة JSON قبل إغلاق الصفحة.";
  }
}

function totals(items) {
  const counts = { y: 0, p: 0, n: 0, x: 0, waiting: 0 };
  for (const item of items) {
    const record = recordFor(item);
    if (excluded(record)) counts.x++;
    else if (evaluated(record)) counts[record.state]++;
    else counts.waiting++;
  }
  const count = counts.y + counts.p + counts.n;
  const applicable = items.length - counts.x;
  return {
    ...counts, count, applicable,
    coverage: applicable ? Math.round(100 * count / applicable) : null,
    compliance: count ? Math.round(100 * (counts.y + 0.5 * counts.p) / count) : null,
  };
}

const percent = value => value === null ? "—" : `${value}%`;
function refreshSummary() {
  const items = guide().items;
  const summary = totals(items);
  $("#coverage").textContent = `${items.length} بندًا في ${guide().domains.length} مجالات · ${guide().label}`;
  $("#metrics").innerHTML = [
    ["اكتمال التقييم", percent(summary.coverage), `${summary.count} من ${summary.applicable} بند قابل للتطبيق`],
    ["مطابقة البنود المقيّمة", percent(summary.compliance), `${summary.y} مطابق · ${summary.p} جزئي · ${summary.n} غير مطابق`],
    ["لم يُقيَّم", summary.waiting, "تشمل حالات الاستبعاد دون سبب"],
    ["لا ينطبق", summary.x, "ذات سبب موثّق"]
  ].map(([title, value, caption]) => `<div class="metric"><span>${title}</span><strong>${value}</strong><small>${caption}</small></div>`).join("");
  $("#domains").innerHTML = guide().domains.map(domain => {
    const group = totals(items.filter(item => item.domain === domain));
    return `<div class="domain-stat"><b>${esc(domain)}</b><span>الاكتمال ${percent(group.coverage)} · المطابقة ${percent(group.compliance)} · ${group.count} من ${group.applicable}</span></div>`;
  }).join("");
}

const today = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};
const overdue = record => requiresAction(record) && record.action !== "done" && record.due && record.due < today();
const needsDocumentation = record => {
  if (record.state === "x") return !excluded(record);
  if (!evaluated(record)) return false;
  return !record.evidence?.trim() || (requiresAction(record) && (!record.task?.trim() || !record.owner?.trim() || !record.due));
};
const normalized = value => value.toLowerCase().replace(/[\u064b-\u065f\u0670ـ]/g, "").replace(/[أإآ]/g, "ا")
  .replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 1632))
  .replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 1776));

function visibleItems() {
  const query = normalized($("#query").value.trim());
  const domain = $("#domain").value;
  const filter = $("#filter").value;
  return guide().items.filter(item => {
    const record = recordFor(item);
    if (domain && item.domain !== domain) return false;
    if (query && !normalized(`${item.id} ${Number(item.id.slice(4))} ${item.domain} ${item.group} ${item.text}`).includes(query)) return false;
    switch (filter) {
      case "": return true;
      case "pending": return !evaluated(record) && !excluded(record);
      case "issues": return requiresAction(record);
      case "missing": return needsDocumentation(record);
      case "overdue": return overdue(record);
      default: return record.state === filter;
    }
  });
}

function itemMarkup(item, open) {
  const record = recordFor(item);
  const values = field => esc(record[field] || "");
  const statuses = [["", "لم يُقيَّم"], ...Object.entries(STATUS)];
  return `<details class="criterion" data-id="${item.id}"${open ? " open" : ""}>
    <summary><span class="criterion-text"><small class="subdomain">${esc(item.group)} · <bdi>${item.id.toUpperCase()}</bdi></small>
      <span>${esc(item.text)}</span></span>
      <span class="state ${record.state || "pending"}">${labelFor(record)}</span></summary>
    <div class="criterion-body">
      <div class="criterion-top"><label>حالة البند<select data-field="state">
        ${statuses.map(([value, label]) => `<option value="${value}"${value === (record.state || "") ? " selected" : ""}>${label}</option>`).join("")}
      </select></label><a href="${guide().url}#page=${item.page}" target="_blank" rel="noopener">الصفحة ${item.page} من الدليل ↗</a></div>
      <label>مرجع الدليل أو نتيجة التحقق<textarea data-field="evidence" maxlength="2000" rows="2" placeholder="مثال: اسم السجل ورقمه وتاريخه">${values("evidence")}</textarea></label>
      <div data-reason ${record.state === "x" ? "" : "hidden"}>
        <label>سبب عدم الانطباق<textarea data-field="reason" maxlength="2000" rows="2" placeholder="يُستبعد البند من الحساب بعد توثيق السبب">${values("reason")}</textarea></label>
      </div>
      <div class="action-plan" data-plan ${requiresAction(record) ? "" : "hidden"}>
        <h4>الإجراء التصحيحي</h4>
        <label>الإجراء المطلوب<textarea data-field="task" maxlength="2000" rows="2">${values("task")}</textarea></label>
        <div class="form-row">
          <label>المسؤول<input data-field="owner" maxlength="180" value="${values("owner")}"></label>
          <label>الموعد<input data-field="due" type="date" value="${values("due")}"></label>
          <label>حالة الإجراء<select data-field="action">${Object.entries(ACTION).map(([value, text]) => `<option value="${value}"${value === (record.action || "todo") ? " selected" : ""}>${text}</option>`).join("")}</select></label>
        </div>
      </div>
      <p class="help item-hint"></p>
    </div></details>`;
}

function itemHint(details, record) {
  const hint = details.querySelector(".item-hint");
  if (record.state === "x" && !excluded(record)) hint.textContent = "أدخل سببًا حتى يُستبعد البند.";
  else if (overdue(record)) hint.textContent = "تجاوز الإجراء موعده.";
  else if (needsDocumentation(record)) hint.textContent = "استكمل الدليل وبيانات الإجراء إذا كان مطلوبًا.";
  else hint.textContent = "";
  hint.hidden = !hint.textContent;
}

function renderCriteria(keepOpen = true) {
  const open = new Set(keepOpen ? $$(".criterion[open]").map(item => item.dataset.id) : []);
  const expanded = new Set(keepOpen ? $$(".domain[open]").map(item => item.dataset.domain) : []);
  const items = visibleItems();
  $("#results").textContent = `عرض ${items.length} من ${guide().items.length} بندًا`;
  $("#criteria").innerHTML = guide().domains.map((domain, index) => {
    const rows = items.filter(item => item.domain === domain);
    if (!rows.length) return "";
    const active = expanded.has(domain) || (!keepOpen && index === 0) ||
      Boolean($("#query").value.trim() || $("#domain").value || $("#filter").value);
    return `<details class="domain" data-domain="${esc(domain)}"${active ? " open" : ""}>
      <summary><span>${esc(domain)}</span><small>${rows.length} بندًا</small></summary>
      ${rows.map(item => itemMarkup(item, open.has(item.id))).join("")}</details>`;
  }).join("") || '<p class="empty">لا توجد بنود توافق خيارات البحث.</p>';
  for (const details of $$(".criterion")) itemHint(details, data.records[details.dataset.id] || {});
}

function loadType() {
  $("#type").value = type;
  $("#saved").textContent = memory.has(type) ? "تعذّر الحفظ المحلي. نزّل نسخة JSON قبل إغلاق الصفحة." : "الحفظ على هذا المتصفح";
  data = readData(type);
  $("#guide").href = guide().url;
  $("#domain").innerHTML = '<option value="">كل المجالات</option>' + guide().domains.map(domain => `<option>${esc(domain)}</option>`).join("");
  for (const input of $$("[data-meta]")) input.value = data.meta[input.dataset.meta];
  refreshSummary();
  renderCriteria(false);
  updateReport();
}

function applyField(event) {
  const control = event.target;
  if (!control.dataset.field && !control.dataset.meta) return;
  if (control.value && control.type === "date" && !validDate(control.value)) return;
  const next = readData(type);
  if (control.dataset.meta) next.meta[control.dataset.meta] = control.value;
  else {
    const details = control.closest(".criterion");
    const id = details.dataset.id;
    const field = control.dataset.field;
    const record = next.records[id] ??= {};
    if (control.value) record[field] = control.value;
    else delete record[field];
    if (!Object.keys(record).length) delete next.records[id];
    writeData(next);
    refreshSummary();
    const state = details.querySelector(".state");
    state.className = `state ${record.state || "pending"}`;
    state.textContent = labelFor(record);
    details.querySelector("[data-plan]").hidden = !requiresAction(record);
    details.querySelector("[data-reason]").hidden = record.state !== "x";
    itemHint(details, record);
    if ($("#filter").value && !visibleItems().some(item => item.id === id) &&
        (event.type === "change" || control.tagName === "SELECT")) {
      renderCriteria();
      $("#filter").focus();
    }
    updateReport();
    return;
  }
  writeData(next);
  updateReport();
}

function reportRows() {
  return guide().items.map(item => {
    const record = recordFor(item);
    const action = requiresAction(record);
    return [
      item.id.toUpperCase(), item.domain, item.group, item.text, item.page,
      labelFor(record), record.evidence || "", record.state === "x" ? record.reason || "" : "",
      action ? record.task || "" : "", action ? record.owner || "" : "",
      action ? record.due || "" : "", action ? ACTION[record.action || "todo"] : ""
    ];
  });
}

const reportHeaders = ["مرجع البند", "المجال", "المجال الفرعي", "البند", "صفحة الدليل", "الحالة",
  "الدليل", "سبب عدم الانطباق", "الإجراء التصحيحي", "المسؤول", "الموعد", "حالة الإجراء"];
const displayDate = () => data.meta.date || "غير محدد";
function updateReport() {
  if ($("#report").hidden) return;
  const counts = totals(guide().items);
  const rows = reportRows();
  const actions = rows.filter((_, index) => requiresAction(recordFor(guide().items[index])));
  $("#report-content").innerHTML = `<p><b>${esc(data.meta.school || "اسم المدرسة غير محدد")}</b> · ${guide().label} · إصدار الدليل 2026–2027<br>
    تاريخ التقييم ${esc(displayDate())} · المُقيّم ${esc(data.meta.reviewer || "غير محدد")}<br>
    <a href="${guide().url}" target="_blank" rel="noopener">دليل وزارة التربية والتعليم</a></p>
    <p>اكتمال التقييم ${percent(counts.coverage)} (${counts.count} من ${counts.applicable}) · مطابقة البنود المقيّمة ${percent(counts.compliance)}<br>
    ${counts.y} مطابق · ${counts.p} جزئي · ${counts.n} غير مطابق · ${counts.x} لا ينطبق مع سبب · ${counts.waiting} لم يُستكمل</p>
    <h3>خطة الإجراءات</h3>${actions.length ? `<ul class="print-list">${actions.map(row => `<li>
      <b><bdi>${row[0]}</bdi> · ${esc(row[8] || "الإجراء غير محدد")}</b><br>${esc(row[3])}<br>
      ${esc(row[5])} · المسؤول ${esc(row[9] || "غير محدد")} · الموعد ${esc(row[10] || "غير محدد")} · ${esc(row[11])}
      </li>`).join("")}</ul>` : "<p>لا توجد إجراءات مسجلة للبنود الجزئية أو غير المطابقة.</p>"}
    <h3>نتائج المجالات</h3><ul class="print-list">${guide().domains.map(domain => {
      const group = totals(guide().items.filter(item => item.domain === domain));
      return `<li>${esc(domain)} · الاكتمال ${percent(group.coverage)} · المطابقة ${percent(group.compliance)}</li>`;
    }).join("")}</ul>
    <h3>سجل البنود والأدلة</h3><ul class="print-list">${rows.map(row => `<li><b><bdi>${row[0]}</bdi> · ${esc(row[5])}</b> · صفحة ${row[4]}<br>
      ${esc(row[3])}${row[6] ? `<br>الدليل · ${esc(row[6])}` : ""}${row[5] === STATUS.x ? `<br>سبب الاستبعاد · ${esc(row[7] || "غير موثّق")}` : ""}</li>`).join("")}</ul>`;
}

function confirmChange(title, message, action) {
  const dialog = $("#confirm");
  pendingConfirmation = { type, action };
  dialog.returnValue = "";
  $("#confirm-title").textContent = title;
  $("#confirm-text").textContent = message;
  dialog.showModal();
}

$("#confirm").addEventListener("close", event => {
  const pending = pendingConfirmation;
  pendingConfirmation = null;
  if (pending?.type !== type || event.target.returnValue !== "apply") return;
  pending.action();
});
$("#type").onchange = event => {
  if ($("#confirm").open) $("#confirm").close("cancel");
  pendingConfirmation = null;
  type = event.target.value;
  try { localStorage.setItem("jz_type", type); } catch {}
  loadType();
};
$("#query").oninput = () => renderCriteria();
$("#domain").onchange = $("#filter").onchange = () => renderCriteria();
document.addEventListener("input", event => { if (event.target.tagName !== "SELECT") applyField(event); });
document.addEventListener("change", applyField);
window.addEventListener("storage", event => {
  if (event.key !== storageKey(type) || memory.has(type)) return;
  data = readData(type);
  for (const input of $$("[data-meta]")) if (document.activeElement !== input) input.value = data.meta[input.dataset.meta];
  refreshSummary();
  if (!document.activeElement.closest(".criterion-body")) renderCriteria();
  updateReport();
});
$("#reset").onclick = () => confirmChange("مسح التقييم", `سيُمسح تقييم ${guide().label} وبياناته المحلية. يمكنك تنزيل نسخة احتياطية قبل المتابعة.`, () => {
  writeData(empty());
  loadType();
});
$("#backup").onclick = () => {
  const backup = { format: "jahziya", version: 1, edition: EDITION, type, data: readData(type) };
  download(`jahziya-${type}-${EDITION}-${today()}.json`, JSON.stringify(backup, null, 2), "application/json;charset=utf-8");
};
$("#restore").onclick = () => $("#import-file").click();
$("#import-file").onchange = async event => {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  const selectedType = type;
  try {
    if (file.size > 8 * 1024 * 1024) throw new Error("حجم النسخة أكبر من الحد المدعوم.");
    const backup = JSON.parse(await file.text());
    if (selectedType !== type) return;
    if (backup?.format !== "jahziya" || backup.version !== 1 || backup.edition !== EDITION) {
      throw new Error("اختر نسخة جاهزية للعام الدراسي 2026–2027.");
    }
    if (backup.type !== type) throw new Error("النسخة تخص نوع مدرسة مختلفًا. اختر نوع المدرسة المطابق أولًا.");
    let restored;
    try { restored = validateData(backup.data, type); }
    catch { throw new Error("تحتوي النسخة على بيانات تقييم غير صالحة."); }
    confirmChange("استعادة التقييم", `ستستبدل النسخة تقييم ${guide().label} الحالي.`, () => {
      writeData(restored);
      loadType();
    });
  } catch (error) {
    if (selectedType === type) $("#saved").textContent = error instanceof SyntaxError ? "تعذّر قراءة JSON. اختر ملف النسخة الاحتياطية." : error.message;
  }
};
$("#report-open").onclick = () => {
  $("#report").hidden = false;
  updateReport();
  $("#report-title").focus();
};
$("#report-close").onclick = () => {
  $("#report").hidden = true;
  $("#report-open").focus();
};
window.addEventListener("beforeprint", () => {
  const report = $("#report");
  if (report.hidden) {
    report.hidden = false;
    report.dataset.temporary = "true";
  }
  updateReport();
});
window.addEventListener("afterprint", () => {
  const report = $("#report");
  if (report.dataset.temporary) {
    report.hidden = true;
    delete report.dataset.temporary;
  }
});
$("#print").onclick = () => { updateReport(); window.print(); };
$("#export-csv").onclick = () => {
  const counts = totals(guide().items);
  const metadata = ["2026–2027", guide().label, data.meta.school, displayDate(), data.meta.reviewer, percent(counts.coverage), percent(counts.compliance)];
  const headers = ["إصدار الدليل", "نوع المدرسة", "المدرسة", "تاريخ التقييم", "المُقيّم", "اكتمال التقييم", "مطابقة البنود المقيّمة"];
  const rows = reportRows().map(row => [...metadata, ...row].map(spreadsheetCell));
  download(`jahziya-report-${type}-${today()}.csv`, "\uFEFF" + csv([[...headers, ...reportHeaders], ...rows]), "text/csv;charset=utf-8");
};
loadType();
