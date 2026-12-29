const CDN = "https://cdn.jsdelivr.net/npm/@wllama/wllama@4.0.0/esm/";

const MODELS = {
  llm7: {
    label: "オンライン gpt-oss:20b",
    sizeMB: 0,
    online: true,
    apiModel: "gpt-oss:20b",
    url: "llm7:gpt-oss:20b",
  },
  qwen05: {
    label: "Qwen2.5 0.5B",
    sizeMB: 398,
    file: "Qwen2.5-0.5B-Instruct-Q4_K_M.gguf",
    repo: "Qwen2.5-0.5B-Instruct-GGUF",
  },
  smollm135: {
    label: "SmolLM2 135M",
    sizeMB: 105,
    file: "SmolLM2-135M-Instruct-Q4_K_M.gguf",
    repo: "SmolLM2-135M-Instruct-GGUF",
    system: "You are a helpful assistant. Reply briefly in the user's language.",
  },
  qwen15: {
    label: "Qwen2.5 1.5B",
    sizeMB: 986,
    file: "Qwen2.5-1.5B-Instruct-Q4_K_M.gguf",
    repo: "Qwen2.5-1.5B-Instruct-GGUF",
  },
};

for (const model of Object.values(MODELS)) {
  if (!model.online) {
    model.url = `https://huggingface.co/bartowski/${model.repo}/resolve/main/${model.file}`;
  }
}

const SYSTEM_PROMPT =
  "あなたは親切なAIアシスタントです。ユーザーの言語で、簡潔に答えてください。";

const $ = (id) => document.getElementById(id);
const selectedKey = () => document.querySelector('input[name="model"]:checked').value;
const selectedModel = () => MODELS[selectedKey()];

let library = null;
let manager = null;
let engine = null;
let ready = false;
let busy = false;
let currentKey = "";
let history = [];
let controller = null;
let pendingAction = null;
let download = null;

function hideConfirm() {
  pendingAction = null;
  $("confirmBox").hidden = true;
}

function showConfirm(action, text, yesLabel) {
  pendingAction = action;
  $("confirmText").textContent = text;
  $("confirmYes").textContent = yesLabel;
  $("confirmBox").hidden = false;
  $("confirmYes").focus();
}

function setStatus(text, error = false) {
  $("status").textContent = text;
  $("status").classList.toggle("error", error);
}

window.addEventListener("error", (event) => {
  if ($("status")) setStatus(`ページエラー：${event.message}`, true);
});
window.addEventListener("unhandledrejection", (event) => {
  if ($("status")) setStatus(`ページエラー：${event.reason?.message || event.reason}`, true);
});

function controls() {
  const locked = busy;
  $("start").disabled = locked;
  $("check").disabled = locked;
  $("remove").disabled = locked;
  $("backend").disabled = locked;
  document.querySelectorAll('input[name="model"]').forEach((input) => {
    input.disabled = locked;
  });
  $("unload").disabled = locked || !engine;
  $("confirmYes").disabled = locked;
  $("confirmNo").disabled = locked;
  $("input").disabled = !ready || busy;
  $("send").disabled = !ready || busy;
  $("stop").disabled = !controller;
  $("input").placeholder = ready
    ? "メッセージを入力してください"
    : "モデルを起動すると入力できます";
}

async function setup() {
  if (!window.isSecureContext) {
    throw new Error("HTTPSまたはlocalhostで開いてください。");
  }
  if (!library) library = await import(`${CDN}index.js`);
  if (!manager) manager = new library.ModelManager();
}

async function lookup() {
  await setup();
  const list = await manager.getModels();
  for (const [key, model] of Object.entries(MODELS)) {
    if (model.online) continue;
    const saved = list.some((item) => item.url === model.url);
    $(`${key}Cache`).textContent = `保存状況：${saved ? "保存済み" : "未保存"}`;
  }
  return list;
}

function formatMB(bytes) {
  return (bytes / 1e6).toFixed(1);
}

function renderDownload() {
  if (!download) return;
  const now = performance.now();
  const elapsed = Math.max(0, (now - download.startedAt) / 1000);
  const sinceProgress = Math.max(0, (now - download.lastProgressAt) / 1000);
  const speed = elapsed > 0 ? download.loaded / 1e6 / elapsed : 0;
  const percent =
    download.total > 0
      ? Math.min(100, (100 * download.loaded) / download.total)
      : null;
  const eta =
    speed > 0 && download.total > download.loaded
      ? Math.ceil((download.total - download.loaded) / 1e6 / speed)
      : null;

  const parts = [
    download.phase,
    `取得量 ${formatMB(download.loaded)}${download.total > 0 ? ` / ${formatMB(download.total)}` : ""} MB`,
  ];
  if (percent !== null) parts.push(`${percent.toFixed(1)}%`);
  parts.push(`速度 ${speed.toFixed(2)} MB/秒`);
  parts.push(`経過 ${Math.floor(elapsed)}秒`);
  if (eta !== null) parts.push(`残り約${eta}秒`);
  parts.push(`最終進捗 ${Math.floor(sinceProgress)}秒前`);
  if (download.phase === "ダウンロード中" && sinceProgress >= 30) {
    parts.push("⚠ 30秒以上進捗がありません");
  }
  const textEl = $("downloadText");
  if (textEl) textEl.textContent = parts.join(" · ");
}

