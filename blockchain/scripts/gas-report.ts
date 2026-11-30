import { ethers } from "hardhat";

/**
 * Measures the gas actually used by the main functions (npm run gas:report in
 * blockchain/). Runs on the in-process Hardhat network: nothing is deployed
 * on the demo node.
 */
async function main() {
  const [admin, m1, m2, m3, merchant, a, b, c, d] = await ethers.getSigners();
  const tr = await ethers.deployContract("TrustReview", [[m1.address, m2.address, m3.address]]);
  const deployGas = (await tr.deploymentTransaction()!.wait())!.gasUsed;
  const price = ethers.parseEther("0.01");
  const gas = async (p: Promise<{ wait: () => Promise<{ gasUsed: bigint } | null> }>) => (await (await p).wait())!.gasUsed;

  const rows: [string, bigint][] = [["Déploiement du contrat", deployGas]];
  rows.push(["applyShop", await gas(tr.connect(merchant).applyShop("Café Yasmine", "Café", "Tunis"))]);
  rows.push(["approveShop", await gas(tr.approveShop(1))]);
  rows.push(["addProduct", await gas(tr.connect(merchant).addProduct(1, "Café crème", price))]);
  rows.push(["buy (premier achat)", await gas(tr.connect(a).buy(1, { value: price }))]);
  await tr.connect(b).buy(1, { value: price });
  await tr.connect(c).buy(1, { value: price });
  await tr.connect(d).buy(1, { value: price });
  rows.push(["writeReview, sans commentaire", await gas(tr.connect(a).writeReview(1, 5, ""))]);
  rows.push(["writeReview, 100 octets", await gas(tr.connect(b).writeReview(2, 4, "x".repeat(100)))]);
  rows.push(["writeReview, 500 octets (maximum)", await gas(tr.connect(c).writeReview(3, 3, "x".repeat(500)))]);
  rows.push(["editReview, 100 octets", await gas(tr.connect(b).editReview(2, 2, "y".repeat(100)))]);
  rows.push(["replyToReview, 100 octets", await gas(tr.connect(merchant).replyToReview(2, "z".repeat(100)))]);
  rows.push(["voteHide (1er vote)", await gas(tr.connect(m1).voteHide(3, 0, 1))]);
  rows.push(["voteHide (2e vote, quorum atteint)", await gas(tr.connect(m2).voteHide(3, 0, 1))]);
  rows.push(["refund", await gas(tr.connect(merchant).refund(4, { value: price }))]);
  rows.push(["withdraw", await gas(tr.connect(merchant).withdraw())]);

  const gwei = 10n; // hypothèse : 10 gwei par unité de gas
  console.log("Fonction | gas utilisé | coût à 10 gwei");
  for (const [label, g] of rows) console.log(`${label} | ${g.toString()} | ${ethers.formatEther(g * gwei * 10n ** 9n)} ETH`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
