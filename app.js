import { startAgent } from "./agent.js";
import { localize, t, zh, fieldNames } from "./locale.js";
import { sync, restore } from "./session.js";
import { navigation } from "./galaxy.js";
import { $, close, panel, toast, icon, num, pct, line } from "./ui.js";
import { createMap } from "./map.js";
import { search } from "./search.js";
import { buildDesk } from "./workspace.js";
import { labs } from "./lab.js";
async function start() {
  localize();
  $("#cloud").ariaLabel = t(
    "Drag to orbit, Shift-drag to pan, scroll or pinch to zoom. Arrow keys pan. Enter inspects the center.",
    "拖动旋转，按住 Shift 拖动平移，滚轮或双指缩放，方向键平移，回车查看中心附近论文。",
  );
  if (zh) $("#mine").textContent = "学者星图与导入";
  $("#giants").textContent = t("Supergiants", "里程碑");
  const [layout, marks, lab, ref] = await Promise.all(
    ["layout", "landmarks", "lab", "reference"].map((k) =>
      fetch("data/" + k + ".json").then((r) => r.json()),
    ),
  );
  if (!zh) layout.labels = fieldNames;
  let actions,
    mode = 0,
    year = 2023,
    timer,
    displayed;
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
    "全学科版图",
    "综合失真偏移",
    "起跑线基准",
    "渠道可见度",
    "实质知识贡献",
    "长青理论盲区",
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
  const original = t(
    "Search papers, authors, DOI or ResNet",
    $("#query").placeholder,
  );
  const placeholder = () =>
    ($("#query").placeholder = small.matches
      ? t("Search title, DOI or author", "搜索标题、DOI、作者或期刊")
      : original);
  if (!zh) {
    const names = {
      baseline: ["Reversal", "Rank reversal"],
      pair: ["Classics", "Bubbles vs. classics"],
      xray: ["X-ray", "Context X-ray"],
      mine: ["Import", "Scholar & GS Import"],
    };
    const adjust = () => {
      for (const [key, labels] of Object.entries(names)) {
        const btn = $("#" + key);
        btn.textContent = labels[small.matches ? 0 : 1];
        btn.title = labels[1];
      }
    };
    small.addEventListener("change", adjust);
    adjust();
  }
  small.addEventListener("change", placeholder);
  placeholder();
  const wide = matchMedia("(min-width:1080px)");
  function layerHeading() {
    $("#menu").hidden = !wide.matches;
    $("#layers").innerHTML = wide.matches
      ? "诊断视角"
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
    ? "全学科深度校准内核"
    : "全学科核心地标";
  document
    .querySelectorAll(".ticks span")
    .forEach(
      (s) => (s.style.left = ((+s.textContent - 2000) / 23) * 100 + "%"),
    );
  function annual(year) {
    $("#year").textContent = year;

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
  }
  const tracks = ["mean_refs", "substantive_standardized"].map((k) => {
    const v = series.map((d) => d[k]),
      lo = Math.min(...v),
      hi = Math.max(...v);
    return v.map((x) => 40 - (35 * (x - lo)) / (hi - lo));
  });
  const spark = $("#spark");
  spark.innerHTML =
    '<path d="M0 0v44" stroke="#8294a6" stroke-dasharray="2,3"/>' +
    tracks
      .map((v, i) => {
        const color = i ? "#cb5575" : "#14897c";
        return (
          '<polyline stroke="' +
          color +
          '" stroke-width="2" fill="none" stroke-linejoin="round" points="' +
          v.map((y, t) => [t * 20, y].join(",")).join(" ") +
          '"/><circle r="3.5" fill="' +
          color +
          '" stroke="white"/>'
        );
      })
      .join("");
  const dots = spark.querySelectorAll("circle");
  function draw(playing = false) {
    const completed = Math.floor(year),
      elapsed = year - 2000,
      k = completed - 2000,
      pos = elapsed * 20;
    if (displayed !== completed) {
      displayed = completed;
      annual(completed);
      if (completed < 2023) {
        $("#birthYear").textContent = completed + 1 + t("", " 年");
        $("#birthCount").textContent = num(layout.years[k + 1]) + " 篇陆续点亮";
      }
    }
    $("#time").value = year;
    if (playing)
      $("#cohort i").style.transform = "scaleX(" + (year - completed) + ")";
    spark.firstChild.setAttribute("transform", "translate(" + pos + " 0)");
    tracks.forEach((v, i) => {
      dots[i].setAttribute("cx", pos);
      dots[i].setAttribute(
        "cy",
        v[k] + (year - completed) * ((v[k + 1] ?? v[k]) - v[k]),
      );
    });
    map.update(year, mode, playing);
    if (!playing) sync();
  }
  function pause() {
    cancelAnimationFrame(timer);
    timer = null;
    document.body.classList.remove("playing");
    map.resolution(0);
    $("#play").innerHTML = icon("play");
    $("#play").ariaLabel = "播放";
    sync();
  }
  $("#play").onclick = () => {
    if (timer) return pause();
    document.body.classList.add("playing");
    const from = year >= 2023 ? 2000 : year;
    year = from;
    draw(true);
    let start,
      sampleStart,
      frames = 0,
      qualityStep = 0;
    function tick(now) {
      start ??= now;
      // Exclude shader warmup, then bound the time cost of sustained frame loss.
      if (now - start > 260 && qualityStep < 2) {
        sampleStart ??= now;
        if (now - sampleStart >= 550) {
          const fps = (frames * 1000) / (now - sampleStart);
          if (fps < 49) map.resolution(++qualityStep);
          frames = 0;
          sampleStart = now;
        }
        frames++;
      }
      year = Math.min(2023, from + ((now - start) * 23) / 12000);
      draw(true);
      if (year >= 2023) pause();
      else timer = requestAnimationFrame(tick);
    }
    $("#play").innerHTML = icon("pause");
    $("#play").ariaLabel = "暂停";
    timer = requestAnimationFrame(tick);
  };
  $("#time").oninput = (e) => {
    pause();
    year = +e.target.value;
    draw();
  };
  $("#universe").addEventListener("click", pause);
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
  labs(lab, () => Math.floor(year), desk.preferences);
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
      "<h3>SciScope-AI Atlas</h3><p>" +
        t(
          "Drag to orbit. Right-drag or Shift-drag to pan. Scroll or pinch to zoom. Zoom to compare local relief. Spires show log citations, absolute rank shifts or missed classics according to the selected layer. ",
          "拖动旋转，右键或按住 Shift 拖动平移，滚轮或双指缩放。放大后局部高差自适应。光柱随图层显示对数被引、排名绝对偏移或理论漏选标识。",
        ) +
        "选择论文查看引用结构，双指标时间线可进入年度实验。全网底图按 OpenAlex 各主题的作品数量生成，分类可能重叠。点星域打开导航，放大后可查主题或本库地标。历史时间轴与诊断图层仅适用于核心。体检卡保留当前选择，窗外表示选中的论文尚未发表。右栏上游使用学科参考长度近似百分位，耐力为第 6–10 年已识别独立施引占全部已识别独立施引比例，仅在成熟队列展示。</p>" +
        line("本库论文", "5,040,554") +
        line("已知学科 / 未分类论文", "26 / 3,130") +
        line("已建 DOI / 本地题名", "5,012,100 / 21,192") +
        line("语义同辈样本 / 留出校准", "20,000 / 5,000") +
        line("语境双模型标注", "1,200 条") +
        "<h3>如何阅读</h3><p>学科、主题、参考规模及引用角色共同决定布局。距离不代表语义相似度。轮廓为完整时期密度，年份控制累计发表论文，诊断使用固定观察窗口。播放时，星点按论文标识在两个年末之间渐显，年内亮起顺序不代表真实发表日期。光晕与星尘用于显示，星团细线连接同学科近处星点；单篇知识图谱单独标注引用与语义关系。概览抽样显示，分母按全库统计。</p><p>排名偏移取年内原始三年引用与滚动结构模型百分位差的绝对值。理论漏选指三年原始引用未入前 10%，后在第 6–10 年独立引用进入前 10% 的理论主题代理。</p><p>语义邻居与双模型语境标注各自来自有限样本。论文定位不能推断个人质量。两条趋势线各按自身范围缩放。点击年度统计查看精确分母。</p><p>Corpus Verified 表示本库命中，模型值单独标识。Live OpenAlex Estimate 表示依据公开元数据实时估算。搜索、点选、星域加载和缺题名悬停会向 OpenAlex 查询元数据。论文详情与邻域缓存在本机，分享链接只保存作品号与视图参数。地标版对有题名的核心论文和预置地标回配实测，其余返回实时估算。</p>",
    );
  draw();
  startAgent({
    map,
    actions,
    marks,
    lab,
    preferences: desk.preferences,
    prepare(y, core) {
      pause();
      close();
      $("#universe").click();
      if (core) $("#deep").click();
      year = y;
      draw();
      if (document.body.dataset.dim === "2") $("#orbit").click();
    },
  });
  await restore(actions);
  document.body.dataset.ready = "true";
}
start().catch((e) => {
  toast("星图未完成加载，请刷新页面重试");
  console.error(e);
});
