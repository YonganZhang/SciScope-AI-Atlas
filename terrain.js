import { t } from "./locale.js";
import { $ } from "./ui.js";

export function relief(buffer, canvas, refresh) {
  const grid = new Uint8Array(buffer),
    side = 129,
    stride = side * side;
  if (grid.length !== 192 * stride) throw Error("Terrain shape");
  let index = 0,
    blend = 0,
    scale = 0,
    mode = 0;
  const options = [
    t("Research Heat", "研究热度"),
    t("5y Surge", "五年增速"),
    t("Distortion", "排名失真"),
    t("Hidden Classics", "长青漏选"),
  ];
  const help = [
    t(
      "OpenAlex topic volume · cumulative papers in core",
      "全网主题规模 · 核心累计发文量",
    ),
    t(
      "Annual output slope over up to five years · core",
      "核心库近五年发文斜率",
    ),
    t(
      "Mean absolute rank shift · paired core records",
      "核心库配对排名平均绝对偏差",
    ),
    t(
      "Missed enduring papers / eligible theory papers · core",
      "核心库长青漏选数 / 可评估理论论文数",
    ),
  ];
  const nav = $("#elevation");
  nav.innerHTML = options
    .map(
      (name, i) =>
        '<button title="' +
        help[i] +
        '" data-height="' +
        i +
        '">' +
        name +
        "</button>",
    )
    .join("");
  const buttons = [...nav.children];
  function select(i) {
    mode = i;
    canvas.dataset.elevation = i;
    buttons.forEach((b, k) => (b.ariaPressed = String(i === k)));
    nav.title = help[i];
  }
  select(0);
  buttons.forEach(
    (b, i) =>
      (b.onclick = () => {
        if (document.body.dataset.dim !== "3") $("#orbit").click();
        select(i);
        refresh();
      }),
  );
  function update(scope, year, z) {
    const time = Math.max(0, Math.min(23, year));
    index =
      (scope === "core" ? 96 : 0) + mode * 24 + Math.min(22, Math.floor(time));
    blend = time === 23 ? 1 : time % 1;
    scale = 0.19 / Math.max(1, z ** 0.93);
  }
  function value(i) {
    const p = index * stride + i;
    return (grid[p] + (grid[p + stride] - grid[p]) * blend - 128) / 127;
  }
  function height(x, y) {
    const u = Math.max(0, Math.min(128, x * 128)),
      v = Math.max(0, Math.min(128, y * 128));
    const a = Math.min(127, Math.floor(u)),
      b = Math.min(127, Math.floor(v)),
      i = b * side + a;
    const dx = u - a,
      dy = v - b;
    return (
      scale *
      (dx + dy <= 1
        ? value(i) * (1 - dx - dy) + value(i + 1) * dx + value(i + side) * dy
        : value(i + side + 1) * (dx + dy - 1) +
          value(i + 1) * (1 - dy) +
          value(i + side) * (1 - dx))
    );
  }
  return { update, height, grid, params: () => [index, blend, scale, mode] };
}

export const elevationShader = `
uniform highp sampler2DArray dem;
uniform vec4 surface;
float sampleLevel(ivec2 p){
 int k=int(surface.x);
 return (mix(texelFetch(dem,ivec3(p,k),0).r,texelFetch(dem,ivec3(p,k+1),0).r,surface.y)*255.-128.)/127.;
}
float levelAt(vec2 xy){
 vec2 a=clamp(xy,0.,1.)*128.;
 ivec2 p=min(ivec2(a),ivec2(127));
 vec2 f=a-vec2(p);
 float u=sampleLevel(p+ivec2(1,0)),v=sampleLevel(p+ivec2(0,1));
 if(f.x+f.y<=1.)return sampleLevel(p)*(1.-f.x-f.y)+u*f.x+v*f.y;
 return sampleLevel(p+1)*(f.x+f.y-1.)+u*(1.-f.y)+v*(1.-f.x);
}`;

// Both passes sample the same R8 array. Triangles and points share one projection.
export function mesh(gl, prog, grid) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texImage3D(
    gl.TEXTURE_2D_ARRAY,
    0,
    gl.R8,
    129,
    129,
    192,
    0,
    gl.RED,
    gl.UNSIGNED_BYTE,
    grid,
  );
  function surfaceGrid(step) {
    const ids = [];
    for (let y = 0; y < 128; y += step)
      for (let x = 0; x < 128; x += step) {
        const n = y * 129 + x;
        ids.push(
          n,
          n + step,
          n + 129 * step,
          n + step,
          n + 130 * step,
          n + 129 * step,
        );
      }
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(
      gl.ELEMENT_ARRAY_BUFFER,
      new Uint16Array(ids),
      gl.STATIC_DRAW,
    );
    gl.bindVertexArray(null);
    return { vao, count: ids.length };
  }
  const fine = surfaceGrid(1),
    coarse = surfaceGrid(4);
  gl.vertexAttribI4ui(4, 0, 0, 0, 0);
  const mode = gl.getUniformLocation(prog, "meshPass"),
    surface = gl.getUniformLocation(prog, "surface");
  return function render(params, enabled) {
    gl.uniform4fv(surface, params);
    if (!enabled) return;
    const { vao, count } = document.body.classList.contains("moving")
      ? coarse
      : fine;
    gl.bindVertexArray(vao);
    gl.uniform1i(mode, 1);
    gl.enable(gl.DEPTH_TEST);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
    gl.disable(gl.DEPTH_TEST);
    gl.uniform1i(mode, 0);
    gl.bindVertexArray(null);
  };
}
export const reliefFragment = `
uniform bool meshPass;
in vec3 land;
void terrainColor(){
 float h=land.z/.13,m=abs(h);
 float lines=abs(fract(h*17.+.5)-.5);
 float ridge=1.-smoothstep(0.,.015+fwidth(h)*15.,lines);
 vec2 g=abs(fract(land.xy*128.+.5)-.5)/max(fwidth(land.xy*128.),vec2(.001));
 float wire=1.-smoothstep(.0,.85,min(g.x,g.y));
 vec3 norm=normalize(cross(dFdx(land),dFdy(land)));
 float shade=.35+.65*abs(dot(norm,normalize(vec3(-.6,.5,.9))));
 vec3 low=h<0.?vec3(.16,.32,.96):vec3(.06,.49,.68);
 vec3 mid=h<0.?vec3(.29,.52,1.):vec3(.10,.94,.8);
 vec3 top=h<0.?vec3(.54,.36,.99):vec3(1.,.57,.27);
 vec3 color=mix(mix(low,mid,smoothstep(.0,.5,m)),top,smoothstep(.45,.94,m));
 if(!dark)color*=.66;
 result=vec4(color*(shade+.18*wire+.51*ridge),smoothstep(.012,.19,m)*(.36+.27*ridge+.18*wire));
}`;
