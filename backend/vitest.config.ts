import { defineConfig } from "vitest/config";
import { TEST_ENV } from "./test/test-env";

/**
 * Backend tests run against:
 *  - a dedicated PostgreSQL database (trustreview_test, same Docker server)
 *  - a dedicated Hardhat node on port 8546 with its own contract deployment
 * so they never touch the demo data.
 */
export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    globalSetup: ["./test/global-setup.ts"],
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 120_000,
    env: TEST_ENV,
  },
});
