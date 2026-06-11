import { Router, type IRouter } from "express";
import { runHealthChecks } from "../lib/healthCheck.js";

const router: IRouter = Router();

router.get("/health", async (_req, res) => {
  try {
    const results = await runHealthChecks();
    res.json(results);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: message });
  }
});

export default router;
