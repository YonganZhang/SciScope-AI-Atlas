export const $ = (s) => document.querySelector(s);
export const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
export const pct = (x) => (x == null ? "—" : (x * 100).toFixed(1) + "%");
export const num = (x) =>
  x == null
    ? "—"
    : Number(x).toLocaleString("en-US", { maximumFractionDigits: 2 });
export const line = (a, b) =>
  '<div class="line"><span>' + a + "</span><b>" + b + "</b></div>";
export const table = (cols, rows) =>
  "<table><thead><tr>" +
  cols.map((s) => "<th>" + s + "</th>").join("") +
  "</tr></thead><tbody>" +
  rows
    .map((r) => "<tr>" + r.map((s) => "<td>" + s + "</td>").join("") + "</tr>")
    .join("") +
  "</tbody></table>";
const icons = {
  search: "M21 21l-5-5 M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0",
  sliders:
    "M3 7h4m4 0h10M3 17h10m4 0h4M11 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M17 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0",
  stack: "M4 5v14m5-14v14m5-14 5 14M3 5h2m3 14h2",
  info: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v6m0-10v.1",
  layers: "M12 3 2 8l10 5 10-5zM2 12l10 5 10-5M2 16l10 5 10-5",
  split: "M12 3v18M8 6H3v12h5M16 6h5v12h-5",
  globe:
    "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2c-6 5-6 15 0 20 6-5 6-15 0-20",
  scan: "M3 8V3h5m8 0h5v5m0 8v5h-5M8 21H3v-5m0-4h18",
  pulse: "M2 12h5l3-8 4 16 3-8h5",
  close: "M6 6l12 12M6 18 18 6",
  play: "M7 4 20 12 7 20Z",
  pause: "M8 5v14m8-14v14",
  down: "M6 9l6 6 6-6",
  next: "M9 6l6 6-6 6",
  plus: "M5 12h14M12 5v14",
  minus: "M5 12h14",
  focus:
    "M8 3H3v5m13-5h5v5M8 21H3v-5m13 5h5v-5M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
};
export const icon = (k) =>
  '<svg aria-hidden="true" viewBox="0 0 24 24" fill="' +
  (k === "play" ? "currentColor" : "none") +
  '" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' +
  icons[k] +
  '"/></svg>';
document
  .querySelectorAll("[data-i]")
  .forEach((n) => n.insertAdjacentHTML("afterbegin", icon(n.dataset.i)));
let prev, timer;
export function toast(s) {
  $("#toast").textContent = s;
  $("#toast").hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => ($("#toast").hidden = true), 3100);
}
export const body = $("article");
export function panel(title, html) {
  document.body.classList.remove("focused");
  if ($("#drawer").hidden) prev = document.activeElement;
  $("#drawer").hidden = false;
  $("#results").hidden = true;
  $("#menu").hidden = !matchMedia("(min-width:1080px)").matches;
  $("h2").textContent = title;
  setView(
    title.includes("治理三难")
      ? "lab"
      : title.includes("基准")
        ? "bench"
        : "atlas",
  );
  body.innerHTML = html;
  body.scrollTop = 0;
  $("#close").focus({ preventScroll: true });
}
function setView(id) {
  document
    .querySelectorAll(".switch button")
    .forEach((b) => b.setAttribute("aria-pressed", b.id === id));
}
export function close() {
  document.body.classList.remove("focused");
  setView("atlas");
  if (!$("#drawer").hidden) {
    $("#drawer").hidden = true;
    prev?.focus({ preventScroll: true });
  }
}
$("#close").onclick = close;
document.onkeydown = (e) => {
  if (e.key === "Escape") {
    if (!$("#results").hidden) $("#results").hidden = true;
    else close();
    $("#menu").hidden = !matchMedia("(min-width:1080px)").matches;
  }
  if ((e.metaKey || e.ctrlKey) && e.key === "k") {
    e.preventDefault();
    $("#query").focus();
  }
};
document.addEventListener("pointerdown", (e) => {
  if (!e.target.closest(".spot")) $("#results").hidden = true;
  if (!e.target.closest(".meta"))
    $("#menu").hidden = !matchMedia("(min-width:1080px)").matches;
});
