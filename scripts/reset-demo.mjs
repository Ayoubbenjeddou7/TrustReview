// Resets the demo to its initial state, reproducibly:
//   1. checks the Hardhat node is running (npm run chain, in another terminal)
//   2. deploys a fresh TrustReview contract (writes ABI + address for backend/frontend)
//   3. fills it with demo data through real transactions (shops, purchases, reviews, moderation)
// A running API notices the new deployment by itself (its indexer re-reads
// deployment.json), wipes the old projection and re-indexes from the chain.
import { execSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const run = (cmd, cwd) => execSync(cmd, { cwd: path.join(root, cwd), stdio: "inherit", shell: true });

try {
  const res = await fetch("http://127.0.0.1:8545", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] }),
  });
  const { result } = await res.json();
  if (result !== "0x7a69") throw new Error(`unexpected chain ${result}`);
} catch {
  console.error("Le nœud Hardhat ne répond pas sur http://127.0.0.1:8545. Lancez d'abord : npm run chain");
  process.exit(1);
}

console.log("\n> Déploiement de TrustReview");
run("npx hardhat run scripts/deploy.ts --network localhost", "blockchain");
console.log("\n> Données de démonstration (transactions réelles, comptes de test)");
run("npx hardhat run scripts/seed.ts --network localhost", "blockchain");
console.log("\nDémo réinitialisée. Si l'API tourne déjà, elle réindexe toute seule ; sinon : npm run dev:api. Puis ouvrez http://localhost:5174");
