import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { env } from "./config/env";
import { api } from "./routes";
import { errorHandler, notFoundHandler } from "./middleware/error.middleware";
import { requireCsrfHeader } from "./middleware/security.middleware";

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", false);

  app.use(helmet());
  app.use(
    cors({
      origin: env.FRONTEND_ORIGIN, // only our frontend may call the API with cookies
      credentials: true,
      allowedHeaders: ["Content-Type", "X-Requested-With"],
      methods: ["GET", "POST", "PATCH"],
    }),
  );
  app.use(express.json({ limit: "50kb" }));
  app.use(cookieParser());
  app.use("/api/v1", requireCsrfHeader, api);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
