import { Router, type IRouter } from "express";
import { runPrediction } from "../lib/predict.js";
import { logRequest } from "../lib/requestLogger.js";
import { randomUUID } from "crypto";

const router: IRouter = Router();

router.post("/predict", async (req, res) => {
  const { question } = req.body as { question?: string };
  if (!question || typeof question !== "string" || !question.trim()) {
    res.status(400).json({ error: "question is required" });
    return;
  }

  const id = randomUUID();
  const t0 = Date.now();

  try {
    const { answer, steps } = await runPrediction(question.trim());
    const ms = Date.now() - t0;
    logRequest({ id, question, ts: new Date().toISOString(), ms, ok: true, steps });
    res.json({ answer });
  } catch (err) {
    const ms = Date.now() - t0;
    const message = err instanceof Error ? err.message : String(err);
    logRequest({
      id,
      question,
      ts: new Date().toISOString(),
      ms,
      ok: false,
      steps: [{ label: "prediction", ok: false, detail: message, ms }],
    });
    res.status(500).json({ error: message });
  }
});

export default router;
