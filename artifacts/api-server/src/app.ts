import express, { type Express } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";
import { clerkMiddleware } from "@clerk/express";
import { publishableKeyFromHost } from "@clerk/shared/keys";
import { CLERK_PROXY_PATH, clerkProxyMiddleware, getClerkProxyHost } from "./middlewares/clerkProxyMiddleware";
import { HttpError } from "./lib/manifest-service";
import { ZodError } from "zod";
import { deviceRouter } from "./routes/device";

const app: Express = express();

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use(CLERK_PROXY_PATH, clerkProxyMiddleware());
app.use(cors({ credentials:true, origin:false }));
app.use(express.json({limit:"256kb"}));
app.use(express.urlencoded({ extended: true }));
// Isolated bearer-only namespace, before Clerk. It never reads browser cookies.
app.use("/api/device", deviceRouter);
app.use(clerkMiddleware((req) => ({
  publishableKey: publishableKeyFromHost(getClerkProxyHost(req) ?? "", process.env.CLERK_PUBLISHABLE_KEY),
})));

app.use("/api", router);
app.use((err:unknown,req:express.Request,res:express.Response,_next:express.NextFunction) => {
  if(err instanceof HttpError) { res.status(err.status).json({error:err.message}); return; }
  if(err instanceof ZodError) { res.status(400).json({error:"Invalid input",details:err.issues.map(i=>i.message)}); return; }
  if (err && typeof err === "object" && "code" in err && err.code === "42P01") {
    res.status(503).json({error:"This release requires its additive database schema. Publish the prepared release with the schema update; do not replace production data."}); return;
  }
  req.log.error({err},"Request failed");
  res.status(500).json({error:"The operation could not be completed. Your saved apps have not been replaced. Please retry."});
});

export default app;
