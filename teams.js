import { authorLinks } from "./scholar.js";
import { saved } from "./session.js";
import { $, num, esc } from "./ui.js";
import { t } from "./locale.js";

const shortID = (v) => v?.split("/").pop();
const valid = (id) => /^[AI]\d{1,14}$/.test(id);
function people(d) {
  const list = new Map();
  for (const a of d?.authorships || []) {
    for (const obj of [a.author, ...(a.institutions || [])]) {
      const id = shortID(obj?.id);
      if (valid(id) && !list.has(id))
        list.set(id, {
          id,
          title: obj.display_name,
          edge: id[0] === "A" ? t("Author", "作者") : t("Institution", "机构"),
        });
    }
  }
  return [...list.values()];
}
export function relations({ root, p, groups, request, project, card, paint }) {
  let record,
    mode = 0,
    seq = 0;
  root.insertAdjacentHTML(
    "beforebegin",
    '<div id="views"></div><div id="profile" hidden></div>',
  );
  const nav = $("#views"),
    profile = $("#profile");
  const options = [
    t("Citations", "引文脉络"),
    t("Semantic space", "语义空间"),
    t("People & teams", "人物与团队"),
  ];
  nav.innerHTML = options
    .map((s, i) => '<button data-view="' + i + '">' + s + "</button>")
    .join("");
  function entities() {
    const all = people(record);
    return [
      all.filter((a) => a.id[0] === "A"),
      all.filter((a) => a.id[0] === "I"),
    ];
  }
  function network() {
    if (!root.isConnected) return;
    nav
      .querySelectorAll("button")
      .forEach((b, i) => (b.ariaPressed = String(i === mode)));
    const [authors, inst] = entities();
    const asNode = (q) => ({ ...q, action: () => open(q) });
    if (mode === 2) {
      const sample = authors.slice(0, 6).map(asNode);
      const cut = Math.ceil(sample.length / 2);
      const side = inst.slice(0, 3).map(asNode);
      paint(p, [sample.slice(0, cut), sample.slice(cut), side]);
      profile.hidden = false;
      if (!profile.dataset.person) {
        profile.innerHTML =
          "<small>" +
          t("OpenAlex · reported authorships", "OpenAlex · 署名记录") +
          '</small><div class="entities"></div>';
        for (const q of [...authors, ...inst])
          entityButton(profile.lastChild, q);
        if (!authors.length && !inst.length)
          profile.append(
            t("No linked entities available.", "未返回可关联身份。"),
          );
      }
    } else {
      profile.hidden = true;
      paint(p, mode === 1 ? [[], [], groups[2]] : groups);
    }
  }
  function entityButton(target, q, count) {
    const b = document.createElement("button");
    b.dataset.person = q.id;
    b.textContent = q.title + (count ? " · " + count : "");
    b.onclick = () => open(q);
    target.append(b);
  }
  async function open(q) {
    const token = ++seq;
    const author = q.id.startsWith("A"),
      kind = author ? "authors" : "institutions";
    const url = "https://api.openalex.org/";
    const filter =
      (author ? "authorships.author.id:" : "authorships.institutions.id:") +
      q.id;
    const path =
      url +
      "works?" +
      new URLSearchParams({
        filter,
        sort: "cited_by_count:desc",
        per_page: 10,
        select:
          "id,display_name,title,authorships,doi,primary_topic,primary_location,publication_year,cited_by_count,referenced_works_count",
      }) +
      (window.fullAtlas ? "&brief=1" : "");
    profile.dataset.person = q.id;
    profile.hidden = false;
    profile.innerHTML =
      "<h3>" +
      esc(q.title) +
      "</h3><small>OpenAlex · " +
      t("Loading…", "加载中…") +
      "</small>";
    $("article").scrollTop = 0;
    const [detail, works] = await Promise.all([
      saved(
        "entity-profile:" + q.id,
        () =>
          request(
            url +
              kind +
              "/" +
              q.id +
              "?select=id,display_name,works_count,cited_by_count,summary_stats," +
              (author
                ? "orcid,affiliations,last_known_institutions"
                : "country_code,type,associated_institutions"),
          ),
        (d) => shortID(d?.id) === q.id,
      ).catch(() => null),
      saved(
        "representative:" + q.id,
        () => request(path),
        (d) => !!d?.results?.length,
      ).catch(() => null),
    ]);
    if (!root.isConnected || seq !== token || mode !== 2) return;
    profile.innerHTML =
      '<button id="returnTeam">← ' +
      t("Paper team", "返回团队") +
      "</button><h3>" +
      esc(detail?.display_name || q.title) +
      "</h3><small>OpenAlex · " +
      t("Public profile", "公开档案") +
      "</small>";
    $("#returnTeam").onclick = () => {
      delete profile.dataset.person;
      network();
    };
    const name = detail?.display_name || q.title;
    if (author)
      profile.insertAdjacentHTML("beforeend", authorLinks(name, detail?.orcid));
    const projectButton = document.createElement("button");
    projectButton.id = "projectTeam";
    projectButton.textContent = t("Project on 3D terrain", "投影到三维地形");
    profile.append(projectButton);
    if (detail) {
      const counts = document.createElement("p");
      counts.textContent =
        "h-index " +
        (detail.summary_stats?.h_index ?? "—") +
        "  ·  " +
        num(detail.works_count) +
        t(" works", " 篇") +
        "  ·  " +
        num(detail.cited_by_count) +
        t(" citations", " 次引用");
      profile.append(counts);
      for (const a of (detail.affiliations || []).slice(0, 12)) {
        const id = shortID(a.institution?.id);
        const years = a.years || [];
        if (valid(id))
          entityButton(profile, {
            id,
            title:
              a.institution.display_name +
              (years.length
                ? " · " +
                  Math.min(...years) +
                  (Math.min(...years) === Math.max(...years)
                    ? ""
                    : "–" + Math.max(...years))
                : ""),
          });
      }
      if (!author)
        for (const i of (detail.associated_institutions || []).slice(0, 5)) {
          const id = shortID(i.id);
          if (valid(id)) entityButton(profile, { id, title: i.display_name });
        }
    } else profile.append(t("Profile not available.", "暂未取得档案。"));
    const rows = works?.results || [],
      pool = new Map();
    for (const work of rows)
      for (const a of people(work)) {
        if (a.id === q.id || !a.id.startsWith("A")) continue;
        const prior = pool.get(a.id);
        pool.set(a.id, { ...a, n: (prior?.n || 0) + 1 });
      }
    const team = [...pool.values()].sort((a, b) => b.n - a.n).slice(0, 10);
    profile.insertAdjacentHTML(
      "beforeend",
      "<h4>" +
        (author ? t("Coauthors", "合作者") : t("Authors", "作者")) +
        " · " +
        t("frequency in ", "频次，样本 ") +
        rows.length +
        t(" top works", " 篇代表作") +
        "</h4>",
    );
    for (const a of team) entityButton(profile, a, a.n);
    profile.insertAdjacentHTML(
      "beforeend",
      "<h4>" + t("Representative works", "代表作") + "</h4>",
    );
    const papers = rows.map(project);
    projectButton.disabled = !papers.length;
    projectButton.onclick = () =>
      document.dispatchEvent(
        new CustomEvent("atlas-project", {
          detail: {
            name: name + " · " + t("Top works", "代表作"),
            papers,
            owner: projectButton,
          },
        }),
      );
    for (const m of papers) {
      const b = document.createElement("button");
      b.className = "representative";
      b.textContent = m.title + " · " + m.year;
      b.onclick = () => card(m);
      profile.append(b);
    }
    if (!papers.length)
      profile.append(t("No results available.", "未返回结果。"));
    paint({ ...q, edge: t("Profile", "档案") }, [
      team.slice(0, 3).map((a) => ({
        ...a,
        edge: t("Shared works", "共同作品") + " · " + a.n,
        action: () => open(a),
      })),
      papers.slice(0, 3).map((m) => ({ ...m, edge: t("Top work", "代表作") })),
      [],
    ]);
  }
  nav.querySelectorAll("button").forEach(
    (b, i) =>
      (b.onclick = () => {
        ++seq;
        mode = i;
        delete profile.dataset.person;
        document.body.classList.add("focused");
        $("#network").textContent = t("Back to atlas", "返回星图");
        network();
      }),
  );
  return {
    repaint() {
      if (!profile.dataset.person) network();
    },
    set(d) {
      record = d;
      network();
    },
  };
}

