// Display-only atmospheric texture. Scientific positions and densities stay unchanged.
export const night = () => document.documentElement.dataset.theme === "space";
export function themeSwitch(invalidate) {
  const button = document.querySelector("#theme");
  function set(value) {
    document.documentElement.dataset.theme =
      value === "paper" ? "paper" : "space";
    button.title = button.ariaLabel = night() ? "切换到纸白" : "切换到深空";
    document.querySelector('meta[name="theme-color"]').content = night()
      ? "#050812"
      : "#ffffff";
  }
  try {
    set(localStorage.getItem("atlas-theme"));
  } catch {
    set("space");
  }
  button.onclick = () => {
    set(night() ? "paper" : "space");
    try {
      localStorage.setItem(
        "atlas-theme",
        document.documentElement.dataset.theme,
      );
    } catch {}
    invalidate();
  };
}
export function smooth(x) {
  x = Math.max(0, Math.min(1, x));
  return x * x * (3 - 2 * x);
}
function random(seed) {
  return () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}
const rand = random(119);
const noise = Float32Array.from({ length: 65536 }, rand);
function fog(x, y) {
  const i = Math.floor(x),
    j = Math.floor(y),
    u = smooth(x - i),
    v = smooth(y - j);
  const k = (i + j * 256) & 65535;
  return (
    (1 - v) * (noise[k] * (1 - u) + noise[(k + 1) & 65535] * u) +
    v * (noise[(k + 256) & 65535] * (1 - u) + noise[(k + 257) & 65535] * u)
  );
}
export function nebula(data) {
  const c = document.createElement("canvas");
  c.width = 1280;
  c.height = 768;
  const p = c.getContext("2d"),
    im = p.createImageData(c.width, c.height),
    a = im.data;
  // Regrade the six Gaussian density channels for additive light.
  const source = [
    [80, 134, 184],
    [43, 151, 148],
    [207, 100, 127],
    [114, 107, 184],
    [219, 150, 60],
    [155, 165, 180],
  ];
  const tone = [
    [41, 113, 239],
    [20, 174, 187],
    [225, 70, 129],
    [147, 98, 239],
    [255, 163, 66],
    [133, 159, 200],
  ];
  for (let y = 0; y < 384; y++)
    for (let x = 0; x < 640; x++) {
      const k = (y * 640 + x) * 4;
      if (!data[k + 3]) continue;
      let r = 0,
        g = 0,
        b = 0,
        sum = 0;
      for (let j = 0; j < 6; j++) {
        const s = source[j],
          w =
            1 /
            (140 +
              (s[0] - data[k]) ** 2 +
              (s[1] - data[k + 1]) ** 2 +
              (s[2] - data[k + 2]) ** 2) **
              1.6;
        sum += w;
        r += tone[j][0] * w;
        g += tone[j][1] * w;
        b += tone[j][2] * w;
      }
      for (let j = 0; j < 4; j++) {
        const X = x * 2 + (j & 1),
          Y = y * 2 + (j >> 1),
          idx = 4 * (X + 1280 * Y);
        const u = X + 26 * fog(X / 49, Y / 47),
          v = Y + 30 * fog(Y / 61, X / 45);
        const f =
          0.45 * fog(u / 41, v / 30) +
          0.27 * fog(u / 18, v / 12) +
          0.16 * fog(u / 7, v / 5) +
          0.12 * fog(u / 2, v / 2);
        a[idx] = r / sum;
        a[idx + 1] = g / sum;
        a[idx + 2] = b / sum;
        a[idx + 3] = data[k + 3] * (0.15 + 1.7 * f * f);
      }
    }
  p.putImageData(im, 0, 0);
  return c;
}
export function chart(c, { w, h, ox, oy, W, H, z }) {
  const cx = ox + W * 0.5,
    cy = oy + H * 0.5,
    d = night();
  c.save();
  const scale = Math.log2(z),
    fraction = scale - Math.floor(scale),
    step = 94 * 2 ** fraction;
  c.strokeStyle = d ? "#94b8e6" : "#7495b6";
  c.lineWidth = 0.8;
  // Coarse grid retains phase as the next octave fades up.
  function mesh(s, opacity, minor) {
    c.globalAlpha = opacity;
    c.beginPath();
    for (let i = Math.ceil(-cx / s); cx + i * s < w; i++) {
      if (minor && i % 2 === 0) continue;
      const x = cx + i * s;
      c.moveTo(x, 0);
      c.lineTo(x, h);
    }
    for (let i = Math.ceil(-cy / s); cy + i * s < h; i++) {
      if (minor && i % 2 === 0) continue;
      const y = cy + i * s;
      c.moveTo(0, y);
      c.lineTo(w, y);
    }
    c.stroke();
  }
  mesh(step, 0.105, false);
  mesh(step / 2, 0.105 * smooth(fraction), true);
  const radius = Math.min(w, h) * 0.193;
  c.globalAlpha = 0.11;
  c.beginPath();
  for (let i = 1; i <= 6; i++) {
    const r = radius * i;
    c.moveTo(cx + r, cy);
    c.arc(cx, cy, r, 0, 2 * Math.PI);
    if (i !== 2 && i !== 3) continue;
    for (let j = 0; j < 180; j++) {
      const a = (j * Math.PI) / 90,
        u = Math.cos(a),
        v = Math.sin(a),
        k = j % 5 ? 3 : 9;
      c.moveTo(cx + r * u, cy + r * v);
      c.lineTo(cx + (r + k) * u, cy + (r + k) * v);
    }
  }
  c.stroke();
  if (d) {
    const rng = random(517);
    c.fillStyle = "#d1e6ff";
    for (let i = 0; i < (w * h) / 570; i++) {
      const r = 0.42 + rng() ** 4 * 1.14;
      c.globalAlpha = 0.13 + rng() ** 2 * 0.52;
      c.fillRect(
        (rng() * w + cx * 0.053 + w * 100) % w,
        (rng() * h + cy * 0.053 + h * 100) % h,
        r,
        r,
      );
    }
  }
  c.restore();
}
const sprites = new Map();
export function beacon(c, x, y, r, color, major = false) {
  const key = color + major;
  if (!sprites.has(key)) {
    const s = document.createElement("canvas");
    s.width = s.height = 96;
    const p = s.getContext("2d"),
      g = p.createRadialGradient(48, 48, 0, 48, 48, 48);
    for (const [a, b] of [
      [0, "#fff"],
      [0.055, "#f2faff"],
      [0.102, color],
      [0.2, color + "75"],
      [0.43, color + "26"],
      [1, color + "00"],
    ])
      g.addColorStop(a, b);
    p.fillStyle = g;
    p.fillRect(0, 0, 96, 96);
    if (major) {
      p.translate(48, 48);
      p.fillStyle = "#ffffffa0";
      for (let i = 0; i < 4; i++) {
        p.rotate(Math.PI / 2);
        p.beginPath();
        p.moveTo(-1.8, 0);
        p.lineTo(0, 39);
        p.lineTo(1.8, 0);
        p.fill();
      }
    }
    sprites.set(key, s);
  }
  const size = r * (major ? 5 : 3.9);
  c.drawImage(sprites.get(key), x - size, y - size, 2 * size, 2 * size);
}
