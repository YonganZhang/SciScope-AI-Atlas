import { $, toast } from "./ui.js";
let connection;
function db() {
  return (connection ??= new Promise((resolve, reject) => {
    const r = indexedDB.open("sciscope-bibliography", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("works");
    r.onsuccess = () => resolve(r.result);
    r.onerror = r.onblocked = () => reject(Error("storage"));
  }));
}
async function transaction(k, v) {
  const conn = await db();
  return new Promise((resolve, reject) => {
    const tx = conn.transaction("works", v ? "readwrite" : "readonly");
    const store = tx.objectStore("works");
    const r = v ? store.put(v, k) : store.get(k);
    tx.oncomplete = () => resolve(r.result);
    tx.onabort = tx.onerror = () => reject(Error("storage"));
  });
}
export async function saved(key, fn, valid) {
  const value = await transaction(key).catch(() => null);
  if (value && valid(value)) return value;
  const next = await fn();
  if (valid(next)) await transaction(key, next).catch(() => null);
  return next;
}
const base = new URL(location.href);
const initial = new URLSearchParams(base.search);
let ready = false;
export function sync() {
  if (!ready) return;
  const url = new URL(location.href);
  const query = new URLSearchParams();
  query.set("lang", document.documentElement.lang === "en" ? "en" : "zh");
  query.set("dim", document.body.dataset.dim || "3");
  const id = $("#identity")?.dataset.work;
  if (id && !$("#drawer").hidden) {
    query.set("work", id);
    query.set(
      "view",
      document.body.classList.contains("focused") ? "focus" : "universe",
    );
  }
  query.set("lens", $("#menu [aria-pressed=true]")?.dataset.layer || "0");
  query.set("year", $("#time").value);
  query.set("scope", document.body.dataset.scope);
  if ($("#dense").ariaPressed === "true") query.set("density", "all");
  url.search = query;
  if (url.href !== location.href) history.replaceState(null, "", url);
}
export async function restore(actions) {
  const year = Number(initial.get("year")),
    lens = Number(initial.get("lens")),
    w = initial.get("work");
  if (initial.get("scope") === "core") $("#deep").click();
  if (initial.get("density") === "all") $("#dense").click();
  if (Number.isInteger(lens) && lens >= 1 && lens <= 5)
    $('[data-layer="' + lens + '"]').click();
  if (Number.isFinite(year) && year >= 2000 && year <= 2023 && year !== 2023) {
    $("#time").value = year;
    $("#time").dispatchEvent(new Event("input"));
  }
  if (/^W\d{1,14}$/.test(w)) {
    await actions.openWork(w);
    if (
      initial.get("view") === "universe" &&
      document.body.classList.contains("focused")
    )
      $("#network").click();
  }
  ready = true;
  const observer = new MutationObserver(sync);
  for (const [element, attrs] of [
    [document.body, ["class", "data-scope", "data-dim"]],
    [$("#drawer"), ["hidden"]],
    [$("#dense"), ["aria-pressed"]],
  ])
    observer.observe(element, { attributes: true, attributeFilter: attrs });
  sync();
}
export async function share() {
  sync();
  const url = location.href;
  try {
    await navigator.clipboard.writeText(url);
    toast("分享链接已复制");
  } catch {
    const input = $("#shareValue");
    input.hidden = false;
    input.value = url;
    input.focus();
    input.select();
  }
}