// Each edge and its label share the same projected 3D endpoints.
export function orbitGraph(graph) {
  let yaw = 0,
    pitch = 0,
    drag = null;
  const nodes = [...graph.querySelectorAll(".node")];
  const paths = [...graph.querySelectorAll("path")];
  const coords = nodes.map((b, i) => [
    parseFloat(b.style.left) - 50,
    parseFloat(b.style.top) - 44,
    i === 0
      ? 0
      : b.classList.contains("peer")
        ? 12
        : b.classList.contains("past")
          ? -6
          : 6,
  ]);
  function update() {
    nodes.forEach((b, i) => {
      const [a, v, d] = coords[i];
      const f = document.body.dataset.dim === "3" ? 1 : 0;
      const depth = d * f;
      const u = a * Math.cos(yaw) + depth * Math.sin(yaw),
        z = depth * Math.cos(yaw) - a * Math.sin(yaw);
      const y = v * Math.cos(pitch) - z * Math.sin(pitch),
        k = 1 / (1 - (z * Math.cos(pitch) + v * Math.sin(pitch)) / 250);
      const X = 50 + u * k,
        Y = 44 + y * k;
      b.style.left = X + "%";
      b.style.top = Y + "%";
      b.style.scale = String(k);
      if (i)
        paths[i - 1].setAttribute(
          "d",
          "M50,44 Q" + (X / 2 + 25) + "," + (Y - 5) + " " + X + "," + Y,
        );
    });
  }
  update();
  graph.onpointerdown = (e) => {
    if (e.target.closest("button") || document.body.dataset.dim !== "3") return;
    drag = [e.clientX, e.clientY, yaw, pitch];
    graph.setPointerCapture(e.pointerId);
  };
  graph.onpointermove = (e) => {
    if (!drag) return;
    yaw = Math.max(
      -0.5,
      Math.min(0.5, drag[2] + (e.clientX - drag[0]) * 0.004),
    );
    pitch = Math.max(
      -0.35,
      Math.min(0.35, drag[3] + (e.clientY - drag[1]) * 0.004),
    );
    update();
  };
  graph.onpointerup = graph.onpointercancel = () => (drag = null);
}
