import { t } from "./locale.js";
export function connector(host) {
  const status = host.firstElementChild;
  const off = t(
    "Not connected (Deterministic mode active)",
    "未连接（确定性模式运行中）",
  );
  status.textContent = off;
  host.insertAdjacentHTML(
    "beforeend",
    '<form><input type="url" required placeholder="https://…/v1" autocomplete="off"><input required placeholder="Model" autocomplete="off"><input required type="password" autocomplete="off" placeholder="API key"><p>' +
      t(
        "Connect sends a test request. Subsequent questions and short evidence summaries go to your chosen provider. Charges may apply.",
        "连接将发送测试请求，后续问题和精简证据将交给所选服务，可能产生费用。",
      ) +
      "</p><button>" +
      t("Connect", "连接") +
      '</button><button type="button">' +
      t("Disconnect", "断开") +
      "</button></form>",
  );
  const [endpoint, model, secret] = host.querySelectorAll("input");
  const slot = "atlas-connector";
  let worker,
    token = 0,
    active = false;
  function disconnect() {
    active = false;
    token++;
    worker?.terminate();
    worker = null;
    status.textContent = off;
    try {
      sessionStorage.removeItem(slot);
    } catch {}
  }
  disconnect();
  host.querySelector("button[type=button]").onclick = () => {
    disconnect();
    secret.value = "";
  };
  for (const input of [endpoint, model, secret]) input.oninput = disconnect;
  function send(payload, done) {
    const id = ++token;
    worker.onerror = () => {
      if (token === id) disconnect();
    };
    worker.onmessage = ({ data }) => {
      if (token !== id || data.id !== id) return;
      if (data.text) done(data.text);
      else disconnect();
    };
    worker.postMessage({ ...payload, id });
  }
  host.querySelector("form").onsubmit = (e) => {
    e.preventDefault();
    disconnect();
    try {
      const url = new URL(endpoint.value.trim());
      if (
        url.protocol !== "https:" ||
        url.username ||
        url.password ||
        url.search ||
        url.hash ||
        !model.value.trim() ||
        !secret.value.trim()
      )
        throw Error();
      const config = {
        url: url.href.replace(/\/$/, "") + "/chat/completions",
        model: model.value.trim(),
        key: secret.value.trim(),
      };
      secret.value = "";
      worker = new Worker("./connector.js");
      status.textContent = t("Checking…", "验证中…");
      send({ ...config, prompt: "Reply with OK.", probe: true }, () => {
        try {
          sessionStorage.setItem(slot, JSON.stringify(config));
          active = true;
          status.textContent = t("Connected", "已连接") + " · " + url.hostname;
        } catch {
          disconnect();
        }
      });
    } catch {
      disconnect();
    }
  };
  return (question, r, signal, node) => {
    try {
      const config = JSON.parse(sessionStorage.getItem(slot));
      if (
        !active ||
        !worker ||
        !config ||
        config.url !==
          new URL(endpoint.value.trim()).href.replace(/\/$/, "") +
            "/chat/completions"
      )
        return;
      send(
        {
          ...config,
          prompt: JSON.stringify({
            question,
            claims: r.claims,
            ports: r.table,
          }).slice(0, 3200),
        },
        (text) => {
          if (!signal.aborted)
            node.textContent = t("Model commentary · ", "模型补充 · ") + text;
        },
      );
    } catch {
      disconnect();
    }
  };
}
