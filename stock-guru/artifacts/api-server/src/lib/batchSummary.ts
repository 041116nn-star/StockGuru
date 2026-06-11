import { getCurrentPrice, getHistoricalPrices, type CurrentPrice, type HistoricalPrices } from "./stockdata.js";

const GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions";

export interface TickerSnapshot {
  symbol: string;
  price?: CurrentPrice;
  history?: HistoricalPrices;
  error?: string;
}

export interface TickerVerdict {
  symbol: string;
  name?: string;
  price: number | null;
  change: number | null;
  changePercent: string | null;
  trend: string | null;
  sparkline?: number[];
  verdict: string;
  signal: "BUY" | "HOLD" | "SELL" | "UNKNOWN";
  confidence: "HIGH" | "MEDIUM" | "LOW";
  error?: string;
}

export interface BatchSummaryResult {
  verdicts: TickerVerdict[];
  generatedAt: string;
  tickerCount: number;
}

async function fetchSnapshot(symbol: string): Promise<TickerSnapshot> {
  try {
    const [price, history] = await Promise.all([
      getCurrentPrice(symbol),
      getHistoricalPrices(symbol),
    ]);
    return { symbol, price, history };
  } catch (err) {
    return { symbol, error: err instanceof Error ? err.message : String(err) };
  }
}

async function callGroqBatch(snapshots: TickerSnapshot[]): Promise<TickerVerdict[]> {
  const validSnapshots = snapshots.filter((s) => s.price && s.history);
  const erroredSnapshots = snapshots.filter((s) => s.error);

  let groqVerdicts: TickerVerdict[] = [];

  if (validSnapshots.length > 0) {
    const dataBlock = validSnapshots
      .map((s) => {
        const p = s.price!;
        const h = s.history!;
        return `${s.symbol}: price=$${p.price.toFixed(2)}, change=${p.changePercent}, 30d-trend=${h.trend} (${h.trendStrengthPct.toFixed(1)}%), avg30d=$${h.avg30d.toFixed(2)}, high30d=$${h.high30d.toFixed(2)}, low30d=$${h.low30d.toFixed(2)}, volatility=${h.volatility.toFixed(2)}`;
      })
      .join("\n");

    const prompt = `You are Stock Guru. Analyze these stocks using ONLY the data provided. For each ticker, give a brief plain-English verdict (1-2 sentences max) suitable for a beginner investor, plus a signal (BUY/HOLD/SELL), confidence (HIGH/MEDIUM/LOW), and the full company name.

Data:
${dataBlock}

Respond ONLY with a JSON array. No markdown, no prose. Example format:
[{"symbol":"AAPL","name":"Apple Inc.","verdict":"Apple is trending upward with low volatility, suggesting steady momentum.","signal":"BUY","confidence":"MEDIUM"},...]

Respond with the array for these tickers: ${validSnapshots.map((s) => s.symbol).join(", ")}`;

    const res = await fetch(GROQ_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env["GROQ_API_KEY"]}`,
      },
      body: JSON.stringify({
        model: "llama-3.3-70b-versatile",
        temperature: 0.2,
        max_tokens: 800,
        messages: [{ role: "user", content: prompt }],
      }),
    });

    if (res.ok) {
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const raw = data.choices?.[0]?.message?.content?.trim() ?? "[]";
      try {
        const parsed = JSON.parse(raw) as Array<{
          symbol: string;
          name?: string;
          verdict: string;
          signal: string;
          confidence: string;
        }>;
        groqVerdicts = parsed.map((item) => {
          const snap = validSnapshots.find((s) => s.symbol === item.symbol);
          return {
            symbol: item.symbol,
            name: item.name ?? undefined,
            price: snap?.price?.price ?? null,
            change: snap?.price?.change ?? null,
            changePercent: snap?.price?.changePercent ?? null,
            trend: snap?.history?.trend ?? null,
            sparkline: snap?.history?.recent7
              ? [...snap.history.recent7].reverse().map((b) => b.close)
              : undefined,
            verdict: item.verdict,
            signal: (["BUY", "HOLD", "SELL"].includes(item.signal?.toUpperCase())
              ? item.signal.toUpperCase()
              : "UNKNOWN") as TickerVerdict["signal"],
            confidence: (["HIGH", "MEDIUM", "LOW"].includes(item.confidence?.toUpperCase())
              ? item.confidence.toUpperCase()
              : "MEDIUM") as TickerVerdict["confidence"],
          };
        });
      } catch {
        groqVerdicts = validSnapshots.map((s) => ({
          symbol: s.symbol,
          price: s.price?.price ?? null,
          change: s.price?.change ?? null,
          changePercent: s.price?.changePercent ?? null,
          trend: s.history?.trend ?? null,
          sparkline: s.history?.recent7
            ? [...s.history.recent7].reverse().map((b) => b.close)
            : undefined,
          verdict: "Could not parse AI verdict.",
          signal: "UNKNOWN" as const,
          confidence: "LOW" as const,
        }));
      }
    }
  }

  const erroredVerdicts: TickerVerdict[] = erroredSnapshots.map((s) => ({
    symbol: s.symbol,
    price: null,
    change: null,
    changePercent: null,
    trend: null,
    verdict: s.error ?? "Data unavailable.",
    signal: "UNKNOWN",
    confidence: "LOW",
    error: s.error,
  }));

  return [...groqVerdicts, ...erroredVerdicts];
}

export async function generateBatchSummary(symbols: string[]): Promise<BatchSummaryResult> {
  if (symbols.length === 0) {
    return { verdicts: [], generatedAt: new Date().toISOString(), tickerCount: 0 };
  }

  const snapshots = await Promise.all(symbols.map(fetchSnapshot));
  const verdicts = await callGroqBatch(snapshots);

  return {
    verdicts,
    generatedAt: new Date().toISOString(),
    tickerCount: symbols.length,
  };
}
