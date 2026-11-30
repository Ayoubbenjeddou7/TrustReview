import { expect } from "chai";
import { ethers } from "hardhat";
import { loadFixture, time } from "@nomicfoundation/hardhat-toolbox/network-helpers";

const DAY = 24 * 60 * 60;
const PRICE = ethers.parseEther("0.01");
const FEE = (PRICE * 200n) / 10_000n; // 2 %

// Enums (must match the contract)
const Shop = { None: 0, Pending: 1, Active: 2, Suspended: 3, Rejected: 4 };
const Target = { Review: 0, Reply: 1 };
const Reason = { None: 0, Abuse: 1, PersonalData: 2, Spam: 3, OffTopic: 4 };

async function deployFixture() {
  const [admin, mod1, mod2, mod3, merchant, merchant2, alice, bob, outsider] = await ethers.getSigners();
  const tr = await ethers.deployContract("TrustReview", [[mod1.address, mod2.address, mod3.address]]);
  return { tr, admin, mod1, mod2, mod3, merchant, merchant2, alice, bob, outsider };
}

/** Active shop #1 owned by `merchant` with product #1 at PRICE. */
async function shopFixture() {
  const f = await deployFixture();
  await f.tr.connect(f.merchant).applyShop("Café Yasmine", "Café", "Tunis");
  await f.tr.approveShop(1);
  await f.tr.connect(f.merchant).addProduct(1, "Café crème", PRICE);
  return f;
}

/** shopFixture + alice bought product #1 (purchase #1). */
async function purchaseFixture() {
  const f = await shopFixture();
  await f.tr.connect(f.alice).buy(1, { value: PRICE });
  return f;
}

/** purchaseFixture + alice wrote review #1 (4 stars). */
async function reviewFixture() {
  const f = await purchaseFixture();
  await f.tr.connect(f.alice).writeReview(1, 4, "Très bon café, service rapide.");
  return f;
}

