import { Router, type IRouter } from "express";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.resolve(__dirname, "../../public");

const router: IRouter = Router();

router.get("/", (_req, res) => {
  res.sendFile(path.join(publicDir, "index.html"));
});

router.get("/debug", (_req, res) => {
  res.sendFile(path.join(publicDir, "debug.html"));
});

router.get("/watchlist", (_req, res) => {
  res.sendFile(path.join(publicDir, "watchlist.html"));
});

export default router;
