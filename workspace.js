import { $, esc, pct, num } from "./ui.js";
import { badge, exportPng } from "./search.js";
import { rankProfiles, name } from "./lab.js";

const axes = ["转化效度", "抗操纵韧性", "跨国覆盖公平"];
function triangle(weights) {
  const center = [125, 78],
    ends = [
      [125, 21],
      [67, 111],
      [183, 111],
    ];
  const coords = (values) =>
    ends.map(([x, y], i) => [
      center[0] + (x - center[0]) * values[i],
      center[1] + (y - center[1]) * values[i],
    ]);
  const points = coords(weights.map((w) => w / 100));
  const ring = (pts) => pts.map((pt) => pt.join(",")).join(" ");
  return (
    [1, 0.66, 0.33]
      .map(
        (v) =>
          '<polygon points="' +
          ring(coords([v, v, v])) +
          '" stroke="#d3dbe4" fill="none"/>',
      )
      .join("") +
    ends
      .map(
        ([x, y]) =>
          '<line x1="125" y1="78" x2="' +
          x +
          '" y2="' +
          y +
          '" stroke="#d7dce5"/>',
      )
      .join("") +
    '<polygon points="' +
    ring(points) +
    '" fill="#c6868b42" stroke="#b07378" stroke-width="1.4"/>' +
    points
      .map(
        ([x, y]) =>
          '<circle cx="' +
          x +
          '" cy="' +
          y +
          '" r="3.8" fill="#bc8287" stroke="#fff"/>',
      )
      .join("") +
    '<g text-anchor="middle" font-size="12" fill="#3d4958"><text x="125" y="14">转化效度</text><text x="42" y="126">抗操纵韧性</text><text x="201" y="126">跨国覆盖公平</text></g>'
  );
}
export function buildDesk(lab, ref, featured, actions) {
  let current = featured;
  const rank = (x) =>
    x == null
      ? "—"
      : x > 0.99995
        ? "前 0.01% 内"
        : "前 " + (100 * (1 - x)).toFixed(2) + "%";
  function show(p) {
    current = p;
    indicateYear(+$("#time").value);
    $("#status").innerHTML = badge(p);
    const title = p.title || p.topic || "题名待补全";
    $("#featured").title = title + " · 查看完整诊断";
    const ranks = p.live
      ? [
          ["参考文献", num(p.refs)],
          ["快照被引", num(p.cites)],
        ]
      : [
          ["原始三年排名", rank(p.rank)],
          ["结构校准排名", rank(p.adjust)],
        ];
    $("#featured").innerHTML =
      "<strong>" +
      esc(title) +
      "</strong><small>" +
      esc([p.journal, p.year].filter(Boolean).join(" · ")) +
      '</small><div class="pairRank">' +
      ranks.map(([k, v]) => "<div>" + k + "<b>" + v + "</b></div>").join("") +
      "</div>";
    const baseline =
      p.refs == null
        ? null
        : ref[p.field].filter((v) => v <= p.refs).length / 101;
    const rows = p.live
      ? [
          ["参考长度分位", p.refRank],
          ["可识别作者", p.coverage],
          ["年均被引", null, num(p.speed)],
          ["外部索引", null, esc(p.indexes || "—")],
        ]
      : [
          ["上游 · 参考长度分位", baseline],
          ["中游 · 渠道可观测性", p.obs],
          ["下游 · 实质角色占比", p.sub],
          [
            "耐力 · 6–10 年占比",
            p.year <= 2013 && p.independent && p.late != null
              ? p.late / p.independent
              : null,
          ],
        ];
    $("#diagnostics").innerHTML =
      "<strong>" +
      (p.live ? "公开元数据估算" : "四端诊断") +
      "</strong>" +
      rows
        .map(
          ([label, v, alt]) =>
            '<div class="diagnostic"><div>' +
            label +
            "<b>" +
            (alt ?? pct(v)) +
            "</b></div>" +
            (v == null
              ? ""
              : '<span><i style="width:' + 100 * v + '%"></i></span>') +
            "</div>",
        )
        .join("");
  }
  $("#featured").onclick = () => actions().pick(current);
  $("#match").onclick = () => actions().twin(current);
  $("#export").onclick = () => exportPng(current);
  $("#policy").onclick = () => $("#lab").click();
  $("#weights").innerHTML = axes
    .map(
      (label, i) =>
        "<label><span>" +
        label +
        '</span><input type="range" min="0" max="100" aria-label="' +
        label +
        '权重"><output></output></label>',
    )
    .join("");
  const sliders = [...document.querySelectorAll("#weights input")];
  const preferences = {
    values: [72, 58, 70],
    update(w) {
      this.values = w;
      const sum = w.reduce((a, b) => a + b);
      sliders.forEach((s, i) => {
        s.value = w[i];
        s.nextElementSibling.textContent = sum
          ? Math.round((w[i] / sum) * 100) + "%"
          : "—";
      });
      $("#triangle").innerHTML = triangle(w);
      const best = rankProfiles(lab, w)[0];
      $("#choice").innerHTML = best
        ? "偏好首选　<b>" + name(best.score) + "</b>"
        : "请至少保留一个权重";
    },
  };
  sliders.forEach(
    (s) => (s.oninput = () => preferences.update(sliders.map((t) => +t.value))),
  );
  preferences.update(preferences.values);
  const indicateYear = (year) => {
    $(".rail-heading strong").textContent =
      !current.live && year < current.year ? "论文体检 · 窗外" : "论文体检";
  };
  show(featured);
  return { preferences, show, indicateYear, reset: () => show(featured) };
}
