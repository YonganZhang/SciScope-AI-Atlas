import { t } from "./locale.js";
import { $, panel, esc, pct, num, line, table } from "./ui.js";
const names = {
  full16D: "结构预测",
  fullcov: "扩展覆盖",
  hard_independent: "严格独立",
  hard_substantive: "严格实质",
  hard_independent_observed: "独立 · 保留未知",
  hard_substantive_observed: "实质 · 保留未知",
  raw_cites: "原始引用",
  raw_cites_3y: "三年原始引用",
  FWCI_local_3y: "局部 FWCI",
  raw_or_FWCI_union: "任一指标入选",
  semantic_normalized: "语义校准",
  endurance_semantic_equal_rank: "语义与耐力等权",
  author_ring: "作者圈",
  journal_cartel: "期刊互引",
  ceremonial_padding: "挂名填充",
  reference_inflation: "参考扩充",
  casual: "顺手挂名",
  tool: "工具调用",
  consolidation: "巩固",
  disruption: "颠覆",
  endurance: "高耐力",
  patent: "专利授权",
  clinical: "临床施引",
  any_complete: "任一结局",
  retention_top: "留存率前列",
  Corpus: "完整队列",
  rolling_matched: "滚动配对",
  endurance_matched: "耐力配对",
  semantic_matched: "语义配对",
  All: "全部学科",
  "Social/Multidisciplinary": "社会与跨学科",
  "Life/Biomedical": "生命与生医",
  "Physical/Engineering": "物理与工程",
  citing: "施引年",
  cohort_y1_3: "发表队列 1–3 年",
  citing_y1_3: "施引年 · 文龄 1–3 年",
  Unknown: "学科未知",
};
export const name = (k) => names[k.replace("SciScope-AI_", "")] || esc(k);
const select = (id, values) =>
  '<select aria-label="' +
  id +
  '" id="' +
  id +
  '">' +
  [...new Set(values)]
    .map((k) => '<option value="' + esc(k) + '">' + name(k) + "</option>")
    .join("") +
  "</select>";
const dl = (k, s) => '<a href="data/' + k + '" download>' + s + " ↓</a>";
const tab = (arr, i) =>
  '<div class="tabs">' +
  arr
    .map(
      (a, j) =>
        '<button class="' +
        (i === j ? "selected" : "") +
        '" data-tab="' +
        j +
        '">' +
        a +
        "</button>",
    )
    .join("") +
  "</div>";
const bind = (fn) =>
  document
    .querySelectorAll("[data-tab]")
    .forEach((b) => (b.onclick = () => fn(+b.dataset.tab)));
const bar = (value, c = "#16877b") =>
  '<span class="meter"><i style="width:' +
  Math.min(100, Math.max(0, 100 * value)) +
  "%;background:" +
  c +
  '"></i></span>';
