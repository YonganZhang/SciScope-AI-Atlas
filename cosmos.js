import { night } from "./sky.js";

// Right-handed disk coordinates. x and y are normalized corpus positions;
// height is interpolated from the active terrain in normalized units.
export function optics(canvas) {
  const params = new URLSearchParams(location.search);
  const state = {
    enabled: params.get("dim") !== "2",
    yaw: -0.095,
    pitch: 0.69,
  };
  let cy, sy, cp, sp, depth, stretch, ax, ay, x, y, W, H, w, h, z;
  function set(view) {
    ({ x, y, W, H, ax, ay, w, h, z } = view);
    const yaw = state.enabled ? state.yaw : 0,
      pitch = state.enabled ? state.pitch : 0;
    cy = Math.cos(yaw);
    sy = Math.sin(yaw);
    cp = Math.cos(pitch);
    sp = Math.sin(pitch);
    stretch = W / H;
    depth = state.enabled ? 0.64 * z : 0;
    canvas.dataset.yaw = yaw.toFixed(6);
    canvas.dataset.pitch = pitch.toFixed(6);
  }
  function point(u, v, yr = 2012, boost = 0) {
    const a = (u - x) * stretch,
      b = v - y,
      d = state.enabled
        ? state.surface.height(u, v) +
          (typeof boost === "number" ? boost : state.surface.lift(boost))
        : 0;
    const r = sy * a + cy * b,
      q = 1 - depth * (sp * r + cp * d);
    if (q < 0.045) return [-1e5, -1e5];
    return [ax + (H * (cy * a - sy * b)) / q, ay + (H * (cp * r - sp * d)) / q];
  }
  function plane(X, Y, d = 0) {
    const u = (X - ax) / H,
      v = (Y - ay) / H;
    const r =
      (v * (1 - depth * cp * d) + sp * d) / Math.max(0.05, cp + sp * depth * v);
    const a = u * (1 - depth * (sp * r + cp * d));
    return [(cy * a + sy * r) / stretch, cy * r - sy * a];
  }
  function visible() {
    if (!state.enabled)
      return [x - ax / W, y - ay / H, x + (w - ax) / W, y + (h - ay) / H];
    const corners = [];
    for (const u of [0, w])
      for (const v of [0, h])
        for (const d of [
          -state.surface.params()[2],
          1.69 * state.surface.params()[2],
        ])
          corners.push(plane(u, v, d));
    const a = corners.map((v) => v[0]),
      b = corners.map((v) => v[1]);
    return [
      x + Math.min(...a),
      y + Math.min(...b),
      x + Math.max(...a),
      y + Math.max(...b),
    ];
  }
  const uniforms = () => [
    [x, y, stretch, depth],
    [cy, sy, cp, sp],
    [ax / w, ay / h, H / w, H / h],
  ];
  return { state, set, point, plane, visible, uniforms };
}
export const rotation = `
uniform vec4 disk;
uniform vec4 basis;
uniform vec4 lens;
vec4 project(vec2 xy,float year){
 vec2 p=(xy-disk.xy)*vec2(disk.z,1.);
 vec2 r=vec2(dot(p,vec2(basis.x,-basis.y)),dot(p,basis.yx));
 float d=disk.w==0.?0.:year*surface.z;
 float q=1.-disk.w*(r.y*basis.w+d*basis.z);
 vec2 uv=lens.xy*q+lens.zw*vec2(r.x,r.y*basis.z-d*basis.w);
 return vec4(uv.x*2.-q,q-uv.y*2.,0.,q);
}`;
const projectionLocations = new WeakMap();
export function bindProjection(gl, program, params) {
  let locations = projectionLocations.get(program);
  if (!locations) {
    locations = ["disk", "basis", "lens"].map((k) =>
      gl.getUniformLocation(program, k),
    );
    projectionLocations.set(program, locations);
  }
  locations.forEach((loc, i) => gl.uniform4fv(loc, params[i]));
}

