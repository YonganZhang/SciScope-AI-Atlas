import { zh, subName } from "./locale.js";
import { night, chart, nebula, beacon, smooth } from "./sky.js";
import { $, esc, num, close } from "./ui.js";
export async function fieldMap(layout, file, colors) {
  const [sky, zones] = await Promise.all(
    ["sky.json", "zones.json"].map((n) => file(n)),
  );
  const grids = {};
  await Promise.all(
    ["global", "core"].map(async (name) => {
      const [data, lines] = await Promise.all([
        file(name + ".bin", true),
        file(name + ".json"),
      ]);
      const grid = document.createElement("canvas");
      grid.width = 640;
      grid.height = 384;
      grid
        .getContext("2d")
        .putImageData(
          new ImageData(new Uint8ClampedArray(data), 640, 384),
          0,
          0,
        );
      grids[name] = { grid, lines, data: new Uint8Array(data) };
    }),
  );
  // Warm the alternate texture before the clock starts, never during a year transition.
  if (night()) for (const g of Object.values(grids)) g.glow = nebula(g.data);
  const regions = Object.entries(zones).map(([key, [x, y, r, field]]) => {
    const type = key.startsWith("T")
      ? "topics"
      : key.length === 2
        ? "fields"
        : "subfields";
    const [title, count, parent, sub] = sky[type][key];
    return {
      key,
      type,
      x,
      y,
      r,
      field,
      name: type === "fields" ? layout.labels[field] : subName(title),
      count,
      parent,
      sub,
    };
  });
  const byKey = Object.fromEntries(regions.map((r) => [r.key, r]));
  const order = { fields: 0, subfields: 1, topics: 2 };
  const priority = [...regions].sort(
    (a, b) => order[a.type] - order[b.type] || b.count - a.count,
  );
  function background(sky, { camera, w, h, z, scope, full }) {
    const g = grids[scope];
    sky(
      { camera, w, h, z },
      night() ? (g.glow ??= nebula(g.data)) : g.grid,
      (full ? 0.38 : 1) * Math.max(0.32, Math.min(1, 5 / z)),
    );
  }
  function paint(
    c,
    l,
    { camera, sky, ox, oy, W, H, w, h, z, scope, full, year, hit, selected },
  ) {
    const g = grids[scope],
      { grid, lines } = g;
    const dark = night();
    const bitmap = dark ? (g.glow ??= nebula(g.data)) : grid;
    if (sky) background(sky, { camera, w, h, z, scope, full });
    else chart(c, { w, h, ox, oy, W, H, z });
    const global = scope === "global";
    c.save();
    c.globalAlpha = (full ? 0.38 : 1) * Math.min(1, 5 / z);
    if (dark) c.globalCompositeOperation = "screen";
    if (!sky) c.drawImage(bitmap, ox, oy, W, H);
    c.beginPath();
    for (const path of lines) {
      let start = true;
      for (const [x, y] of path) {
        const [X, Y] = camera.point(x / 640, y / 384);
        if (X < -1000 || X > w + 1000 || Y < -1000 || Y > h + 1000) {
          start = true;
          continue;
        }
        if (start) c.moveTo(X, Y);
        else c.lineTo(X, Y);
        start = false;
      }
    }
    c.strokeStyle = dark ? "#bedafa32" : "#65829455";
    c.lineWidth = 0.8;
    c.stroke();
    c.restore();
    if (!global && (z >= 1.9 || full)) return;
    const weights = global
      ? [
          1 - smooth((z - 2.6) / 1.1),
          smooth((z - 1.65) / 0.7) * (1 - smooth((z - 8) / 3)),
          smooth((z - 5.1) / 1.8),
        ]
      : [1 - smooth((z - 1.25) / 0.65), 0, 0];
    const rail = w >= 1080 && !document.body.classList.contains("collapsed");
    const margin = rail ? 273 : 8;
    const obstacles = Array.from(
      document.querySelectorAll(
        ".tools,.caption,#region:not([hidden]),footer,#collapse,#elevation,#loadView",
      ),
    )
      .filter((e) => e.offsetWidth)
      .map((e) => e.getBoundingClientRect());
    const occupied = (x, y, width, height) =>
      obstacles.some(
        (b) =>
          x + width > b.left - 6 &&
          x < b.right + 6 &&
          y + height > b.top - 6 &&
          y < b.bottom + 6,
      );
    l.save();
    const boxes = [];
    for (const a of priority) {
      if (z < 0.85 && boxes.length >= 7) break;
      const { key, type, x, y, field, name, count } = a,
        [X, Y] = camera.point(x, y);
      if (X < 0 || Y < 0 || X > w || Y > h) continue;
      const level = order[type],
        alpha = weights[level];
      if (
        alpha < 0.07 ||
        X < margin ||
        Y < (w < 761 ? 152 : 107) ||
        occupied(X - 5, Y - 5, 10, 10)
      )
        continue;
      if (
        boxes.some(
          ([x, y, width]) =>
            X > x - 6 && X < x + width + 6 && Y > y - 6 && Y < y + 27,
        )
      )
        continue;
      l.globalAlpha = alpha;
      const radius =
        level === 0
          ? 4 + Math.sqrt(count / 56000000) * 6
          : level === 1
            ? 2.9
            : Math.min(
                5,
                0.72 + Math.sqrt(count / 4000000) * 2 + Math.min(2, z * 0.15),
              );
      const color = colors[field];
      if (dark) beacon(l, X, Y, radius, color, level === 0);
      else {
        l.beginPath();
        l.arc(X, Y, radius, 0, Math.PI * 2);
        l.fillStyle = color + "ed";
        l.fill();
        l.lineWidth = 1.35;
        l.strokeStyle = "white";
        l.stroke();
      }
      if (
        alpha < 0.25 ||
        (document.body.classList.contains("asking") && level > 0)
      )
        continue;
      hit.push({ X, Y, r: radius, obj: a });

      const size = level ? 12 : count > 15000000 ? 17 : 14;
      l.font = "600 " + size + "px system-ui,sans-serif";
      if (zh && type === "topics" && z < 10) continue;
      const t = name.length > 32 ? name.slice(0, 31) + "…" : name;
      const width = l.measureText(t).width + 12,
        tx = X - width / 2,
        ty = Y - radius - 25;
      if (
        tx < margin ||
        tx + width > w - 8 ||
        ty < (w < 761 ? 149 : 106) ||
        ty > h - 28 ||
        occupied(tx, ty, width, 21) ||
        hit.some(
          (n) =>
            !n.box &&
            n.obj !== a &&
            n.X > tx - 5 &&
            n.X < tx + width + 5 &&
            n.Y > ty - 5 &&
            n.Y < ty + 26,
        ) ||
        boxes.some(
          ([x, y, b]) => Math.abs(y - ty) < 27 && tx < x + b && x < tx + width,
        )
      )
        continue;
      boxes.push([tx, ty, width]);
      l.textAlign = "center";
      l.lineWidth = 4;
      l.lineJoin = "round";
      l.strokeStyle = dark ? "#060d1cc9" : "#ffffffef";
      l.strokeText(t, X, ty + 17);
      l.fillStyle = dark ? "#e2eeff" : "#253c52";
      l.fillText(t, X, ty + 17);
      hit.push({ X, Y, r: radius, obj: a, box: [tx, ty, width, 21] });
    }
    l.restore();
  }
  return { sky, zones, byKey, regions, paint, background };
}
export function navigation(map, layout, actions) {
  const { sky, regions, byKey } = map.fields;
  $("#loadView").textContent = zh
    ? "加载视野内全网论文"
    : "Load live papers in view";
  $("#loadView").onclick = () =>
    actions.feed(map.currentZone(), "cited_by_count:desc");
  const body = document.body;
  document.querySelector("#quick").onclick = () => {
    close();
    body.classList.toggle("quick");
  };
  const toggle = () => {
    body.classList.toggle("collapsed");
    $("#collapse").ariaExpanded = String(!body.classList.contains("collapsed"));
    map.resize();
  };
  if (innerWidth < 1080) body.classList.add("collapsed");
  matchMedia("(min-width:1080px)").addEventListener("change", (e) => {
    body.classList.toggle("collapsed", !e.matches);
    map.resize();
  });
  $("#collapse").onclick = toggle;
  $("#fold").onclick = toggle;
  const shade = () => {
    if (innerWidth < 1080 && !body.classList.contains("collapsed")) toggle();
  };
  let global = true,
    region = null;
  function scope(g, reset = true) {
    if (global !== g) {
      map.stream([], null, 1);
      region = null;
      $("#region").hidden = true;
    }
    global = g;
    body.dataset.scope = g ? "global" : "core";
    $("#universe").ariaPressed = String(g);
    $("#deep").ariaPressed = String(!g);
    $("#total").textContent = num(sky.total);
    $("#era").textContent = g
      ? "全球全学科开放文献"
      : "深度校准内核 · 2000–2023";
    if (reset) {
      close();
      map.stream([], null, 1);
      $("#region").hidden = true;
      region = null;
      map.fly(null, true);
    }
    map.scope(body.dataset.scope);
    tree();
  }
  const entry = (a) =>
    '<button data-zone="' +
    a.key +
    '"><i style="background:' +
    map.colors[a.field] +
    '"></i><span>' +
    esc(a.name) +
    "</span><small>" +
    num(!global && a.type === "fields" ? layout.counts[a.field] : a.count) +
    "</small></button>";
  function tree() {
    const q = $("#filter").value.trim().toLowerCase();
    const fields = regions
      .filter((r) => r.type === "fields")
      .sort(
        (a, b) =>
          (!global ? layout.counts[b.field] : b.count) -
          (!global ? layout.counts[a.field] : a.count),
      );
    let rows = fields;
    if (q)
      rows = regions
        .filter((r) =>
          (r.name + " " + sky[r.type][r.key][0]).toLowerCase().includes(q),
        )
        .sort((a, b) => b.count - a.count)
        .slice(0, 80);
    else if (region && global) {
      const parent = region.sub || region.key;
      rows = (
        region.type === "fields"
          ? regions.filter((t) => t.type === "subfields" && t.parent === parent)
          : regions.filter((t) => t.sub === parent)
      ).sort((a, b) => b.count - a.count);
    }
    $("#regions").innerHTML =
      (!q && region && global
        ? '<button id="backzone">‹ 全部学科</button>'
        : "") + rows.map(entry).join("");
    $("#regions").scrollTop = 0;
  }
  $("#filter").oninput = tree;
  $("#regions").onclick = (e) => {
    const id = e.target.closest("button")?.dataset.zone;
    if (id) visit(byKey[id]);
    else if (e.target.closest("#backzone")) scope(true);
  };
  function visit(a) {
    close();
    shade();
    if (a.type !== "fields" && !global) scope(true, false);
    map.stream([], null, 1);
    region = a;
    $("#filter").value = "";
    tree();
    $("#region").hidden = false;
    $("#zoneTitle").textContent = a.name;
    $("#zoneCount").textContent = num(a.count) + " 篇文献";
    map.visit(a);
  }
  map.onRegion(visit);
  $("#latest").onclick = () => actions.feed(region, "publication_date:desc");
  $("#popular").onclick = () => actions.feed(region, "cited_by_count:desc");
  $("#exitZone").onclick = () => scope(global);
  $("#universe").onclick = () => {
    scope(true);
    $("#mist").click();
  };
  $("#deep").onclick = () => scope(false);
  $("#mist").onclick = () => {
    close();
    map.quality(false);
    $('[data-layer="0"]').click();
    shade();
  };
  $("#dense").onclick = () => {
    scope(false, false);
    close();
    map.quality(true);
    shade();
  };
  $("#focusGraph").onclick = () => {
    shade();
    actions.pick(map.selected() || map.featured);
  };
  $("#example").onclick = $("#focusGraph").onclick;
  for (const b of document.querySelectorAll("[data-layer]"))
    b.addEventListener("click", () => {
      if (+b.dataset.layer) {
        scope(false, false);
        $("#region").hidden = true;
        map.quality(true);
      }
      shade();
    });
  for (const event of ["input", "click"])
    $("#time").addEventListener(event, () => {
      if (global) scope(false, false);
    });
  $("#play").addEventListener("click", () => {
    if (global) scope(false, false);
  });
  $("#home").addEventListener("click", () => {
    scope(true);
    map.quality(false);
  });
  $("#reset").onclick = () => scope(global);
  scope(true, false);
}
