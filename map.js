import { mesh, relief, reliefFragment, elevationShader } from "./terrain.js";
import { t } from "./locale.js";
import {
  optics,
  rotation,
  bindProjection,
  environment,
  giants,
} from "./cosmos.js";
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
${elevationShader}
${rotation}
uniform bool meshPass;out vec3 land;
uniform vec4 options;
uniform vec3 palette[27];
uniform float opacity;
uniform bool dark;
uniform bool mist;
uniform bool landmark;uniform bool columnPass;out float columnT;out float across;uniform float beamWidth;
out vec4 ink;
out vec2 light;
void main(){
  if(meshPass){
    ivec2 cell=ivec2(gl_VertexID%129,gl_VertexID/129);
    vec2 uv=vec2(cell)/128.;
    float h=sampleLevel(cell);
    land=vec3(uv,h*.13);
    gl_Position=project(uv,h);
    gl_Position.z=(gl_Position.w-1.)*.65;
    return;
  }
  float phase=float((paper*2654435761u)>>16u)/65536.;
  float age=options.x+1.-yf.x-phase*.55;
  float base=disk.w==0.?0.:levelAt(xy);
  float metric=impactMetric==1?metrics.x:extra.x;
  float u=extra.y/255.;
  float lift=reliefWindow.w*(impactMetric==0?.69*u:(metric>254.?0.:.54*metric/254.));
  columnT=columnPass?float(gl_VertexID/2):1.;
  across=float(gl_VertexID%2)*2.-1.;
  gl_Position=project(xy,base+lift*columnT); if(gl_Position.w<.045){gl_Position=vec4(3.,0.,0.,1.);return;}
  if(age<=0.){gl_Position.x=3.*gl_Position.w;gl_PointSize=1.;return;}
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
  if(columnPass){
    gl_Position.x+=across*beamWidth*gl_Position.w*(landmark?1.52:.62);
    if(lift<.003)gl_Position=vec4(3.,0.,0.,1.);
    ink=vec4(mix(c,vec3(1.,.82,.47),.26),visible*opacity*(landmark?1.:.022+.68*lift*lift));
  }
}`;
const fs = `#version 300 es
precision mediump float;
uniform bool dark;
in vec4 ink;in float columnT;in float across;uniform bool columnPass;
in vec2 light;
out vec4 result;
${reliefFragment}
void main(){
 if(meshPass){terrainColor();return;}
 if(columnPass){
    float core=exp(-across*across*24.);
    float glow=exp(-across*across*3.);
    float falloff=(core+.27*glow)*(.38+.68*columnT)+glow*exp(-columnT*29.);
    result=vec4(ink.rgb,ink.a*falloff);return;
 }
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
  const opt = loc("options"),
    column = loc("columnPass"),
    beam = loc("beamWidth");
  const paletteLoc = loc("palette[0]"),
    alpha = loc("opacity"),
    dark = loc("dark"),
    mist = loc("mist"),
    landmark = loc("landmark");
  gl.enable(gl.BLEND);
  for (let i = 0; i < 5; i++) gl.enableVertexAttribArray(i);
  let style, terrain;
  return {
    init(grid) {
      terrain = mesh(gl, prog, grid);
    },
    upload(bytes) {
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, bytes, gl.STATIC_DRAW);
      return b;
    },
    drop: (b) => gl.deleteBuffer(b),
    draw(tiles, camera, options, soft, params) {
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
      bindProjection(gl, prog, camera);
      gl.uniform4fv(opt, options);
      gl.uniform1f(beam, 10 / innerWidth);
      terrain(params, camera[0][3] !== 0);
      for (const { tile: t, weight } of tiles) {
        gl.uniform1f(alpha, weight);
        gl.uniform1i(landmark, t.landmark ? 1 : 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, t.buffer);
        gl.vertexAttribPointer(0, 2, gl.UNSIGNED_SHORT, true, 16, 4);
        gl.vertexAttribPointer(1, 2, gl.UNSIGNED_BYTE, false, 16, 8);
        gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, false, 16, 10);
        gl.vertexAttribPointer(3, 2, gl.UNSIGNED_BYTE, false, 16, 14);
        gl.vertexAttribIPointer(4, 1, gl.UNSIGNED_INT, 16, 0);
        if (
          camera[0][3] !== 0 &&
          params[7] > 0 &&
          !document.body.classList.contains("moving")
        ) {
          gl.uniform1i(column, 1);
          for (let j = 0; j < 5; j++) gl.vertexAttribDivisor(j, 1);
          gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, t.b.length / 16);
          for (let j = 0; j < 5; j++) gl.vertexAttribDivisor(j, 0);
          gl.uniform1i(column, 0);
        }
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
  const stage = $("#stage"),
    camera = optics(el),
    sky = environment($("#sky")),
    orbit = camera.state;
  if (!sky || !gpu) {
    orbit.enabled = false;
    $("#orbit").disabled = true;
  }
  el.dataset.renderer = gpu ? "webgl2" : "canvas";
  const file = async (path, binary = false) => {
    const r = await fetch("data/" + path);
    if (!r.ok) throw Error(path);
    return binary ? r.arrayBuffer() : r.json();
  };
  const [tiles, network, fields, source, frozen, dem, deep, impact] =
    await Promise.all([
      file("tiles.json"),
      file("links.json"),
      fieldMap(layout, file, colors),
      file("stars.json"),
      fetch("landmarks/supergiants.json").then((r) => r.json()),
      file("terrain.bin", true),
      file("detail.bin", true),
      file("spires.bin", true),
    ]);
  const surface = relief(dem, el, () => redraw());
  camera.state.surface = surface;
  gpu?.init(surface.grid);
  const maxZoom = window.fullAtlas ? 36 : 18;
  const lights = giants(frozen, fields, pick);
  let stream = [],
    scope = "global",
    full = false,
    visit,
    hit = [],
    drawn,
    hover,
    ticket = 0,
    selected = null;
  if (impact.byteLength !== 3 * source.length) throw Error("Impact data");
  const stars = source.map(
    ([id, w, year, field, title, x, y, sx, sy, semantic], index) => ({
      // The semantic cohort is sorted by descending observed citations.
      milestone: index < 100,
      boost: new Uint8Array(impact, index * 3, 3),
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
  // Partition the sample once. Only batches intersecting the current frustum are drawn.
  const bins = new Map(),
    uv = new Uint16Array(deep),
    bytes = new Uint8Array(deep);
  for (let j = 0; j < bytes.length; j += 16) {
    const key = (uv[j / 2 + 2] >> 12) + 16 * (uv[j / 2 + 3] >> 12);
    if (!bins.has(key)) bins.set(key, []);
    bins.get(key).push(j);
  }
  const batch = (b) => ({
    b,
    u: new Uint16Array(b.buffer),
    ids: new Uint32Array(b.buffer),
    buffer: gpu?.upload(b),
  });
  const groups = [];
  for (const [key, list] of bins) {
    const b = new Uint8Array(list.length * 16);
    list.forEach((j, i) => b.set(bytes.subarray(j, j + 16), i * 16));
    groups.push({ ...batch(b), col: key % 16, row: key >> 4 });
  }
  const motionBytes = new Uint8Array(stars.length * 16),
    mv = new DataView(motionBytes.buffer);
  stars.forEach((m, i) => {
    mv.setUint32(i * 16, m.id, true);
    mv.setUint16(i * 16 + 4, Math.round(m.sx * 65535), true);
    mv.setUint16(i * 16 + 6, Math.round(m.sy * 65535), true);
    motionBytes[i * 16 + 9] = m.field;
    motionBytes[i * 16 + 15] = 140;
  });
  const movingStars = batch(motionBytes.slice(0, 16 * 6000));
  let trail = [],
    guiding = [],
    timeline = false;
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
    surface.update(scope, year, z, x, y, mode);
    W = w0 * z;
    H = h0 * z;
    ox = ax - W * x;
    oy = ay - H * y;
    camera.set({ x, y, W, H, ax, ay, w, h, z });
  }
  function prepare(c) {
    const p = c.getContext("2d");
    p.setTransform(dpr, 0, 0, dpr, 0, 0);
    p.clearRect(0, 0, w, h);
    return p;
  }
  const scale = $("#reset"),
    reticle = $("#reticle");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  function clearHover() {
    ticket++;
    tip.hidden = reticle.hidden = true;
  }
  function showScale() {
    const value = z.toFixed(2);
    $("#loadView").hidden = z <= 3.5;
    if (el.dataset.zoom !== value) {
      el.dataset.zoom = value;
      scale.textContent = value + "×";
    }
  }
  let lastOverlay = -Infinity;
  let lastPaint = null,
    settle;
  function render(timeOnly = false) {
    frame = 0;
    // A queued tile fade must not swallow a camera, selection or theme change.
    const reuse = timeOnly === true && !dirty;
    dirty = false;
    bounds();
    lastPaint = { ox, oy, W, H };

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
    const moving = document.body.classList.contains("moving");
    const ratio = moving ? Math.min(0.4, pixelRatio) : pixelRatio;
    if (gpu && el.width !== Math.round(w * ratio)) {
      el.width = Math.round(w * ratio);
      el.height = Math.round(h * ratio);
    }
    const visible = raw
      ? layers
      : scope === "core" && gpu
        ? z > 3.5
          ? layers
          : layers.map(({ tile, weight }) => ({ tile: tile.soft, weight }))
        : [];
    if (scope === "global" && z > 2.8) {
      const [a, b, c, d] = camera.visible().map((v) => v * 16);
      for (const tile of groups)
        if (
          tile.col + 1 >= a &&
          tile.col <= c &&
          tile.row + 1 >= b &&
          tile.row <= d
        )
          visible.push({ tile, weight: smooth((z - 2.8) / 1.8) });
    }
    drawn = visible.length ? { visible, ox, oy, W, H, year, dot, mode } : null;
    showScale();
    el.dataset.time = (2000 + year).toFixed(4);
    const glow = () =>
      gpu.draw(
        moving && scope === "global" && z <= 3.5
          ? [{ tile: movingStars, weight: 1 }]
          : highlights
            ? [...visible, { tile: highlights, weight: 1 }]
            : visible,
        camera.uniforms(),
        [year, mode, ratio * dot, lod],
        !raw && z <= 3.5,
        surface.params(),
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
          const [X, Y] = camera.point(
            u[j / 2 + 2] / 65535,
            u[j / 2 + 3] / 65535,
            b[j + 8] + 2000,
            surface.lift(b, j),
          );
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
    if (gpu && moving && sky) {
      fields.background(sky, { camera, w, h, z, scope, full });
      glow();
      return;
    }
    if (
      gpu &&
      reuse &&
      showSelection === lastSelection &&
      (!orbit.enabled || performance.now() - lastOverlay < 140)
    ) {
      glow();
      return;
    }
    lastSelection = showSelection;
    lastOverlay = performance.now();
    const luminous = [];
    if (highlights) {
      gpu.drop(highlights.buffer);
      highlights = null;
    }
    hit = [];
    const p = prepare(base),
      l = prepare(labels);
    fields.paint(p, l, {
      camera,
      sky,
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
    lights.update({ camera, w, h, z, scope, hit });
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
        if (guiding.length) return;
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
      if ((scope === "core" || (orbit.enabled && z > 2.2)) && gpu && m.star) {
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
        const raised = orbit.enabled && z > 2.2;
        const qx = raised ? Math.round(x * 65535) / 65535 : x,
          qy = raised ? Math.round(y * 65535) / 65535 : y;
        const [X, Y] = camera.point(qx, qy, m.year, m.boost);
        if (X < 0 || Y < 0 || X > w || Y > h) continue;
        point(
          raised
            ? { ...m, x: qx, y: qy }
            : global
              ? (m.globalPoint ??= { ...m, x, y })
              : m,
          X,
          Y,
          4.4 + smooth(lod / 2),
          colors[m.field],
        );
      }
      if (scope === "global" && dark && !guiding.length) {
        // Dim satellites are actual titled works and use their own hit radii.
        const density = Math.max(0.085, Math.min(1, 0.36 + lod * 0.26));
        const moving = document.body.classList.contains("moving");
        for (const m of stars) {
          if (!m.title) continue;
          const x =
              orbit.enabled && z > 2.2
                ? Math.round(m.sx * 65535) / 65535
                : m.sx,
            y =
              orbit.enabled && z > 2.2
                ? Math.round(m.sy * 65535) / 65535
                : m.sy;
          const [X, Y] = camera.point(x, y, m.year, m.boost);
          if (X < 0 || Y < 0 || X > w || Y > h) continue;
          const k = (Math.imul(m.id, 2654435761) >>> 16) / 65536;
          const r = (0.38 + 1.24 * k ** 4) * (1 + 0.37 * smooth(lod / 3));
          // Cull only subpixel, non-interactive dust during fast motion.
          if (moving && r < 0.75 && k < 0.68) continue;
          p.globalAlpha = density * (0.4 + k * 0.58);
          p.fillStyle = colors[m.field];
          p.beginPath();
          p.arc(X, Y, r, 0, 2 * Math.PI);
          p.fill();
          if (r >= 1)
            hit.push({
              obj: { ...m, x, y },
              X,
              Y,
              r,
              satellite: true,
            });
        }
        p.globalAlpha = 1;
      }
    }
    for (const m of stream)
      point(m, ...camera.point(m.x, m.y, m.year), 7, "#bd721b");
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
        b[j + 15] = m.boost[0];
        b[j + 10] = m.boost[1];
        b[j + 14] = m.boost[2];
      });
      highlights = { landmark: true, b, buffer: gpu.upload(b) };
    }
    if (gpu) glow();
    if (
      !guiding.length &&
      z > 4 &&
      !document.body.classList.contains("playing")
    ) {
      l.save();
      l.font = "500 12px Arial,sans-serif";
      l.textAlign = "left";
      let labels = 0;
      for (const { obj: m, X, Y, satellite } of [...hit]) {
        if (
          !m.star ||
          satellite ||
          !m.title ||
          X < (w > 1079 ? 267 : 16) ||
          Y < 140 ||
          Y > h - 122 ||
          m.year > 2000 + year
        )
          continue;
        const text = t(
          m.title.length > 34 ? m.title.slice(0, 32) + "…" : m.title,
          layout.labels[m.field] + " · " + m.year,
        );
        const width = l.measureText(text).width + 14,
          a = X + 10,
          b = Y - 12;
        if (
          a + width > w - 18 ||
          (a + width > w - 200 && b < 310) ||
          textRects.some(
            ([x, y, w, h]) =>
              a < x + w + 8 && a + width + 8 > x && b < y + h + 6 && b + 28 > y,
          )
        )
          continue;
        const box = [a, b, width, 23];
        textRects.push(box);
        l.fillStyle = dark ? "#0b101ee0" : "#ffffffdf";
        l.beginPath();
        l.roundRect(...box, 6);
        l.fill();
        l.fillStyle = dark ? "#e3eef7" : "#21283b";
        l.fillText(text, a + 7, b + 16);
        hit.push({ obj: m, X, Y, box });
        if (++labels === 5) break;
      }
      l.restore();
    }
    if (trail.length) {
      l.save();
      l.strokeStyle = "#eab453";
      l.lineWidth = 1.8;
      l.beginPath();
      const chain = trail.map((q) => camera.point(q.x, q.y));
      chain.forEach(([a, b]) => l.lineTo(a, b));
      l.stroke();
      chain.forEach(([X, Y], i) => {
        beacon(l, X, Y, 8, "#ffba49", true);
        hit.push({ obj: trail[i], X, Y, r: 9 });
      });
      l.restore();
    }
    if (guiding.length) {
      const points = guiding.map((m) =>
        camera.point(m.x, m.y, m.year, m.boost),
      );
      l.save();
      l.strokeStyle = dark ? "#ffd586" : "#ad660b";
      l.lineWidth = 2;
      l.shadowColor = "#efab43";
      l.shadowBlur = 11;
      l.beginPath();
      if (!timeline && points.length === 2) {
        const [a, b] = points;
        l.moveTo(...a);
        l.quadraticCurveTo(
          (a[0] + b[0]) / 2,
          Math.min(a[1], b[1]) - (w < 761 ? 89 : Math.min(260, h * 0.29)),
          ...b,
        );
      } else for (const [a, b] of points) l.lineTo(a, b);
      l.stroke();
      for (const [i, [u, v]] of points.entries()) {
        const m = guiding[i];
        beacon(l, u, v, timeline ? 7 : 15, "#ffbf51", true);
        l.beginPath();
        l.arc(u, v, timeline ? 7 : 19, 0, 2 * Math.PI);
        l.stroke();
        if (!timeline) {
          const [bx, by] = camera.point(m.x, m.y);
          l.beginPath();
          l.moveTo(bx, by);
          l.lineTo(u, v);
          l.lineWidth = 1.4;
          l.stroke();
          beacon(l, bx, by, 4, "#ffc35b", false);
          const label = (m.giant?.alias || m.title || m.doi || "").slice(0, 35);
          l.font = "600 14px system-ui,sans-serif";
          l.textAlign = "center";
          const length = l.measureText(label).width + 26;
          l.fillStyle = dark ? "#211d17" : "#fff9ec";
          l.beginPath();
          l.roundRect(u - length / 2, v + 28, length, 30, 10);
          l.fill();
          l.lineWidth = 1;
          l.stroke();
          l.fillStyle = dark ? "#ffe2a5" : "#895000";
          l.fillText(label, u, v + 48);
        }
      }
      l.restore();
    }
    if (showSelection) {
      const [X, Y] = camera.point(
        selected.x,
        selected.y,
        selected.year,
        selected.boost,
      );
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
  function ensureData() {
    if (z <= 3.5 || guiding.length) return;
    const inView = ({ x, y }) => {
      const [u, v] = camera.point(x, y);
      return u > 0 && u < w && v > 0 && v < h;
    };
    if (
      (selected && inView(selected)) ||
      trail.some(inView) ||
      stream.some(inView)
    )
      return;
    const global = scope === "global";
    let nearest = null,
      best = Infinity,
      count = 0;
    for (const m of stars) {
      if (!global && m.year > 2000 + year) continue;
      const u = global ? m.sx : m.x,
        v = global ? m.sy : m.y;
      const distance = (((u - x) * w0) / h0) ** 2 + (v - y) ** 2;
      if (distance < (0.3 / z) ** 2 && ++count >= 6) return;
      if (distance < best) {
        best = distance;
        nearest = [u, v];
      }
    }
    if (!nearest || count >= 2) return;
    // Prefer a nearby real cluster over an isolated point in an empty corner.
    let n = 0;
    for (const m of stars) {
      if (!global && m.year > 2000 + year) continue;
      const u = global ? m.sx : m.x,
        v = global ? m.sy : m.y;
      if (
        (((u - nearest[0]) * w0) / h0) ** 2 + (v - nearest[1]) ** 2 <
        (0.3 / z) ** 2
      )
        n++;
    }
    if (n < 4) {
      const cells = new Map();
      best = Infinity;
      for (const m of stars) {
        if (!global && m.year > 2000 + year) continue;
        const u = global ? m.sx : m.x,
          v = global ? m.sy : m.y;
        const key =
          Math.floor((u * z * 6 * w0) / h0) + ":" + Math.floor(v * z * 6);
        cells.set(key, (cells.get(key) || 0) + 1);
        const d = (((u - x) * w0) / h0) ** 2 + (v - y) ** 2;
        if (cells.get(key) >= 6 && d < best) {
          best = d;
          nearest = [u, v];
        }
      }
    }
    [x, y] = nearest;
    bounds();
  }
  function redraw(change = false) {
    bounds();
    if (change && lastPaint) {
      dirty = true;
      clearHover();
      showScale();
      document.body.classList.add("moving");
      if (!frame) frame = requestAnimationFrame(() => render());
      clearTimeout(settle);
      settle = setTimeout(() => {
        document.body.classList.remove("moving");
        ensureData();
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
    const [left, top, right, bottom] = camera.visible();
    const names = [];
    for (
      let j = Math.max(0, Math.floor(top * n));
      j < Math.min(n, Math.ceil(bottom * n));
      j++
    )
      for (
        let i = Math.max(0, Math.floor(left * n));
        i < Math.min(n, Math.ceil(right * n));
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
    stopCoast();
    animation++;
    clearHover();
    pivotX = e.clientX;
    pivotY = e.clientY;
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? h : 1;
    const delta = -e.deltaY * unit * 0.0022;
    targetLog = Math.max(
      Math.log(0.55),
      Math.min(
        Math.log(maxZoom),
        (wheelFrame ? targetLog : Math.log(z)) + delta,
      ),
    );
    if (!wheelFrame) {
      lastTick = performance.now() - 12;
      wheelFrame = requestAnimationFrame(wheelStep);
    }
  }
  function zoom(f, X = ax, Y = ay) {
    animation++;
    const [u, v] = camera.plane(X, Y);
    z = Math.max(0.55, Math.min(maxZoom, z * f));
    bounds();
    const [a, b] = camera.plane(X, Y);
    x += u - a;
    y += v - b;
    constrain();
  }
  function fly(a, home = false) {
    stopCoast();
    stopWheel();
    clearHover();
    if (home) {
      trail = [];
      el.dataset.trail = 0;
      selected = null;
      orbit.yaw = -0.095;
      orbit.pitch = 0.69;
    }
    if (a && !a.key) {
      const same =
        selected &&
        ((a.w === selected.w && a.w) || (a.id === selected.id && a.id != null));
      selected = a;
      if (same && !a.giant) {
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
        a?.zoom ??
        (a && !a.key
          ? Math.max(z, 4)
          : a
            ? Math.min(
                maxZoom,
                Math.max(a.type === "fields" ? 2.7 : 5, 0.29 / a.r),
              )
            : 1);
    const X = a ? a.x : 0.5,
      Y = a ? a.y : 0.5;
    function next(t) {
      if (id !== animation) return;
      const k = reduced.matches
        ? 1
        : 1 - Math.pow(1 - Math.min(1, (t - start) / 460), 3);
      x = xx + (X - xx) * k;
      y = yy + (Y - yy) * k;
      z = Math.exp(Math.log(zz) + (Math.log(target) - Math.log(zz)) * k);
      redraw(true);
      if (k < 1) requestAnimationFrame(next);
    }
    requestAnimationFrame(next);
  }
  function nearest(clientX, clientY) {
    if (document.body.classList.contains("moving")) return null;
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
    if (region?.star) return region;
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
          const [screenX, screenY] = camera.point(
            x,
            y,
            b[j + 8] + 2000,
            surface.lift(b, j),
          );
          const d = (screenX - X) ** 2 + (screenY - Y) ** 2;
          const r =
            ((gpu
              ? 1.2 +
                b[j + 15] * 0.009 +
                (drawn.mode === 5 && b[j + 14] === 254 ? 3 : 0)
              : 1.05 + b[j + 15] / 130) *
              dot) /
            2;
          if (d <= r * r && d < best) {
            best = d;
            const id = ids[j / 4];
            const boost = [b[j + 15], b[j + 10], b[j + 14]];
            result = known.has(id)
              ? { ...known.get(id), x, y, boost }
              : {
                  id,
                  boost,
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
      const [u, v] = camera.point(
        result.x,
        result.y,
        result.year,
        result.boost,
      );
      reticle.style.left = (u * rect.width) / w + rect.left + "px";
      reticle.style.top = (v * rect.height) / h + rect.top + "px";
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
  let vx = 0,
    vy = 0,
    coast = 0,
    interacted = false;
  function stopCoast() {
    cancelAnimationFrame(coast);
    vx = vy = 0;
    interacted = true;
  }
  function rotate(dx, dy) {
    orbit.yaw += dx;
    orbit.pitch = Math.max(-1.3, Math.min(1.3, orbit.pitch + dy));
    redraw(true);
  }
  function spin() {
    vx *= 0.84;
    vy *= 0.84;
    if (Math.abs(vx) + Math.abs(vy) < 0.0004) return;
    rotate(vx, vy);
    coast = requestAnimationFrame(spin);
  }
  function dimension(on) {
    stopCoast();
    stopWheel();
    animation++;
    orbit.enabled = on;
    document.body.dataset.dim = on ? "3" : "2";
    $("#orbit").ariaPressed = String(on);
    $("#flat").ariaPressed = String(!on);
    clearHover();
    redraw();
    load();
  }
  $("#orbit").onclick = () => dimension(true);
  $("#flat").onclick = () => dimension(false);
  stage.oncontextmenu = (e) => e.preventDefault();
  stage.onpointerdown = (e) => {
    stopCoast();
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
    if (multi && dist) {
      const [a, b] = [...pointers.values()];
      vx = vy = 0;
      zoom(distance() / dist, (a.x + b.x) / 2, (a.y + b.y) / 2);
    } else if (
      orbit.enabled &&
      !e.shiftKey &&
      !(e.buttons & 2) &&
      e.button !== 2
    ) {
      vx = dx * 0.005;
      vy = dy * 0.004;
      rotate(vx, vy);
    } else {
      vx = vy = 0;
      const [u, v] = camera.plane(old.x, old.y),
        [a, b] = camera.plane(e.x, e.y);
      x += u - a;
      y += v - b;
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
    if (!moved && e.button === 0 && !pointers.size) choose(e.x, e.y);
    else if (moved && !pointers.size && !reduced.matches && orbit.enabled)
      spin();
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
  document.body.dataset.dim = orbit.enabled ? "3" : "2";
  $("#orbit").ariaPressed = String(orbit.enabled);
  $("#flat").ariaPressed = String(!orbit.enabled);
  document.addEventListener("pointerdown", stopCoast, true);
  document.addEventListener("keydown", stopCoast, true);
  if (!reduced.matches && orbit.enabled) {
    const idle = setInterval(() => {
      if (interacted || !orbit.enabled) {
        clearInterval(idle);
        return;
      }
      if (!document.hidden && !document.body.matches(".focused,.playing")) {
        orbit.yaw += 0.00018;
        redraw();
      }
    }, 320);
  }
  await load();
  ready = true;
  return {
    peak(mode, year) {
      const off =
        ((document.body.dataset.scope === "core" ? 96 : 0) +
          mode * 24 +
          year -
          2000) *
        129 ** 2;
      let k = 0;
      for (let i = 1; i < 129 ** 2; i++)
        if (surface.grid[off + i] > surface.grid[off + k]) k = i;
      if (surface.grid[off + k] <= 128) throw Error("no peak");
      const u = (k % 129) / 128,
        v = Math.floor(k / 129) / 128;
      const near = fields.regions
        .filter((a) => a.type === "subfields")
        .sort(
          (a, b) => Math.hypot(a.x - u, a.y - v) - Math.hypot(b.x - u, b.y - v),
        )[0];
      return { title: near.name, x: u, y: v };
    },
    guide(rows, isTrail = false) {
      guiding = rows;
      timeline = isTrail;
      el.dataset.guided = rows.length;
      if (!rows.length) {
        redraw();
        return;
      }
      stopCoast();
      stopWheel();
      selected = null;
      const xs = rows.map((r) => r.x),
        ys = rows.map((r) => r.y),
        left = Math.min(...xs),
        right = Math.max(...xs),
        top = Math.min(...ys),
        bottom = Math.max(...ys);
      const k = Math.max(
        0.55,
        Math.min(
          maxZoom,
          rows.length === 1 ? 4.8 : rows.length === 2 ? 15 : 5,
          (w < 761 ? 0.42 : 0.32) / Math.max(0.001, right - left),
          0.32 / Math.max(0.001, bottom - top),
        ),
      );
      const u =
        (left + right) / 2 +
        (ax - (w < 761 ? w * 0.5 : (w - 410) / 2)) / (w0 * k);
      const v =
        (top + bottom) / 2 + (ay - (w < 761 ? h * 0.29 : h * 0.55)) / (h0 * k);
      orbit.pitch = 0.74;
      orbit.yaw = -0.08;
      fly({ key: "guide", x: u, y: v, zoom: k });
    },
    trail(rows) {
      if (!rows.length && !trail.length) return;
      trail = rows;
      el.dataset.trail = rows.length;
      if (rows.length) {
        stopWheel();
        stopCoast();
        animation++;
        let left = 1,
          right = 0,
          top = 1,
          bottom = 0;
        for (const { x, y } of rows) {
          left = Math.min(left, x);
          right = Math.max(right, x);
          top = Math.min(top, y);
          bottom = Math.max(bottom, y);
        }
        const mx = (left + right) / 2,
          my = (top + bottom) / 2;
        z = Math.max(
          0.55,
          Math.min(
            4,
            (w >= 1100 ? 0.45 : 0.68) / Math.max(0.01, right - left),
            0.45 / Math.max(0.01, bottom - top),
          ),
        );
        x = mx + (w >= 1100 ? 0.204 : 0) / z;
        y = my - (w < 761 ? -0.16 : 0.05) / z;
        orbit.yaw = -0.05;
        orbit.pitch = 0.58;
        selected = null;
      }
      redraw();
      load();
    },
    currentZone() {
      let best = Infinity,
        result;
      for (const a of fields.regions)
        if (a.type === "topics") {
          const d = (((a.x - x) * w0) / h0) ** 2 + (a.y - y) ** 2;
          if (d < best) {
            best = d;
            result = a;
          }
        }
      return {
        ...result,
        inView: true,
        x,
        y,
        r: Math.min(0.31 / z, Math.max(result.r, 0.17 / z)),
      };
    },
    featured,
    lights,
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
        stream.push(Object.assign(paper, pos));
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
