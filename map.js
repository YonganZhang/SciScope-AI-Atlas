import { fieldMap } from "./galaxy.js";
const colors = [
  1, 1, 0, 0, 0, 4, 0, 1, 1, 3, 1, 4, 4, 2, 2, 1, 2, 0, 2, 3, 1, 1, 3, 2, 1, 1,
  5,
].map(
  (k) => ["#678bab", "#5c9ca0", "#bf7e90", "#777eae", "#d2a25d", "#99a5b4"][k],
);
const vs = `#version 300 es
precision highp float;
layout(location=0) in vec2 xy;
layout(location=1) in vec2 yf;
layout(location=2) in vec4 metrics;
layout(location=3) in vec2 extra;
uniform vec4 camera;
uniform vec4 options;
uniform vec3 palette[27];
out vec4 ink;
void main(){
vec2 pos=xy*camera.xy+camera.zw;
gl_Position=vec4(pos,0.,1.);
if(yf.x>options.x)gl_Position.x=3.;
int m=int(options.y);
float v=0.;
if(m==5)v=extra.x;else if(m>0)v=metrics[m-1];
vec3 c=palette[int(yf.y)];
bool missing=v>254.;
if(m>0){
float t=v/254.;
c=missing?vec3(.62,.67,.71):mix(mix(vec3(.06,.54,.55),vec3(.88,.68,.24),min(1.,t*2.)),vec3(.82,.21,.40),max(0.,2.*t-1.));}
gl_PointSize=options.z*(1.2+extra.y*.009+(m==5&&v==254.?3.:0.));
float strength=.56+extra.y*.00055;
if(m==0)strength=mix(gl_VertexID%19==0?.64:.025,strength,options.w);
ink=vec4(c,missing?.14:strength);
}`;
const fs = `#version 300 es
precision mediump float;
in vec4 ink;
out vec4 result;
void main(){float r=length(gl_PointCoord-.5);result=vec4(ink.rgb,ink.a*(1.-smoothstep(.28,.5,r)));}`;
function renderer(canvas) {
  const gl = canvas.getContext("webgl2", { alpha: true, antialias: false });
  if (!gl) return null;
  const prog = gl.createProgram();
  for (const [type, src] of [
    [gl.VERTEX_SHADER, vs],
    [gl.FRAGMENT_SHADER, fs],
  ]) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS))
      throw Error(gl.getShaderInfoLog(sh));
    gl.attachShader(prog, sh);
  }
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS))
    throw Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  const loc = (k) => gl.getUniformLocation(prog, k);
  const cam = loc("camera"),
    opt = loc("options");
  gl.uniform3fv(
    loc("palette[0]"),
    colors.flatMap((c) =>
      c
        .slice(1)
        .match(/../g)
        .map((a) => parseInt(a, 16) / 255),
    ),
  );
  gl.enable(gl.BLEND);
  gl.blendFuncSeparate(
    gl.SRC_ALPHA,
    gl.ONE_MINUS_SRC_ALPHA,
    gl.ONE,
    gl.ONE_MINUS_SRC_ALPHA,
  );
  for (let i = 0; i < 4; i++) gl.enableVertexAttribArray(i);
  return {
    upload(bytes) {
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, bytes, gl.STATIC_DRAW);
      return b;
    },
    drop: (b) => gl.deleteBuffer(b),
    draw(tiles, camera, options) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform4fv(cam, camera);
      gl.uniform4fv(opt, options);
      for (let t of tiles) {
        gl.bindBuffer(gl.ARRAY_BUFFER, t.buffer);
        gl.vertexAttribPointer(0, 2, gl.UNSIGNED_SHORT, true, 16, 4);
        gl.vertexAttribPointer(1, 2, gl.UNSIGNED_BYTE, false, 16, 8);
        gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, false, 16, 10);
        gl.vertexAttribPointer(3, 2, gl.UNSIGNED_BYTE, false, 16, 14);
        gl.drawArrays(gl.POINTS, 0, t.b.length / 16);
      }
    },
  };
}
export async function createMap({ layout, marks, pick, toast }) {
  const $ = (s) => document.querySelector(s),
    el = $("#cloud"),
    base = $("#base"),
    labels = $("#labels"),
    tip = $("#hint");
  const gpu = renderer(el),
    ctx = gpu ? null : el.getContext("2d");
  const stage = $("#stage");
  el.dataset.renderer = gpu ? "webgl2" : "canvas";
  const file = async (path, binary = false) => {
    const r = await fetch("data/" + path);
    if (!r.ok) throw Error(path);
    return binary ? r.arrayBuffer() : r.json();
  };
  const [tiles, network, fields, source] = await Promise.all([
    file("tiles.json"),
    file("links.json"),
    fieldMap(layout, file, colors),
    file("stars.json"),
  ]);
  let stream = [],
    scope = "global",
    full = false,
    visit,
    hit = [],
    drawn,
    hover,
    ticket = 0,
    selected = null;
  const stars = source.map(
    ([id, w, year, field, title, x, y, sx, sy, semantic]) => ({
      id,
      w,
      year,
      field,
      title,
      x,
      y,
      sx,
      sy,
      semantic,
      star: true,
    }),
  );
  const catalog = new Map(stars.map((s) => [s.w, s]));
  const pages = new Map();
  const profile = async (w) => {
    const m = catalog.get(w);
    if (!m) return null;
    const k = m.id % 32;
    if (!pages.has(k))
      pages.set(
        k,
        file("cards-" + k + ".json").catch((e) => {
          pages.delete(k);
          throw e;
        }),
      );
    return (await pages.get(k))[w];
  };
  const known = new Map(marks.map((m) => [m.id, m]));
  const featured = marks.find((a) => a.id === network.focal);
  let w,
    h,
    dpr,
    w0,
    h0,
    x = 0.5,
    y = 0.5,
    z = 1,
    ox,
    oy,
    W,
    H,
    year = 23,
    mode = 0,
    active = [],
    timer,
    frame,
    request = 0,
    animation = 0,
    view = "";
  const cache = new Map(),
    pending = new Map();
  let ax = 0,
    ay = 0;
  function bounds() {
    W = w0 * z;
    H = h0 * z;
    ox = ax - W * x;
    oy = ay - H * y;
  }
  function prepare(c) {
    const p = c.getContext("2d");
    p.setTransform(dpr, 0, 0, dpr, 0, 0);
    p.clearRect(0, 0, w, h);
    return p;
  }
  const surface = $("#surface");
  let lastPaint = null,
    settle,
    previewFrame = 0;
  function render() {
    frame = 0;
    bounds();
    lastPaint = { ox, oy, W, H };
    surface.style.transform = "none";
    const dot =
      Math.min(
        2.8,
        (w < 761 ? 0.74 : 1.05) *
          Math.max(1, Math.sqrt(z / Math.max(1, 2 ** (active[0]?.level || 0)))),
      ) * (year < 7 ? 1.3 : 1);
    const raw = scope === "core" && full;
    hit = [];
    drawn = raw ? { active, ox, oy, W, H, year, dot, mode } : null;
    el.dataset.zoom = z.toFixed(2);
    if (gpu)
      gpu.draw(
        raw ? active : [],
        [(W * 2) / w, (-H * 2) / h, (ox * 2) / w - 1, 1 - (oy * 2) / h],
        [year, mode, dpr * dot, Math.min(1, (z - 1) * 1.3)],
      );
    else {
      prepare(el);
      for (const { b, u } of raw ? active : []) {
        ctx.globalAlpha = mode || z > 1.6 ? 0.68 : 0.18;
        for (let j = 0; j < b.length; j += 16) {
          if (b[j + 8] > year) continue;
          const X = ox + (W * u[j / 2 + 2]) / 65535,
            Y = oy + (H * u[j / 2 + 3]) / 65535;
          if (X < 0 || X > w || Y < 0 || Y > h) continue;
          const m = b[j + 9 + mode];
          ctx.fillStyle = !mode
            ? colors[m]
            : m === 255
              ? "#cdd5df"
              : m > 165
                ? "#cb4e77"
                : m > 80
                  ? "#dba640"
                  : "#168a85";
          const s = (1.05 + b[j + 15] / 130) * dot;
          ctx.fillRect(X - s / 2, Y - s / 2, s, s);
        }
      }
    }
    const p = prepare(base),
      l = prepare(labels);
    fields.paint(p, l, {
      ox,
      oy,
      W,
      H,
      w,
      h,
      z,
      scope,
      full,
      year,
      hit,
      selected,
    });
    const gap = z < 1.5 ? (w < 761 ? 30 : 34) : z < 6 ? 23 : 16;
    const occupied = new Set(),
      anchors = hit.filter((m) => !m.box),
      textRects = hit.filter((m) => m.box).map((m) => m.box);
    const point = (m, X, Y, r, color) => {
      if (X < 0 || Y < 0 || X > w || Y > h) return;
      const col = Math.floor(X / gap),
        row = Math.floor(Y / gap),
        key = col + ":" + row;
      if (m.star) {
        if (
          X < 12 ||
          X > w - 12 ||
          Y < (w < 761 ? 155 : 103) ||
          Y > h - (w < 761 ? 180 : 98)
        )
          return;
        for (let i = col - 1; i <= col + 1; i++)
          for (let j = row - 1; j <= row + 1; j++) {
            if (occupied.has(i + ":" + j)) return;
          }
      }
      if (
        occupied.has(key) ||
        anchors.some(
          (a) => (a.X - X) ** 2 + (a.Y - Y) ** 2 < (a.r + r + 3) ** 2,
        ) ||
        textRects.some(
          ([a, b, c, d]) =>
            X > a - r && X < a + c + r && Y > b - r && Y < b + d + r,
        )
      )
        return;
      occupied.add(key);
      l.fillStyle = color;
      l.strokeStyle = "white";
      l.lineWidth = 1;
      l.beginPath();
      l.arc(X, Y, r, 0, 2 * Math.PI);
      l.fill();
      l.stroke();
      hit.push({ obj: m, X, Y, r });
    };
    if (!full) {
      for (const m of stars) {
        if (!m.title || (scope === "core" && m.year - 2000 > year)) continue;
        const global = scope === "global",
          x = global ? m.sx : m.x,
          y = global ? m.sy : m.y;
        const X = ox + x * W,
          Y = oy + y * H;
        if (X < 0 || Y < 0 || X > w || Y > h) continue;
        point(
          global ? { ...m, x, y } : m,
          X,
          Y,
          z < 1.5 ? 4.4 : 5.4,
          colors[m.field],
        );
      }
      if (scope === "core" && z >= 5)
        for (const { b, u, ids } of active)
          for (let j = 0; j < b.length; j += 16) {
            if (b[j + 8] > year) continue;
            const id = ids[j / 4],
              field = b[j + 9],
              x = u[j / 2 + 2] / 65535,
              y = u[j / 2 + 3] / 65535;
            const X = ox + x * W,
              Y = oy + y * H;
            if (X < 0 || Y < 0 || X > w || Y > h) continue;
            point(
              known.get(id) || { id, x, y, field, year: 2000 + b[j + 8] },
              X,
              Y,
              3 + b[j + 15] / 115,
              colors[field] + "c9",
            );
          }
    }
    for (const m of stream) point(m, ox + m.x * W, oy + m.y * H, 7, "#bd721b");
    if (selected && (selected.live || selected.year <= year + 2000)) {
      const X = ox + selected.x * W,
        Y = oy + selected.y * H;
      l.strokeStyle = "#bd771a";
      l.lineWidth = 2;
      l.beginPath();
      l.arc(X, Y, 11, 0, 2 * Math.PI);
      l.stroke();
      l.fillStyle = "#da982d";
      l.beginPath();
      l.arc(X, Y, 4, 0, 2 * Math.PI);
      l.fill();
      hit.push({ obj: selected, X, Y, r: 4 });
    }
  }
  function preview() {
    previewFrame = 0;
    if (!lastPaint) return;
    const sx = W / lastPaint.W,
      sy = H / lastPaint.H;
    surface.style.transform =
      "translate3d(" +
      (ox - lastPaint.ox * sx) +
      "px," +
      (oy - lastPaint.oy * sy) +
      "px,0) scale(" +
      sx +
      "," +
      sy +
      ")";
  }
  function redraw(change = false) {
    bounds();
    if (change && lastPaint) {
      document.body.classList.add("moving");
      if (!previewFrame) previewFrame = requestAnimationFrame(preview);
      clearTimeout(settle);
      settle = setTimeout(() => {
        document.body.classList.remove("moving");
        redraw();
      }, 125);
      clearTimeout(timer);
      timer = setTimeout(load, 110);
    } else if (!frame) frame = requestAnimationFrame(render);
  }
  function fetchTile(name) {
    if (cache.has(name)) {
      const hit = cache.get(name);
      cache.delete(name);
      cache.set(name, hit);
      return hit;
    }
    if (!pending.has(name))
      pending.set(
        name,
        file(name, true)
          .then((a) => {
            if (a.byteLength !== tiles[name] * 16) throw Error("tile length");
            const t = {
              b: new Uint8Array(a),
              u: new Uint16Array(a),
              ids: new Uint32Array(a),
              level: +name[0],
            };
            cache.set(name, t);
            return t;
          })
          .finally(() => pending.delete(name)),
      );
    return pending.get(name);
  }
  async function load() {
    const level = Math.min(
        window.fullAtlas ? 5 : 1,
        Math.max(0, Math.floor(Math.log2(z * 1.17))),
      ),
      n = 2 ** level;
    const names = [];
    for (
      let j = Math.max(0, Math.floor((-oy / H) * n));
      j < Math.min(n, Math.ceil(((h - oy) / H) * n));
      j++
    )
      for (
        let i = Math.max(0, Math.floor((-ox / W) * n));
        i < Math.min(n, Math.ceil(((w - ox) / W) * n));
        i++
      ) {
        let name = level + "-" + (i + n * j) + ".bin";
        if (tiles[name]) names.push(name);
      }
    const key = names.join();
    const id = ++request;
    if (key === view) return;
    try {
      const next = await Promise.all(names.map(fetchTile));
      if (id !== request) return;
      active = next;
      view = key;
      for (let t of next) if (gpu && !t.buffer) t.buffer = gpu.upload(t.b);
      let total = [...cache.values()].reduce((s, t) => s + t.b.length, 0);
      for (let [name, t] of cache) {
        if (total <= 24000000) break;
        if (!next.includes(t)) {
          cache.delete(name);
          total -= t.b.length;
          if (t.buffer) gpu.drop(t.buffer);
        }
      }
      el.dataset.level = level;
      redraw();
    } catch {
      toast("局部瓦片未加载，保留上一视图");
    }
  }
  function resize() {
    lastPaint = null;
    w = innerWidth;
    h = innerHeight;
    dpr = Math.min(2, devicePixelRatio || 1);
    for (let c of [base, el, labels]) {
      c.width = w * dpr;
      c.height = h * dpr;
    }
    const inset =
      w >= 1080 && !document.body.classList.contains("collapsed") ? 247 : 0;
    w0 = Math.max(320, w - inset * 0.84);
    h0 = Math.max(230, h - (w < 761 ? 270 : 127));
    ax = w / 2 + inset * 0.46;
    ay = h / 2 + (w < 761 ? -8 : 6);
    redraw();
    clearTimeout(timer);
    timer = setTimeout(load, 110);
  }
  function constrain() {
    x = Math.min(1, Math.max(0, x));
    y = Math.min(1, Math.max(0, y));
    redraw(true);
  }
  function zoom(f, X = ax, Y = ay) {
    animation++;
    let old = z;
    z = Math.max(1, Math.min(180, z * f));
    x += ((X - ax) / w0) * (1 / old - 1 / z);
    y += ((Y - ay) / h0) * (1 / old - 1 / z);
    if (z === 1) x = y = 0.5;
    constrain();
  }
  function fly(a, home = false) {
    if (home) selected = null;
    if (a && !a.key) {
      const same =
        selected &&
        ((a.w === selected.w && a.w) || (a.id === selected.id && a.id != null));
      selected = a;
      if (same) {
        redraw();
        return;
      }
    }
    const start = performance.now(),
      id = ++animation,
      xx = x,
      yy = y,
      zz = z,
      target =
        a && !a.key
          ? Math.max(z, 4)
          : a
            ? Math.min(45, Math.max(a.type === "fields" ? 2.7 : 5, 0.29 / a.r))
            : 1;
    const X = a ? a.x : 0.5,
      Y = a ? a.y : 0.5;
    function next(t) {
      if (id !== animation) return;
      const k = matchMedia("(prefers-reduced-motion: reduce)").matches
        ? 1
        : 1 - Math.pow(1 - Math.min(1, (t - start) / 460), 3);
      x = xx + (X - xx) * k;
      y = yy + (Y - yy) * k;
      z = zz + (target - zz) * k;
      redraw(true);
      if (k < 1) requestAnimationFrame(next);
    }
    requestAnimationFrame(next);
  }
  function nearest(clientX, clientY) {
    const rect = el.getBoundingClientRect();
    const X = ((clientX - rect.left) * w) / rect.width,
      Y = ((clientY - rect.top) * h) / rect.height;
    let best = Infinity,
      result = null,
      region = null;
    for (const t of hit) {
      if (t.box) {
        const [a, b, c, d] = t.box;
        if (X >= a && X <= a + c && Y >= b && Y <= b + d) region = t.obj;
        continue;
      }
      const d = (X - t.X) ** 2 + (Y - t.Y) ** 2;
      if (d <= t.r ** 2 && d <= best) {
        best = d;
        result = t.obj;
      }
    }
    if (drawn) {
      const { active, ox, oy, W, H, year, dot, mode } = drawn;
      for (const { b, u, ids } of active)
        for (let j = 0; j < b.length; j += 16) {
          if (b[j + 8] > year) continue;
          const x = u[j / 2 + 2] / 65535,
            y = u[j / 2 + 3] / 65535;
          const d = (ox + W * x - X) ** 2 + (oy + H * y - Y) ** 2;
          const r =
            ((gpu
              ? 1.2 +
                b[j + 15] * 0.009 +
                (drawn.mode === 5 && b[j + 14] === 254 ? 3 : 0)
              : 1.05 + b[j + 15] / 130) *
              dot) /
            2;
          if (d <= r * r && d <= best) {
            best = d;
            const id = ids[j / 4];
            result = known.get(id) || {
              id,
              x,
              y,
              field: b[j + 9],
              year: 2000 + b[j + 8],
            };
          }
        }
    }
    return result || region;
  }
  let pointers = new Map(),
    moved = false,
    last = 0;
  const distance = () => {
    const [a, b] = [...pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  stage.onpointerdown = (e) => {
    stage.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, e);
    moved = pointers.size > 1;
    animation++;
    tip.hidden = true;
  };
  stage.onpointermove = (e) => {
    const old = pointers.get(e.pointerId);
    if (!old) {
      if (e.timeStamp - last < 60) return;
      last = e.timeStamp;
      const m = nearest(e.x, e.y);
      tip.hidden = !m;
      const seq = ++ticket;
      if (m) {
        tip.textContent = m.name
          ? m.name + " · " + m.count.toLocaleString() + " 篇"
          : m.title || "正在查询论文题名…";
        if (!m.name && !m.title)
          setTimeout(async () => {
            if (seq === ticket && hover) {
              const title = await hover(m);
              if (seq === ticket) tip.textContent = title;
            }
          }, 240);
        tip.style.left = Math.max(6, Math.min(w - 330, e.x + 14)) + "px";
        tip.style.top = Math.min(h - 90, e.y + 16) + "px";
      }
      return;
    }
    const multi = pointers.size === 2,
      dist = multi ? distance() : 0,
      dx = e.x - old.x,
      dy = e.y - old.y;
    if (!moved && Math.hypot(dx, dy) < 4) return;
    moved = true;
    pointers.set(e.pointerId, e);
    if (multi && dist) zoom(distance() / dist, e.x, e.y);
    else {
      x -= dx / W;
      y -= dy / H;
      constrain();
    }
  };
  function choose(X, Y) {
    const m = nearest(X, Y);
    if (m?.key) {
      visit(m);
      return;
    }
    if (m) {
      selected = m;
      ticket++;
      redraw();
      pick(m);
    }
  }
  stage.onpointerup = (e) => {
    pointers.delete(e.pointerId);
    if (!moved) choose(e.x, e.y);
  };
  stage.onpointercancel = (e) => pointers.delete(e.pointerId);
  stage.onpointerleave = () => (tip.hidden = true);
  stage.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      tip.hidden = true;
      zoom(Math.exp(-e.deltaY * 0.0022), e.x, e.y);
    },
    { passive: false },
  );
  el.onkeydown = (e) => {
    if (e.key.startsWith("Arrow")) {
      e.preventDefault();
      x += (((e.key === "ArrowRight") - (e.key === "ArrowLeft")) * 0.12) / z;
      y += (((e.key === "ArrowDown") - (e.key === "ArrowUp")) * 0.12) / z;
      constrain();
    }
    if (e.key === "Enter") choose(ax, ay);
    if (e.key === "+" || e.key === "-") zoom(e.key === "+" ? 2 : 0.5);
  };
  $("#plus").onclick = () => zoom(2);
  $("#minus").onclick = () => zoom(0.5);
  $("#reset").onclick = () => fly(null);
  window.addEventListener("resize", resize);
  resize();
  await load();
  return {
    featured,
    profile,
    catalog,
    fields,
    colors,
    resize,
    stream: (rows, zone, page) => {
      if (page === 1) stream = [];
      for (const paper of rows) {
        const k = stream.length + 1,
          theta = k * 2.3999,
          d = zone.r * (0.22 + 0.7 * Math.sqrt((k % 31) / 31));
        const pos = {
          x: zone.x + Math.cos(theta) * d,
          y: zone.y + Math.sin(theta) * d,
        };
        stream.push({ ...paper, ...pos });
      }
      redraw();
    },
    selected: () => selected,
    visit: (a) => {
      selected = null;
      fly(a);
    },
    onRegion: (fn) => (visit = fn),
    hover: (fn) => (hover = fn),
    scope: (v) => {
      scope = v;
      redraw();
    },
    quality: (v) => {
      full = v;
      $("#dense").ariaPressed = String(v);
      $("#mist").ariaPressed = String(!v);
      redraw();
    },
    fly,
    update: (t, m) => {
      year = t - 2000;
      mode = m;
      redraw();
    },
  };
}
