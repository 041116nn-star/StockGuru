import { Router, type IRouter } from "express";
import { getCurrentPrice } from "../lib/stockdata.js";

const router: IRouter = Router();

router.get("/price/:symbol", async (req, res) => {
  const symbol = (req.params["symbol"] ?? "").toUpperCase().trim();
  if (!symbol) {
    res.status(400).json({ error: "symbol is required" });
    return;
  }
  try {
    const data = await getCurrentPrice(symbol);
    res.json(data);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: message, symbol });
  }
});

export default router;
