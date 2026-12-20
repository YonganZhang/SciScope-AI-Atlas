import { t } from "./locale.js";
import { $, pct, num } from "./ui.js";
import { rankProfiles } from "./lab.js";
import { calibration } from "./scholar.js";

const supported = "supported",
  uncertain = "uncertain",
  absent = "not_covered";
const validWork = (w) => typeof w === "string" && /^W\d{1,14}$/.test(w);
const str = (x) =>
  typeof x === "string" && x.trim().length > 0 && x.length <= 240;
const work = (x) => str(x) && (validWork(x) || x === "peak");
const evidence = (source, status, text) => ({ source, status, text });
const miss = (source, reason, status = absent) => ({
  claims: [evidence(source, status, reason)],
  stop: true,
});
const spec = (name, schema, execute) =>
  Object.freeze({
    name,
    version: 1,
    schema: Object.freeze(schema),
    mode: Object.freeze(["static", "full"]),
    execute,
  });
const select =
  "id,title,doi,publication_year,cited_by_count,primary_topic,referenced_works_count";
const doiOf = (s) =>
  s?.toLowerCase().replace(/^https?:\/\/(dx\.)?doi\.org\//, "");
const aliases = (q) =>
  /\bresnet\b|何凯明|kaiming he|残差网络/i.test(q)
    ? "ResNet"
    : /\btransformer\b|attention is all you need/i.test(q)
      ? "Transformer"
      : "";
const highest = /最高|最多|最高引|top.cited|most.cited|highest.cited/i;
const doiIn = (q) =>
  q
    .match(/10\.\d{4,9}\/[^\s,，。？?;；|]+/i)?.[0]
    .replace(/\.$/, "")
    .toLowerCase();
const ref = (w) => "OpenAlex · " + w;
async function lookup({ query, field }, c) {
  const doi = doiIn(query);
  const world = !doi && highest.test(query) && !field;
  let p = c.actions.classics.find((x) =>
    doi
      ? doiOf(x.doi) === doi
      : x.giant.alias.toLowerCase() === (aliases(query) || query).toLowerCase(),
  );
  const claims = [];
  if (world) {
    try {
      const list = await c.works({ sort: "cited_by_count:desc", per_page: 5 });
      const a = list[0];
      if (
        !a?.title ||
        !validWork(a.id?.split("/").pop()) ||
        !Number.isInteger(a.cited_by_count) ||
        a.cited_by_count <= 0 ||
        list.some((d) => d.cited_by_count > a.cited_by_count)
      )
        throw Error();
      claims.push(
        evidence(
          "OpenAlex · cited_by_count:desc · " + a.id.split("/").pop(),
          supported,
          t("First in the live global results", "全网实时返回首位") +
            " · " +
            a.title +
            " (" +
            a.publication_year +
            ") · " +
            num(a.cited_by_count),
        ),
      );
    } catch {
      claims.push(
        evidence(
          "OpenAlex · cited_by_count:desc",
          uncertain,
          t(
            "Live ranking unavailable. Global leader unconfirmed.",
            "实时榜未返回，全球首位未核实。",
          ),
        ),
      );
    }
    claims.push(
      evidence(
        "Historical context",
        uncertain,
        t(
          "Lowry et al. (1951) is a historical example. The camera follows the AI landmark ResNet, not a verified all-time winner.",
          "Lowry 等（1951）是历史高引案例。镜头定位 AI 地标 ResNet，未将其认定为全球第一。",
        ),
      ),
    );
  }
  if ((world || field) && !p)
    p = c.actions.classics.find((x) => x.giant.alias === "ResNet");
  if (
    (world || field) &&
    p?.giant.alias === "ResNet" &&
    c.actions.classics.every((x) => x.cites <= p.cites)
  )
    claims.push(
      evidence(
        "OpenAlex · landmarks",
        supported,
        t(
          "ResNet leads this curated set of ",
          "ResNet 在精选地标中被引最高，共 ",
        ) +
          c.actions.classics.length +
          t(" landmarks.", " 篇。"),
      ),
    );
  if (doi && !p) {
    p = c.marks.find((m) => doiOf(m.doi) === doi);
    if (!p && window.fullAtlas) {
      const matches = (
        await c.actions.gateway(
          "api/search?q=" + encodeURIComponent(doi),
          c.signal,
        )
      ).filter((q) => doiOf(q.doi) === doi);
      if (matches.length === 1) p = matches[0];
    }
    if (!p) {
      const items = await c.works({ filter: "doi:" + doi });
      const hits = items.filter(
        (x) => doiOf(x.doi) === doi && validWork(x.id?.split("/").pop()),
      );
      if (hits.length !== 1)
        return {
          ...miss(
            "DOI",
            items.length
              ? t("Conflicting or ambiguous DOI", "DOI 冲突或不唯一")
              : t("DOI not found", "未找到 DOI"),
            items.length ? uncertain : absent,
          ),
          identity: items.length && !hits.length ? "contradicted" : "uncertain",
        };
      p = c.actions.project(hits[0]);
    }
  }
  if (!p || !validWork(p.w))
    return miss(
      "Atlas",
      t(
        "No verified match. Try a DOI or a landmark.",
        "没有可验证的匹配，请输入 DOI 或地标名。",
      ),
    );
  const local = await c.map.profile(p.w);
  if (local && local.w === p.w)
    p = { ...p, ...local, x: p.x, y: p.y, live: false };
  else if (p.live) {
    const values = await calibration(p).catch(() => null);
    if (values?.verified && window.fullAtlas) {
      const [row] = await c.actions.gateway("api/match?ids=" + p.w, c.signal);
      if (row?.w === p.w)
        p = { ...p, ...row, x: p.x, y: p.y, title: p.title, live: false };
    } else if (values?.verified) p = { ...p, ...values };
  }
  c.records.set(p.w, p);
  claims.push(
    evidence(
      ref(p.w),
      supported,
      (p.giant ? t("Frozen landmark", "冻结地标") : t("Work", "论文")) +
        " · " +
        (p.title || p.doi) +
        " · " +
        p.year +
        " · " +
        num(p.cites) +
        t(" citations", " 次被引"),
    ),
  );
  return { claims, id: p.w };
}
function ports(p) {
  const local = !p.live,
    missing = t("Unavailable", "未覆盖");
  const labels = [
    t("Baseline", "上游基线"),
    t("Channels", "渠道可见"),
    t("Contribution", "下游贡献"),
    t("Peers & trade-offs", "同辈与治理"),
  ];
  const rows = [
    [
      num(p.refs) +
        t(" references", " 条参考") +
        " · " +
        t("expected", "预期") +
        " " +
        num(p.prior) +
        (p.refRank != null
          ? " · " + t("field percentile ", "领域百分位 ") + pct(p.refRank)
          : ""),
      p.prior,
    ],
    [
      t("Traceable ", "渠道可观测 ") +
        pct(p.obs) +
        (p.coverage != null
          ? " · " + t("author IDs ", "作者标识 ") + pct(p.coverage)
          : ""),
      p.obs,
    ],
    [
      t("Consolidating / disruptive ", "巩固 / 颠覆 ") +
        num(p.cons) +
        " / " +
        num(p.disrupt) +
        " · " +
        t("substantive ", "实质 ") +
        pct(p.sub) +
        " · " +
        t("years 6–10 ", "第 6–10 年 ") +
        (p.year <= 2013 && p.independent > 0 && p.late != null
          ? pct(p.late / p.independent)
          : missing),
      p.sub,
    ],
    [
      (p.topic || p.giant?.primary_topic?.display_name || missing) +
        " · " +
        t("semantic ratio ", "语义比值 ") +
        num(p.semantic),
      p.semantic,
    ],
  ];
  return rows.map(([text, value], i) => ({
    label: labels[i],
    text,
    status:
      value != null && local
        ? supported
        : i === 0 && p.refs != null
          ? uncertain
          : absent,
  }));
}
function diagnose({ work }, c) {
  const p = c.get(work),
    rows = ports(p);
  const source =
    p.live && !p.verified
      ? p.giant
        ? "OpenAlex snapshot"
        : "Live OpenAlex Estimate"
      : "Corpus Verified";
  return {
    id: work,
    table: [rows],
    claims: [
      evidence(
        source + " · " + work,
        p.live && !p.verified ? uncertain : supported,
        t("Three-year percentile → adjusted", "三年百分位 → 校准后") +
          "  " +
          pct(p.rank) +
          " → " +
          pct(p.adjust) +
          (p.live
            ? t(". Closed-graph roles unavailable.", "。无闭图角色观测。")
            : ""),
      ),
      evidence(
        "SciScope-StressBench",
        supported,
        t(
          "Read transfer, gaming resistance and geographic coverage separately. Dashes mark missing observations.",
          "转化、抗操纵和地区覆盖应分别判断。横线表示缺失观测。",
        ),
      ),
    ],
  };
}
function drive({ target, elevation_mode = 0, dim = 3, year, graph_tab }, c) {
  const peak = target === "peak";
  c.prepare(year ?? 2023, peak && year != null);
  const p = peak ? c.map.peak(elevation_mode, year ?? 2023) : c.get(target);
  if (dim === 3 && $("#orbit").disabled)
    return miss("WebGL2", t("3D unavailable", "三维视图不可用"));
  $('[data-height="' + elevation_mode + '"]').click();
  if (dim === 2) $("#flat").click();
  if (graph_tab != null && !peak) {
    c.actions.card(p);
    $('[data-view="' + graph_tab + '"]')?.click();
  } else c.map.guide([p]);
  return {
    claims: [
      evidence(
        peak ? "terrain.bin · " + (year ?? 2023) : "Atlas · " + target,
        supported,
        peak
          ? t("Highest grid cell near ", "最高网格邻近 ") +
              p.title +
              t(
                ". Smoothed core output, not a field ranking.",
                "。按平滑后的核心观测定位，不代表学科排名。",
              )
          : t("Located ", "已定位 ") + (p.giant?.alias || p.title || p.doi),
      ),
    ],
    graph: graph_tab != null,
  };
}
function compare({ work_a, work_b }, c) {
  const a = c.get(work_a),
    b = c.get(work_b);
  if (a.w === b.w) throw Error();
  c.prepare(2023, false);
  c.map.guide([a, b]);
  return {
    claims: [a, b].map((p) =>
      evidence(
        ref(p.w),
        p.live ? uncertain : supported,
        (p.giant?.alias || p.title || p.doi) +
          " · " +
          num(p.cites) +
          t(" citations · raw → adjusted ", " 次被引 · 原始 → 校准 ") +
          pct(p.rank) +
          " → " +
          pct(p.adjust),
      ),
    ),
    table: [ports(a), ports(b)],
    heads: [a, b].map((p) => p.giant?.alias || p.doi || p.title),
  };
}
async function project({ name_or_orcid }, c) {
  const result = await c.actions.scholars(name_or_orcid, c.signal);
  if (!result?.rows.length)
    return miss(
      "OpenAlex / ORCID",
      t(
        "No verified works. Resolve names in Scholar & GS Import.",
        "未匹配作品。请在学者导入中核对同名候选。",
      ),
      uncertain,
    );
  const { rows, label, warning } = result;
  c.prepare(2023, false);
  c.map.guide(rows, true);
  const counts = new Map();
  for (const p of rows)
    if (p.topicKey) counts.set(p.topicKey, (counts.get(p.topicKey) || 0) + 1);
  const main = [...counts].sort((a, b) => b[1] - a[1])[0];
  return {
    claims: [
      evidence(
        "OpenAlex / ORCID",
        warning ? uncertain : supported,
        (label === "A5100700361" ? "Kaiming He" : label) +
          " · " +
          num(rows.length) +
          t(" works, ", " 篇作品，") +
          rows.filter((p) => p.verified).length +
          t(
            " corpus matches. Gold follows publication order.",
            " 篇库内命中。金线按发表年连接。",
          ) +
          " " +
          warning,
      ),
      evidence(
        "primary_topic",
        main ? supported : absent,
        main
          ? t("Most frequent topic", "最高频主题") +
              " · " +
              c.map.fields.byKey[main[0]].name +
              " · " +
              main[1] +
              "/" +
              rows.length
          : t("Topic unavailable", "主题缺失"),
      ),
    ],
  };
}
function govern({ goal }, c) {
  const weights =
    goal === "balanced"
      ? [10, 45, 45]
      : goal === "equity"
        ? [10, 10, 80]
        : [10, 80, 10];
  c.preferences.update(weights);
  const [win] = rankProfiles(c.lab, weights);
  $("#lab").click();
  return {
    govern: true,
    claims: [
      evidence(
        "SciScope-StressBench · profiles",
        supported,
        weights.join(" / ") +
          " · " +
          win.score +
          " · " +
          t("worst mean rank gain ", "最坏平均排名增益 ") +
          pct(win.worst_mean_attack_gain) +
          " · |r| " +
          win.absolute_country_observability_Pearson.toFixed(3),
      ),
      evidence(
        "Governance",
        uncertain,
        t(
          "A preference-weighted choice. Country observability is a coverage proxy, not direct evidence of fairness.",
          "偏好加权选择。国家可观测性是覆盖代理，不能证明具体国家受到公平对待。",
        ),
      ),
    ],
  };
}
async function macro({ topic }, c) {
  const claims = [],
    show = (id, src, text) => {
      if (topic === id || topic === "all")
        claims.push(evidence(src, supported, text));
    };
  const series = (y) =>
    c.lab.time.find(
      (r) => r.axis === "citing" && r.field === "All" && r.year === y,
    );
  show(
    "time",
    "time.csv · citing · All",
    t("References per work", "篇均参考") +
      " +" +
      pct(series(2023).mean_refs / series(2000).mean_refs - 1) +
      " (2000–2023) · " +
      t("standardized substantive share", "标准化实质占比") +
      " " +
      pct(series(2017).substantive_standardized) +
      " → " +
      pct(series(2023).substantive_standardized) +
      " (2017–2023)",
  );
  const r = c.lab.ledger.find(
    (r) =>
      r.scope === "Corpus" &&
      r.top === 0.1 &&
      r.score === "raw_cites_3y" &&
      r.endpoint === "endurance",
  );
  show(
    "miss",
    "ledger.csv · endurance",
    t("Three-year top decile missed ", "三年前 10% 漏选长青理论 ") +
      r.missed +
      "/" +
      r.positive +
      " · " +
      pct(r.miss_rate),
  );
  show(
    "country",
    "country.csv · k=50",
    t(
      "Raw domestic → excess over semantic peers",
      "本土占比 → 超出语义同辈基线",
    ) +
      " · " +
      ["CN", "US"]
        .map((k) => {
          const d = c.lab.country.find((a) => a.k === 50 && a.country === k);
          return k + " " + pct(d.raw) + " → " + pct(d.excess);
        })
        .join(" · "),
  );
  if (["roles", "all"].includes(topic)) {
    const rows = (
      await (await fetch("data/roles.jsonl", { signal: c.signal })).text()
    )
      .trim()
      .split("\n")
      .map((s) => JSON.parse(s));
    const n = rows.length,
      a = "hy4_flash_arbiter_label",
      b = "hy4_flagship_label";
    const agreement = rows.filter((d) => d[a] === d[b]).length;
    const chance =
      [...new Set(rows.map((d) => d[a]))].reduce(
        (s, k) =>
          s +
          rows.filter((d) => d[a] === k).length *
            rows.filter((d) => d[b] === k).length,
        0,
      ) /
      n ** 2;
    if (n !== 1200 || !Number.isFinite(chance) || chance >= 1) throw Error();
    show(
      "roles",
      "CiteRole-1200",
      t("Model agreement, not accuracy", "模型一致率，非准确率") +
        " · " +
        agreement +
        "/" +
        n +
        " · " +
        ((agreement * 100) / n).toFixed(1) +
        "% · κ=" +
        ((agreement / n - chance) / (1 - chance)).toFixed(3),
    );
  }
  return { claims };
}
export const tools = Object.freeze([
  spec(
    "find_top_cited_or_work",
    { query: str, "field?": (v) => v === "AI" },
    lookup,
  ),
  spec("diagnose_sciscope_4port", { work: validWork }, diagnose),
  spec(
    "drive_3d_camera_and_layer",
    {
      target: work,
      "elevation_mode?": (v) => [0, 1, 2, 3].includes(v),
      "dim?": (v) => [2, 3].includes(v),
      "year?": (v) => Number.isInteger(v) && v >= 2000 && v <= 2023,
      "graph_tab?": (v) => [0, 1, 2].includes(v),
    },
    drive,
  ),
  spec(
    "compare_two_works_3d",
    { work_a: validWork, work_b: validWork },
    compare,
  ),
  spec("project_scholar_constellation", { name_or_orcid: str }, project),
  spec(
    "simulate_governance_trilemma",
    { goal: (v) => ["balanced", "equity", "immunity"].includes(v) },
    govern,
  ),
  spec(
    "explain_macro_laws",
    { topic: (v) => ["all", "time", "roles", "miss", "country"].includes(v) },
    macro,
  ),
]);
export async function invoke(name, version, args, c) {
  const tool = tools.find((v) => v.name === name);
  if (
    !tool ||
    version !== tool.version ||
    !tool.mode.includes(c.mode) ||
    !args ||
    Object.getPrototypeOf(args) !== Object.prototype
  )
    throw Error("manifest");
  const keys = new Set();
  for (const [key, test] of Object.entries(tool.schema)) {
    const k = key.replace(/\?$/, "");
    keys.add(k);
    if ((Object.hasOwn(args, k) || k === key) && !test(args[k]))
      throw Error("schema");
  }
  if (Object.keys(args).some((k) => !keys.has(k))) throw Error("unexpected");
  c.signal.throwIfAborted();
  const r = await tool.execute(args, c);
  c.signal.throwIfAborted();
  if (
    !Array.isArray(r?.claims) ||
    !r.claims.length ||
    r.claims.some(
      (x) =>
        !str(x.source) ||
        ![supported, uncertain, absent].includes(x.status) ||
        typeof x.text !== "string" ||
        !x.text.trim(),
    ) ||
    (r.table &&
      r.table.some(
        (col) =>
          col.length !== 4 ||
          col.some(
            (row) =>
              !str(row.label) ||
              !row.text ||
              ![supported, uncertain, absent].includes(row.status),
          ),
      )) ||
    (r.id && !c.records.has(r.id))
  )
    throw Error("evidence");
  return r;
}

export async function answer(query, ctx, signal) {
  const records = new Map(),
    trace = [],
    claims = [];
  const c = {
    ...ctx,
    records,
    signal,
    mode: window.fullAtlas ? "full" : "static",
    get(id) {
      const p = records.get(id);
      if (!p || p.w !== id) throw Error("identity");
      return p;
    },
    async works(args) {
      const list = await ctx.actions.gateway(
        "https://api.openalex.org/works?" +
          new URLSearchParams({ ...args, select }),
        signal,
      );
      if (!Array.isArray(list?.results)) throw Error("unavailable");
      return list.results;
    },
  };
  let result = {};
  async function call(i, args) {
    const tool = tools[i];
    const step = { tool: tool.name, version: tool.version, status: uncertain };
    trace.push(step);
    const r = await invoke(step.tool, step.version, args, c);
    step.identity = r.identity;
    step.status = r.stop
      ? "dead_end"
      : r.claims.some((d) => d.status !== supported)
        ? uncertain
        : supported;
    claims.push(...r.claims);
    result = { ...result, ...r };
    return r;
  }
  const q = query.trim(),
    orcid = q.match(/\d{4}-\d{4}-\d{4}-\d{3}[X\d]/i)?.[0];
  try {
    if (!str(q)) throw Error();
    if (
      doiIn(q) ||
      (!orcid &&
        !/轨迹|投影|作者星图|project |scholar|constellation|抗刷|抗操纵|公平|治理|gaming|manipulation|fair|equity|trilemma|通胀|拐点|漏选率|中美|偏好反转|一致率|宏观|inflation|agreement|macro|substantive share|miss rate|country bias|爆发|增速|surge|fastest.grow|五年最火|5\s*年最火|失真地形|长青峰|distortion map|hidden classics map/i.test(
          q,
        ))
    ) {
      if (/对比|比较|compare|\bvs\b/i.test(q)) {
        let pair = [];
        if (/resnet/i.test(q) && /transformer/i.test(q)) {
          for (const key of ["ResNet", "Transformer"])
            pair.push((await call(0, { query: key })).id);
        } else if (/泡沫|bubble/i.test(q) && /长青|classic/i.test(q)) {
          for (const p of ctx.marks.slice(0, 2)) {
            records.set(p.w, p);
            pair.push(p.w);
          }
        }
        if (pair.length === 2)
          await call(3, { work_a: pair[0], work_b: pair[1] });
        else await call(0, { query: "unmatched pair" });
      } else {
        const r = await call(0, {
          query: q,
          ...(highest.test(q) && /\bai\b|人工智能|计算机/i.test(q) && !doiIn(q)
            ? { field: "AI" }
            : {}),
        });
        if (r.id) {
          const tab = /团队|people|teams/i.test(q)
            ? 2
            : /语义空间|semantic space/i.test(q)
              ? 1
              : /引用图谱|引文网络|citation graph/i.test(q)
                ? 0
                : null;
          await call(2, {
            target: r.id,
            ...(tab != null ? { graph_tab: tab } : {}),
          });
          await call(1, { work: r.id });
        }
      }
    } else if (
      orcid ||
      /轨迹|投影|作者星图|project |scholar|constellation/i.test(q)
    ) {
      await call(4, {
        name_or_orcid:
          orcid ||
          (/何凯明|kaiming he/i.test(q)
            ? "A5100700361"
            : q
                .replace(
                  /投影|的研究轨迹|的轨迹|project|constellation|scholar|3d|['’]s/gi,
                  "",
                )
                .trim()),
      });
    } else if (
      /抗刷|抗操纵|公平|治理|gaming|manipulation|fair|equity|trilemma/i.test(q)
    ) {
      const both = /公平|fair|equity/i.test(q),
        anti = /抗刷|抗操纵|gaming|manipulation/i.test(q);
      await call(5, {
        goal: both === anti ? "balanced" : both ? "equity" : "immunity",
      });
    } else if (
      /爆发|增速|surge|fastest.grow|最火|失真地形|长青峰|distortion map|hidden classics map/i.test(
        q,
      )
    ) {
      await call(2, {
        target: "peak",
        elevation_mode: /失真|distortion/i.test(q)
          ? 2
          : /长青|hidden/i.test(q)
            ? 3
            : 1,
      });
    } else
      await call(6, {
        topic: /一致率|agreement/i.test(q)
          ? "roles"
          : /中美|偏好反转|country bias/i.test(q)
            ? "country"
            : /漏选率|miss rate/i.test(q)
              ? "miss"
              : /通胀|拐点|inflation|substantive share/i.test(q)
                ? "time"
                : "all",
      });
  } catch {
    if (trace.length) trace.at(-1).status = "dead_end";
    claims.push(
      evidence(
        "Atlas",
        uncertain,
        t(
          "Lookup incomplete. Check availability or try a DOI.",
          "未能完成核验，请检查上游可用性或改用 DOI。",
        ),
      ),
    );
    result.stop = true;
  }
  return { ...result, trace, claims };
}
