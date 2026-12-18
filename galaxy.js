import { night, chart, nebula, beacon } from "./sky.js";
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
      name: type === "fields" ? layout.labels[field] : title,
      count,
      parent,
      sub,
    };
  });
  const byKey = Object.fromEntries(regions.map((r) => [r.key, r]));
  function paint(
    c,
    l,
    { ox, oy, W, H, w, h, z, scope, full, year, hit, selected },
  ) {
    const g = grids[scope],
      { grid, lines } = g;
    const dark = night();
    chart(c, { w, h, ox, oy, W, H, z });
    const global = scope === "global";
    c.save();
    c.globalAlpha = (full ? 0.38 : 1) * Math.min(1, 5 / z);
    if (dark) c.globalCompositeOperation = "screen";
    c.drawImage(dark ? (g.glow ??= nebula(g.data)) : grid, ox, oy, W, H);
    c.beginPath();
    for (const path of lines) {
      let start = true;
      for (const [x, y] of path) {
        const X = ox + (x * W) / 640,
          Y = oy + (y * H) / 384;
        if (start) c.moveTo(X, Y);
        else c.lineTo(X, Y);
        start = false;
      }
    }
    c.strokeStyle = dark ? "#bedafa32" : "#65829455";
    c.lineWidth = 0.8;
    c.stroke();
    c.restore();
    if (!global && (z >= 1.6 || full)) return;
    const boxes = [];
    for (const a of regions) {
      const { key, type, x, y, field, name, count } = a,
        X = ox + x * W,
        Y = oy + y * H;
      if (X < 0 || Y < 0 || X > w || Y > h) continue;
      const level = type === "fields" ? 0 : type === "subfields" ? 1 : 2;
      if (!global && level) continue;
      if (
        level > 0 &&
        boxes.some(
          ([a, b, c]) => X > a - 3 && X < a + c + 3 && Y > b - 3 && Y < b + 24,
        )
      )
        continue;
      if ((level === 0 && z > 3.4) || (level === 1 && z > 10)) continue;
      const show =
        level === 0 || (level === 1 && z >= 2) || (level === 2 && z >= 6);
      if (!show) continue;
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
      if (dark) beacon(l, X, Y, radius, color, true);
      else {
        l.beginPath();
        l.arc(X, Y, radius, 0, Math.PI * 2);
        l.fillStyle = color + (show ? "ed" : level === 1 ? "9f" : "72");
        l.fill();
        if (show) {
          l.lineWidth = 1.35;
          l.strokeStyle = "white";
          l.stroke();
        }
      }
      if (global || !level) hit.push({ X, Y, r: radius, obj: a });

      const size = level ? 12 : count > 15000000 ? 17 : 14;
      l.font = "600 " + size + "px system-ui,sans-serif";
      const t = name.length > 32 ? name.slice(0, 31) + "…" : name;
      const width = l.measureText(t).width + 12,
        tx = X - width / 2,
        ty = Y - radius - 25;
      if (
        (w >= 1080 &&
          !document.body.classList.contains("collapsed") &&
          tx < 273) ||
        ty < 67 ||
        (w < 761 && ty < 193 && tx < 125) ||
        ty > h - 95 ||
        tx < 0 ||
        tx + width > w ||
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
  }
  return { sky, zones, byKey, regions, paint };
}
export function navigation(map, layout, actions) {
  const { sky, regions, byKey } = map.fields;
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