function beginDownload(phase, totalMB) {
  endDownload();
  download = {
    phase,
    loaded: 0,
    total: totalMB ? totalMB * 1e6 : 0,
    startedAt: performance.now(),
    lastProgressAt: performance.now(),
    controller: new AbortController(),
    timer: null,
  };
  if ($("downloadInfo")) $("downloadInfo").hidden = false;
  $("progress").hidden = false;
  $("progress").value = 0;
  if ($("cancelDownload")) $("cancelDownload").hidden = phase !== "ダウンロード中";
  renderDownload();
  download.timer = setInterval(renderDownload, 500);
  return download;
}

function setDownloadPhase(phase) {
  if (!download) return;
  download.phase = phase;
  download.lastProgressAt = performance.now();
  if (phase === "ダウンロード中") {
    download.loaded = 0;
    download.startedAt = performance.now();
  }
  if ($("cancelDownload")) $("cancelDownload").hidden = phase !== "ダウンロード中";
  renderDownload();
}

function endDownload() {
  if (download?.timer) clearInterval(download.timer);
  download = null;
  if ($("cancelDownload")) $("cancelDownload").hidden = true;
}

function showProgress({ loaded, total }) {
  if (!download) beginDownload("ダウンロード中", 0);
  download.loaded = loaded;
  if (total > 0) download.total = total;
  download.lastProgressAt = performance.now();

  const progress = $("progress");
  progress.hidden = false;
  if (download.total > 0) {
    progress.value = Math.min(100, (100 * loaded) / download.total);
  } else {
    progress.removeAttribute("value");
  }
  renderDownload();
  setStatus(
    `モデルを取得中 ${formatMB(loaded)}${download.total > 0 ? ` / ${formatMB(download.total)} MB (${progress.value.toFixed(1)}%)` : " MB"}`,
  );
}

async function disposeEngine() {
  ready = false;
  currentKey = "";
  if (engine) {
    const old = engine;
    engine = null;
    await old.exit();
  }
}

function clearChat() {
  history = [];
  $("messages").replaceChildren();
  const empty = document.createElement("div");
  empty.className = "empty";
  empty.id = "empty";
  empty.innerHTML = `
    <p class="empty-title">何について話しますか？</p>
    <p>${ready ? "質問や相談を入力してください。" : "モデルを起動したら、質問や相談を入力してください。"}</p>`;
  $("messages").append(empty);
  $("metrics").textContent = "";
}

