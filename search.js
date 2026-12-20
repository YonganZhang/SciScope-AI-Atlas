import { scholar } from "./scholar.js";
import { t, tr } from "./locale.js";
import { $, panel, close, esc, pct, num, line, table, toast } from "./ui.js";
import { knowledge, title } from "./knowledge.js";
const source = (p) =>
  p.giant
    ? t("OpenAlex snapshot", "OpenAlex 快照")
    : p.live
      ? "Live OpenAlex Estimate"
      : "Corpus Verified";
export const badge = (p) =>
  '<span lang="en" class="origin' +
  (p.live ? " live" : "") +
  '">' +
  source(p) +
  "</span>";
const state = (v) => (v == null ? "未覆盖" : v ? "有记录" : "未见记录");
const percentile = (x) => (x == null ? "—" : (x * 100).toFixed(2) + "%");
const format = (p) =>
  p.live
    ? [
        ["参考规模", num(p.refs) + " 篇 · 学科百分位 " + pct(p.refRank)],
        ["作者可识别度", pct(p.coverage)],
        ["年度引用速度", num(p.speed) + " 次 / 年"],
        ["外部索引", p.indexes || "未提供标识"],
      ]
    : [
        ["三年引用 · 年内百分位", num(p.raw) + " 次 · " + percentile(p.rank)],
        ["滚动模型 · 年内百分位", percentile(p.adjust)],
        ["上游 · 同辈五年预期", num(p.prior)],
        ["中游 · 渠道可观测性", pct(p.obs)],
        ["下游 · 实质角色占比", pct(p.sub)],
        ["验证 · 专利 / 临床", state(p.patent) + " / " + state(p.clinical)],
      ];
