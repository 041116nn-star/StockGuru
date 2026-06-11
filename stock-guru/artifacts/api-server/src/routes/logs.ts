import { Router, type IRouter } from "express";
import { getLogs } from "../lib/requestLogger.js";

const router: IRouter = Router();

router.get("/logs", (_req, res) => {
  res.json(getLogs());
});

export default router;