const f = (x) => (x == null ? "—" : x.toFixed(3));
export function rankProfiles(lab, w) {
  const sum = w.reduce((a, b) => a + b, 0);
  if (!sum) return [];
  const rows = lab.profiles.map((p) => [
    p.patent_AUROC,
    p.clinical_AUROC,
    p.endurance_Pearson,
    -p.worst_mean_attack_gain,
    -p.absolute_country_observability_Pearson,
  ]);
  const scaled = rows.map((row) =>
    row.map((v, j) => {
      const r = rows.map((a) => a[j]);
      return (v - Math.min(...r)) / (Math.max(...r) - Math.min(...r) || 1);
    }),
  );
  return lab.profiles
    .map((p, i) => {
      const r = scaled[i];
      const tri = [(r[0] + r[1] + r[2]) / 3, r[3], r[4]];
      return {
        ...p,
        tri,
        v: (tri[0] * w[0] + tri[1] * w[1] + tri[2] * w[2]) / sum,
      };
    })
    .sort((a, b) => b.v - a.v);
}
export function labs(lab, getYear, preferences) {
  function governance() {
    const labels = ["转化效度", "抗操纵韧性", "跨国覆盖公平"];
    panel(
      "治理三难实验室",
      "<small>拖动权重，比较同一组策略的得失。</small>" +
        labels
          .map(
            (v, i) =>
              '<label class="line">' +
              v +
              '<input type="range" aria-label="' +
              v +
              '" value="' +
              preferences.values[i] +
              '" min="0" max="100"><output></output></label>',
          )
          .join("") +
        '<div id="ranked"></div><h3>连续前沿</h3>' +
        select(
          "endpoint",
          lab.frontier.map((d) => d.endpoint),
        ) +
        '<div id="front"></div><p>前沿按混合系数 λ 分列。漂移取最不利攻击下的平均排名上升，相关性取该样本的国家可观测性。前沿与治理表的匹配人群有别。</p>' +
        dl("profiles.csv", "六组策略"),
    );
    const sliders = [...document.querySelectorAll("article input")];
    function update() {
      let w = sliders.map((s) => +s.value),
        sum = w.reduce((a, b) => a + b);
      preferences.update(w);
      sliders.forEach(
        (s, i) =>
          (s.nextElementSibling.textContent = sum
            ? Math.round((w[i] * 100) / sum) + "%"
            : "—"),
      );
      if (!sum) {
        $("#ranked").textContent = "至少保留一项权重。";
        return;
      }
      const list = rankProfiles(lab, w);
      const p = list[0];
      const ref =
        list.find((d) => d.score !== p.score && d.score.includes("full16D")) ||
        list[list.length - 1];
      const cx = 150,
        cy = 102,
        rad = 68,
        angs = [-Math.PI / 2, (5 * Math.PI) / 6, Math.PI / 6];
      const pt = (vals) =>
        vals
          .map((v, k) => {
            const rr = rad * (0.14 + 0.86 * v);
            return (
              (cx + rr * Math.cos(angs[k])).toFixed(1) +
              "," +
              (cy + rr * Math.sin(angs[k])).toFixed(1)
            );
          })
          .join(" ");
      const rings = [0.33, 0.66, 1]
        .map((t) =>
          angs
            .map(
              (a) =>
                (cx + rad * t * Math.cos(a)).toFixed(1) +
                "," +
                (cy + rad * t * Math.sin(a)).toFixed(1),
            )
            .join(" "),
        )
        .map(
          (pts) =>
            '<polygon points="' +
            pts +
            '" fill="none" stroke="#dce4ec" stroke-width="1" stroke-dasharray="3 3"/>',
        )
        .join("");
      const spokes = angs
        .map(
          (a) =>
            '<line x1="' +
            cx +
            '" y1="' +
            cy +
            '" x2="' +
            (cx + rad * Math.cos(a)).toFixed(1) +
            '" y2="' +
            (cy + rad * Math.sin(a)).toFixed(1) +
            '" stroke="#e1e8ef" stroke-width="1"/>',
        )
        .join("");
      const dots = p.tri
        .map((v, k) => {
          const rr = rad * (0.14 + 0.86 * v);
          return (
            '<circle cx="' +
            (cx + rr * Math.cos(angs[k])).toFixed(1) +
            '" cy="' +
            (cy + rr * Math.sin(angs[k])).toFixed(1) +
            '" r="3.6" fill="#c54368" stroke="#fff" stroke-width="1.4"/>'
          );
        })
        .join("");
      const radar =
        '<div class="radar-wrap"><svg class="radar" viewBox="0 0 300 176" aria-label="治理三难三维雷达">' +
        rings +
        spokes +
        '<polygon points="' +
        pt(ref.tri) +
        '" fill="rgba(89,106,128,0.08)" stroke="#7c8da1" stroke-width="1.2" stroke-dasharray="4 3"/>' +
        '<polygon points="' +
        pt(p.tri) +
        '" fill="rgba(197,67,104,0.18)" stroke="#c54368" stroke-width="2"/>' +
        dots +
        '<text x="150" y="20" text-anchor="middle" font-size="11.5" fill="#1f2c40" font-weight="600">转化效度</text>' +
        '<text x="72" y="156" text-anchor="end" font-size="11.5" fill="#1f2c40" font-weight="600">抗操纵韧性</text>' +
        '<text x="228" y="156" text-anchor="start" font-size="11.5" fill="#1f2c40" font-weight="600">跨国覆盖公平</text>' +
        '</svg><div class="radar-legend"><span><i style="background:#c54368"></i>' +
        name(p.score) +
        '（当前首选）</span><span><i style="background:#94a3b8"></i>' +
        name(ref.score) +
        "（对照）</span></div></div>";
      $("#ranked").innerHTML =
        radar +
        '<div class="note">当前偏好首选　<b>' +
        name(p.score) +
        "</b><br>专利 / 临床 AUROC　" +
        f(p.patent_AUROC) +
        " / " +
        f(p.clinical_AUROC) +
        "<br>耐力 r　" +
        f(p.endurance_Pearson) +
        "　最大漂移　" +
        pct(p.worst_mean_attack_gain) +
        "<br>可观测性 |r|　" +
        f(p.absolute_country_observability_Pearson) +
        "</div>" +
        list
          .map(
            (d) =>
              "<div>" +
              name(d.score) +
              (d.point_estimate_nondominated ? "　<small>非支配</small>" : "") +
              '<b style="float:right">' +
              pct(d.v) +
              "</b></div>" +
              bar(d.v),
          )
          .join("") +
        "<small>各列在六组内按极差归一。转化轴等权汇总两项 AUROC 和耐力相关，另两轴反向处理漂移与 |r|。百分比仅代表当前偏好匹配度。覆盖相关弱也不能证明公平。</small>";
    }
    sliders.forEach((s) => (s.oninput = update));
    update();
    const front = () => {
      const rows = lab.frontier.filter(
        (d) =>
          d.endpoint === $("#endpoint").value &&
          d.benchmark.startsWith("patent"),
      );
      $("#front").innerHTML = table(
        ["λ", "专利 AUC", "漂移", "覆盖 r"],
        rows.map((d) => [
          d.lambda,
          f(d.AUROC),
          pct(d.worst_mean_rank_gain_pp / 100),
          f(d.country_observability_r),
        ]),
      );
    };
    $("#endpoint").onchange = front;
    front();
  }
  function history(i = 0) {
    panel(
      "时间与选拔",
      tab(["引文演进", "漏选账本"], i) +
        (i
          ? select(
              "scope",
              lab.ledger.map((r) => r.scope),
            ) +
            " " +
            select(
              "outcome",
              lab.ledger
                .map((r) => r.endpoint)
                .filter((k) => k !== "selection"),
            )
          : select(
              "axis",
              lab.time.map((r) => r.axis),
            ) +
            " " +
            select("domain", ["All", ...lab.time.map((r) => r.field)])) +
        '<div id="detail"></div>',
    );
    bind(history);
    function update() {
      if (!i) {
        const a = lab.time.filter(
          (d) => d.axis === $("#axis").value && d.field === $("#domain").value,
        );
        $("#detail").innerHTML =
          t(
            "<p>The average reference list grew by 67.6%. After standardizing for reference list length, the substantive share fell from 36.7% in 2017 to 30.9% in 2023. Incomplete early records and unknown roles limit comparisons across years.</p>",
            "<p>全库篇均参考文献增加 67.6%。按施引参考长度分箱标准化后，实质占比从 2017 年的 36.7% 降至 2023 年的 30.9%。早期历史截断与未知角色限制跨年解释。</p>",
          ) +
          table(
            ["年份", "篇均参考", "实质占比", "非独立"],
            a.map((d) => [
              d.year === getYear()
                ? '<b class="tag">' + d.year + "</b>"
                : d.year,
              num(d.mean_refs),
              pct(d.substantive_standardized),
              pct(d.nonindependent_share),
            ]),
          ) +
          "<p>实质指巩固与颠覆之和。非独立含作者、合著、机构、同刊或当前共同主办机构。空值代表分母或共同区间不足。</p>" +
          dl("time.csv", "完整年度表与区间");
      } else {
        const a = lab.ledger.filter((d) => d.scope === $("#scope").value);
        $("#detail").innerHTML =
          "<h3>三年选拔 · 方法与理论入选率比</h3>" +
          table(
            ["指标", "前 1%", "前 10%"],
            a
              .filter((d) => d.endpoint === "selection" && d.top === 0.01)
              .map((d) => [
                name(d.score),
                f(d.overrepresentation),
                f(
                  a.find((r) => r.score === d.score && r.top === 0.1)
                    .overrepresentation,
                ),
              ]),
          ) +
          "<h3>前 10% 之外的理论论文</h3>" +
          table(
            ["指标", "漏选数", "落选中达标", "达标中漏选"],
            a
              .filter((d) => d.endpoint === $("#outcome").value)
              .map((d) => [
                name(d.score),
                d.missed + " / " + d.positive,
                pct(d.under_recognition),
                pct(d.miss_rate),
              ]),
          ) +
          "<p>每年按共同样本分配名额。方法与理论是主题词代理。高耐力按第 6–10 年独立引用前十分位，专利与临床按第 4–10 年。分母只包含可观察结局。语义配对池仅 4,084 篇。</p>" +
          dl("ledger.csv", "完整漏选账本");
      }
    }
    document
      .querySelectorAll("article select")
      .forEach((s) => (s.onchange = update));
    update();
  }
  async function benchmark(i = 0) {
    panel(
      "开放基准库",
      tab(["StressBench", "CiteRole-1200", "外部效度"], i) +
        '<div id="detail"></div>',
    );
    bind(benchmark);
    const d = $("#detail");
    if (i === 0) {
      d.innerHTML =
        "<p>6 种合成干预。正值代表注入后排名上升，不能据此判定实际不当行为。</p>" +
        select(
          "metric",
          lab.stress.map((s) => s.score),
        ) +
        '<div id="cases"></div>' +
        dl("stress.csv", "全部压力结果") +
        dl("profiles.csv", "治理指标");
      const render = () => {
        $("#cases").innerHTML = lab.stress
          .filter((r) => r.score === $("#metric").value)
          .map(
            (r) =>
              line(
                name(r.attack) + " +" + r.dose,
                pct(r.mean_percentile_rank_gain),
              ) +
              bar(r.mean_percentile_rank_gain, "#c54368") +
              "<small>95% 区间 " +
              pct(r.mean_ci_low) +
              " 至 " +
              pct(r.mean_ci_high) +
              " · " +
              num(r.rows) +
              " 篇</small>",
          )
          .join("");
      };
      $("#metric").value = "raw_cites";
      $("#metric").onchange = render;
      render();
    } else if (i === 1) {
      d.textContent = "正在读取引文标签…";
      try {
        const all = (await (await fetch("data/roles.jsonl")).text())
          .trim()
          .split("\n")
          .map(JSON.parse);
        d.innerHTML =
          "<h3>零共享语境 X 光</h3><p>六层各 200 条真实施引边。两种模型标签一致率 79.75%，κ 为 0.590。仅提供模型标签与书目标识，未做人类金标准验证。</p>" +
          select("subset", ["零共享", "拓扑颠覆", "全部引文"]) +
          '<div id="roles"></div>' +
          dl("roles.jsonl", "无段落元数据");
        const render = () => {
          const a = all.filter((r) =>
            [
              $("#subset").value === "零共享" && r.shared_references === 0,
              $("#subset").value === "拓扑颠覆" && r.topology === "disruption",
              $("#subset").value === "全部引文",
            ].some(Boolean),
          );
          $("#roles").innerHTML =
            line(
              num(a.length) + " 条 · 模型一致",
              pct(a.filter((r) => r.dual_model_agree).length / a.length),
            ) +
            table(
              ["角色", "hy4", "hy4-flash"],
              ["casual", "tool", "consolidation", "disruption"].map((k) => [
                name(k),
                ...["hy4_flagship_label", "hy4_flash_arbiter_label"].map(
                  (t) => a.filter((r) => r[t] === k).length,
                ),
              ]),
            ) +
            "<p>零共享参考文献也可能出现在方法使用或知识巩固中。结构与语境需分别解释。</p>";
        };
        $("#subset").onchange = render;
        render();
      } catch {
        d.textContent = "元数据加载失败，请重试。";
      }
    } else {
      d.innerHTML =
        select(
          "outcome",
          lab.outcomes.map((r) => r.benchmark),
        ) +
        '<div id="external"></div>' +
        dl("outcomes.csv", "全部外部效度");
      const render = () => {
        $("#external").innerHTML = table(
          ["策略", "样本量", "AUC", "相关"],
          lab.outcomes
            .filter((r) => r.benchmark === $("#outcome").value)
            .map((r) => [
              name(r.score) +
                "<br><small>" +
                esc(r.subset) +
                " · " +
                esc(r.analysis) +
                "</small>",
              num(r.rows),
              f(r.AUROC),
              f(r.Pearson),
            ]),
        );
      };
      $("#outcome").onchange = render;
      render();
    }
  }
  $("#lab").onclick = governance;
  $("#history").onclick = () => history();
  $("#bench").onclick = () => benchmark();
  $("#xray").onclick = () => benchmark(1);
  const nationNames = {
    CN: "中国 CN",
    US: "美国 US",
    JP: "日本 JP",
    IN: "印度 IN",
    IT: "意大利 IT",
    DE: "德国 DE",
    CA: "加拿大 CA",
    NL: "荷兰 NL",
    FR: "法国 FR",
    GB: "英国 GB",
    AU: "澳大利亚 AU",
    KR: "韩国 KR",
  };
  $("#countries").onclick = () => {
    panel(
      "全球国别偏好对比",
      "<p>基于语义同辈参照空间的全球主要科研国家本土引用偏好对照。切换语义近邻规模，观察扣除同辈存量基线后的排序反转。</p>" +
        select("neighbors", ["20", "50", "100"]) +
        '<div id="countriesView"></div>' +
        dl("country.csv", "国别完整汇总"),
    );
    const update = () => {
      const a = lab.country
        .filter((d) => d.k === +$("#neighbors").value)
        .sort((x, y) => y.excess - x.excess);
      $("#countriesView").innerHTML =
        table(
          ["国家/地区", "原始", "同辈基线", "超额"],
          a.map((d) => [
            nationNames[d.country] || d.country,
            pct(d.raw),
            pct(d.peer_stock),
            pct(d.excess),
          ]),
        ) +
        "<p>按原始本土率美国居首，但扣除语义同辈存量基线后中国、印度、日本等超额偏好显著反超，样本对照仅用于群体宏观观测。</p>";
    };
    $("#neighbors").onchange = update;
    update();
  };
}
