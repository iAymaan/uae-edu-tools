"use strict";

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const esc = value => String(value).replace(/[&<>"']/g, character => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[character]);

function rng(seed) {
  return () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
}

async function copy(value, button) {
  let copied = false;
  try {
    await navigator.clipboard.writeText(value);
    copied = true;
  } catch {
    const field = document.createElement("textarea");
    field.value = value;
    field.style.position = "fixed";
    field.style.insetInlineStart = "-9999px";
    document.body.append(field);
    field.select();
    try { copied = document.execCommand("copy"); } catch {}
    field.remove();
    button.focus();
  }
  button.dataset.label ??= button.textContent;
  button.textContent = copied ? "تم النسخ ✓" : "تعذّر النسخ";
  setTimeout(() => { button.textContent = button.dataset.label; }, 1800);
}

function download(name, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function csv(rows) {
  return rows.map(row => row.map(value => '"' + String(value).replaceAll('"', '""') + '"').join(",")).join("\r\n");
}

function spreadsheetCell(value) {
  return /^[\s\uFEFF]*[=+\-@]/.test(String(value)) ? "'" + value : value;
}

// Recognize quoted fields, escaped quotes and embedded newlines before consumers validate their columns.
function parseCsv(input, delimiter = ",") {
  const rows = [];
  let row = [];
  let field = "";
  let mode = "start";
  const source = input.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  function addField() {
    row.push(field);
    field = "";
    mode = "start";
  }
  for (let index = 0; index < source.length; index++) {
    const char = source[index];
    if (mode === "quoted") {
      if (char !== '"') field += char;
      else if (source[index + 1] === '"') {
        field += '"';
        index++;
      } else mode = "closed";
    } else if (char === delimiter) {
      addField();
    } else if (char === "\n") {
      addField();
      rows.push(row);
      row = [];
    } else if (char === '"' && mode === "start") {
      mode = "quoted";
    } else if (mode === "closed" && char === " ") {
      continue;
    } else if (char === '"' || mode === "closed") {
      throw new Error("تنسيق الاقتباس في الملف غير صالح.");
    } else {
      field += char;
      mode = "unquoted";
    }
  }
  if (mode === "quoted") throw new Error("هناك حقل تنقصه علامة اقتباس الإغلاق.");
  if (row.length || mode !== "start") {
    addField();
    rows.push(row);
  }
  return rows;
}

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(value + "T");
}