async function start(confirmedDownload = false) {
  if (busy) return;
  hideConfirm();
  const key = selectedKey();
  const model = selectedModel();
  const backend = $("backend").value;

  if (backend === "gpu" && !navigator.gpu) {
    setStatus("このブラウザではWebGPUを利用できません。CPUを選んでください。", true);
    return;
  }

  if (model.online) {
    await disposeEngine();
    clearChat();
    ready = true;
    currentKey = key;
    setStatus(`${model.label} を使います。ダウンロードは不要です。会話できます。`);
    controls();
    $("input").focus();
    return;
  }

  busy = true;
  controls();
  let next = null;
  let releaseLock = null;
  beginDownload("準備中", model.sizeMB);

  try {
    if (navigator.locks) {
      const held = await new Promise((resolve) => {
        navigator.locks
          .request("asd-chat-model", { ifAvailable: true }, async (lock) => {
            if (!lock) {
              resolve(false);
              return;
            }
            resolve(true);
            await new Promise((release) => {
              releaseLock = release;
            });
          })
          .catch(() => resolve(true));
      });
      if (!held) {
        setDownloadPhase("他タブで使用中");
        setStatus(
          "別のタブでこのページ（またはAlex）がモデルを使っています。このページのタブを1つだけ残して他を閉じ、再読み込みしてください。",
          true,
        );
        return;
      }
    }
    setStatus("推論エンジンを準備しています…");
    const list = await lookup();
    let source = list.find((item) => item.url === model.url);

    if (!source) {
      if (!confirmedDownload) {
        showConfirm(
          "download",
          `${model.label} を初めて取得します。約${model.sizeMB}MBの通信が発生します。開始しますか？`,
          "取得して開始",
        );
        setDownloadPhase("取得確認待ち");
        setStatus("モデル取得の確認待ちです。");
        return;
      }
      try {
        await navigator.storage?.persist?.();
      } catch {
        // 保存の永続化が許可されなくても、通常のキャッシュで続行する。
      }
      setDownloadPhase("ダウンロード中");
      source = await manager.downloadModel(model.url, {
        progressCallback: showProgress,
        signal: download.controller.signal,
        retries: 5,
      });
    } else if (download) {
      download.loaded = download.total;
    }

    setDownloadPhase("読み込み中");
    await disposeEngine();
    clearChat();
    setStatus("モデルをメモリへ読み込んでいます…");

    next = new library.Wllama(
      { default: `${CDN}wasm/wllama.wasm` },
      { modelManager: manager, allowOffline: true },
    );

    const threads = window.crossOriginIsolated
      ? Math.max(1, Math.min(4, navigator.hardwareConcurrency || 1))
      : 1;

    await next.loadModel(source, {
      n_ctx: 4096,
      n_batch: 64,
      n_ubatch: 64,
      n_threads: threads,
      n_gpu_layers: backend === "gpu" ? 999 : 0,
      flash_attn: false,
      jinja: true,
      n_parallel: 1,
    });

    engine = next;
    next = null;
    ready = true;
    currentKey = key;
    setDownloadPhase("起動完了");
    setStatus(
      `${model.label} が起動しました（${backend === "gpu" ? "WebGPU" : "CPU"} / ${engine.getNumThreads()}スレッド）。`,
    );
    await lookup();
    $("input").focus();
  } catch (error) {
    console.error(error);
    if (next) {
      try {
        await next.exit();
      } catch {
        // 起動失敗時の後始末に失敗しても、元のエラーを表示する。
      }
    }
    if (download?.controller.signal.aborted) {
      setDownloadPhase("ダウンロード中止");
      setStatus("ダウンロードを中止しました。もう一度開始できます。");
    } else if (
      error?.name === "NoModificationAllowedError" ||
      /no modification allowed/i.test(error?.message || "")
    ) {
      setDownloadPhase("保存ファイル使用中");
      setStatus(
        "モデルの保存ファイルが別のタブに掴まれています（No modification allowed）。このページとAlexのタブをすべて閉じ、1つだけ開き直して開始してください。",
        true,
      );
    } else {
      setDownloadPhase("エラー");
      setStatus(`起動エラー：${error?.message || error}`, true);
    }
  } finally {
    releaseLock?.();
    busy = false;
    endDownload();
    controls();
  }
}

function addMessage(role, text = "") {
  $("empty")?.remove();
  const article = document.createElement("article");
  article.className = `message ${role}`;

  const who = document.createElement("div");
  who.className = "who";
  who.textContent = role === "user" ? "あなた" : MODELS[currentKey]?.label || "AI";

  const body = document.createElement("div");
  body.className = "body";
  body.textContent = text;

  article.append(who, body);
  $("messages").append(article);
  $("messages").scrollTop = $("messages").scrollHeight;
  return body;
}

function cleanAnswer(text) {
  return String(text || "")
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .trim();
}

