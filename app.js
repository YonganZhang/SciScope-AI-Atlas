import { sync, restore } from "./session.js";
import { navigation } from "./galaxy.js";
import { $, close, panel, toast, icon, num, pct, line } from "./ui.js";
import { createMap } from "./map.js";
import { search } from "./search.js";
import { buildDesk } from "./workspace.js";
import { labs } from "./lab.js";
async function start() {
  const [layout, marks, lab, ref] = await Promise.all(
    ["layout", "landmarks", "lab", "reference"].map((k) =>
      fetch("data/" + k + ".json").then((r) => r.json()),
    ),
  );
  let actions,
    mode = 0,
    year = 2023,
    timer;
  const map = await createMap({
    layout,
    marks,
    toast,
    pick: (p) => actions.pick(p),
  });
  const series = lab.time.filter(
    (d) => d.axis === "citing" && d.field === "All",
  );
  const layers = [
    "学科领域",
    "四端排名偏移",
    "上游起跑线",
    "渠道可观测性",
    "实质角色占比",
    "理论三年漏选",
  ];
  const notes = [
    "",
    "差异小　　　　　差异大",
    "低预期　　　　　高预期",
    "低覆盖　　　　　高覆盖",
    "占比低　　　　　占比高",
    "其余理论　　　　漏选",
  ];
  $("#menu").innerHTML = layers
    .map((k, i) => '<button data-layer="' + i + '">' + k + "</button>")
    .join("");
  const small = matchMedia("(max-width:760px)");
  const original = $("#query").placeholder;
  const placeholder = () =>
    ($("#query").placeholder = small.matches
      ? "搜索标题、DOI、作者或期刊"
      : original);
  small.addEventListener("change", placeholder);
  placeholder();
  const wide = matchMedia("(min-width:1080px)");
  function layerHeading() {
    $("#menu").hidden = !wide.matches;
    $("#layers").innerHTML = wide.matches
      ? "着色图层"
      : icon("layers") + layers[mode] + icon("down");
    document
      .querySelectorAll("[data-layer]")
      .forEach((b) =>
        b.setAttribute("aria-pressed", +b.dataset.layer === mode),
      );
    $("#legend").hidden = mode !== 0;
  }
  wide.addEventListener("change", layerHeading);
  layerHeading();
  $("#layers").onclick = () => {
    if (wide.matches) {
      $("[data-layer]").focus();
      return;
    }
    $("#menu").hidden = !$("#menu").hidden;
  };
  document.querySelectorAll("[data-layer]").forEach(
    (b) =>
      (b.onclick = () => {
        mode = +b.dataset.layer;

        layerHeading();
        $("#key").innerHTML = mode
          ? "<em></em>" + notes[mode] + "<br>灰色为未覆盖"
          : "";
        map.update(year, mode);
        sync();
      }),
  );
  $("#mode").textContent = window.fullAtlas
    ? "全库 · 26 个学科"
    : "地标版 · 26 个学科";
  document
    .querySelectorAll(".ticks span")
    .forEach(
      (s) => (s.style.left = ((+s.textContent - 2000) / 23) * 100 + "%"),
    );
  function draw() {
    $("#year").textContent = year;
    $("#time").value = year;
    desk.indicateYear(year);
    $("#count").textContent = num(
      layout.years.slice(0, year - 1999).reduce((a, b) => a + b),
    );
    const d = series[year - 2000];
    $("#refs").textContent =
      year === 2023
        ? "+" + ((d.mean_refs / series[0].mean_refs - 1) * 100).toFixed(1) + "%"
        : d.mean_refs.toFixed(1);
    $("#refs").parentNode.firstChild.nodeValue =
      year === 2023 ? "参考增长 " : "篇均参考 ";
    $("#share").parentNode.firstChild.nodeValue =
      year === 2023 ? "2017 峰值 " : "实质占比 ";
    $("#share").textContent =
      (year === 2023 ? pct(series[17].substantive_standardized) + " → " : "") +
      pct(d.substantive_standardized);
    const pos = (year - 2000) * 20;
    $("#spark").innerHTML =
      '<path d="M' +
      pos +
      ' 0v44" stroke="#8294a6" stroke-dasharray="2,3"/>' +
      ["mean_refs", "substantive_standardized"]
        .map((k, i) => {
          const v = series.map((d) => d[k]),
            c = i ? "#cb5575" : "#14897c",
            h = v.map(
              (x) =>
                40 -
                (35 * (x - Math.min(...v))) / (Math.max(...v) - Math.min(...v)),
            );
          return (
            '<polyline stroke="' +
            c +
            '" stroke-width="2" fill="none" stroke-linejoin="round" points="' +
            h.map((y, t) => [t * 20, y].join(",")).join(" ") +
            '"/><circle cx="' +
            pos +
            '" cy="' +
            h[year - 2000] +
            '" r="3.5" fill="' +
            c +
            '" stroke="white"/>'
          );
        })
        .join("");
    map.update(year, mode);
    sync();
  }
  function pause() {
    clearInterval(timer);
    timer = null;
    $("#play").innerHTML = icon("play");
    $("#play").ariaLabel = "播放";
  }
  $("#play").onclick = () => {
    if (timer) return pause();
    if (year === 2023) year = 2000;
    draw();
    $("#play").innerHTML = icon("pause");
    $("#play").ariaLabel = "暂停";
    timer = setInterval(() => {
      year++;
      draw();
      if (year >= 2023) pause();
    }, 670);
  };
  $("#time").oninput = (e) => {
    pause();
    year = +e.target.value;
    draw();
  };
  $("#home").onclick = () => {
    close();
    pause();
    year = 2023;
    $("#query").value = "";
    $('[data-layer="0"]').click();
    desk.reset();
    map.fly(null, true);
    draw();
  };
  const desk = buildDesk(lab, ref, map.featured, () => actions);
  labs(lab, () => year, desk.preferences);
  $("#atlas").onclick = () => {
    close();
    $("#results").hidden = true;
    map.fly(null);
  };
  actions = search({
    onPaper: desk.show,
    layout,
    marks,
    ref,
    map,
    setYear: (t) => {
      pause();
      year = Math.max(t, year);
      draw();
    },
  });
  navigation(map, layout, actions);
  $("#about").onclick = () =>
    panel(
      "关于这张星图",
      "<h3>SciScope-AI Atlas</h3><p>用滚轮或双指缩放，拖动平移。选择论文查看引用结构，双指标时间线可进入年度实验。全网底图按 OpenAlex 各主题的作品数量生成，分类可能重叠。点星域打开导航，放大后可查主题或本库地标。历史时间轴与诊断图层仅适用于核心。体检卡保留当前选择，窗外表示选中的论文尚未发表。右栏上游使用学科参考长度近似百分位，耐力为第 6–10 年已识别独立施引占全部已识别独立施引比例，仅在成熟队列展示。</p>" +
        line("本库论文", "5,040,554") +
        line("已知学科 / 未分类论文", "26 / 3,130") +
        line("已建 DOI / 本地题名", "5,012,100 / 21,192") +
        line("语义同辈样本 / 留出校准", "20,000 / 5,000") +
        line("语境双模型标注", "1,200 条") +
        "<h3>如何阅读</h3><p>学科、主题、参考规模及引用角色共同决定布局。距离不代表语义相似度。轮廓为完整时期密度，年份控制累计发表论文，诊断使用固定观察窗口。概览抽样显示，分母按全库统计。</p><p>排名偏移取年内原始三年引用与滚动结构模型百分位差的绝对值。理论漏选指三年原始引用未入前 10%，后在第 6–10 年独立引用进入前 10% 的理论主题代理。</p><p>语义邻居与双模型语境标注各自来自有限样本。论文定位不能推断个人质量。两条趋势线各按自身范围缩放。点击年度统计查看精确分母。</p><p>Corpus Verified 表示本库命中，模型值单独标识。Live OpenAlex Estimate 表示依据公开元数据实时估算。搜索、点选、星域加载和缺题名悬停会向 OpenAlex 查询元数据。论文详情与邻域缓存在本机，分享链接只保存作品号与视图参数。地标版对有题名的核心论文和预置地标回配实测，其余返回实时估算。</p>",
    );
  draw();
  await restore(actions);
  document.body.dataset.ready = "true";
}
start().catch((e) => {
  toast("星图未完成加载，请刷新页面重试");
  console.error(e);
});
