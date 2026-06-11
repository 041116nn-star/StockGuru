const AV_BASE = "https://www.alphavantage.co/query";
const KEY = process.env["ALPHA_VANTAGE_KEY"];

function avUrl(params: Record<string, string>): string {
  const p = new URLSearchParams({ ...params, apikey: KEY ?? "" });
  return `${AV_BASE}?${p.toString()}`;
}

async function avFetch(params: Record<string, string>): Promise<unknown> {
  const url = avUrl(params);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Alpha Vantage HTTP ${res.status}`);
  const data = (await res.json()) as Record<string, unknown>;
  if (data["Note"])
    throw new Error("Rate limit reached. Free tier allows 25 requests/day.");
  if (data["Information"] && String(data["Information"]).includes("rate limit"))
    throw new Error("Rate limit reached. Free tier allows 25 requests/day.");
  if (data["Error Message"]) throw new Error(String(data["Error Message"]));
  return data;
}

export interface CurrentPrice {
  symbol: string;
  price: number;
  previousClose: number;
  change: number;
  changePercent: string;
  volume: number;
  date: string;
  dayHigh: number;
  dayLow: number;
}

export async function getCurrentPrice(symbol: string): Promise<CurrentPrice> {
  const data = (await avFetch({
    function: "GLOBAL_QUOTE",
    symbol,
  })) as Record<string, unknown>;
  const q = data["Global Quote"] as Record<string, string> | undefined;
  if (!q || !q["05. price"])
    throw new Error(`No price data found for symbol: ${symbol}`);
  return {
    symbol: q["01. symbol"] ?? symbol,
    price: parseFloat(q["05. price"]),
    previousClose: parseFloat(q["08. previous close"]),
    change: parseFloat(q["09. change"]),
    changePercent: q["10. change percent"] ?? "0%",
    volume: parseInt(q["06. volume"], 10),
    date: q["07. latest trading day"] ?? new Date().toISOString().slice(0, 10),
    dayHigh: parseFloat(q["03. high"]),
    dayLow: parseFloat(q["04. low"]),
  };
}

export interface DailyBar {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface HistoricalPrices {
  symbol: string;
  avg30d: number;
  high30d: number;
  low30d: number;
  volatility: number;
  trend: "upward" | "downward";
  trendStrengthPct: number;
  recent7: DailyBar[];
}

export async function getHistoricalPrices(
  symbol: string,
): Promise<HistoricalPrices> {
  const data = (await avFetch({
    function: "TIME_SERIES_DAILY",
    symbol,
    outputsize: "compact",
  })) as Record<string, unknown>;

  const ts = data["Time Series (Daily)"] as
    | Record<string, Record<string, string>>
    | undefined;
  if (!ts) throw new Error(`No historical data found for symbol: ${symbol}`);

  const entries = Object.entries(ts)
    .sort(([a], [b]) => b.localeCompare(a))
    .slice(0, 30);

  const bars: DailyBar[] = entries.map(([date, v]) => ({
    date,
    open: parseFloat(v["1. open"]),
    high: parseFloat(v["2. high"]),
    low: parseFloat(v["3. low"]),
    close: parseFloat(v["4. close"]),
    volume: parseInt(v["5. volume"], 10),
  }));

  const closes = bars.map((b) => b.close);
  const avg30d = closes.reduce((a, b) => a + b, 0) / closes.length;
  const high30d = Math.max(...closes);
  const low30d = Math.min(...closes);

  const mean = avg30d;
  const variance =
    closes.reduce((s, c) => s + (c - mean) ** 2, 0) / closes.length;
  const volatility = Math.sqrt(variance);

  const first15 = closes.slice(15);
  const last15 = closes.slice(0, 15);
  const avg1 = first15.reduce((a, b) => a + b, 0) / first15.length;
  const avg2 = last15.reduce((a, b) => a + b, 0) / last15.length;
  const trend: "upward" | "downward" = avg2 > avg1 ? "upward" : "downward";
  const trendStrengthPct = Math.abs(((avg2 - avg1) / avg1) * 100);

  return {
    symbol,
    avg30d,
    high30d,
    low30d,
    volatility,
    trend,
    trendStrengthPct,
    recent7: bars.slice(0, 7),
  };
}

export interface NewsArticle {
  title: string;
  source: string;
  publishedAt: string;
  sentiment: string;
  score: number;
}

export interface NewsSentiment {
  symbol: string;
  articles: NewsArticle[];
  avgScore: number;
  overall: string;
  articleCount: number;
}

function sentimentLabel(score: number): string {
  if (score >= 0.35) return "Bullish";
  if (score >= 0.15) return "Somewhat Bullish";
  if (score <= -0.35) return "Bearish";
  if (score <= -0.15) return "Somewhat Bearish";
  return "Neutral";
}

export async function getNewsSentiment(
  symbol: string,
): Promise<NewsSentiment> {
  const data = (await avFetch({
    function: "NEWS_SENTIMENT",
    tickers: symbol,
    limit: "15",
    sort: "LATEST",
  })) as Record<string, unknown>;

  const feed = (data["feed"] as Array<Record<string, unknown>>) ?? [];

  const articles: NewsArticle[] = feed.map((item) => {
    const tickerSentiments = (
      item["ticker_sentiment"] as Array<Record<string, string>>
    )?.find((t) => t["ticker"]?.toUpperCase() === symbol.toUpperCase());
    const score = tickerSentiments
      ? parseFloat(tickerSentiments["ticker_sentiment_score"] ?? "0")
      : parseFloat(String(item["overall_sentiment_score"] ?? "0"));
    return {
      title: String(item["title"] ?? ""),
      source: String(item["source"] ?? ""),
      publishedAt: String(item["time_published"] ?? ""),
      sentiment: sentimentLabel(score),
      score,
    };
  });

  const avgScore =
    articles.length > 0
      ? articles.reduce((s, a) => s + a.score, 0) / articles.length
      : 0;

  return {
    symbol,
    articles,
    avgScore,
    overall: sentimentLabel(avgScore),
    articleCount: articles.length,
  };
}
