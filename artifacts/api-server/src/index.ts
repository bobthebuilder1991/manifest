import app from "./app";
import { logger } from "./lib/logger";
import { inspectBetaStorage } from "./lib/manifest-beta-storage";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

if (process.env.NODE_ENV === "production") {
  // Never create/alter tables at startup. Keep health available for diagnosis;
  // readiness remains 503 until the owner applies the schema through Publish.
  const betaStorage = await inspectBetaStorage();
  logger[betaStorage.ready ? "info" : "error"](
    { event: "beta_storage_startup", ...betaStorage },
    betaStorage.ready ? "Shared beta storage is ready" : "Apply pending schema through Publish before accepting beta operations",
  );
}

app.listen(port, (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info({ port }, "Server listening");
});
