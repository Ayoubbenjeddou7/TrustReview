import { ethers } from "hardhat";
import * as fs from "fs";
import * as path from "path";

/**
 * Plan B for the defence: replays the rejected scenarios from the command line
 * (npm run demo:refus). Each attempt is simulated against the deployed contract
 * with the Hardhat test accounts; the contract's own error name is printed.
 * Nothing changes on-chain (a refused call has no effect).
 *
 * Run after `npm run demo:reset` (it relies on the seeded data).
 */
async function main() {
  const file = path.resolve(__dirname, "..", "..", "backend", "src", "chain", "deployment.json");
  const { address } = JSON.parse(fs.readFileSync(file, "utf8"));
  const s = await ethers.getSigners();
  const [, mod1, , , cafe, , amine, sarra, nour] = s;
  const tr = await ethers.getContractAt("TrustReview", address);
  const price = (await tr.getProduct(1)).price;

  const attempts: [string, string, () => Promise<unknown>][] = [
    ["Nour écrit un avis sur l'achat n° 1 d'Amine (pas d'avis sans achat)", "NotBuyer", () => tr.connect(nour).writeReview.staticCall(1, 5, "Faux avis")],
    ["Amine note une 2e fois son achat n° 1 (un avis par achat)", "AlreadyReviewed", () => tr.connect(amine).writeReview.staticCall(1, 5, "Encore")],
    ["Sarra donne 6 étoiles à son achat n° 5", "InvalidRating", () => tr.connect(sarra).writeReview.staticCall(5, 6, "Six étoiles")],
    ["Café Yasmine achète chez lui pour s'auto-noter", "SelfPurchase", () => tr.connect(cafe).buy.staticCall(1, { value: price })],
    ["Nour paie 1 wei de moins que le prix", "WrongAmount", () => tr.connect(nour).buy.staticCall(1, { value: price - 1n })],
    ["Le commerçant modifie l'avis n° 1 d'Amine", "NotAuthor", () => tr.connect(cafe).editReview.staticCall(1, 5, "Parfait")],
    ["Nour (non modérateur) vote pour masquer l'avis n° 1", "NotModerator", () => tr.connect(nour).voteHide.staticCall(1, 0, 1)],
    ["Le modérateur 1 vote une 2e fois sur l'avis n° 4 déjà masqué", "AlreadyInState", () => tr.connect(mod1).voteHide.staticCall(4, 0, 1)],
    ["Nour valide la pâtisserie sans être administrateur", "OwnableUnauthorizedAccount", () => tr.connect(nour).approveShop.staticCall(3)],
    ["Le commerçant répond une 2e fois à l'avis n° 1", "AlreadyReplied", () => tr.connect(cafe).replyToReview.staticCall(1, "Encore merci")],
  ];

  let ok = 0;
  for (const [label, expected, attempt] of attempts) {
    try {
      await attempt();
      console.log(`  ✗ ${label}\n      ACCEPTÉ alors qu'on attendait ${expected}`);
    } catch (err) {
      const e = err as { revert?: { name?: string }; data?: string | { data?: string } };
      const raw = typeof e.data === "string" ? e.data : e.data?.data;
      const name = e.revert?.name ?? (raw ? tr.interface.parseError(raw)?.name : undefined);
      const good = name === expected;
      if (good) ok++;
      console.log(`  ${good ? "✓" : "✗"} ${label}\n      refusé par le contrat : ${name ?? (err as Error).message}`);
    }
  }
  console.log(`\n${ok}/${attempts.length} tentatives refusées avec l'erreur attendue.`);
  if (ok !== attempts.length) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
