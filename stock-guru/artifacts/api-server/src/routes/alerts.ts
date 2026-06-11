import { Router, type IRouter } from "express";
import {
  getAlerts,
  getAlertsForSymbol,
  addAlert,
  removeAlert,
  checkAlerts,
  type AlertDirection,
} from "../lib/priceAlerts.js";

const router: IRouter = Router();

router.get("/alerts", (_req, res) => {
  res.json(getAlerts());
});

router.get("/alerts/:symbol", (req, res) => {
  const symbol = req.params["symbol"] ?? "";
  res.json(getAlertsForSymbol(symbol));
});

router.post("/alerts", (req, res) => {
  const { symbol, targetPrice, direction } = req.body as {
    symbol?: string;
    targetPrice?: unknown;
    direction?: string;
  };

  if (!symbol || typeof symbol !== "string" || !symbol.trim()) {
    res.status(400).json({ error: "symbol is required" });
    return;
  }
  const price = Number(targetPrice);
  if (isNaN(price) || price <= 0) {
    res.status(400).json({ error: "targetPrice must be a positive number" });
    return;
  }
  if (direction !== "above" && direction !== "below") {
    res.status(400).json({ error: "direction must be 'above' or 'below'" });
    return;
  }

  const alert = addAlert(symbol.trim(), price, direction as AlertDirection);
  res.json(alert);
});

router.delete("/alerts/:id", (req, res) => {
  const id = req.params["id"] ?? "";
  const removed = removeAlert(id);
  if (!removed) {
    res.status(404).json({ error: "Alert not found" });
    return;
  }
  res.json({ ok: true });
});

router.post("/alerts/check", (req, res) => {
  const { prices } = req.body as {
    prices?: Array<{ symbol: string; price: number }>;
  };
  if (!Array.isArray(prices)) {
    res.status(400).json({ error: "prices array is required" });
    return;
  }
  const results = checkAlerts(prices);
  res.json(results);
});

export default router;
