import { getCurrentPrice } from "./stockdata.js";

const GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions";

export interface HealthResult {
  name: string;
  ok: boolean;
  ms: number;
  httpCode: number | null;
  detail?: string;
  error?: string;
}

async function checkStockQuote(): Promise<HealthResult> {
  const t0 = Date.now();
  try {
    const data = await getCurrentPrice("IBM");
    return {
      name: "Alpha Vantage — Stock Quote",
      ok: true,
      ms: Date.now() - t0,
      httpCode: 200,
      detail: `IBM @ $${data.price.toFixed(2)} — working`,
    };
  } catch (err) {
    return {
      name: "Alpha Vantage — Stock Quote",
      ok: false,
      ms: Date.now() - t0,
      httpCode: null,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

async function checkNewsSentiment(): Promise<HealthResult> {
  const t0 = Date.now();
  try {
    const KEY = process.env["ALPHA_VANTAGE_KEY"];
    const url = `https://www.alphavantage.co/query?function=NEWS_SENTIMENT&tickers=IBM&limit=1&sort=LATEST&apikey=${KEY}`;
    const res = await fetch(url);
    const ms = Date.now() - t0;
    const data = (await res.json()) as Record<string, unknown>;
    if (data["Note"] || (data["Information"] && String(data["Information"]).includes("rate limit"))) {
      return {
        name: "Alpha Vantage — News Sentiment",
        ok: false,
        ms,
        httpCode: res.status,
        error: "Rate limit reached",
      };
    }
    if (data["Error Message"]) {
      return {
        name: "Alpha Vantage — News Sentiment",
        ok: false,
        ms,
        httpCode: res.status,
        error: String(data["Error Message"]),
      };
    }
    return {
      name: "Alpha Vantage — News Sentiment",
      ok: true,
      ms,
      httpCode: res.status,
      detail: `Feed returned — working`,
    };
  } catch (err) {
    return {
      name: "Alpha Vantage — News Sentiment",
      ok: false,
      ms: Date.now() - t0,
      httpCode: null,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

async function checkGroq(): Promise<HealthResult> {
  const t0 = Date.now();
  try {
    const res = await fetch(GROQ_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env["GROQ_API_KEY"]}`,
      },
      body: JSON.stringify({
        model: "llama-3.3-70b-versatile",
        max_tokens: 5,
        messages: [{ role: "user", content: "Reply with the word OK" }],
      }),
    });
    const ms = Date.now() - t0;
    if (!res.ok) {
      const body = await res.text();
      return {
        name: "Groq — LLM Inference",
        ok: false,
        ms,
        httpCode: res.status,
        error: `Groq HTTP ${res.status}: ${body.slice(0, 200)}`,
      };
    }
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const reply = data.choices?.[0]?.message?.content ?? "";
    return {
      name: "Groq — LLM Inference",
      ok: true,
      ms,
      httpCode: res.status,
      detail: `Model responded: ${reply.trim() || "OK"}`,
    };
  } catch (err) {
    return {
      name: "Groq — LLM Inference",
      ok: false,
      ms: Date.now() - t0,
      httpCode: null,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function runHealthChecks(): Promise<HealthResult[]> {
  return Promise.all([checkStockQuote(), checkNewsSentiment(), checkGroq()]);
}
