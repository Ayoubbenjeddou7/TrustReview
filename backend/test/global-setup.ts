import { spawn, execSync, type ChildProcess } from "child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "fs";
import path from "path";
import { ContractFactory, JsonRpcProvider } from "ethers";
import { PrismaClient } from "@prisma/client";
import { TEST_ENV } from "./test-env";

/**
 * Starts a throwaway Hardhat node (port 8546), deploys TrustReview with the
 * Hardhat test accounts #1-#3 as moderators, and empties the test database.
 * No private key is used anywhere: Hardhat accounts are unlocked on the node.
 */
let node: ChildProcess | undefined;
const root = path.resolve(__dirname, "..");
const tmp = path.join(root, "test", ".tmp");

async function waitForRpc(url: string, timeoutMs = 60_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const p = new JsonRpcProvider(url, 31337, { staticNetwork: true });
      await p.getBlockNumber();
      p.destroy();
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  throw new Error("Hardhat test node did not start");
}

export async function setup() {
  Object.assign(process.env, TEST_ENV);
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(tmp, { recursive: true });

  // 1. Test database: create/update the schema (non-destructive), then empty
  //    every table. Guard: this must only ever run on the *_test database.
  if (!/\/trustreview_test$/.test(TEST_ENV.DATABASE_URL)) throw new Error("Refusing to reset a non-test database");
  execSync("npx prisma db push --skip-generate", { cwd: root, env: { ...process.env, ...TEST_ENV }, stdio: "ignore" });
  const db = new PrismaClient({ datasourceUrl: TEST_ENV.DATABASE_URL });
  const tables = await db.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`;
  if (tables.length) await db.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(", ")} CASCADE`);
  await db.$disconnect();

  // 2. Hardhat node
  const blockchainDir = path.resolve(root, "..", "blockchain");
  node = spawn("npx", ["hardhat", "node", "--port", "8546"], { cwd: blockchainDir, shell: true, stdio: "ignore" });
  await waitForRpc(TEST_ENV.RPC_URL);

  // 3. Deployment (artifact produced by `npx hardhat compile` / `hardhat test`)
  const artifact = JSON.parse(
    readFileSync(path.join(blockchainDir, "artifacts", "contracts", "TrustReview.sol", "TrustReview.json"), "utf8"),
  );
  const provider = new JsonRpcProvider(TEST_ENV.RPC_URL, 31337, { staticNetwork: true });
  const accounts = await Promise.all([0, 1, 2, 3].map(async (i) => (await provider.getSigner(i)).getAddress()));
  const factory = new ContractFactory(artifact.abi, artifact.bytecode, await provider.getSigner(0));
  const contract = await factory.deploy([accounts[1], accounts[2], accounts[3]]);
  const receipt = await contract.deploymentTransaction()!.wait();
  const genesis = await provider.getBlock(0);

  writeFileSync(
    TEST_ENV.DEPLOYMENT_FILE,
    JSON.stringify({
      address: await contract.getAddress(),
      chainId: 31337,
      deployBlock: receipt!.blockNumber,
      genesisHash: genesis!.hash,
      admin: accounts[0],
      moderators: accounts.slice(1),
    }),
  );
  provider.destroy();
}

export async function teardown() {
  if (node?.pid) {
    try {
      if (process.platform === "win32") execSync(`taskkill /pid ${node.pid} /T /F`, { stdio: "ignore" });
      else process.kill(-node.pid);
    } catch {
      /* already stopped */
    }
  }
}
