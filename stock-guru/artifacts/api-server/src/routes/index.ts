import { Router, type IRouter } from "express";
import healthRouter from "./health.js";
import predictRouter from "./predict.js";
import serviceHealthRouter from "./serviceHealth.js";
import logsRouter from "./logs.js";
import watchlistRouter from "./watchlist.js";
import priceRouter from "./price.js";
import alertsRouter from "./alerts.js";

const router: IRouter = Router();

router.use(healthRouter);
router.use(predictRouter);
router.use(serviceHealthRouter);
router.use(logsRouter);
router.use(watchlistRouter);
router.use(priceRouter);
router.use(alertsRouter);

export default router;
