import { t } from "./locale.js";
import { $, esc, close } from "./ui.js";
import { answer } from "./agent_tools.js";
import { connector } from "./byok.js";
export function startAgent(ctx) {
  const root = document.createElement("aside");
  root.id = "agent";
  root.hidden = true;
  root.className = "glass";
  root.dataset.original = "";
  document.body.append(root);
  const launch = $("#ask");
  launch.textContent = t("Ask Agent", "问智能体");
  const prompts = [
    t(
      "What is the most cited paper in the world?",
      "世界上引用最高的文献是什么？",
    ),
    t("Diagnose ResNet with SciScope-AI", "用 SciScope-AI 分析 ResNet"),
    t("Compare ResNet and Transformer", "对比 ResNet 和 Transformer"),
    t(
      "Which areas show the fastest growth? 5y surge",
      "哪些领域近 5 年爆发最快？",
    ),
    t("Project Kaiming He’s constellation", "投影何凯明的研究轨迹"),
    t("Gaming resistance and fairness", "最抗刷分且公平的指标"),
    t("Explain the macro findings", "解释宏观发现"),
  ];
  root.innerHTML =
    '<div class="agentHead"><span><svg width="22" height="22" viewBox="0 0 24 24"><path d="M12 1Q12 12 23 12Q12 12 12 23Q12 12 1 12Q12 12 12 1Z" fill="currentColor"/></svg></span><div><strong>' +
    t("SciScope-AI Agent", "AI 智能体") +
    "</strong><small>" +
    t("Local tools · Grounded", "本地工具 · 证据驱动") +
    '</small></div><button id="agentClose" aria-label="' +
    t("Close", "关闭") +
    '">×</button></div><div id="dialogue"><div id="response" aria-live="polite"></div><div id="suggest"></div></div><form id="agentForm"><input maxlength="240" required autocomplete="off" id="question" placeholder="' +
    t("Ask about papers, trends or a DOI", "输入论文、趋势或 DOI") +
    '"><button aria-label="' +
    t("Send", "提问") +
    '">↑</button></form><details id="connector"><summary></summary></details>';
  const link = connector($("#connector"));
  const out = $("#response"),
    form = $("#agentForm"),
    q = $("#question");
  let running;
  function toggle(open) {
    running?.abort();
    running = null;
    root.hidden = !open;
    root.classList.remove("alongside");
    document.body.classList.toggle("asking", open);
    if (open) {
      close();
      q.focus();
    } else ctx.map.guide([]);
  }
  launch.onclick = () => toggle(root.hidden);
  $("#agentClose").onclick = () => toggle(false);
  document.addEventListener("keydown", (e) => {
    if (
      e.key === "/" &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.target.closest("input,textarea,select,[contenteditable]")
    ) {
      e.preventDefault();
      toggle(true);
    }
    if (e.key === "Escape" && !root.hidden) toggle(false);
  });
  function suggest(ids) {
    $("#suggest").replaceChildren();
    for (const i of ids) {
      const b = document.createElement("button");
      b.textContent = prompts[i];
      b.onclick = () => {
        q.value = prompts[i];
        form.requestSubmit();
      };
      $("#suggest").append(b);
    }
  }
  suggest([0, 1, 2, 3]);
  const badge = (s) => '<small class="status ' + s + '">' + s + "</small>";
  form.onsubmit = async (e) => {
    e.preventDefault();
    const ask = q.value.trim();
    if (!ask) return;
    running?.abort();
    running = new AbortController();
    const { signal } = running;
    q.value = "";
    root.classList.remove("alongside");
    close();
    ctx.map.guide([]);
    root.dataset.state = "working";
    out.textContent = t("Checking evidence…", "正在核对证据…");
    const r = await answer(
      ask,
      ctx,
      AbortSignal.any([signal, AbortSignal.timeout(25000)]),
    );
    if (signal.aborted) return;
    const columns = r.table || [];
    const table = columns.length
      ? '<div id="ports" class="' +
        (columns.length === 2 ? "dual" : "") +
        '">' +
        columns[0]
          .map(
            (item, i) =>
              "<strong>" +
              esc(item.label) +
              "</strong><div>" +
              columns
                .map(
                  (col, k) =>
                    "<section>" +
                    (r.heads ? "<b>" + esc(r.heads[k]) + "</b>" : "") +
                    esc(col[i].text) +
                    badge(col[i].status) +
                    "</section>",
                )
                .join("") +
              "</div>",
          )
          .join("") +
        "</div>"
      : "";
    out.innerHTML =
      '<div class="asked">' +
      esc(ask) +
      "</div>" +
      (r.heads ? r.claims.slice(-2) : r.claims)
        .map((a) => "<p>" + esc(a.text) + "</p>")
        .join("") +
      table +
      '<details id="trace" open><summary>' +
      t("Tool Trace & Evidence Contract", "工具轨迹与证据契约") +
      "</summary>" +
      r.trace
        .map(
          (a) =>
            "<div><code>" +
            esc(a.tool) +
            " · v" +
            a.version +
            "</code>" +
            badge(a.identity || a.status) +
            (a.identity ? badge(a.status) : "") +
            "</div>",
        )
        .join("") +
      r.claims
        .map((a) => "<div>" + esc(a.source) + badge(a.status) + "</div>")
        .join("") +
      '</details><div id="polish"></div>';
    if (r.id && !r.heads) {
      const go = document.createElement("button");
      go.className = "exploreGraph";
      go.textContent = t("Open citation graph ↗", "打开引文图谱 ↗");
      go.onclick = () => {
        toggle(false);
        ctx.actions.openWork(r.id);
      };
      out.append(go);
    }
    suggest(r.id ? [2, 4, 5, 6] : [1, 2, 3, 6]);
    $("#dialogue").scrollTop = 0;
    root.dataset.state = r.stop ? "dead_end" : "done";
    if (r.govern || r.graph) root.classList.add("alongside");
    else root.classList.remove("alongside");
    if (!r.stop) link(ask, r, signal, $("#polish"));
  };
  $("#home").addEventListener("click", () => toggle(false));
  $("#close").addEventListener("click", () =>
    root.classList.remove("alongside"),
  );
}
