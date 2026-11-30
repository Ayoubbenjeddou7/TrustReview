import { ethers } from "hardhat";
import * as fs from "fs";
import * as path from "path";

/**
 * Fills the freshly deployed contract with demo data (test accounts, test ETH, fictional shops).
 * Every piece of data is created by real transactions signed by the Hardhat test accounts,
 * exactly as users would do in MetaMask. The backend indexer then picks everything up.
 *
 * Accounts (Hardhat defaults):
 *  #0 admin · #1 #2 #3 moderators · #4 Café Yasmine · #5 Librairie El Kitab
 *  #6 client « Amine » · #7 client « Sarra » · #8 client « Nour » (no purchase: live demo)
 *  #9 Pâtisserie Les Délices (application pending)
 */
async function main() {
  const file = path.resolve(__dirname, "..", "..", "backend", "src", "chain", "deployment.json");
  if (!fs.existsSync(file)) throw new Error("Deploy first: npx hardhat run scripts/deploy.ts --network localhost");
  const { address } = JSON.parse(fs.readFileSync(file, "utf8"));

  const s = await ethers.getSigners();
  const [admin, mod1, mod2, , cafe, librairie, amine, sarra, , patisserie] = s;
  const tr = await ethers.getContractAt("TrustReview", address);
  const eth = (v: string) => ethers.parseEther(v);
  const step = async (label: string, p: Promise<{ wait: () => Promise<unknown> }>) => {
    await (await p).wait();
    console.log("  ✓", label);
  };

  console.log("Seeding TrustReview at", address);

  // Shops
  await step("Café Yasmine applies", tr.connect(cafe).applyShop("Café Yasmine", "Café", "Tunis"));
  await step("Librairie El Kitab applies", tr.connect(librairie).applyShop("Librairie El Kitab", "Librairie", "Sfax"));
  await step("Pâtisserie Les Délices applies (stays pending)", tr.connect(patisserie).applyShop("Pâtisserie Les Délices", "Pâtisserie", "Sousse"));
  await step("admin approves shop #1", tr.connect(admin).approveShop(1));
  await step("admin approves shop #2", tr.connect(admin).approveShop(2));

  // Products
  await step("product #1 Café crème", tr.connect(cafe).addProduct(1, "Café crème", eth("0.004")));
  await step("product #2 Thé à la menthe", tr.connect(cafe).addProduct(1, "Thé à la menthe", eth("0.003")));
  await step("product #3 Petit-déjeuner complet", tr.connect(cafe).addProduct(1, "Petit-déjeuner complet", eth("0.012")));
  await step("product #4 Roman « Le Prophète »", tr.connect(librairie).addProduct(2, "Roman « Le Prophète »", eth("0.02")));
  await step("product #5 Cahier 200 pages", tr.connect(librairie).addProduct(2, "Cahier 200 pages", eth("0.005")));

  // Purchases + reviews
  await step("Amine buys a café crème (#1)", tr.connect(amine).buy(1, { value: eth("0.004") }));
  await step("Amine reviews it 5★", tr.connect(amine).writeReview(1, 5, "Excellent café crème, le service est rapide et le personnel très accueillant. Je recommande !"));
  await step("Café Yasmine replies", tr.connect(cafe).replyToReview(1, "Merci beaucoup pour votre visite, à très bientôt !"));

  await step("Sarra buys a breakfast (#2)", tr.connect(sarra).buy(3, { value: eth("0.012") }));
  await step("Sarra reviews it 3★", tr.connect(sarra).writeReview(2, 3, "Petit-déjeuner copieux et bon, mais 25 minutes d'attente un samedi matin."));

  await step("Amine buys a novel (#3)", tr.connect(amine).buy(4, { value: eth("0.02") }));
  await step("Amine reviews it 4★", tr.connect(amine).writeReview(3, 4, "Bon choix de livres en arabe et en français, prix corrects."));

  await step("Sarra buys a notebook (#4)", tr.connect(sarra).buy(5, { value: eth("0.005") }));
  await step(
    "Sarra posts a review containing a phone number",
    tr.connect(sarra).writeReview(4, 1, "Vendeur désagréable. Appelez-le au 22 123 456 pour lui dire ce que vous en pensez !"),
  );
  await step("moderator 1 votes to hide it (personal data)", tr.connect(mod1).voteHide(4, 0, 2));
  await step("moderator 2 votes to hide it: quorum reached", tr.connect(mod2).voteHide(4, 0, 2));

  await step("Sarra buys a mint tea (#5)", tr.connect(sarra).buy(2, { value: eth("0.003") }));
  await step("Café Yasmine refunds it", tr.connect(cafe).refund(5, { value: eth("0.003") }));

  const avg = async (id: number) => Number(await tr.averageRating(id)) / 100;
  console.log(`Done. Café Yasmine ${await avg(1)}★, Librairie El Kitab ${await avg(2)}★ (hidden reviews excluded).`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