async function send(text) {
  const message = text.trim().slice(0, 2000);
  if (!ready || busy || !message) return;

  busy = true;
  controller = new AbortController();
  addMessage("user", message);
  const answerBody = addMessage("assistant");
  controls();

  const started = performance.now();
  let answer = "";

  try {
    const messages = [
      { role: "system", content: MODELS[currentKey]?.system || SYSTEM_PROMPT },
      ...history.slice(-12),
      { role: "user", content: message },
    ];

    if (MODELS[currentKey]?.online) {
      const response = await fetch("https://api.llm7.io/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: MODELS[currentKey].apiModel,
          messages,
          max_tokens: 800,
          temperature: 0.6,
          stream: true,
        }),
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new Error(`オンラインAPIがエラー ${response.status} を返しました。`);
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";
        for (const line of lines) {
          const data = line.trim().replace(/^data:\s*/, "");
          if (!data || data === "[DONE]") continue;
          try {
            const delta = JSON.parse(data)?.choices?.[0]?.delta?.content || "";
            if (!delta) continue;
            answer += delta;
            answerBody.textContent = cleanAnswer(answer);
            $("messages").scrollTop = $("messages").scrollHeight;
          } catch {
            // 部分的な行は次の読み取りで完成する。
          }
        }
      }
    } else {
    const stream = await engine.createChatCompletion({
      messages,
      max_tokens: 320,
      temperature: 0.6,
      top_p: 0.9,
      cache_prompt: true,
      stream: true,
      abortSignal: controller.signal,
    });

    if (stream && typeof stream[Symbol.asyncIterator] === "function") {
      for await (const chunk of stream) {
        const delta = chunk?.choices?.[0]?.delta?.content || "";
        if (!delta) continue;
        answer += delta;
        answerBody.textContent = cleanAnswer(answer);
        $("messages").scrollTop = $("messages").scrollHeight;
      }
    } else {
      answer = stream?.choices?.[0]?.message?.content || "";
      answerBody.textContent = cleanAnswer(answer);
    }
    }

    answer = cleanAnswer(answer);
    if (!answer) throw new Error("モデルから回答が返りませんでした。");

    history.push(
      { role: "user", content: message },
      { role: "assistant", content: answer },
    );
    history = history.slice(-24);

    const seconds = (performance.now() - started) / 1000;
    $("metrics").textContent = `応答 ${seconds.toFixed(1)}秒`;
    setStatus("会話できます。");
  } catch (error) {
    console.error(error);
    if (controller.signal.aborted) {
      answer = cleanAnswer(answer);
      answerBody.textContent = answer || "生成を停止しました。";
      if (answer) {
        history.push(
          { role: "user", content: message },
          { role: "assistant", content: answer },
        );
      }
      setStatus("生成を停止しました。");
    } else {
      answerBody.textContent = "回答を生成できませんでした。もう一度試してください。";
      setStatus(`生成エラー：${error?.message || error}`, true);
    }
  } finally {
    controller = null;
    busy = false;
    controls();
    $("input").focus();
  }
}

$("start").addEventListener("click", () => void start());

$("check").addEventListener("click", async () => {
  if (busy) return;
  busy = true;
  controls();
  try {
    await lookup();
    setStatus("保存状況を確認しました。");
  } catch (error) {
    console.error(error);
    setStatus(`確認エラー：${error?.message || error}`, true);
  } finally {
    busy = false;
    controls();
  }
});

async function removeModel() {
  if (busy) return;
  const model = selectedModel();
  hideConfirm();

  busy = true;
  controls();
  try {
    const list = await lookup();
    if (currentKey === selectedKey()) await disposeEngine();
    const saved = list.find((item) => item.url === model.url);
    if (saved) await saved.remove();
    await lookup();
    setStatus(`${model.label} の保存データを削除しました。`);
  } catch (error) {
    console.error(error);
    setStatus(`削除エラー：${error?.message || error}`, true);
  } finally {
    busy = false;
    controls();
  }
}

$("remove").addEventListener("click", () => {
  if (busy) return;
  const model = selectedModel();
  showConfirm(
    "remove",
    `${model.label} のブラウザ保存データを削除しますか？`,
    "削除する",
  );
});

$("cancelDownload")?.addEventListener("click", () => {
  download?.controller.abort();
  setStatus("ダウンロードを中止しています…");
});

$("confirmYes").addEventListener("click", () => {
  const action = pendingAction;
  hideConfirm();
  if (action === "download") void start(true);
  else if (action === "remove") void removeModel();
});

$("confirmNo").addEventListener("click", () => {
  hideConfirm();
  setStatus("中止しました。");
});

document.querySelectorAll('input[name="model"]').forEach((input) => {
  input.addEventListener("change", hideConfirm);
});

$("unload").addEventListener("click", async () => {
  if (busy) return;
  busy = true;
  controls();
  try {
    await disposeEngine();
    setStatus("AIを停止し、メモリを解放しました。");
  } catch (error) {
    console.error(error);
    setStatus(`停止エラー：${error?.message || error}`, true);
  } finally {
    busy = false;
    controls();
  }
});

$("clear").addEventListener("click", clearChat);
$("stop").addEventListener("click", () => controller?.abort());

$("composer").addEventListener("submit", (event) => {
  event.preventDefault();
  const text = $("input").value;
  $("input").value = "";
  $("input").style.height = "";
  void send(text);
});

$("input").addEventListener("keydown", (event) => {
  if (
    event.key === "Enter" &&
    !event.shiftKey &&
    !event.isComposing &&
    event.keyCode !== 229
  ) {
    event.preventDefault();
    $("composer").requestSubmit();
  }
});

$("input").addEventListener("input", () => {
  const input = $("input");
  input.style.height = "auto";
  input.style.height = `${Math.min(input.scrollHeight, 180)}px`;
});

document.querySelectorAll("[data-prompt]").forEach((button) => {
  button.addEventListener("click", () => {
    $("input").value = button.dataset.prompt;
    $("input").dispatchEvent(new Event("input"));
    if (ready && !busy) $("composer").requestSubmit();
    else $("input").focus();
  });
});

controls();
