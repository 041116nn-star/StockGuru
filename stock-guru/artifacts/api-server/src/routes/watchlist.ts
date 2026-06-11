import { Router, type IRouter } from "express";
import {
  getWatchlist,
  addToWatchlist,
  removeFromWatchlist,
  updateWatchlistEntry,
} from "../lib/watchlist.js";
import { generateBatchSummary } from "../lib/batchSummary.js";

const router: IRouter = Router();

router.get("/watchlist", (_req, res) => {
  res.json(getWatchlist());
});

router.post("/watchlist", (req, res) => {
  const { symbol, note, name, buyPrice, shares } = req.body as {
    symbol?: string;
    note?: string;
    name?: string;
    buyPrice?: number;
    shares?: number;
  };
  if (!symbol || typeof symbol !== "string" || !symbol.trim()) {
    res.status(400).json({ error: "symbol is required" });
    return;
  }
  const entry = addToWatchlist(symbol.trim(), { note, name, buyPrice, shares });
  res.json(entry);
});

router.patch("/watchlist/:symbol", (req, res) => {
  const symbol = req.params["symbol"] ?? "";
  const { name, buyPrice, shares } = req.body as {
    name?: string;
    buyPrice?: number;
    shares?: number;
  };
  updateWatchlistEntry(symbol, { name, buyPrice, shares });
  res.json({ ok: true });
});

router.delete("/watchlist/:symbol", (req, res) => {
  const symbol = req.params["symbol"] ?? "";
  const removed = removeFromWatchlist(symbol);
  if (!removed) {
    res.status(404).json({ error: `${symbol.toUpperCase()} not found in watchlist` });
    return;
  }
  res.json({ ok: true, symbol: symbol.toUpperCase() });
});

router.get("/watchlist/summary", async (_req, res) => {
  const list = getWatchlist();
  if (list.length === 0) {
    res.json({ verdicts: [], generatedAt: new Date().toISOString(), tickerCount: 0 });
    return;
  }
  try {
    const result = await generateBatchSummary(list.map((e) => e.symbol));
    for (const v of result.verdicts) {
      if (v.name) updateWatchlistEntry(v.symbol, { name: v.name });
    }
    res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: message });
  }
});

export default router;
