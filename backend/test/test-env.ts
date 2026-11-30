import path from "path";

/**
 * Environment for the backend tests. Shared by vitest.config.ts (workers) and
 * global-setup.ts, so the setup can never fall back to the dev .env values.
 */
const here = __dirname;

export const TEST_ENV = {
  NODE_ENV: "test",
  DATABASE_URL: "postgresql://trustreview:trustreview_dev@localhost:5434/trustreview_test",
  JWT_SECRET: "test-secret-test-secret-test-secret-123456",
  RPC_URL: "http://127.0.0.1:8546",
  CHAIN_ID: "31337",
  STORAGE_DIR: path.resolve(here, ".tmp/storage"),
  DEPLOYMENT_FILE: path.resolve(here, ".tmp/deployment.json"),
  INDEXER_ENABLED: "false",
  FRONTEND_ORIGIN: "http://localhost:5174",
};
