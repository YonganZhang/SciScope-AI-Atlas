import { paperLinks } from "./scholar.js";
import { relations, orbitGraph } from "./teams.js";
import { zh } from "./locale.js";
import { saved, share, sync } from "./session.js";
import { $, esc, num, pct, panel, toast } from "./ui.js";
export const title = (p) =>
  p.title ||
  [p.topic || "论文题名暂缺", p.journal, p.year].filter(Boolean).join(" · ");
const work = (v) =>
  /^W\d{1,14}$/.test(v?.split("/").pop()) ? v.split("/").pop() : null;
const host = "https://api.openalex.org/works";
const brief =
  "id,title,publication_year,cited_by_count,referenced_works_count,primary_topic,primary_location,doi";
function decode(index) {
  const words = [];
  for (const [term, steps] of Object.entries(index || {}))
    for (const k of steps)
      if (Number.isInteger(k) && k >= 0 && k < 20000) words[k] = term;
  return words
    .join(" ")
    .replace(/([\u3400-\u9fff]) +(?=[\u3400-\u9fff])/g, "$1")
    .trim();
}
function link(url, label) {
  try {
    if (["https:", "http:"].includes(new URL(url).protocol))
      return (
        '<a rel="noopener noreferrer" target="_blank" href="' +
        esc(url) +
        '">' +
        esc(label) +
        " ↗</a>"
      );
  } catch {}
  return "";
}
function verdict(p) {
  if (!zh) {
    if (p.live)
      return (
        (p.giant ? "OpenAlex snapshot" : "Public metadata") +
        " · " +
        num(p.refs) +
        " references and " +
        num(p.cites) +
        " citations. No matched three-year trajectory is shown."
      );
    const rank = (v) => "top " + Math.max(0.01, 100 * (1 - v)).toFixed(2) + "%";
    return (
      (p.rank != null && p.adjust != null
        ? "Three-year citations placed this work in the " +
          rank(p.rank) +
          " of its cohort. After baseline and citation-structure adjustment it ranks in the " +
          rank(p.adjust) +
          "."
        : "A paired ranking is unavailable.") +
      (p.obs != null ? " Traceable channels: " + pct(p.obs) + "." : "") +
      (p.sub != null ? " Substantive share: " + pct(p.sub) + "." : "")
    );
  }
  if (p.giant)
    return (
      "OpenAlex 快照 · " +
      num(p.refs) +
      " 条参考文献，" +
      num(p.cites) +
      " 次引用。"
    );

  if (p.live)
    return (
      "实时记录显示 " +
      num(p.refs) +
      " 条参考文献、" +
      num(p.cites) +
      " 次引用。没有本库的同年跟踪数据，无法判定校准后升降。"
    );
  const top = (v) =>
    v > 0.99995 ? "前 0.01% 内" : "前 " + (100 * (1 - v)).toFixed(2) + "%";
  const rank =
    p.rank != null && p.adjust != null
      ? "三年被引在同年论文中排" +
        top(p.rank) +
        "，按同辈起点和引用结构校准后" +
        (p.rank === p.adjust ? "持平" : p.adjust > p.rank ? "上升至" : "降至") +
        top(p.adjust) +
        "。"
      : "三年排名与结构校准尚未同时覆盖这篇论文。";
  return (
    rank +
    (p.obs != null ? "可核验渠道占 " + pct(p.obs) + "。" : "") +
    (p.sub != null ? "闭图来引中有 " + pct(p.sub) + " 被判为实质角色。" : "")
  );
}
const store = new Map();
function memo(key, fn) {
  if (store.has(key)) return store.get(key);
  const value = fn().catch(() => {
    store.delete(key);
    return null;
  });
  store.set(key, value);
  if (store.size > 90) store.delete(store.keys().next().value);
  return value;
}
export function knowledge({ gateway, project, marks, map, layout, card }) {
  let serial = 0,
    peers,
    lookup;
  const request = async (path) => {
    const result = await gateway(path, AbortSignal.timeout(11000));
    if (result.unavailable) throw Error("offline");
    return result;
  };
  async function list(
    filter,
    sort = "cited_by_count:desc",
    page = 1,
    live = false,
  ) {
    const args = new URLSearchParams({
      filter,
      sort,
      page,
      select: brief,
      per_page: filter.startsWith("openalex:") ? 20 : 10,
    });
    const address = host + "?" + args;
    const fetchRows = () => request(address);
    const rows = (
      await (!live
        ? saved(
            "neighbors:" + address,
            () => request(address + (window.fullAtlas ? "&brief=1" : "")),
            (v) => v?.results?.length > 0,
          )
        : fetchRows())
    ).results;
    return rows.filter((r) => work(r.id)).map(project);
  }
  const doi = (v) => v?.toLowerCase().replace(/^https?:\/\/doi.org\//, "");
  const detail = (w, expected) =>
    memo(w, async () => {
      const d = await saved(
        "detail:" + w,
        () =>
          request(
            host +
              "/" +
              w +
              "?select=" +
              brief +
              ",authorships,abstract_inverted_index,related_works,referenced_works,open_access,topics",
          ),
        (v) =>
          !!v?.title &&
          (work(v.id) === w || (!!expected && doi(v.doi) === doi(expected))),
      );
      if (work(d.id) !== w && (!expected || doi(expected) !== doi(d.doi)))
        throw Error("identity");
      return d;
    });
  async function resolve(m) {
    if (m.star) {
      const data = await map.profile(m.w);
      if (!data) throw Error("profile");
      return { ...data, x: m.x, y: m.y };
    }
    if (m.w) return m;
    if (window.fullAtlas)
      return { ...(await request("api/paper?id=" + m.id)), x: m.x, y: m.y };
    lookup ??= fetch("data/works.bin")
      .then((r) => r.arrayBuffer())
      .then((b) => new Uint32Array(b));
    const arr = await lookup;
    let l = 0,
      r = arr.length / 3;
    while (l < r) {
      const k = (l + r) >> 1;
      if (arr[k * 3] < m.id) l = k + 1;
      else r = k;
    }
    if (arr[l * 3] !== m.id) throw Error();
    const w = "W" + (arr[l * 3 + 1] + 4294967296 * arr[l * 3 + 2]);
    const d = await detail(w);
    if (!d) throw Error();
    return { ...project(d), x: m.x, y: m.y, coreId: true };
  }
  map.hover(async (m) => {
    try {
      const p = await resolve(m);
      return p.title || (await detail(p.w, p.doi))?.title || title(p);
    } catch {
      return "未返回可用的题名";
    }
  });
  async function match(rows) {
    const out = [];
    for (let i = 0; i < rows.length; i += 15) {
      const part = rows.slice(i, i + 15);
      const known = window.fullAtlas
        ? await request("api/match?ids=" + part.map((v) => v.w).join(","))
        : marks;
      for (const p of part) {
        const m =
          known.find((q) => q.w === p.w) ||
          (!window.fullAtlas && (await map.profile(p.w)));
        out.push(m ? { ...m, title: p.title || m.title } : p);
      }
    }
    return out;
  }
  async function feed(zone, sort) {
    const field =
      zone.type === "fields"
        ? "field.id"
        : zone.type === "topics"
          ? "id"
          : "subfield.id";
    const token = ++serial;
    panel(
      zone.inView
        ? zh
          ? "全网最新与高引"
          : "Latest & most cited"
        : sort.startsWith("cited")
          ? "全网高引论文"
          : "全网最新论文",
      "<h3>" +
        esc(zone.name) +
        '</h3><div id="stream"></div><button id="more"></button>',
    );
    const box = $("#stream"),
      more = $("#more");
    let page = 1;
    async function next() {
      more.disabled = true;
      more.textContent = "正在读取 OpenAlex…";
      try {
        const rows = await match(
          zone.inView
            ? [
                ...new Map(
                  (
                    await Promise.all(
                      ["cited_by_count:desc", "publication_date:desc"].map(
                        (order) =>
                          list(
                            "primary_topic.id:" + zone.key,
                            order,
                            page,
                            true,
                          ).catch(() => []),
                      ),
                    )
                  )
                    .flat()
                    .map((q) => [q.w, q]),
                ).values(),
              ]
            : await list(
                "primary_topic." + field + ":" + zone.key,
                sort,
                page,
                true,
              ),
        );
        if (serial !== token || !box.isConnected) return;
        if (zone.inView && !rows.length) throw Error("unavailable");
        map.stream(rows, zone, page);
        for (const p of rows) {
          const b = document.createElement("button");
          b.className = "feedItem";
          b.innerHTML =
            "<strong>" +
            esc(title(p)) +
            "</strong><small>" +
            esc([p.year, p.journal, num(p.cites) + " 次引用"].join(" · ")) +
            "</small><small>" +
            (p.live ? "Live OpenAlex Estimate" : "Corpus Verified") +
            "</small>";
          b.onclick = () => card(p);
          box.append(b);
        }
        page++;
        more.disabled = rows.length < 10 || page > 30;
        more.textContent = more.disabled ? "已到当前列表末尾" : "加载下一页";
      } catch {
        more.disabled = false;
        more.textContent = "全网暂不可用，点击重试";
      }
    }
    more.onclick = next;
    next();
  }
  function renderGraph(p, groups) {
    const graph = $("#graph");
    graph.replaceChildren();
    const pivot = (m, x, y, kind, n, tag) => {
      const b = document.createElement("button");
      b.className = "node " + kind;
      b.style.left = x + "%";
      b.style.top = y + "%";
      b.innerHTML =
        "<i></i><small>" +
        esc(tag) +
        "</small><strong>" +
        esc(title(m)) +
        "</strong>";
      b.title = title(m);
      b.onclick =
        m.action ||
        (() => {
          if (kind !== "central") card(m);
        });
      graph.append(b);
      if (kind === "central") return;
      const edge = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "path",
      );
      edge.setAttribute(
        "d",
        "M50,44 Q" + (x / 2 + 25) + "," + (y - 5) + " " + x + "," + y,
      );
      edge.setAttribute("class", kind);
      const highlight = () =>
        edge.classList.toggle("lit", b.matches(":hover,:focus-visible"));
      b.onmouseenter = b.onmouseleave = b.onfocus = b.onblur = highlight;
      graph.firstChild.append(edge);
    };
    graph.innerHTML =
      '<svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none"></svg>';
    pivot(p, 50, 44, "central", 0, p.edge || "当前论文");
    groups.forEach((rows, i) =>
      rows.forEach((q, j) => {
        const x =
          i === 2 ? 50 + (j - (rows.length - 1) / 2) * 19 : i === 0 ? 15 : 85;
        const y =
          i === 2
            ? 84 + (j % 2 ? 5 : -5)
            : 41 + (j - (rows.length - 1) / 2) * 22;
        pivot(q, x, y, ["past", "future", "peer"][i], j, q.edge);
      }),
    );
    orbitGraph(graph);
  }
  function enrich(p, update) {
    const token = ++serial,
      root = $("#identity"),
      alive = () => root.isConnected && serial === token;
    root.dataset.work = p.w;
    $("#copyLink").onclick = share;
    const groups = [[], [], []];
    const views = relations({
      root,
      p,
      groups,
      request,
      project,
      card,
      paint: renderGraph,
    });
    const repaint = () => {
      if (alive()) views.repaint();
    };
    const graph = () => {
      document.body.classList.add("focused");
      repaint();
    };
    $("#network").onclick = () => {
      if (document.body.classList.toggle("focused")) {
        repaint();
        $("#network").textContent = "返回星图";
      } else $("#network").textContent = "展开知识星云";
    };
    graph();
    sync();
    $("#network").textContent = "返回星图";
    $("#verdict").textContent = verdict(p);
    async function hydrate() {
      const d = p.giant || (await detail(p.w, p.doi));
      if (!alive()) return;
      views.set(d);
      const source = d?.primary_location?.source;
      if (d) {
        if (p.live) {
          const latest = project(d);
          for (const k of [
            "coverage",
            "speed",
            "indexes",
            "refRank",
            "cites",
            "refs",
            "authors",
          ])
            if (latest[k] != null) p[k] = latest[k];
        }
        p.title = d.title || p.title;
        p.journal = source?.display_name || p.journal;
        p.doi = d.doi?.replace(/^https?:\/\/doi.org\//, "") || p.doi;
        p.authors =
          d.authorships
            ?.slice(0, 5)
            .map((a) => a.author?.display_name)
            .filter(Boolean)
            .join(", ") || p.authors;
      }
      const authors = (d?.authorships || [])
        .slice(0, 5)
        .map(
          (a) =>
            "<div>" +
            esc(a.author?.display_name || "署名未提供") +
            "<small>" +
            esc(
              [
                ...new Set([
                  ...(a.raw_affiliation_strings || []).slice(0, 1),
                  ...(a.institutions || []).map((i) => i.display_name),
                ]),
              ].join(" / ") || "机构未提供",
            ) +
            "</small></div>",
        )
        .join("");
      const abstract = decode(d?.abstract_inverted_index);
      const pub = source?.host_organization_name;
      root.innerHTML =
        "<h3>" +
        esc(title(p)) +
        "</h3><small>" +
        esc(
          [
            p.year,
            p.journal?.replace(/^(.+)\/\1$/, "$1"),
            pub || "出版商未提供",
          ]
            .filter(Boolean)
            .join(" · "),
        ) +
        '</small><div class="access">' +
        (p.doi ? link("https://doi.org/" + p.doi, "DOI · " + p.doi) : "") +
        link(
          d?.open_access?.oa_url || d?.primary_location?.pdf_url,
          "开放原文",
        ) +
        link("https://openalex.org/" + p.w, "OpenAlex") +
        '</div><details class="byline" open><summary>作者与机构 · 前五位</summary>' +
        (authors || esc(p.authors || "署名暂不可用")) +
        "</details>" +
        (abstract
          ? '<div class="abstract">' +
            esc(abstract) +
            '</div><button id="expand">展开摘要 ↓</button>'
          : "<small>" +
            (d ? "OpenAlex 未提供摘要" : "未能补全书目信息，保留现有记录") +
            "</small>");
      root.insertAdjacentHTML(
        "beforeend",
        paperLinks(p, d?.open_access?.oa_url || d?.primary_location?.pdf_url),
      );
      if ($("#expand"))
        $("#expand").onclick = (e) =>
          (e.target.textContent = $(".abstract").classList.toggle("all")
            ? "收起摘要 ↑"
            : "展开摘要 ↓");
      update(p);
      repaint();
      return d;
    }
    async function neighbors() {
      peers ??= fetch("data/peers.json").then((r) => r.json());
      const [d, data, adj] = await Promise.all([
        hydrate(),
        peers,
        !p.live && window.fullAtlas
          ? request("api/adjacent?id=" + p.id).catch(() => null)
          : null,
      ]);
      if (!alive()) return;
      const sample = data[p.w],
        topic = d?.primary_topic;
      const broad = layout.fields[p.field],
        special = topic?.display_name || p.topic;
      const shift = sample
        ? sample[2].filter(([w]) => data[w][3] !== sample[3]).length
        : null;
      $("#semantic").innerHTML =
        "<strong>" +
        esc(special || "未标注细分主题") +
        "</strong><p>" +
        esc(
          layout.labels[p.field] +
            " · " +
            (topic?.field?.display_name && topic.field.display_name !== broad
              ? "当前分类已变为 " + topic.field.display_name
              : topic?.field
                ? "当前分类与记录大类一致"
                : "未返回可比分类"),
        ) +
        "</p>" +
        (sample
          ? "SPECTER · 20,000 篇中，前五近邻有 " +
            shift +
            " 篇跨学科" +
            (p.semantic != null ? " · 校准比 " + num(p.semantic) : "")
          : "OpenAlex 关联与同主题候选");
      const refs = (d?.referenced_works || []).map(work).filter(Boolean);
      const related = (d?.related_works || [])
        .map(work)
        .filter((w) => w && w !== p.w);
      let local = sample
        ? sample[2].map(([w, v]) => ({
            w,
            id: data[w][0],
            title: data[w][1],
            edge: "余弦 " + v.toFixed(3),
          }))
        : [];
      const up = adj?.[0] || [],
        down = adj?.[1] || [];
      const ids = [
        ...new Set(
          [...up, ...down]
            .filter((v) => !v.title)
            .map((v) => v.w)
            .concat(
              refs.slice(0, 3 - up.length),
              sample ? [] : related.slice(0, 5),
            ),
        ),
      ].filter((w) => w !== p.w);
      const cached =
        p.giant?.alias === "ResNet" ? map.lights.data.resnet : null;
      const [pool, citing, same] = cached
        ? [
            [...cached.up, ...cached.peers].map(project),
            cached.down.map(project),
            [],
          ]
        : await Promise.all([
            ids.length ? list("openalex:" + ids.join("|")).catch(() => []) : [],
            !down.length && d ? list("cites:" + p.w).catch(() => []) : [],
            !sample && topic?.id
              ? list("primary_topic.id:" + topic.id.split("/").pop()).catch(
                  () => [],
                )
              : [],
          ]);
      if (!alive()) return;
      const all = cached
        ? [...pool, ...citing]
        : await match([...pool, ...citing, ...same, ...local]);
      if (!alive()) return;
      const find = (w) => all.find((q) => q.w === w);
      const tag = (rows, key) =>
        rows.filter(Boolean).map((q) => ({
          ...q,
          title:
            q.title ||
            find(q.w)?.title ||
            (q.doi ? pool.find((r) => doi(r.doi) === doi(q.doi))?.title : null),
          edge: key,
        }));
      groups[0] = tag(
        [
          ...up,
          ...refs
            .filter((w) => !up.some((v) => v.w === w))
            .map(find)
            .filter(Boolean),
        ].slice(0, 3),
        "参考文献",
      );
      groups[1] = down.length
        ? tag(down, "实质施引 · 拓扑")
        : tag(citing.map((q) => find(q.w)).slice(0, 3), "施引 · 角色未知");
      if (sample) {
        groups[2] = local.map((v) => ({
          ...v,
          ...find(v.w),
          edge: v.edge,
          stub: !find(v.w),
        }));
      } else {
        const unique = new Map();
        for (const q of [...related.map(find), ...same.map((v) => find(v.w))])
          if (q && q.w !== p.w && !unique.has(q.w))
            unique.set(q.w, {
              ...q,
              edge: related.includes(q.w) ? "关联论文" : "同主题",
            });
        groups[2] = [...unique.values()].slice(0, 5);
      }
      for (const rows of groups)
        for (const q of rows)
          if (q.stub) {
            delete q.stub;
            q.remoteOnly = true;
          }
      $("#near").replaceChildren();
      for (const q of groups[2]) {
        const b = document.createElement("button");
        b.className = "feedItem";
        b.innerHTML = "<small>" + esc(q.edge) + "</small>" + esc(title(q));
        b.onclick = () => card(q);
        $("#near").append(b);
      }
      if (!groups[2].length) $("#near").textContent = "暂未获得可核验的同辈";
      repaint();
    }
    neighbors().catch(() => {
      if (alive()) $("#near").textContent = "当前无法加载邻域，请稍后重试。";
    });
  }
  return {
    feed,
    enrich,
    resolve,
    async byWork(w) {
      const local = marks.find((m) => m.w === w) || (await map.profile(w));
      if (local) return local;
      if (window.fullAtlas) {
        const rows = await request("api/match?ids=" + w);
        if (rows.length) return rows[0];
      }
      return this.loadRemote({ w });
    },
    async loadRemote(m) {
      const r = await detail(m.w);
      if (!r) throw Error();
      return project(r);
    },
  };
}