// The viewing ray is evaluated even outside the data plane. The finite
// density texture is edge-windowed; no publications repeat in the sky.
export function environment(canvas) {
  const gl = canvas.getContext("webgl2", {
    alpha: false,
    antialias: false,
    preserveDrawingBuffer: true,
  });
  if (!gl) return null;
  const program = gl.createProgram();
  const vs = `#version 300 es
 out vec2 uv;
 void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);uv=vec2(p.x,1.-p.y);gl_Position=vec4(p*2.-1.,0.,1.);}`;
  const fs = `#version 300 es
 precision highp float;
 in vec2 uv;
 out vec4 outColor;
 uniform vec4 disk,basis,lens;
 uniform sampler2D tex;
 uniform float amount,zoom;
 uniform bool dark;
 float hash(vec2 p){vec3 a=fract(p.xyx*vec3(.1031,.1030,.0973));a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
 float noise(vec2 p){
 vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
 }
 float dust(vec2 p,float size){
 vec2 i=floor(p),f=fract(p);
 vec2 center=.15+.7*vec2(hash(i),hash(i+17.));
 return exp(-dot(f-center,f-center)*size)*pow(hash(i+4.),5.);
 }
 float mesh(vec2 p){
 vec2 f=abs(fract(p+.5)-.5)/max(fwidth(p),vec2(.00001));
 return 1.-smoothstep(.15,.97,min(f.x,f.y));
 }
 void main(){
 vec2 view=(uv-lens.xy)/lens.zw;
 vec2 ray=view*zoom;
 vec2 sky=vec2(dot(ray,basis.xy),dot(ray,vec2(-basis.y,basis.x)))+disk.xy*.15+vec2(basis.w*.4,basis.y);
 float n=.53*noise(sky*2.8)+.3*noise(sky*7.)+.17*noise(sky*19.);
 vec3 base=dark?vec3(.015,.021,.043)+vec3(.029,.045,.09)*n:vec3(.981);
 float light=dust(sky*32.,300.)*.68+dust(sky*57.,150.)*.33;
 if(dark)base+=light*vec3(.75,.85,1.);
 float horizon=basis.z+view.y*disk.w*basis.w;
 float r=view.y/max(horizon,.015);
 float a=view.x*(1.-disk.w*r*basis.w);
 vec2 pos=disk.xy+vec2((basis.x*a+basis.y*r)/disk.z,basis.x*r-basis.y*a);
 float f=fract(log2(zoom));
 vec2 grid=pos*vec2(disk.z,1.)*exp2(floor(log2(zoom)))*8.;
 float lines=mix(mesh(grid),mesh(grid*2.),smoothstep(.0,1.,f));
 vec2 rim=min(pos,1.-pos);
 float fade=smoothstep(.0,.075,min(rim.x,rim.y))*smoothstep(.08,.26,horizon);
 vec4 c=texture(tex,clamp(pos,0.,1.));
 float intensity=c.a*fade*amount;
 vec3 color=dark?base+c.rgb*intensity:mix(base,c.rgb,intensity);
 color+=(dark?vec3(.047,.068,.093):vec3(-.052))*lines*smoothstep(.10,.4,horizon);
 outColor=vec4(color,1.);
 }`;
  for (const [kind, code] of [
    [gl.VERTEX_SHADER, vs],
    [gl.FRAGMENT_SHADER, fs],
  ]) {
    const s = gl.createShader(kind);
    gl.shaderSource(s, code);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
      throw Error(gl.getShaderInfoLog(s));
    gl.attachShader(program, s);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const textures = new WeakMap(),
    locations = new Map(
      ["dark", "amount", "zoom"].map((k) => [
        k,
        gl.getUniformLocation(program, k),
      ]),
    ),
    loc = (k) => locations.get(k);
  return function draw(view, bitmap, amount) {
    const { w, h, z, camera } = view;
    const ratio = document.body.classList.contains("moving")
      ? 0.28
      : Math.min(devicePixelRatio, 1.25);
    const width = Math.round(w * ratio),
      height = Math.round(h * ratio);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, width, height);
    if (!textures.has(bitmap)) {
      const texture = gl.createTexture();
      textures.set(bitmap, texture);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      for (const key of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
        gl.texParameteri(gl.TEXTURE_2D, key, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        bitmap,
      );
    } else gl.bindTexture(gl.TEXTURE_2D, textures.get(bitmap));
    bindProjection(gl, program, camera.uniforms());
    gl.uniform1i(loc("dark"), +night());
    gl.uniform1f(loc("amount"), amount);
    gl.uniform1f(loc("zoom"), z);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}

export function giants(data, fields, pick) {
  const layer = document.querySelector("#beacons");
  for (const ev of ["pointerdown", "pointerup", "pointermove"])
    layer.addEventListener(ev, (e) => e.stopPropagation());
  const rows = data.works.map((d) => {
    const key = d.primary_topic?.id?.split("/").pop(),
      zone =
        fields.byKey[key] ||
        fields.byKey[d.primary_topic.field.id.split("/").pop()];
    const btn = document.createElement("button");
    btn.className = "sunstar";
    const label = document.createElement("span");
    btn.append(document.createElement("i"), label);
    label.textContent = d.alias + " · " + d.publication_year;
    btn.title = d.title;
    btn.setAttribute("aria-label", btn.textContent);
    layer.append(btn);
    btn.append(document.createElement("b"));
    const p = {
      w: d.id.split("/").pop(),
      x: zone.x,
      y: zone.y,
      year: d.publication_year,
      boost: [
        Math.min(255, Math.floor(22 * Math.log1p(d.cited_by_count || 0))),
        255,
        255,
      ],
      giant: d,
      title: d.title,
    };
    btn.onclick = () => pick(p);
    return { btn, p };
  });
  function update({ camera, w, h, z, scope, hit }) {
    layer.hidden = scope !== "global" || !camera.state.enabled;
    if (layer.hidden) return;
    const boxes = hit.filter((o) => o.box).map((o) => o.box);
    for (const el of document.querySelectorAll("#elevation,#loadView")) {
      const b = el.getBoundingClientRect();
      if (b.width) boxes.push([b.x, b.y, b.width, b.height]);
    }
    for (const { p } of rows) {
      const [x, y] = camera.point(p.x, p.y, p.year, p.boost);
      boxes.push([x - 6, y - 6, 12, 12]);
    }
    const rail = w >= 1080 && !document.body.classList.contains("collapsed");
    let count = 0;
    for (const { p, btn } of rows) {
      const [x, y] = camera.point(p.x, p.y, p.year, p.boost);
      const compact = w < 761;
      btn.hidden =
        x < (rail ? 280 : 8) ||
        x > w - 10 ||
        y < (compact ? 166 : 110) ||
        y > h - (compact ? 195 : 98);
      if (btn.hidden) continue;
      btn.classList.toggle(
        "subtle",
        hit.some(
          ({ box: b }) =>
            b &&
            x > b[0] - 4 &&
            x < b[0] + b[2] + 4 &&
            y > b[1] - 4 &&
            y < b[1] + b[3] + 4,
        ),
      );
      const [bx, by] = camera.point(p.x, p.y);
      const line = btn.querySelector("b");
      line.style.height = Math.hypot(bx - x, by - y) + "px";
      line.style.top = "8px";
      line.style.transformOrigin = "50% 0";
      line.style.transform = "rotate(" + Math.atan2(x - bx, by - y) + "rad)";
      btn.style.left = x + "px";
      btn.style.top = y + "px";
      const width = btn.textContent.length * (compact ? 5.7 : 6.6) + 18;
      let okay = false;
      for (const [dx, dy] of [
        [12, -12],
        [-width - 12, -12],
        [12, 7],
        [-width - 12, -34],
        [12, -36],
        [12, 29],
        [8, -57],
        [-width - 10, -58],
        [24, -24],
        [-width - 24, -24],
        [12, 47],
        [35, -51],
        [-width - 34, -51],
        [15, -85],
        [-width - 14, -85],
        [64, -38],
        [-width - 64, -38],
        [-width / 2, -97],
        [20, 70],
        [-width - 20, 70],
      ]) {
        if (
          count >=
          (z < 0.85 ? 0 : compact ? 3 : Math.min(12, 5 + Math.floor(z)))
        )
          break;
        const X = x + dx,
          Y = y + dy;
        if (
          X < (rail ? 275 : 6) ||
          X + width > w - 8 ||
          Y < (compact ? 152 : 100) ||
          Y > h - (compact ? 188 : 105) ||
          boxes.some(
            ([a, b, c, d]) =>
              X < a + c + 5 && X + width + 5 > a && Y < b + d + 4 && Y + 27 > b,
          )
        )
          continue;
        boxes.push([X, Y, width, 24]);
        btn.style.setProperty("--dx", dx + "px");
        btn.style.setProperty("--dy", dy + "px");
        const ex = dx > 0 ? dx : Math.min(0, dx + width),
          ey = dy + 11;
        btn.style.setProperty("--length", Math.hypot(ex, ey) + "px");
        btn.style.setProperty("--angle", Math.atan2(ey, ex) + "rad");
        okay = true;
        count++;
        break;
      }
      btn.classList.toggle("named", okay);
    }
  }
  return { rows, update, data };
}
