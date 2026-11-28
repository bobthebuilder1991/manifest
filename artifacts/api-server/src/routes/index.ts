import { Router, type IRouter } from "express";
import healthRouter from "./health";
import { manifestRouter } from "./manifest";

const router: IRouter = Router();

router.use(healthRouter);
router.use("/manifest",manifestRouter);

export default router;
