import request from "supertest";
import { Contract, JsonRpcProvider, parseEther, type JsonRpcSigner } from "ethers";
import { createApp } from "../../src/app";
import { contractAbi, loadDeployment } from "../../src/chain/deployment";
import { indexer } from "../../src/chain/indexer/indexer";

/** Hardhat account indexes (the node unlocks them: no key in the repository). */
export const ACCOUNT = { admin: 0, mod1: 1, mod2: 2, mod3: 3, merchant: 4, merchant2: 5, alice: 6, bob: 7, outsider: 8 } as const;

export const app = createApp();
export const rpc = new JsonRpcProvider(process.env.RPC_URL, 31337, { staticNetwork: true, pollingInterval: 200 });
export const PRICE = parseEther("0.01");

/** Signer + contract instance for a Hardhat account. */
export async function as(index: number): Promise<{ signer: JsonRpcSigner; tr: Contract; address: string }> {
  const signer = await rpc.getSigner(index);
  const tr = new Contract(loadDeployment()!.address, contractAbi, signer);
  return { signer, tr, address: (await signer.getAddress()).toLowerCase() };
}

/** Sends a transaction and waits for it to be mined. */
export async function send(p: Promise<{ wait: () => Promise<unknown> }>) {
  const tx = await p;
  return tx.wait() as Promise<{ hash: string; blockNumber: number }>;
}

/** Brings the database projection up to date with the chain. */
export async function sync() {
  await indexer.syncUpTo();
}

/** A supertest agent signed in with the given Hardhat account (sign-in by signature). */
export async function signIn(index: number) {
  const { signer, address } = await as(index);
  const agent = request.agent(app);
  const nonceRes = await agent.post("/api/v1/auth/nonce").set("X-Requested-With", "TrustReview").send({ address });
  const signature = await signer.signMessage(nonceRes.body.message);
  const res = await agent
    .post("/api/v1/auth/verify")
    .set("X-Requested-With", "TrustReview")
    .send({ nonce: nonceRes.body.nonce, signature });
  if (res.status !== 200) throw new Error(`sign-in failed: ${JSON.stringify(res.body)}`);
  return { agent, address, signer };
}

export const csrf = { "X-Requested-With": "TrustReview" };
