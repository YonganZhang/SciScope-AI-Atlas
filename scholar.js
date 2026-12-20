import { $, esc, panel, num, pct } from "./ui.js";
import { t } from "./locale.js";

const normalize = (s) =>
  (s || "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
const doi = (s) =>
  s
    ?.match(/10\.\d{4,9}\/[^\s"{}<>]+/i)?.[0]
    .replace(/[.,;]+$/, "")
    .toLowerCase();
const orcidPattern =
  /^(?:https?:\/\/orcid\.org\/)?(\d{4}-\d{4}-\d{4}-\d{3}[0-9X])$/i;
const key = (w) => w?.split("/").pop();
const host = "https://api.openalex.org/";
const brief =
  "id,title,doi,publication_year,cited_by_count,primary_topic,referenced_works_count";
function link(url, title) {
  return (
    '<a target="_blank" rel="noopener noreferrer" href="' +
    esc(url) +
    '">' +
    esc(title) +
    " ↗</a>"
  );
}
export function paperLinks(p, url) {
  const query = encodeURIComponent(p.title || p.doi || p.w);
  return (
    '<div class="bridges">' +
    link("https://scholar.google.com/scholar?q=" + query, "Google Scholar") +
    link(
      "https://www.semanticscholar.org/search?q=" +
        encodeURIComponent(p.doi || p.title || p.w),
      "Semantic Scholar",
    ) +
    link("https://openalex.org/" + encodeURIComponent(p.w), "OpenAlex") +
    (/^https?:\/\//i.test(url) ? link(url, "PDF / OA") : "") +
    "</div>"
  );
}
export function authorLinks(name, orcid) {
  const id = orcid?.match(orcidPattern)?.[1];
  return (
    '<div class="bridges">' +
    link(
      "https://scholar.google.com/citations?view_op=search_authors&mauthors=" +
        encodeURIComponent(name),
      t("Google Scholar Profile search", "Google Scholar 学者检索"),
    ) +
    (id ? link("https://orcid.org/" + id, "ORCID") : "") +
    "</div>"
  );
}
// Only explicit title and DOI fields may leave the parser. Skip notes, abstracts and URLs.
export function parseWorks(text) {
  const records = [];
  if (!text.includes("@")) {
    for (const token of text.split(/[\s,;]+/)) {
      if (
        /^(?:(?:https?:\/\/(?:dx\.)?doi\.org\/)|doi:)?10\.\d{4,9}\//i.test(
          token,
        )
      )
        records.push({ doi: doi(token) });
    }
  } else {
    // Tokenize top-level fields only. Never match a nested DOI or title in a note.
    const entry = /@([a-z]+)\s*([{(])/gi;
    for (let start; (start = entry.exec(text));) {
      const end = start[2] === "{" ? "}" : ")";
      let depth = 0,
        quoted = false,
        begin = entry.lastIndex;
      const record = {};
      for (let i = begin; i < text.length; i++) {
        const ch = text[i];
        if (ch === "\\") {
          i++;
          continue;
        }
        if (ch === '"' && !depth) quoted = !quoted;
        if (quoted) continue;
        if (ch === "{") {
          depth++;
          continue;
        }
        if (ch === "}" && depth) {
          depth--;
          continue;
        }
        if (depth || (ch !== "," && ch !== end)) continue;
        const m =
          /^\s*(doi|title)\s*=\s*(?:\{([\s\S]*)\}|"([\s\S]*)")\s*$/i.exec(
            text.slice(begin, i),
          );
        if (m) {
          const value = (m[2] ?? m[3])
            .replace(/[{}]/g, "")
            .replace(/\s+/g, " ")
            .trim();
          if (m[1].toLowerCase() === "doi") record.doi = doi(value);
          else record.title = value;
        }
        begin = i + 1;
        if (ch === end) {
          if (!/^(comment|preamble|string)$/i.test(start[1]))
            records.push(record);
          entry.lastIndex = begin;
          break;
        }
      }
      if (depth || quoted) break;
    }
  }
  const unique = new Map();
  for (const r of records)
    if (r.doi || r.title) unique.set(r.doi || normalize(r.title), r);
  return [...unique.values()];
}

const cache = new Map();
export async function calibration(work) {
  const id = Number(work.w.slice(1)),
    block = id % 64,
    value = Math.floor(id / 64);
  if (!cache.has(block))
    cache.set(
      block,
      fetch("data/cal-" + block + ".bin")
        .then(async (r) => {
          if (!r.ok) throw Error("shard");
          return new DataView(await r.arrayBuffer());
        })
        .catch((e) => {
          cache.delete(block);
          throw e;
        }),
    );
  const data = await cache.get(block);
  let l = 0,
    r = data.byteLength / 8;
  while (l < r) {
    const m = (l + r) >> 1;
    if (data.getUint32(m * 8, true) < value) l = m + 1;
    else r = m;
  }
  if (l * 8 === data.byteLength || data.getUint32(l * 8, true) !== value)
    return { verified: false };
  const rank = (k) => {
    const n = data.getUint16(l * 8 + k, true);
    return n === 65535 ? null : n / 65534;
  };
  return { verified: true, rank: rank(4), adjust: rank(6) };
}
function download(label, rows) {
  const c = document.createElement("canvas");
  c.width = 1500;
  c.height = 980;
  const g = c.getContext("2d");
  g.fillStyle = "#10141e";
  g.fillRect(0, 0, c.width, c.height);
  const draw = (s, x, y, size, w = 1220, color = "#f4f4f6") => {
    g.font = size + "px Arial,sans-serif";
    g.fillStyle = color;
    g.fillText(s, x, y, w);
  };
  draw(
    "SciScope-AI   /   " + t("Scholar constellation", "学者星图"),
    76,
    85,
    32,
    1200,
    "#efbd77",
  );
  draw(label, 76, 180, 62);
  draw(
    num(rows.length) +
      t(
        " works · Up to ten most cited · OpenAlex snapshot + corpus ranks",
        " 篇 · 展示被引前十 · OpenAlex 与本库排名",
      ),
    76,
    244,
    26,
  );
  draw(t("Paper", "论文"), 76, 334, 26);
  draw(t("Citations", "被引"), 955, 334, 26);
  draw(t("Raw → adjusted percentile", "原始 → 校准百分位"), 1130, 334, 25, 320);
  [...rows]
    .sort((a, b) => b.cites - a.cites)
    .slice(0, 10)
    .forEach((p, i) => {
      const y = 405 + 55 * i;
      draw(p.title, 76, y, 26, 830);
      draw(num(p.cites), 955, y, 26, 150);
      draw(pct(p.rank) + " → " + pct(p.adjust), 1130, y, 26, 310, "#95ded0");
    });
  const a = document.createElement("a");
  a.href = c.toDataURL();
  a.download = "SciScope-Scholar.png";
  a.click();
}

export function scholar({ map, project, card, gateway, classics }) {
  const title = t("My Scholar Constellation", "个人学者星图");
  const query = async (path, args) => {
    const r = await gateway(
      host + path + "?" + new URLSearchParams(args),
      AbortSignal.timeout(15000),
    );
    if (r.unavailable) throw Error("offline");
    return r;
  };
  async function report(
    label,
    papers,
    warning = "",
    owner = null,
    signal = null,
  ) {
    const rows = [
      ...new Map(
        papers
          .map((p) => ({ ...p }))
          .filter((p) => /^W\d+$/.test(p.w))
          .map((p) => [p.w, p]),
      ).values(),
    ].sort((a, b) => a.year - b.year);
    if (!rows.length) {
      if (owner)
        owner.textContent = t(
          "No verified matches. Check the input or try again.",
          "没有核实到匹配记录，请检查输入或重试。",
        );
      return;
    }
    for (let start = 0; start < rows.length; start += 24) {
      if (owner && (!owner.isConnected || $("#drawer").hidden)) return;
      await Promise.all(
        rows
          .slice(start, start + 24)
          .map(async (p) =>
            Object.assign(
              p,
              await calibration(p).catch(() => ({ failed: true })),
            ),
          ),
      );
    }
    if (owner && (!owner.isConnected || $("#drawer").hidden)) return;
    for (const p of rows) {
      if (p.giant) continue;
      const zone =
        map.fields.byKey[p.topicKey] ||
        map.fields.regions.find(
          (a) => a.type === "topics" && a.name === p.topic,
        );
      if (zone) {
        p.x = 0.83 * zone.x + 0.17 * p.x;
        p.y = 0.83 * zone.y + 0.17 * p.y;
      }
    }
    if (signal) {
      signal.throwIfAborted();
      return { label, rows, warning };
    }
    const paired = rows.filter((p) => p.adjust != null && p.rank != null);
    const average = (k) =>
      paired.length
        ? pct(paired.reduce((s, p) => s + p[k], 0) / paired.length)
        : "—";
    if (document.body.dataset.scope !== "global") $("#universe").click();
    if (document.body.dataset.dim === "2") $("#orbit").click();
    panel(
      title,
      '<div id="scholarReport"><small>OpenAlex · SciScope-AI</small><h3>' +
        esc(label) +
        '</h3><div class="counts">' +
        [
          [num(rows.length), t("Works", "作品")],
          [
            num(rows.reduce((s, p) => s + (p.cites || 0), 0)),
            t("Citations", "总被引"),
          ],
          [rows.filter((p) => p.verified).length, t("In corpus", "库内命中")],
        ]
          .map(([v, k]) => "<div><b>" + v + "</b>" + k + "</div>")
          .join("") +
        "</div><p>" +
        t(
          "Mean raw → adjusted three-year percentile",
          "三年原始 → 校准平均百分位",
        ) +
        " · n = " +
        paired.length +
        "<br><strong>" +
        average("rank") +
        " → " +
        average("adjust") +
        "</strong></p><small>" +
        t(
          "Gold trail follows publication years. Citation counts are snapshots. Missing ranks are excluded.",
          "金色轨迹按发表年份连接。被引为快照，缺失排名不计入均值。",
        ) +
        " " +
        esc(warning) +
        (rows.some((p) => p.failed)
          ? t(" Some rank files were unavailable.", "部分排名未能读取。")
          : "") +
        '</small><div class="actions"><button class="primary" id="scholarPng">' +
        t("Export PNG", "导出 PNG") +
        '</button><button id="again">' +
        t("Import more", "重新导入") +
        '</button></div><div id="scholarPapers"></div></div>',
    );
    map.trail(rows);
    $("#scholarPng").onclick = () => download(label, rows);
    $("#again").onclick = () => open();
    for (const p of [...rows].reverse()) {
      const b = document.createElement("button");
      b.className = "feedItem";
      b.innerHTML =
        "<small>" +
        esc(p.year || "—") +
        " · " +
        num(p.cites) +
        t(" citations", " 次引用") +
        " · " +
        (p.verified ? "Corpus Verified" : "OpenAlex") +
        " · " +
        pct(p.rank) +
        " → " +
        pct(p.adjust) +
        "</small>" +
        esc(p.title);
      b.onclick = () => card(p);
      $("#scholarPapers").append(b);
    }
  }
  function open(guide = null) {
    if (!guide) {
      panel(
        title,
        '<div id="importer"><h3>' +
          t("Find a researcher", "查找学者") +
          '</h3><input id="scholarId" placeholder="' +
          t(
            "Name, OpenAlex author ID or ORCID",
            "姓名、OpenAlex 作者号或 ORCID",
          ) +
          '"><button id="syncAuthor">' +
          t("Find public works", "查找公开作品") +
          "</button><h3>Google Scholar · BibTeX / DOI</h3><p>" +
          t(
            "1. Select works in Google Scholar and export BibTeX. 2. Paste the entries or a DOI list below.",
            "1. 在 Google Scholar 勾选论文，导出 BibTeX。2. 粘贴条目或 DOI 列表。",
          ) +
          '</p><textarea id="bib" rows="5" spellcheck="false" placeholder="@article{…}"></textarea><small>' +
          t(
            "Parsed on this device. Matching sends only DOIs or titles to the catalogue and OpenAlex. No Google account access.",
            "本机解析。匹配时只查询 DOI 或题名，不访问 Google 账号。",
          ) +
          '</small><button id="importWorks">' +
          t("Match & project", "匹配并投影") +
          '</button><div id="feedback" role="status"></div></div>',
      );
    }
    const owner = guide ? document.createElement("span") : $("#feedback");
    let ticket = 0;
    function run(fn) {
      const id = ++ticket;
      const current = () =>
        owner.isConnected && !$("#drawer").hidden && ticket === id;
      owner.textContent = t("Looking up public metadata…", "正在核对公开题录…");
      fn(current).catch(() => {
        if (current())
          owner.textContent = t(
            "Lookup unavailable. Check the identifier or try later.",
            "查询不可用，请检查标识符或稍后重试。",
          );
      });
    }
    async function author(q, current) {
      const id = q.replace(/^https?:\/\/openalex\.org\//i, "");
      const orcid = q.match(orcidPattern)?.[1]?.toUpperCase();
      if (orcid) {
        const r = await fetch(
          "https://pub.orcid.org/v3.0/" + orcid + "/works",
          {
            headers: { Accept: "application/json" },
            signal: AbortSignal.timeout(18000),
          },
        );
        if (!r.ok) throw Error("ORCID");
        const groups = (await r.json()).group;
        const records = groups.map((g) => {
          const w = g["work-summary"]?.[0];
          return {
            title: w?.title?.title?.value,
            doi: doi(
              (g["external-ids"]?.["external-id"] || []).find(
                (x) => x["external-id-type"] === "doi",
              )?.["external-id-value"],
            ),
          };
        });
        return match(records, current, "ORCID · " + orcid);
      }
      if (!/^A\d+$/i.test(id)) {
        if (q.length < 2) throw Error();
        const list = await query("authors", {
          search: q,
          select: "id,display_name,works_count",
          per_page: 5,
        });
        if (!current()) return;
        if (guide) {
          const exact = list.results.filter(
            (x) => normalize(x.display_name) === normalize(q),
          );
          if (exact.length !== 1 || !/^A[0-9]+$/.test(key(exact[0].id)))
            return null;
          return author(key(exact[0].id), current);
        }
        owner.textContent = list.results?.length
          ? t("Choose an author", "选择学者")
          : t("No author found.", "未找到匹配学者。");
        for (const row of list.results) {
          const b = document.createElement("button");
          b.textContent = row.display_name + " · " + key(row.id);
          b.onclick = () => run((check) => author(key(row.id), check));
          owner.append(b);
        }
        return;
      }
      let cursor = "*",
        total,
        partial = false,
        name = id;
      const seen = new Set();
      const papers = [];
      try {
        do {
          if (seen.has(cursor)) {
            partial = true;
            break;
          }
          seen.add(cursor);
          const page = await query("works", {
            filter: "authorships.author.id:" + id.toUpperCase(),
            select: brief,
            per_page: 100,
            cursor,
          });
          if (!current()) return;
          total = page.meta?.count;
          const rows = page.results;
          papers.push(...rows.map(project));
          owner.textContent = papers.length + " / " + (total ?? "…");
          if (
            !rows.length ||
            !page.meta?.next_cursor ||
            page.meta.next_cursor === cursor
          )
            break;
          cursor = page.meta.next_cursor;
        } while (papers.length < total);
      } catch {
        partial = true;
      }
      if (!papers.length) throw Error();
      if (current())
        return await report(
          name,
          papers,
          partial || papers.length < total
            ? t("Partial results.", "仅部分结果。")
            : "",
          guide ? null : owner,
          guide?.signal,
        );
    }
    async function match(records, current, label) {
      const rows = [],
        pending = [];
      let failures = 0,
        incomplete = false;
      // Query public identifiers in short batches. Keep candidate sets separate
      // and accept a record only when its DOI matches exactly once.
      async function flush() {
        if (!pending.length || !current()) return;
        const batch = pending.splice(0);
        try {
          const list = await query("works", {
            filter: "doi:" + batch.map((r) => r.doi).join("|"),
            select: brief,
            per_page: 10,
          });
          for (const item of batch) {
            const hits = list.results.filter((p) => doi(p.doi) === item.doi);
            if (hits.length === 1) rows.push(project(hits[0]));
          }
          failures = 0;
        } catch {
          failures++;
          incomplete = true;
        }
      }
      for (const [i, r] of records.entries()) {
        if (!current()) return;
        owner.textContent = i + 1 + " / " + records.length;
        const same = (p) =>
          r.doi
            ? doi(p.doi) === r.doi
            : r.title && normalize(p.title) === normalize(r.title);
        const found = classics.find(same);
        if (found) {
          rows.push({ ...found });
          continue;
        }
        if (!r.title && !r.doi) continue;
        try {
          if (window.fullAtlas && r.doi) {
            const local = await gateway(
              "api/search?q=" + encodeURIComponent(r.doi),
              AbortSignal.timeout(8000),
            );
            const hit = local.find(same);
            if (hit) {
              rows.push({ ...hit, title: hit.title || r.title || hit.doi });
              continue;
            }
          }
          if (r.doi) {
            if (
              pending.length >= 10 ||
              encodeURIComponent(
                pending.map((x) => x.doi).join("|") + "|" + r.doi,
              ).length > 740
            )
              await flush();
            if (failures >= 3 || !current()) break;
            pending.push(r);
            continue;
          }
          const list = await query("works", {
            search: r.title,
            select: brief,
            per_page: 10,
          });
          const hits = list.results.filter(same);
          if (hits.length === 1) rows.push(project(hits[0]));
          failures = 0;
        } catch {
          incomplete = true;
          if (++failures >= 3) break;
        }
      }
      await flush();
      if (current())
        return await report(
          label,
          rows,
          t("Matched ", "已匹配 ") +
            rows.length +
            " / " +
            records.length +
            (incomplete ? t(" · Lookup incomplete.", " · 部分查询失败。") : ""),
          guide ? null : owner,
          guide?.signal,
        );
    }
    if (guide) return author(guide.q, () => !guide.signal.aborted);
    $("#syncAuthor").onclick = () =>
      run((check) => author($("#scholarId").value.trim(), check));
    $("#importWorks").onclick = () =>
      run((check) =>
        match(
          parseWorks($("#bib").value),
          check,
          t("Imported works", "导入作品"),
        ),
      );
  }
  document.addEventListener("atlas-project", (e) =>
    report(e.detail.name, e.detail.papers, "", e.detail.owner),
  );
  $("#mine").onclick = () => open();
  new MutationObserver(() => {
    if ($("#drawer").hidden || !$("#scholarReport")) map.trail([]);
  }).observe($("#drawer"), {
    attributes: true,
    attributeFilter: ["hidden"],
    childList: true,
    subtree: true,
  });
  return (q, signal) => open({ q, signal });
}