export function exportPng(p) {
  const canvas = document.createElement("canvas");
  canvas.width = 1440;
  canvas.height = 1520;
  const g = canvas.getContext("2d");
  g.scale(2, 2);
  g.fillStyle = "#f3f7f9";
  g.fillRect(0, 0, 720, 760);
  g.fillStyle = "white";
  g.beginPath();
  g.roundRect(28, 28, 664, 704, 24);
  g.fill();
  const draw = (text, x, y, font, c = "#203244", width = 575) => {
    g.fillStyle = c;
    g.font = font + 'px "Noto Sans CJK SC",sans-serif';
    g.fillText(tr(text), x, y, width);
  };
  draw("SciScope-AI Atlas", 65, 88, "bold 24");
  g.font = 'bold 16px "Noto Sans CJK SC",sans-serif';
  g.fillStyle = p.live ? "#fff4df" : "#e7f6f2";
  g.beginPath();
  g.roundRect(65, 102, g.measureText(source(p)).width + 26, 34, 17);
  g.fill();
  draw(source(p), 78, 125, "bold 16", p.live ? "#855207" : "#096e62");
  const letters = Array.from(title(p));
  let lines = [""];
  g.font = "bold 23px sans-serif";
  for (const c of letters) {
    if (g.measureText(lines.at(-1) + c).width > 557) lines.push("");
    lines[lines.length - 1] += c;
  }
  lines
    .slice(0, 3)
    .forEach((s, i) =>
      draw(
        s + (i === 2 && lines.length > 3 ? "…" : ""),
        65,
        177 + 32 * i,
        "bold 23",
      ),
    );
  draw(
    [p.year, p.journal, p.topic].filter(Boolean).join("   /   "),
    65,
    286,
    16,
    "#596a80",
  );
  format(p).forEach(([a, b], i) => {
    const y = 337 + 50 * i;
    g.fillStyle = "#e7edf1";
    g.fillRect(65, y - 30, 585, 1);
    draw(a, 65, y, 16);
    g.textAlign = "right";
    draw(b, 650, y, "bold 17", "#087b72", 320);
    g.textAlign = "left";
  });
  draw(
    p.live
      ? "按公开元数据估算，未核验闭图或施引语境。"
      : "年内百分位越高表示排序越靠前。空值为未覆盖。",
    65,
    657,
    15,
    "#596a80",
  );
  draw(p.doi || "OpenAlex", 65, 694, 15, "#627589");
  const link = document.createElement("a");
  link.href = canvas.toDataURL("image/png");
  link.download = "SciScope-" + p.w + ".png";
  link.click();
}
export function search({ layout, marks, ref, map, setYear, onPaper }) {
  const index = new Set(marks.map((p) => p.w));
  const book = [
    ...marks,
    ...Array.from(map.catalog.values()).filter((p) => !index.has(p.w)),
  ];
  const input = $("#query"),
    box = $("#results");
  let timer,
    controller,
    epoch = 0,
    pin;
  async function gateway(path, signal) {
    if (window.fullAtlas)
      path = path.replace("https://api.openalex.org/", "api/open/");
    const r = await fetch(path, { signal, referrerPolicy: "no-referrer" });
    if (!r.ok) throw Error("Unavailable");
    return r.json();
  }
  function project(work) {
    const field = layout.fields.indexOf(
      work.primary_topic?.field?.display_name,
    );
    const i = field < 0 ? 26 : field;
    const r =
      work.referenced_works_count ?? work.referenced_works?.length ?? null;
    const pos = r == null ? null : ref[i].filter((n) => n <= r).length / 101;
    const a = work.authorships || [],
      year = work.publication_year;
    const zone = map.fields.byKey[work.primary_topic?.id?.split("/").pop()];
    const [x, y, rad] = layout.centers[i],
      w = work.id.split("/").pop();
    return {
      live: true,
      topicKey: zone?.key,
      w,
      title: work.title || work.primary_topic?.display_name || "题名尚未提供",
      year,
      field: i,
      doi: work.doi?.replace(/^https?:\/\/doi.org\//, ""),
      journal: work.primary_location?.source?.display_name || "刊源未知",
      authors: a
        .slice(0, 3)
        .map((r) => r.author?.display_name)
        .filter(Boolean)
        .join(", "),
      refs: r,
      refRank: pos,
      cites: work.cited_by_count,
      coverage: a.length
        ? a.filter((r) => r.author?.id).length / a.length
        : null,
      speed:
        year && work.cited_by_count != null
          ? work.cited_by_count /
            Math.max(1, new Date().getFullYear() - year + 1)
          : null,
      indexes: ["doi", "pmid", "pmcid"]
        .filter((k) => work.ids?.[k])
        .join(" / ")
        .toUpperCase(),
      x: (x + rad * ((pos ?? 0.5) - 0.5)) / 100,
      y: (y + rad * ((Number(w.slice(-3)) % 501) / 500 - 0.5)) / 100,
    };
  }
  function compare(a, b) {
    const rows = [
      ["论文", a, b].map((p, i) => (!i ? p : esc(title(p)))),
      ["来源", badge(a), badge(b)],
      ["年份", a.year, b.year],
      ["参考文献", num(a.refs), num(b.refs)],
      ["快照被引", num(a.cites), num(b.cites)],
    ];
    if (a.live === b.live || (!a.live && !b.live))
      format(a).forEach(([key, v], i) => rows.push([key, v, format(b)[i][1]]));
    panel(
      "论文对照",
      table(["口径", "论文 A", "论文 B"], rows) +
        '<div class="actions"><button id="ca">查看 A</button><button id="cb">查看 B</button></div><p>库内和实时快照的观察截止日期不同。跨来源对照只列基础字段。</p>',
    );
    $("#ca").onclick = () => card(a);
    $("#cb").onclick = () => card(b);
  }
  const classics = map.lights.rows.map(({ p }) => ({
    ...project(p.giant),
    ...p,
  }));
  function instant(q) {
    const v = q
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\/doi.org\//, "");
    return classics.filter(
      (p) =>
        p.giant.alias.toLowerCase() === v ||
        p.doi?.toLowerCase() === v ||
        p.title.toLowerCase() === v ||
        p.w.toLowerCase() === v ||
        (p.giant.alias === "CRISPR" && v === "crispr-cas9"),
    );
  }
  $("#giants").onclick = () => {
    panel(
      t("Supergiants", "里程碑"),
      "<p>OpenAlex · " +
        map.lights.data.asof +
        "</p>" +
        classics
          .map(
            (p, i) =>
              '<button class="feedItem" data-tour="' +
              i +
              '"><small>' +
              esc(p.giant.alias) +
              " · " +
              p.year +
              " · " +
              num(p.cites) +
              " " +
              t("citations", "次引用") +
              "</small><strong>" +
              esc(p.title) +
              "</strong></button>",
          )
          .join(""),
    );
    document
      .querySelectorAll("[data-tour]")
      .forEach((b) => (b.onclick = () => card(classics[+b.dataset.tour])));
  };
  const api = knowledge({ gateway, project, marks, map, layout, card });
  let selection = 0;
  function card(p) {
    selection++;
    // Pivots from live results may resolve to a frozen landmark. Preserve
    // verified corpus records if this was a local diagnostic selection.
    const landmark = (p.giant || p.live) && classics.find((v) => v.w === p.w);
    if (landmark) {
      p = landmark;
      if (document.body.dataset.scope !== "global") $("#universe").click();
    }
    if (p.remoteOnly || p.star) {
      pick(p);
      return;
    }

    if (!p.live) setYear(p.year);
    map.fly(p);
    onPaper(p);
    const info = p.live
      ? "<p>参考篇数与历史同学科分布对照。作者 ID 覆盖限返回列表。引用速度按发表至今的日历年均摊。外部索引仅表示链接可用，无法推断专利或临床结局。</p>"
      : "<p>结构口径为闭图已识别角色，实质占比以全部来引边为分母。百分位越高排序越靠前。空值表示未覆盖或窗口未成熟。</p>" +
        line(
          "巩固 / 颠覆 / 全部来引",
          num(p.cons) + " / " + num(p.disrupt) + " / " + num(p.edges),
        ) +
        line("语义同辈校准比值", num(p.semantic)) +
        line(
          "理论三年漏选",
          p.blind == null
            ? "不在可评估组"
            : p.blind
              ? "落选后达到高耐力"
              : "未满足双条件",
        );
    panel(
      "论文体检",
      badge(p) +
        '<small class="kind">' +
        (p.giant
          ? esc(p.giant.alias) + " · " + map.lights.data.asof
          : p.live
            ? "全球开放文献实时评估"
            : "SciScope-AI 深度校准实测") +
        '</small><div id="identity"><h3>' +
        esc(title(p)) +
        '</h3><small>正在获取论文详情…</small></div><p id="verdict"></p><div class="actions"><button id="network" class="primary">展开知识星云</button><button id="png">导出 PNG</button><button id="twin">孪生对照</button></div><h3>语义同辈空间</h3><div id="semantic"></div><div id="near">正在匹配同辈…</div><h3>诊断依据</h3>' +
        (p.retracted ? '<p class="bad">撤稿记录已匹配</p>' : "") +
        (p.topic ? "<p>主题　" + esc(p.topic) + "</p>" : "") +
        line("参考文献 / 快照被引", num(p.refs) + " / " + num(p.cites)) +
        format(p)
          .map(([a, b]) => line(a, b))
          .join("") +
        '<div class="actions"><button id="pin">' +
        (pin && pin.w !== p.w ? "与已选对照" : "选作对照") +
        "</button></div>" +
        info +
        '<a target="_blank" rel="noopener noreferrer" href="https://openalex.org/' +
        encodeURIComponent(p.w) +
        '">' +
        "在 OpenAlex 查看" +
        " ↗</a>",
    );
    $("#identity").insertAdjacentHTML(
      "beforebegin",
      '<button id="copyLink">复制分享链接</button><input aria-label="分享链接" id="shareValue" readonly hidden>',
    );
    api.enrich(p, onPaper);
    $("#png").onclick = () => exportPng(p);
    $("#pin").onclick = () => {
      if (pin && pin.w !== p.w) {
        const a = pin;
        pin = null;
        compare(a, p);
      } else {
        pin = p;
        close();
        input.focus();
        toast("已保留本篇，可检索或点选另一篇");
      }
    };
    $("#twin").onclick = () => twin(p);
  }
  async function twin(p) {
    try {
      const real = window.fullAtlas && !p.live;
      const pool = real
        ? await gateway("api/twin?id=" + p.id)
        : marks.filter((q) => q.field === p.field && q.w !== p.w);
      const cost = (q) =>
        Math.abs((p.year ?? 2023) - q.year) * 500 +
        Math.abs((p.refs || 0) - q.refs);
      const b = pool.sort((a, b) => cost(a) - cost(b))[0];
      if (!b) return toast("该主题暂时没有可比论文");
      compare(p, b);
      $("article").insertAdjacentHTML(
        "afterbegin",
        "<p>" +
          (real
            ? "同学科同主题，按年份与参考长度近邻匹配。"
            : "从同学科地标中按年份与参考长度近邻匹配。") +
          "</p>",
      );
    } catch {
      toast("对照论文加载失败");
    }
  }
  async function pick(p) {
    const token = ++selection;
    try {
      const paper = p.remoteOnly
        ? await api.loadRemote(p)
        : await api.resolve(p);
      if (token === selection) card({ ...paper, boost: p.boost });
    } catch {
      if (token === selection) toast("未能读取这篇论文的书目信息，请稍后重试");
    }
  }
  $("#pair").onclick = () => {
    compare(...marks.slice(0, 2));
    $("article").insertAdjacentHTML(
      "afterbegin",
      "<p>左侧为撤稿记录匹配且早期高引的论文，右侧为三年落选后达到高耐力的理论主题代理。个案用于观察选拔差异。</p>",
    );
  };
  function result(rows, tips, remote = false) {
    box.hidden = false;
    box.innerHTML =
      (tips ? "<p><small>" + esc(tips) + "</small></p>" : "") +
      rows
        .map(
          (p, i) =>
            '<button data-pick="' +
            i +
            '"><b>' +
            esc(title(p)) +
            "</b>" +
            badge(p) +
            "<small>" +
            esc(
              [p.year, p.journal, p.authors || p.topic]
                .filter(Boolean)
                .join(" · "),
            ) +
            "</small></button>",
        )
        .join("") +
      (!remote
        ? '<button class="web" id="global">在 OpenAlex 全网查找 →</button><button id="author">按作者姓名查找 →</button>'
        : "");
    box
      .querySelectorAll("[data-pick]")
      .forEach((b) => (b.onclick = () => pick(rows[b.dataset.pick])));
    if (!remote) {
      $("#global").onclick = () => lookup(true);
      $("#author").onclick = () => lookup(true, true);
    }
  }
  async function lookup(remote = false, author = false) {
    const q = input.value.trim();
    clearTimeout(timer);
    const ticket = ++epoch;
    controller?.abort();
    if (!author && instant(q).length)
      return result(
        instant(q),
        t("Supergiants · OpenAlex snapshot", "里程碑 · OpenAlex 快照"),
        true,
      );
    if (q.length < 2) {
      result([], "请输入至少两个字符，按回车联网查找。");
      return;
    }
    controller = new AbortController();
    const signal = controller.signal,
      controllerLocal = controller,
      abort = setTimeout(() => controllerLocal.abort(), author ? 16000 : 9500);
    let local = [];
    try {
      local = window.fullAtlas
        ? await gateway("api/search?q=" + encodeURIComponent(q), signal)
        : book
            .filter((p) =>
              [p.w, p.doi, p.title, p.journal, p.topic, p.authors].some((s) =>
                s?.toLowerCase().includes(q.toLowerCase()),
              ),
            )
            .slice(0, 10);
      if (epoch !== ticket) return;
      if (!remote)
        return result(
          local,
          local.length
            ? "本地结果 · 点击定位"
            : "本地题录未命中，选择联网补查。",
        );
      result(local, "正在查询 OpenAlex…", true);
      const key = q
        .replace(/^https?:\/\/(?:dx\.)?doi.org\//i, "")
        .replace(/^https?:\/\/openalex.org\//i, "");
      const params = new URLSearchParams({
        per_page: "10",
        select:
          "id,title,doi,publication_year,cited_by_count,referenced_works_count,primary_topic,authorships,primary_location,ids",
      });
      if (author) {
        const names = await gateway(
          "https://api.openalex.org/authors?per_page=5&search=" +
            encodeURIComponent(key),
          signal,
        );
        const ids = names.results
          .map((a) => a.id.split("/").pop())
          .filter((a) => /^A\d+$/.test(a));
        if (!ids.length) throw Error("empty");
        params.set("filter", "author.id:" + ids.join("|"));
      } else if (/^10\.\d+\//.test(key)) params.set("filter", "doi:" + key);
      else if (/^W\d+$/i.test(key)) params.set("filter", "openalex:" + key);
      else if (/^A\d+$/i.test(key)) params.set("filter", "author.id:" + key);
      else params.set("search", key);
      const j = await gateway(
        "https://api.openalex.org/works?" + params,
        signal,
      );
      const live = j.results
        .filter((p) => /^https:\/\/openalex.org\/W\d+$/.test(p.id))
        .map(project);
      let matches =
        window.fullAtlas && live.length
          ? await gateway(
              "api/match?ids=" + live.map((p) => p.w).join(","),
              signal,
            )
          : marks;
      const merged = new Map(local.map((p) => [p.w, p]));
      for (const p of live) {
        const known = matches.find((a) => a.w === p.w);
        merged.set(
          p.w,
          known ? { ...known, title: p.title, authors: p.authors } : p,
        );
      }
      if (ticket === epoch)
        result(
          [...merged.values()],
          author
            ? "按同名作者匹配，请核对署名。"
            : live.length
              ? "已合并本地命中与全网结果。"
              : "全网未命中，试试完整 DOI。",
          true,
        );
    } catch {
      if (epoch === ticket)
        result(local, "全网未返回结果或暂不可用。可继续本地检索，或稍后重试。");
    } finally {
      clearTimeout(abort);
    }
  }
  input.oninput = () => {
    controller?.abort();
    epoch++;
    clearTimeout(timer);
    if (instant(input.value).length) return lookup();
    timer = setTimeout(() => lookup(), 170);
  };
  input.onfocus = () => {
    if (!input.value)
      result(
        [],
        window.fullAtlas
          ? "检索作品号、作者号、DOI、刊名、主题及已收录的题名。按回车将查询发送到 OpenAlex。"
          : "本地可查题名目录及精选地标。按回车将查询发送到 OpenAlex。",
      );
  };
  $("#form").onsubmit = (e) => {
    e.preventDefault();
    const found = instant(input.value);
    if (found.length) return card(found[0]);
    lookup(true);
  };
  const scholars = scholar({ map, project, card, gateway, classics });
  $("#baseline").onclick = async () => {
    const { pair } = await fetch("data/guides.json").then((r) => r.json());
    compare(...pair);
    $("h2").textContent = "起跑线反转";
    const [a, b] = pair;
    $("article").insertAdjacentHTML(
      "afterbegin",
      '<p id="guide">' +
        a.year +
        " 年 · " +
        esc(layout.labels[a.field]) +
        "。左侧论文的同辈五年引用预期为 " +
        num(a.prior) +
        "，右侧为 " +
        num(b.prior) +
        "。按三年原始引用左侧领先，结构校准后右侧领先。两个案例展示排序变化，不能单独归因于起跑线。</p>",
    );
  };
  return {
    pick,
    twin,
    feed: api.feed,
    classics,
    card,
    project,
    gateway,
    scholars,
    async openWork(w) {
      if (instant(w).length) return card(instant(w)[0]);
      const token = ++selection;
      try {
        const p = await api.byWork(w);
        if (token === selection) card(p);
      } catch {
        toast("暂时无法打开分享的论文");
      }
    },
  };
}