describe("TrustReview", () => {
  describe("Deployment", () => {
    it("sets the admin and three fixed moderators", async () => {
      const { tr, admin, mod1, mod2, mod3, outsider } = await loadFixture(deployFixture);
      expect(await tr.owner()).to.equal(admin.address);
      expect(await tr.moderators()).to.deep.equal([mod1.address, mod2.address, mod3.address]);
      expect(await tr.isModerator(mod2.address)).to.equal(true);
      expect(await tr.isModerator(outsider.address)).to.equal(false);
      expect(await tr.isModerator(admin.address)).to.equal(false);
    });

    it("rejects a zero, duplicated or admin moderator", async () => {
      const [admin, a, b] = await ethers.getSigners();
      const F = await ethers.getContractFactory("TrustReview");
      await expect(F.deploy([a.address, b.address, ethers.ZeroAddress])).to.be.revertedWithCustomError(F, "InvalidModerators");
      await expect(F.deploy([a.address, b.address, a.address])).to.be.revertedWithCustomError(F, "InvalidModerators");
      await expect(F.deploy([a.address, b.address, admin.address])).to.be.revertedWithCustomError(F, "InvalidModerators");
    });

    it("cannot renounce ownership (shops could never be approved again)", async () => {
      const { tr } = await loadFixture(deployFixture);
      await expect(tr.renounceOwnership()).to.be.revertedWithCustomError(tr, "RenounceDisabled");
    });

    it("transfers the admin role in two steps", async () => {
      const { tr, admin, outsider } = await loadFixture(deployFixture);
      await tr.transferOwnership(outsider.address);
      expect(await tr.owner()).to.equal(admin.address);
      await tr.connect(outsider).acceptOwnership();
      expect(await tr.owner()).to.equal(outsider.address);
    });
  });

  describe("Shops", () => {
    it("lets a merchant apply and the admin approve", async () => {
      const { tr, merchant } = await loadFixture(deployFixture);
      await expect(tr.connect(merchant).applyShop("Café Yasmine", "Café", "Tunis"))
        .to.emit(tr, "ShopApplied")
        .withArgs(1, merchant.address, "Café Yasmine", "Café", "Tunis");
      expect((await tr.getShop(1)).status).to.equal(Shop.Pending);
      await expect(tr.approveShop(1)).to.emit(tr, "ShopStatusChanged").withArgs(1, Shop.Active);
      const s = await tr.getShop(1);
      expect(s.status).to.equal(Shop.Active);
      expect(s.owner).to.equal(merchant.address);
    });

    it("only the admin manages shop statuses", async () => {
      const { tr, merchant, mod1 } = await loadFixture(deployFixture);
      await tr.connect(merchant).applyShop("Café", "Café", "Tunis");
      await expect(tr.connect(merchant).approveShop(1)).to.be.revertedWithCustomError(tr, "OwnableUnauthorizedAccount");
      await expect(tr.connect(mod1).rejectShop(1)).to.be.revertedWithCustomError(tr, "OwnableUnauthorizedAccount");
    });

    it("enforces the shop state machine", async () => {
      const { tr, merchant } = await loadFixture(deployFixture);
      await expect(tr.approveShop(1)).to.be.revertedWithCustomError(tr, "ShopNotFound");
      await tr.connect(merchant).applyShop("Café", "Café", "Tunis");
      await expect(tr.suspendShop(1)).to.be.revertedWithCustomError(tr, "WrongShopStatus").withArgs(Shop.Pending);
      await tr.rejectShop(1);
      await expect(tr.approveShop(1)).to.be.revertedWithCustomError(tr, "WrongShopStatus").withArgs(Shop.Rejected);

      await tr.connect(merchant).applyShop("Café 2", "Café", "Tunis");
      await tr.approveShop(2);
      await expect(tr.suspendShop(2)).to.emit(tr, "ShopStatusChanged").withArgs(2, Shop.Suspended);
      await expect(tr.reinstateShop(2)).to.emit(tr, "ShopStatusChanged").withArgs(2, Shop.Active);
    });

    it("validates text lengths", async () => {
      const { tr, merchant } = await loadFixture(deployFixture);
      await expect(tr.connect(merchant).applyShop("", "Café", "Tunis")).to.be.revertedWithCustomError(tr, "InvalidText");
      await expect(tr.connect(merchant).applyShop("x".repeat(65), "Café", "Tunis")).to.be.revertedWithCustomError(tr, "InvalidText");
      await expect(tr.connect(merchant).applyShop("Café", "x".repeat(33), "Tunis")).to.be.revertedWithCustomError(tr, "InvalidText");
      await expect(tr.connect(merchant).applyShop("Café", "Café", "")).to.be.revertedWithCustomError(tr, "InvalidText");
    });
  });

  describe("Products", () => {
    it("only the owner of an active shop adds products", async () => {
      const { tr, merchant, merchant2 } = await loadFixture(deployFixture);
      await tr.connect(merchant).applyShop("Café", "Café", "Tunis");
      await expect(tr.connect(merchant).addProduct(1, "Thé", PRICE))
        .to.be.revertedWithCustomError(tr, "WrongShopStatus")
        .withArgs(Shop.Pending);
      await tr.approveShop(1);
      await expect(tr.connect(merchant2).addProduct(1, "Thé", PRICE)).to.be.revertedWithCustomError(tr, "NotShopOwner");
      await expect(tr.connect(merchant).addProduct(1, "Thé", 0)).to.be.revertedWithCustomError(tr, "InvalidPrice");
      await expect(tr.connect(merchant).addProduct(1, "Thé", PRICE)).to.emit(tr, "ProductAdded").withArgs(1, 1, "Thé", PRICE);
    });

    it("only the owner updates a product", async () => {
      const { tr, merchant, merchant2 } = await loadFixture(shopFixture);
      await expect(tr.connect(merchant2).updateProduct(1, PRICE, false)).to.be.revertedWithCustomError(tr, "NotShopOwner");
      await expect(tr.connect(merchant).updateProduct(9, PRICE, false)).to.be.revertedWithCustomError(tr, "ProductNotFound");
      await expect(tr.connect(merchant).updateProduct(1, PRICE * 2n, false))
        .to.emit(tr, "ProductUpdated")
        .withArgs(1, 1, PRICE * 2n, false);
    });
  });

  describe("Purchases", () => {
    it("credits 98 % to the merchant and 2 % to the platform, without sending ETH", async () => {
      const { tr, merchant, alice } = await loadFixture(shopFixture);
      const tx = tr.connect(alice).buy(1, { value: PRICE });
      await expect(tx).to.emit(tr, "Purchased").withArgs(1, 1, alice.address, 1, PRICE, FEE);
      await expect(tx).to.changeEtherBalances([alice, tr], [-PRICE, PRICE]);
      expect(await tr.pendingWithdrawals(merchant.address)).to.equal(PRICE - FEE);
      expect(await tr.accruedFees()).to.equal(FEE);
      const p = await tr.getPurchase(1);
      expect(p.buyer).to.equal(alice.address);
      expect(p.amount).to.equal(PRICE);
      expect(p.reviewId).to.equal(0);
    });

    it("rejects a wrong amount (including after a price change)", async () => {
      const { tr, merchant, alice } = await loadFixture(shopFixture);
      await expect(tr.connect(alice).buy(1, { value: PRICE - 1n }))
        .to.be.revertedWithCustomError(tr, "WrongAmount")
        .withArgs(PRICE, PRICE - 1n);
      await tr.connect(merchant).updateProduct(1, PRICE * 3n, true);
      await expect(tr.connect(alice).buy(1, { value: PRICE }))
        .to.be.revertedWithCustomError(tr, "WrongAmount")
        .withArgs(PRICE * 3n, PRICE);
    });

    it("forbids the merchant from buying in their own shop", async () => {
      const { tr, merchant } = await loadFixture(shopFixture);
      await expect(tr.connect(merchant).buy(1, { value: PRICE })).to.be.revertedWithCustomError(tr, "SelfPurchase");
    });

    it("rejects unknown, inactive products and non-active shops", async () => {
      const { tr, merchant, alice } = await loadFixture(shopFixture);
      await expect(tr.connect(alice).buy(42, { value: PRICE })).to.be.revertedWithCustomError(tr, "ProductNotFound");
      await tr.connect(merchant).updateProduct(1, PRICE, false);
      await expect(tr.connect(alice).buy(1, { value: PRICE })).to.be.revertedWithCustomError(tr, "ProductInactive");
      await tr.connect(merchant).updateProduct(1, PRICE, true);
      await tr.suspendShop(1);
      await expect(tr.connect(alice).buy(1, { value: PRICE }))
        .to.be.revertedWithCustomError(tr, "WrongShopStatus")
        .withArgs(Shop.Suspended);
    });
  });

  describe("Refunds", () => {
    it("refunds the full amount from the merchant balance + msg.value, keeps the fee", async () => {
      const { tr, merchant, alice } = await loadFixture(purchaseFixture);
      // Merchant balance = PRICE - FEE, so the merchant must add FEE.
      await expect(tr.connect(merchant).refund(1)).to.be.revertedWithCustomError(tr, "InsufficientBalance");
      await expect(tr.connect(merchant).refund(1, { value: FEE }))
        .to.emit(tr, "Refunded")
        .withArgs(1, 1, alice.address, PRICE);
      expect(await tr.pendingWithdrawals(merchant.address)).to.equal(0);
      expect(await tr.pendingWithdrawals(alice.address)).to.equal(PRICE);
      expect(await tr.accruedFees()).to.equal(FEE);
      expect((await tr.getPurchase(1)).refunded).to.equal(true);
    });

    it("refuses a second refund, a stranger, a late refund or an excessive msg.value", async () => {
      const { tr, merchant, merchant2, alice } = await loadFixture(purchaseFixture);
      await expect(tr.connect(merchant2).refund(1, { value: PRICE })).to.be.revertedWithCustomError(tr, "NotShopOwner");
      await expect(tr.connect(merchant).refund(1, { value: PRICE + 1n })).to.be.revertedWithCustomError(tr, "WrongAmount");
      await tr.connect(merchant).refund(1, { value: PRICE });
      await expect(tr.connect(merchant).refund(1, { value: PRICE })).to.be.revertedWithCustomError(tr, "AlreadyRefunded");

      await tr.connect(alice).buy(1, { value: PRICE });
      await time.increase(30 * DAY + 1);
      await expect(tr.connect(merchant).refund(2, { value: PRICE })).to.be.revertedWithCustomError(tr, "RefundWindowClosed");
    });

    it("never removes the right to review (no buying silence)", async () => {
      const { tr, merchant, alice } = await loadFixture(purchaseFixture);
      await tr.connect(merchant).refund(1, { value: PRICE });
      await expect(tr.connect(alice).writeReview(1, 1, "Remboursé mais très déçu.")).to.emit(tr, "ReviewPosted");
    });
  });

  describe("Reviews", () => {
    it("lets the buyer review their purchase and updates the average", async () => {
      const { tr, alice } = await loadFixture(purchaseFixture);
      await expect(tr.connect(alice).writeReview(1, 4, "Très bon café."))
        .to.emit(tr, "ReviewPosted")
        .withArgs(1, 1, alice.address, 1, 4, "Très bon café.");
      const r = await tr.getReview(1);
      expect(r.author).to.equal(alice.address);
      expect(r.rating).to.equal(4);
      expect(r.version).to.equal(1);
      expect((await tr.getPurchase(1)).reviewId).to.equal(1);
      expect(await tr.averageRating(1)).to.equal(400);
      const s = await tr.getShop(1);
      expect(s.reviewCount).to.equal(1);
      expect(s.visibleCount).to.equal(1);
    });

    it("accepts a rating without comment", async () => {
      const { tr, alice } = await loadFixture(purchaseFixture);
      await expect(tr.connect(alice).writeReview(1, 5, "")).to.emit(tr, "ReviewPosted");
    });

    it("refuses a review without purchase or on someone else's purchase", async () => {
      const { tr, bob } = await loadFixture(purchaseFixture);
      await expect(tr.connect(bob).writeReview(99, 5, "Fake")).to.be.revertedWithCustomError(tr, "PurchaseNotFound");
      await expect(tr.connect(bob).writeReview(1, 5, "Fake")).to.be.revertedWithCustomError(tr, "NotBuyer");
    });

    it("refuses a second review on the same purchase", async () => {
      const { tr, alice } = await loadFixture(reviewFixture);
      await expect(tr.connect(alice).writeReview(1, 5, "Encore")).to.be.revertedWithCustomError(tr, "AlreadyReviewed");
    });

    it("refuses an invalid rating or a comment over 500 bytes", async () => {
      const { tr, alice } = await loadFixture(purchaseFixture);
      await expect(tr.connect(alice).writeReview(1, 0, "x")).to.be.revertedWithCustomError(tr, "InvalidRating");
      await expect(tr.connect(alice).writeReview(1, 6, "x")).to.be.revertedWithCustomError(tr, "InvalidRating");
      await expect(tr.connect(alice).writeReview(1, 5, "x".repeat(501))).to.be.revertedWithCustomError(tr, "InvalidText");
      // 500 bytes of accented text: "é" is 2 bytes in UTF-8
      await expect(tr.connect(alice).writeReview(1, 5, "é".repeat(251))).to.be.revertedWithCustomError(tr, "InvalidText");
      await expect(tr.connect(alice).writeReview(1, 5, "é".repeat(250))).to.emit(tr, "ReviewPosted");
    });

    it("closes the review window after 90 days", async () => {
      const { tr, alice } = await loadFixture(purchaseFixture);
      await time.increase(90 * DAY + 1);
      await expect(tr.connect(alice).writeReview(1, 5, "Tard")).to.be.revertedWithCustomError(tr, "ReviewWindowClosed");
    });

    it("enforces a 30-day cooldown per wallet and per shop", async () => {
      const { tr, merchant, merchant2, alice } = await loadFixture(reviewFixture);
      await tr.connect(alice).buy(1, { value: PRICE }); // purchase #2
      const last = await tr.lastReviewAt(alice.address, 1);
      await expect(tr.connect(alice).writeReview(2, 5, "Encore mieux"))
        .to.be.revertedWithCustomError(tr, "ReviewCooldown")
        .withArgs(last + BigInt(30 * DAY));

      // Another shop is not affected by the cooldown.
      await tr.connect(merchant2).applyShop("Librairie", "Librairie", "Sfax");
      await tr.approveShop(2);
      await tr.connect(merchant2).addProduct(2, "Livre", PRICE);
      await tr.connect(alice).buy(2, { value: PRICE }); // purchase #3
      await expect(tr.connect(alice).writeReview(3, 5, "Super librairie")).to.emit(tr, "ReviewPosted");

      await time.increase(30 * DAY);
      await expect(tr.connect(alice).writeReview(2, 5, "Encore mieux")).to.emit(tr, "ReviewPosted");
    });

    it("still accepts reviews when the shop is suspended", async () => {
      const { tr, alice } = await loadFixture(purchaseFixture);
      await tr.suspendShop(1);
      await expect(tr.connect(alice).writeReview(1, 1, "Mauvaise expérience")).to.emit(tr, "ReviewPosted");
    });

    it("has no way to delete a review", async () => {
      const { tr } = await loadFixture(deployFixture);
      const names = tr.interface.fragments.filter((f) => f.type === "function").map((f) => (f as any).name.toLowerCase());
      expect(names.some((n: string) => n.includes("delete") || n.includes("remove"))).to.equal(false);
    });
  });

  describe("Edits and replies", () => {
    it("allows one edit within 7 days and keeps the original", async () => {
      const { tr, alice } = await loadFixture(reviewFixture);
      await expect(tr.connect(alice).editReview(1, 2, "Finalement le café était froid."))
        .to.emit(tr, "ReviewEdited")
        .withArgs(1, 1, 2, "Finalement le café était froid.");
      const r = await tr.getReview(1);
      expect(r.version).to.equal(2);
      expect(r.rating).to.equal(2);
      expect(r.originalRating).to.equal(4);
      expect(r.originalComment).to.equal("Très bon café, service rapide.");
      expect(await tr.averageRating(1)).to.equal(200);
      await expect(tr.connect(alice).editReview(1, 3, "Encore")).to.be.revertedWithCustomError(tr, "AlreadyEdited");
    });

    it("refuses an edit by someone else or after 7 days", async () => {
      const { tr, alice, merchant } = await loadFixture(reviewFixture);
      await expect(tr.connect(merchant).editReview(1, 5, "Parfait !")).to.be.revertedWithCustomError(tr, "NotAuthor");
      await time.increase(7 * DAY + 1);
      await expect(tr.connect(alice).editReview(1, 5, "x")).to.be.revertedWithCustomError(tr, "EditWindowClosed");
    });

    it("lets only the merchant reply, once", async () => {
      const { tr, merchant, merchant2, alice } = await loadFixture(reviewFixture);
      await expect(tr.connect(alice).replyToReview(1, "Merci")).to.be.revertedWithCustomError(tr, "NotShopOwner");
      await expect(tr.connect(merchant2).replyToReview(1, "Merci")).to.be.revertedWithCustomError(tr, "NotShopOwner");
      await expect(tr.connect(merchant).replyToReview(1, "")).to.be.revertedWithCustomError(tr, "InvalidText");
      await expect(tr.connect(merchant).replyToReview(1, "Merci pour votre visite !"))
        .to.emit(tr, "ReplyPosted")
        .withArgs(1, 1, "Merci pour votre visite !");
      await expect(tr.connect(merchant).replyToReview(1, "Encore merci")).to.be.revertedWithCustomError(tr, "AlreadyReplied");
      expect((await tr.getReview(1)).reply).to.equal("Merci pour votre visite !");
    });
  });

  describe("Moderation (2-of-3 quorum)", () => {
    it("hides a review only when two moderators agree, and keeps the text", async () => {
      const { tr, mod1, mod2 } = await loadFixture(reviewFixture);
      await expect(tr.connect(mod1).voteHide(1, Target.Review, Reason.Abuse))
        .to.emit(tr, "ModerationVote")
        .withArgs(1, Target.Review, mod1.address, true, Reason.Abuse, 1);
      expect((await tr.getModeration(1, Target.Review)).hidden).to.equal(false);
      expect(await tr.averageRating(1)).to.equal(400);

      await expect(tr.connect(mod2).voteHide(1, Target.Review, Reason.Abuse))
        .to.emit(tr, "ContentHidden")
        .withArgs(1, Target.Review, Reason.Abuse);
      const m = await tr.getModeration(1, Target.Review);
      expect(m.hidden).to.equal(true);
      expect(m.reason).to.equal(Reason.Abuse);

      const s = await tr.getShop(1);
      expect(s.visibleCount).to.equal(0);
      expect(s.hiddenCount).to.equal(1);
      expect(await tr.averageRating(1)).to.equal(0);
      // Hidden is not deleted:
      expect((await tr.getReview(1)).comment).to.equal("Très bon café, service rapide.");
    });

    it("can restore hidden content with a new quorum", async () => {
      const { tr, mod1, mod2, mod3 } = await loadFixture(reviewFixture);
      await tr.connect(mod1).voteHide(1, Target.Review, Reason.Spam);
      await tr.connect(mod2).voteHide(1, Target.Review, Reason.Spam);
      await expect(tr.connect(mod1).voteHide(1, Target.Review, Reason.Spam)).to.be.revertedWithCustomError(tr, "AlreadyInState");

      await tr.connect(mod3).voteRestore(1, Target.Review);
      expect(await tr.hasVoted(1, Target.Review, mod3.address)).to.equal(true);
      await expect(tr.connect(mod1).voteRestore(1, Target.Review)).to.emit(tr, "ContentRestored").withArgs(1, Target.Review);
      expect((await tr.getModeration(1, Target.Review)).hidden).to.equal(false);
      expect(await tr.averageRating(1)).to.equal(400);
    });

    it("refuses non-moderators, double votes, missing reasons and edits of hidden reviews", async () => {
      const { tr, admin, mod1, mod2, alice } = await loadFixture(reviewFixture);
      await expect(tr.connect(admin).voteHide(1, Target.Review, Reason.Abuse)).to.be.revertedWithCustomError(tr, "NotModerator");
      await expect(tr.connect(mod1).voteHide(1, Target.Review, Reason.None)).to.be.revertedWithCustomError(tr, "InvalidReason");
      await tr.connect(mod1).voteHide(1, Target.Review, Reason.Abuse);
      await expect(tr.connect(mod1).voteHide(1, Target.Review, Reason.Abuse)).to.be.revertedWithCustomError(tr, "AlreadyVoted");
      await expect(tr.connect(mod1).voteRestore(1, Target.Review)).to.be.revertedWithCustomError(tr, "AlreadyInState");
      await tr.connect(mod2).voteHide(1, Target.Review, Reason.Abuse);
      await expect(tr.connect(alice).editReview(1, 5, "x")).to.be.revertedWithCustomError(tr, "ContentIsHidden");
    });

    it("moderates the merchant's reply separately", async () => {
      const { tr, merchant, mod1, mod2 } = await loadFixture(reviewFixture);
      await expect(tr.connect(mod1).voteHide(1, Target.Reply, Reason.Abuse)).to.be.revertedWithCustomError(tr, "NoReply");
      await tr.connect(merchant).replyToReview(1, "Insulte");
      await tr.connect(mod1).voteHide(1, Target.Reply, Reason.Abuse);
      await tr.connect(mod2).voteHide(1, Target.Reply, Reason.Abuse);
      expect((await tr.getModeration(1, Target.Reply)).hidden).to.equal(true);
      expect((await tr.getModeration(1, Target.Review)).hidden).to.equal(false);
      expect(await tr.averageRating(1)).to.equal(400); // a reply never affects the rating
    });

    it("prevents a moderator from moderating their own review or shop", async () => {
      const f = await loadFixture(shopFixture);
      const { tr, mod1, mod2 } = f;
      await tr.connect(mod1).buy(1, { value: PRICE });
      await tr.connect(mod1).writeReview(1, 5, "Mon avis");
      await expect(tr.connect(mod1).voteHide(1, Target.Review, Reason.Spam)).to.be.revertedWithCustomError(tr, "ConflictOfInterest");

      await tr.connect(mod2).applyShop("Boutique du modérateur", "Mode", "Sousse");
      await tr.approveShop(2);
      await tr.connect(mod2).addProduct(2, "T-shirt", PRICE);
      await tr.connect(f.alice).buy(2, { value: PRICE });
      await tr.connect(f.alice).writeReview(2, 1, "Mauvaise qualité");
      await expect(tr.connect(mod2).voteHide(2, Target.Review, Reason.Abuse)).to.be.revertedWithCustomError(tr, "ConflictOfInterest");
    });
  });

  describe("Withdrawals", () => {
    it("pays the merchant and the platform", async () => {
      const { tr, admin, merchant, outsider } = await loadFixture(purchaseFixture);
      await expect(tr.connect(merchant).withdraw()).to.changeEtherBalances([merchant, tr], [PRICE - FEE, -(PRICE - FEE)]);
      await expect(tr.connect(merchant).withdraw()).to.be.revertedWithCustomError(tr, "NothingToWithdraw");

      await expect(tr.connect(outsider).withdrawFees(outsider.address)).to.be.revertedWithCustomError(tr, "OwnableUnauthorizedAccount");
      await expect(tr.withdrawFees(ethers.ZeroAddress)).to.be.revertedWithCustomError(tr, "InvalidAddress");
      await expect(tr.withdrawFees(admin.address)).to.changeEtherBalances([admin, tr], [FEE, -FEE]);
      await expect(tr.withdrawFees(admin.address)).to.be.revertedWithCustomError(tr, "NothingToWithdraw");
    });

    it("lets a refunded customer withdraw", async () => {
      const { tr, merchant, alice } = await loadFixture(purchaseFixture);
      await tr.connect(merchant).refund(1, { value: PRICE });
      await expect(tr.connect(alice).withdraw()).to.changeEtherBalances([alice, tr], [PRICE, -PRICE]);
    });

    it("a merchant contract that refuses ETH only blocks itself", async () => {
      const { tr, alice } = await loadFixture(deployFixture);
      const hostile = await ethers.deployContract("RejectingReceiver", [await tr.getAddress()]);
      await hostile.applyShop("Hostile");
      await tr.approveShop(1);
      await hostile.addProduct(1, PRICE);
      await tr.connect(alice).buy(1, { value: PRICE }); // buying works: no ETH is pushed
      await hostile.setRefuse(true);
      await expect(hostile.withdraw()).to.be.revertedWithCustomError(tr, "TransferFailed");
      expect(await tr.pendingWithdrawals(await hostile.getAddress())).to.equal(PRICE - FEE); // nothing lost
      await hostile.setRefuse(false);
      await hostile.withdraw();
      expect(await tr.pendingWithdrawals(await hostile.getAddress())).to.equal(0);
    });

    it("blocks a reentrant withdraw", async () => {
      const { tr, alice } = await loadFixture(deployFixture);
      const attacker = await ethers.deployContract("RejectingReceiver", [await tr.getAddress()]);
      await attacker.applyShop("Attacker");
      await tr.approveShop(1);
      await attacker.addProduct(1, PRICE);
      await tr.connect(alice).buy(1, { value: PRICE });
      await tr.connect(alice).buy(1, { value: PRICE });
      await attacker.setReenter(true);
      // The nested withdraw reverts, so the outer transfer fails and nothing moves.
      await expect(attacker.withdraw()).to.be.revertedWithCustomError(tr, "TransferFailed");
      expect(await tr.pendingWithdrawals(await attacker.getAddress())).to.equal(2n * (PRICE - FEE));
    });
  });

  describe("Invariant", () => {
    it("contract balance == pending withdrawals + accrued fees after a mixed scenario", async () => {
      const { tr, merchant, merchant2, alice, bob, admin } = await loadFixture(shopFixture);
      await tr.connect(merchant2).applyShop("Librairie", "Livres", "Sfax");
      await tr.approveShop(2);
      await tr.connect(merchant2).addProduct(2, "Livre", ethers.parseEther("0.037"));

      await tr.connect(alice).buy(1, { value: PRICE });
      await tr.connect(bob).buy(1, { value: PRICE });
      await tr.connect(bob).buy(2, { value: ethers.parseEther("0.037") });
      await tr.connect(merchant).refund(2, { value: FEE });
      await tr.connect(alice).buy(2, { value: ethers.parseEther("0.037") });
      await tr.connect(merchant2).withdraw();
      await tr.withdrawFees(admin.address);
      await tr.connect(bob).withdraw();

      const accounts = [merchant, merchant2, alice, bob, admin];
      let pending = 0n;
      for (const a of accounts) pending += await tr.pendingWithdrawals(a.address);
      const balance = await ethers.provider.getBalance(await tr.getAddress());
      expect(balance).to.equal(pending + (await tr.accruedFees()));
    });
  });
});
