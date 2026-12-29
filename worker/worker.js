// 中継サーバー（Cloudflare Worker）
// チャットページからの会話を受け取り、Workers AI の gpt-oss-20b で回答する。
// APIキーは不要。Workers AI バインディング名は AI。
// 無料枠: 10,000 Neurons/日（00:00 UTC リセット）。超過時はエラーになるだけで課金されない（Workers Free）。

const ALLOWED_ORIGIN = "https://asd-tokyo.github.io";
const MODEL = "@cf/openai/gpt-oss-20b";
const MAX_MESSAGES = 25;
const MAX_CHARS = 2000;

function corsHeaders() {
  return {
    "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  };
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders() });
    }
    if (request.method !== "POST") {
      return new Response("Method not allowed", { status: 405, headers: corsHeaders() });
    }
    if (request.headers.get("Origin") !== ALLOWED_ORIGIN) {
      return new Response("Forbidden", { status: 403, headers: corsHeaders() });
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return new Response("Bad JSON", { status: 400, headers: corsHeaders() });
    }

    const raw = Array.isArray(body?.messages) ? body.messages : [];
    const messages = raw
      .filter((m) => ["system", "user", "assistant"].includes(m?.role) && typeof m?.content === "string")
      .slice(-MAX_MESSAGES)
      .map((m) => ({ role: m.role, content: m.content.slice(0, MAX_CHARS) }));
    if (!messages.length) {
      return new Response("No messages", { status: 400, headers: corsHeaders() });
    }

    try {
      const stream = await env.AI.run(MODEL, {
        messages,
        max_tokens: 1000,
        temperature: 0.6,
        stream: true,
      });
      return new Response(stream, {
        headers: { ...corsHeaders(), "Content-Type": "text/event-stream" },
      });
    } catch (error) {
      return new Response(JSON.stringify({ error: String(error?.message || error) }), {
        status: 502,
        headers: { ...corsHeaders(), "Content-Type": "application/json" },
      });
    }
  },
};
