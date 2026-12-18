import { fieldMap } from "./galaxy.js";
import { night, themeSwitch, beacon, smooth } from "./sky.js";
const groups = [
  1, 1, 0, 0, 0, 4, 0, 1, 1, 3, 1, 4, 4, 2, 2, 1, 2, 0, 2, 3, 1, 1, 3, 2, 1, 1,
  5,
];
const colors = [];
function palette() {
  const tones = night()
    ? ["#65b4ff", "#49e0de", "#ff85b6", "#bb98ff", "#ffbd65", "#b7c8e3"]
    : ["#678bab", "#5c9ca0", "#bf7e90", "#777eae", "#d2a25d", "#99a5b4"];
  groups.forEach((k, i) => (colors[i] = tones[k]));
}
// Inclusive year marks. During the interval (Y-1,Y] the new cohort fades to full light.
function age(t, yr, id) {
  return t + 1 - yr - ((Math.imul(id, 2654435761) >>> 16) / 65536) * 0.55;
}
const vs = `#version 300 es
precision highp float;
precision highp int;
layout(location=0) in vec2 xy;
layout(location=1) in vec2 yf;
layout(location=2) in vec4 metrics;
layout(location=3) in vec2 extra;
layout(location=4) in uint paper;
uniform vec4 camera;
uniform vec4 options;
uniform vec3 palette[27];
uniform float opacity;
uniform bool dark;
uniform bool mist;
uniform bool landmark;
out vec4 ink;
out vec2 light;
void main(){
  float phase=float((paper*2654435761u)>>16u)/65536.;
  float age=options.x+1.-yf.x-phase*.55;
  gl_Position=vec4(xy*camera.xy+camera.zw,0.,1.);
  if(age<=0.){gl_Position.x=3.;gl_PointSize=1.;return;}
  int m=int(options.y);
  float v=m==5?extra.x:(m==0?0.:metrics[m-1]);
  vec3 c=palette[int(yf.y)];
  bool missing=v>254.;
  if(m>0){
    float t=v/254.;
    c=missing?vec3(.62,.67,.71):mix(mix(vec3(.06,.61,.6),vec3(.94,.71,.30),min(1.,t*2.)),vec3(.87,.24,.46),max(0.,2.*t-1.));
  }
  float visible=smoothstep(0.,.45,age);
  float flare=4.*visible*(1.-visible);
  float impact=extra.y/255.;
  float size=1.2+extra.y*.009+(m==5&&v==254.?3.:0.);
  float detail=smoothstep(0.,4.,options.w);
  float gain=m==0?mix(.32,.85,detail):.84;
  if(mist)gain=.38+.26*detail;
  gl_PointSize=options.z*size*(dark?3.6:1.35)*(1.+flare*1.7);
  if(landmark){
    gain=1.08;
    gl_PointSize=options.z*(dark?26.:9.)*(1.+flare*.48);
  }
  ink=vec4(mix(c,mix(vec3(.4,1.,.94),vec3(1.,.81,.42),phase),flare*.89),
           opacity*(missing?.18:gain)*visible*(1.+flare*2.));
  light=vec2(smoothstep(.72,.97,impact),flare);
}`;
const fs = `#version 300 es
precision mediump float;
uniform bool dark;
in vec4 ink;
in vec2 light;
out vec4 result;
void main(){
 vec2 p=abs(gl_PointCoord*2.-1.);
 float r=dot(p,p);
 if(r>1.)discard;
 float core=exp(-r*35.);
 float halo=exp(-r*5.)*(.26+.18*light.y);
 halo+=light.y*.068*exp(-300.*(r-.51)*(r-.51));
 float spikes=light.x*.38*exp(-min(p.x,p.y)*32.-r*3.);
 float a=dark?core+halo+spikes:exp(-r*2.7);
 result=vec4(mix(ink.rgb,vec3(1.),dark?core*.84:0.),min(1.,a*ink.a));
}`;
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
  const paletteLoc = loc("palette[0]"),
    alpha = loc("opacity"),
    dark = loc("dark"),
    mist = loc("mist"),
    landmark = loc("landmark");
  gl.enable(gl.BLEND);
  for (let i = 0; i < 5; i++) gl.enableVertexAttribArray(i);
  let style;
  return {
    upload(bytes) {
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, bytes, gl.STATIC_DRAW);
      return b;
    },
    drop: (b) => gl.deleteBuffer(b),
    draw(tiles, camera, options, soft) {
      if (style !== night()) {
        style = night();
        gl.uniform1i(dark, +style);
        gl.uniform3fv(
          paletteLoc,
          colors.flatMap((c) =>
            c
              .slice(1)
              .match(/../g)
              .map((a) => parseInt(a, 16) / 255),
          ),
        );
        gl.blendFuncSeparate(
          gl.SRC_ALPHA,
          style ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA,
          gl.ONE,
          gl.ONE_MINUS_SRC_ALPHA,
        );
      }
      gl.uniform1i(mist, +soft);

      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform4fv(cam, camera);
      gl.uniform4fv(opt, options);
      for (const { tile: t, weight } of tiles) {
        gl.uniform1f(alpha, weight);
        gl.uniform1i(landmark, t.landmark ? 1 : 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, t.buffer);
        gl.vertexAttribPointer(0, 2, gl.UNSIGNED_SHORT, true, 16, 4);
        gl.vertexAttribPointer(1, 2, gl.UNSIGNED_BYTE, false, 16, 8);
        gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, false, 16, 10);
        gl.vertexAttribPointer(3, 2, gl.UNSIGNED_BYTE, false, 16, 14);
        gl.vertexAttribIPointer(4, 1, gl.UNSIGNED_INT, 16, 0);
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
  let ready = false;
  function refreshTheme() {
    palette();
    if (!ready) return;
    for (const dot of document.querySelectorAll("[data-zone] i")) {
      const region = fields.byKey[dot.parentElement.dataset.zone];
      if (region) dot.style.background = colors[region.field];
    }
    redraw();
  }
  themeSwitch(refreshTheme);
  palette();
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
    ([id, w, year, field, title, x, y, sx, sy, semantic], index) => ({
      // The semantic cohort is sorted by descending observed citations.
      milestone: index < 100,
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
    pixelRatio,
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
    previous = [],
    transition = 0,
    highlights,
    lastSelection,
    timer,
    frame,
    dirty = false,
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
  const surface = $("#surface"),
    scale = $("#reset"),
    reticle = $("#reticle");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  function clearHover() {
    ticket++;
    tip.hidden = reticle.hidden = true;
  }
  function showScale() {
    const value = z.toFixed(2);
    if (el.dataset.zoom !== value) {
      el.dataset.zoom = value;
      scale.textContent = value + "×";
    }
  }
  let lastPaint = null,
    settle,
    previewFrame = 0;
  function render(timeOnly = false) {
    frame = 0;
    // A queued tile fade must not swallow a camera, selection or theme change.
    const reuse = timeOnly === true && !dirty;
    dirty = false;
    bounds();
    lastPaint = { ox, oy, W, H };
    surface.style.transform = "none";
    const lod = Math.log2(z);
    const dot =
      (w < 761 ? 0.81 : 1.08) *
      (1 + 0.45 * smooth(lod / 5) + 1.25 * smooth((lod - 5) / 2.5));
    const raw = scope === "core" && full,
      dark = night();
    const blend = smooth((performance.now() - transition) / 335);
    if (blend >= 1) previous = [];
    const layers = [];
    for (const tile of previous)
      if (!active.includes(tile)) layers.push({ tile, weight: 1 - blend });
    for (const tile of active)
      layers.push({
        tile,
        weight: previous.length && !previous.includes(tile) ? blend : 1,
      });
    if (previous.length && scope === "core")
      frame = requestAnimationFrame(() => render(true));
    const visible = raw
      ? layers
      : scope === "core" && gpu
        ? layers.map(({ tile, weight }) => ({ tile: tile.soft, weight }))
        : [];
    drawn = visible.length ? { visible, ox, oy, W, H, year, dot, mode } : null;
    showScale();
    el.dataset.time = (2000 + year).toFixed(4);
    const glow = () =>
      gpu.draw(
        highlights ? [...visible, { tile: highlights, weight: 1 }] : visible,
        [(W * 2) / w, (-H * 2) / h, (ox * 2) / w - 1, 1 - (oy * 2) / h],
        [year, mode, pixelRatio * dot, lod],
        !raw,
      );
    if (!gpu) {
      prepare(el);
      for (const {
        tile: { b, u, ids },
        weight,
      } of visible) {
        for (let j = 0; j < b.length; j += 16) {
          const a = age(year, b[j + 8], ids[j / 4]);
          if (a <= 0) continue;
          ctx.globalAlpha = weight * smooth(a / 0.45) * 0.68;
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
    // Keep static labels and the density texture off the animation hot path.
    const showSelection =
      selected && (selected.live || selected.year <= year + 2000);
    if (gpu && reuse && showSelection === lastSelection) {
      glow();
      return;
    }
    lastSelection = showSelection;
    const luminous = [];
    if (highlights) {
      gpu.drop(highlights.buffer);
      highlights = null;
    }
    hit = [];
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
    const gap =
      (w < 761 ? 30 : 34) - 11 * smooth(lod / 2) - 7 * smooth((lod - 2) / 2);
    const threads = new Map();
    const threadAlpha =
      smooth((lod - 0.25) / 1.5) * (1 - smooth((lod - 3.4) / 1.4));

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
      if (scope === "core" && gpu && m.star) {
        luminous.push(m);
        hit.push({ obj: m, X, Y, r, animated: true });
        return;
      }
      l.fillStyle = color;
      l.strokeStyle = "white";
      l.lineWidth = 1;
      l.beginPath();
      l.arc(X, Y, r, 0, 2 * Math.PI);
      if (dark) {
        const tint = color.slice(0, 7);
        if (threadAlpha && m.star) {
          let near = null,
            best = 126 ** 2;
          const list = threads.get(m.field) || [];
          for (const item of list) {
            const d = (X - item.X) ** 2 + (Y - item.Y) ** 2;
            if (d < best && item.degree < 2) {
              near = item;
              best = d;
            }
          }
          if (near) {
            p.save();
            p.globalAlpha = 0.19 * threadAlpha * (1 - best / 24000);
            p.strokeStyle = tint;
            p.lineWidth = 0.8;
            p.beginPath();
            p.moveTo(X, Y);
            p.lineTo(near.X, near.Y);
            p.stroke();
            p.restore();
            near.degree++;
          }
          list.push({ X, Y, degree: near ? 1 : 0 });
          threads.set(m.field, list);
        }
        beacon(l, X, Y, r, tint, !m.star || m.milestone);
      } else {
        l.fill();
        l.stroke();
      }
      hit.push({ obj: m, X, Y, r });
    };
    if (!full) {
      for (const m of stars) {
        if (!m.title || (scope === "core" && !gpu && m.year - 2000 > year))
          continue;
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
          4.4 + smooth(lod / 2),
          colors[m.field],
        );
      }
      if (scope === "global" && dark) {
        // Dim satellites are actual titled works and use their own hit radii.
        const density = Math.min(1, 0.36 + lod * 0.26);
        for (const m of stars) {
          if (!m.title) continue;
          const X = ox + m.sx * W,
            Y = oy + m.sy * H;
          if (X < 0 || Y < 0 || X > w || Y > h) continue;
          const k = (Math.imul(m.id, 2654435761) >>> 16) / 65536;
          const r = (0.38 + 1.24 * k ** 4) * (1 + 0.37 * smooth(lod / 3));
          p.globalAlpha = density * (0.4 + k * 0.58);
          p.fillStyle = colors[m.field];
          p.beginPath();
          p.arc(X, Y, r, 0, 2 * Math.PI);
          p.fill();
          if (r >= 1)
            hit.push({
              obj: { ...m, x: m.sx, y: m.sy },
              X,
              Y,
              r,
              satellite: true,
            });
        }
        p.globalAlpha = 1;
      }
    }
    for (const m of stream) point(m, ox + m.x * W, oy + m.y * H, 7, "#bd721b");
    if (luminous.length) {
      const b = new Uint8Array(luminous.length * 16),
        v = new DataView(b.buffer);
      luminous.forEach((m, i) => {
        const j = 16 * i;
        v.setUint32(j, m.id, true);
        v.setUint16(j + 4, Math.round(65535 * m.x), true);
        v.setUint16(j + 6, Math.round(65535 * m.y), true);
        b[j + 8] = m.year - 2000;
        b[j + 9] = m.field;
        b[j + 15] = m.milestone ? 255 : 120;
      });
      highlights = { landmark: true, b, buffer: gpu.upload(b) };
    }
    if (gpu) glow();
    if (showSelection) {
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
    if (
      Math.abs(Math.log(W / lastPaint.W)) > 0.48 ||
      Math.abs(ox - (lastPaint.ox * W) / lastPaint.W) > w * 0.55 ||
      Math.abs(oy - (lastPaint.oy * H) / lastPaint.H) > h * 0.55
    ) {
      if (frame) cancelAnimationFrame(frame);
      render();
      return;
    }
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
      dirty = true;
      clearHover();
      showScale();
      document.body.classList.add("moving");
      if (!previewFrame) previewFrame = requestAnimationFrame(preview);
      clearTimeout(settle);
      settle = setTimeout(() => {
        document.body.classList.remove("moving");
        clearTimeout(timer);
        timer = null;
        load();
        redraw();
      }, 125);
      if (!timer)
        timer = setTimeout(() => {
          timer = null;
          load();
        }, 105);
    } else {
      dirty = true;
      if (!frame) frame = requestAnimationFrame(() => render());
    }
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
      if (
        scope === "core" &&
        active.length &&
        active[0]?.level !== next[0]?.level
      ) {
        previous = active;
        transition = performance.now();
      } else previous = [];
      active = next;
      view = key;
      for (const t of next)
        if (gpu && !t.buffer) {
          t.buffer = gpu.upload(t.b);
          const data = new Uint8Array(t.b.length);
          let end = 0;
          for (let j = 0; j < t.b.length; j += 16) {
            // Stable sample across tile levels, with additional luminous landmarks.
            if (
              Math.imul(t.ids[j / 4], 1597334677) >>> 0 > 540000000 &&
              t.b[j + 15] < 210
            )
              continue;
            data.set(t.b.subarray(j, j + 16), end);
            end += 16;
          }
          const b = data.slice(0, end);
          t.soft = {
            b,
            u: new Uint16Array(b.buffer),
            ids: new Uint32Array(b.buffer),
            buffer: gpu.upload(b),
          };
        }
      let total = [...cache.values()].reduce((s, t) => s + t.b.length, 0);
      for (let [name, t] of cache) {
        if (total <= 24000000) break;
        if (!next.includes(t) && !previous.includes(t)) {
          cache.delete(name);
          total -= t.b.length;
          if (t.buffer) {
            gpu.drop(t.buffer);
            gpu.drop(t.soft.buffer);
          }
        }
      }
      el.dataset.level = level;
      redraw();
    } catch {
      toast("局部瓦片未加载，保留上一视图");
    }
  }
  function resize() {
    clearHover();
    stopWheel();
    lastPaint = null;
    w = innerWidth;
    h = innerHeight;
    dpr = Math.min(2, devicePixelRatio || 1);
    pixelRatio = dpr;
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
    timer = setTimeout(() => {
      timer = null;
      load();
    }, 110);
  }
  function constrain() {
    x = Math.min(1, Math.max(0, x));
    y = Math.min(1, Math.max(0, y));
    redraw(true);
  }
  // Zoom in log space. Preserve the world point under the input on every frame.
  let wheelFrame = 0,
    targetLog,
    pivotX,
    pivotY,
    lastTick;
  function stopWheel() {
    cancelAnimationFrame(wheelFrame);
    wheelFrame = 0;
  }
  function wheelStep(now) {
    const delta = targetLog - Math.log(z);
    const k = 1 - Math.exp(-Math.min(64, Math.max(1, now - lastTick)) / 65);
    lastTick = now;
    const done = reduced.matches || Math.abs(delta) < 0.001;
    zoom(Math.exp(done ? delta : delta * k), pivotX, pivotY);
    wheelFrame = done ? 0 : requestAnimationFrame(wheelStep);
  }
  function wheel(e) {
    e.preventDefault();
    if (pointers.size) return;
    animation++;
    clearHover();
    pivotX = e.clientX;
    pivotY = e.clientY;
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? h : 1;
    const delta = -e.deltaY * unit * 0.0022;
    targetLog = Math.max(
      0,
      Math.min(Math.log(180), (wheelFrame ? targetLog : Math.log(z)) + delta),
    );
    if (!wheelFrame) {
      lastTick = performance.now() - 12;
      wheelFrame = requestAnimationFrame(wheelStep);
    }
  }
  function zoom(f, X = ax, Y = ay) {
    animation++;
    const old = z;
    z = Math.max(1, Math.min(180, z * f));
    x += ((X - ax) / w0) * (1 / old - 1 / z);
    y += ((Y - ay) / h0) * (1 / old - 1 / z);
    if (z <= 1.000001) {
      z = 1;
      x = y = 0.5;
    }
    constrain();
  }
  function fly(a, home = false) {
    stopWheel();
    clearHover();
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
      const k = reduced.matches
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
      foreground = false,
      result = null,
      region = null;
    for (const t of hit) {
      if (t.animated && age(year, t.obj.year - 2000, t.obj.id) < 0.04) continue;
      if (t.box) {
        const [a, b, c, d] = t.box;
        if (X >= a && X <= a + c && Y >= b && Y <= b + d) region = t.obj;
        continue;
      }
      if (t.satellite && (foreground || region)) continue;
      const d = (X - t.X) ** 2 + (Y - t.Y) ** 2;
      if (d <= t.r ** 2 && d <= best) {
        best = d;
        result = t.obj;
        foreground = !t.satellite;
      }
    }
    if (drawn) {
      const { visible, ox, oy, W, H, year, dot } = drawn;
      for (const {
        tile: { b, u, ids },
        weight,
      } of visible)
        for (let j = 0; j < b.length; j += 16) {
          if (weight < 0.08 || age(year, b[j + 8], ids[j / 4]) < 0.04) continue;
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
    const target = result || region;
    if (result && !result.key && lastPaint) {
      reticle.style.left =
        ((lastPaint.ox + result.x * lastPaint.W) * rect.width) / w +
        rect.left +
        "px";
      reticle.style.top =
        ((lastPaint.oy + result.y * lastPaint.H) * rect.height) / h +
        rect.top +
        "px";
    }
    return target;
  }
  let pointers = new Map(),
    moved = false,
    last = 0;
  const distance = () => {
    const [a, b] = [...pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  stage.onpointerdown = (e) => {
    stopWheel();
    clearHover();
    stage.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, e);
    moved = pointers.size > 1;
    animation++;
  };
  stage.onpointermove = (e) => {
    const old = pointers.get(e.pointerId);
    if (!old) {
      if (document.body.classList.contains("moving")) return;
      if (e.timeStamp - last < 12) return;
      last = e.timeStamp;
      const m = nearest(e.x, e.y);
      tip.hidden = !m;
      reticle.hidden = !m || !!m.key;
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
        tip.style.top =
          Math.max(6, Math.min(h - tip.offsetHeight - 8, e.y + 16)) + "px";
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
  stage.onpointerleave = clearHover;
  stage.addEventListener("wheel", wheel, { passive: false });
  el.onkeydown = (e) => {
    stopWheel();
    if (e.key.startsWith("Arrow")) {
      e.preventDefault();
      x += (((e.key === "ArrowRight") - (e.key === "ArrowLeft")) * 0.12) / z;
      y += (((e.key === "ArrowDown") - (e.key === "ArrowUp")) * 0.12) / z;
      constrain();
    }
    if (e.key === "Enter") choose(ax, ay);
    if (e.key === "+" || e.key === "-") zoom(e.key === "+" ? 2 : 0.5);
  };
  $("#plus").onclick = () => {
    stopWheel();
    zoom(2);
  };
  $("#minus").onclick = () => {
    stopWheel();
    zoom(0.5);
  };
  $("#reset").onclick = () => fly(null);
  window.addEventListener("resize", resize);
  resize();
  await load();
  ready = true;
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
      clearHover();
      scope = v;
      redraw();
    },
    quality: (v) => {
      clearHover();
      full = v;
      $("#dense").ariaPressed = String(v);
      $("#mist").ariaPressed = String(!v);
      redraw();
    },
    fly,
    // Limit only the animated framebuffer. Positions, hit radii, labels and
    // the static density canvas stay at the same CSS coordinates.
    resolution: (level) => {
      if (!gpu) return;
      const ratio =
        level === 0 ? dpr : level === 1 ? Math.min(1, dpr * 0.7) : 0.55;
      if (ratio === pixelRatio) return;
      pixelRatio = ratio;
      el.width = Math.round(w * ratio);
      el.height = Math.round(h * ratio);
      el.dataset.resolution = String(ratio);
      if (!level) redraw();
    },
    update: (t, m, playing = false) => {
      if (t - 2000 !== year && !tip.hidden) clearHover();
      year = t - 2000;
      mode = m;
      if (playing && lastPaint) {
        if (frame) cancelAnimationFrame(frame);
        render(true);
      } else redraw();
    },
  };
}
