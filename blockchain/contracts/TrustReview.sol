// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title TrustReview — tamper-proof customer reviews
/// @notice A customer can only review a shop after paying through this contract.
///         Reviews can never be deleted: not by the merchant, the admin or the platform.
///         Abusive content can only be *hidden* by a 2-of-3 quorum of moderators fixed at
///         deployment, with a public reason, and the decision can be reversed the same way.
/// @dev Pull payments only: no function except `withdraw` / `withdrawFees` sends ETH.
contract TrustReview is Ownable2Step, ReentrancyGuard {
    // ───────────────────────────── Constants ─────────────────────────────

    uint256 public constant FEE_BPS = 200; // 2 % platform commission
    uint256 public constant BPS = 10_000;
    uint256 public constant REVIEW_WINDOW = 90 days; // time to review after a purchase
    uint256 public constant EDIT_WINDOW = 7 days; // time to edit a review (once)
    uint256 public constant REVIEW_COOLDOWN = 30 days; // per wallet, per shop
    uint256 public constant REFUND_WINDOW = 30 days; // time for the merchant to refund
    uint256 public constant MAX_COMMENT_BYTES = 500;
    uint256 public constant MAX_NAME_BYTES = 64;
    uint256 public constant MAX_LABEL_BYTES = 32;
    uint8 public constant MODERATION_QUORUM = 2; // out of 3 moderators

    // ───────────────────────────── Types ─────────────────────────────

    enum ShopStatus {
        None,
        Pending,
        Active,
        Suspended,
        Rejected
    }

    /// @notice What a moderation vote is about: the customer's review or the merchant's reply.
    enum Target {
        Review,
        Reply
    }

    enum HideReason {
        None,
        Abuse, // insults, hate, threats
        PersonalData, // phone number, address, name of a third party...
        Spam, // advertising, links, repeated content
        OffTopic // not about the shop
    }

    struct Shop {
        address owner;
        ShopStatus status;
        uint64 createdAt;
        uint32 reviewCount; // all reviews ever written
        uint32 visibleCount; // reviews currently counted in the average
        uint32 hiddenCount; // reviews currently hidden by moderation
        uint64 ratingSum; // sum of the ratings of visible reviews
        string name;
        string category;
        string city;
    }

    struct Product {
        uint64 shopId;
        bool active;
        uint128 price;
        string name;
    }

    struct Purchase {
        address buyer;
        uint64 productId;
        uint64 shopId;
        uint64 paidAt;
        uint64 reviewId; // 0 = not reviewed yet
        bool refunded;
        uint128 amount;
        uint128 fee;
    }

    struct Review {
        uint64 purchaseId;
        uint64 shopId;
        address author;
        uint8 rating;
        uint8 version; // 1 = original, 2 = edited once
        uint8 originalRating; // set when edited
        uint64 createdAt;
        uint64 editedAt;
        uint64 repliedAt;
        string comment;
        string originalComment; // set when edited
        string reply;
    }

    struct Moderation {
        bool hidden;
        uint8 votes; // votes collected in the current round
        uint32 round; // increases every time the state flips
        HideReason reason;
    }

    // ───────────────────────────── Storage ─────────────────────────────

    address public immutable moderator1;
    address public immutable moderator2;
    address public immutable moderator3;

    uint256 public shopCount;
    uint256 public productCount;
    uint256 public purchaseCount;
    uint256 public reviewCount;

    mapping(uint256 => Shop) private _shops;
    mapping(uint256 => Product) private _products;
    mapping(uint256 => Purchase) private _purchases;
    mapping(uint256 => Review) private _reviews;
    mapping(uint256 => mapping(Target => Moderation)) private _moderation;
    mapping(uint256 => mapping(Target => mapping(uint32 => mapping(address => bool)))) private _voted;

    /// @notice Last time `author` reviewed `shopId` (cooldown).
    mapping(address => mapping(uint256 => uint256)) public lastReviewAt;

    /// @notice ETH that an account can withdraw (merchant earnings, refunds).
    mapping(address => uint256) public pendingWithdrawals;

    /// @notice Platform commission not withdrawn yet.
    uint256 public accruedFees;

    // ───────────────────────────── Events ─────────────────────────────

    event ShopApplied(uint256 indexed shopId, address indexed owner, string name, string category, string city);
    event ShopStatusChanged(uint256 indexed shopId, ShopStatus status);
    event ProductAdded(uint256 indexed productId, uint256 indexed shopId, string name, uint256 price);
    event ProductUpdated(uint256 indexed productId, uint256 indexed shopId, uint256 price, bool active);
    event Purchased(
        uint256 indexed purchaseId,
        uint256 indexed shopId,
        address indexed buyer,
        uint256 productId,
        uint256 amount,
        uint256 fee
    );
    event Refunded(uint256 indexed purchaseId, uint256 indexed shopId, address indexed buyer, uint256 amount);
    event ReviewPosted(
        uint256 indexed reviewId,
        uint256 indexed shopId,
        address indexed author,
        uint256 purchaseId,
        uint8 rating,
        string comment
    );
    event ReviewEdited(uint256 indexed reviewId, uint256 indexed shopId, uint8 rating, string comment);
    event ReplyPosted(uint256 indexed reviewId, uint256 indexed shopId, string reply);
    event ModerationVote(
        uint256 indexed reviewId,
        Target target,
        address indexed moderator,
        bool hide,
        HideReason reason,
        uint8 votes
    );
    event ContentHidden(uint256 indexed reviewId, Target target, HideReason reason);
    event ContentRestored(uint256 indexed reviewId, Target target);
    event Withdrawn(address indexed account, uint256 amount);
    event FeesWithdrawn(address indexed to, uint256 amount);

    // ───────────────────────────── Errors ─────────────────────────────

    error InvalidModerators();
    error InvalidText();
    error InvalidPrice();
    error InvalidRating();
    error InvalidReason();
    error InvalidAddress();
    error ShopNotFound();
    error ProductNotFound();
    error PurchaseNotFound();
    error ReviewNotFound();
    error WrongShopStatus(ShopStatus current);
    error NotShopOwner();
    error ProductInactive();
    error SelfPurchase();
    error WrongAmount(uint256 expected, uint256 received);
    error AlreadyRefunded();
    error RefundWindowClosed();
    error InsufficientBalance();
    error NotBuyer();
    error AlreadyReviewed();
    error ReviewWindowClosed();
    error ReviewCooldown(uint256 availableAt);
    error NotAuthor();
    error AlreadyEdited();
    error EditWindowClosed();
    error ContentIsHidden();
    error AlreadyReplied();
    error NoReply();
    error NotModerator();
    error ConflictOfInterest();
    error AlreadyInState();
    error AlreadyVoted();
    error NothingToWithdraw();
    error TransferFailed();
    error RenounceDisabled();

    // ───────────────────────────── Modifiers ─────────────────────────────

    modifier onlyModerator() {
        if (!isModerator(msg.sender)) revert NotModerator();
        _;
    }

    modifier onlyShopOwner(uint256 shopId) {
        Shop storage s = _shops[shopId];
        if (s.status == ShopStatus.None) revert ShopNotFound();
        if (s.owner != msg.sender) revert NotShopOwner();
        _;
    }

    // ───────────────────────────── Constructor ─────────────────────────────

    /// @param initialModerators the three moderators; fixed forever so the admin cannot appoint
    ///        friendly moderators to censor reviews.
    constructor(address[3] memory initialModerators) Ownable(msg.sender) {
        for (uint256 i = 0; i < 3; i++) {
            address m = initialModerators[i];
            if (m == address(0) || m == msg.sender) revert InvalidModerators();
            for (uint256 j = 0; j < i; j++) {
                if (initialModerators[j] == m) revert InvalidModerators();
            }
        }
        moderator1 = initialModerators[0];
        moderator2 = initialModerators[1];
        moderator3 = initialModerators[2];
    }

    // ───────────────────────────── Shops ─────────────────────────────

    /// @notice A merchant asks to list a shop. It becomes usable once the admin approves it.
    function applyShop(string calldata name, string calldata category, string calldata city)
        external
        returns (uint256 shopId)
    {
        _checkText(name, 1, MAX_NAME_BYTES);
        _checkText(category, 1, MAX_LABEL_BYTES);
        _checkText(city, 1, MAX_LABEL_BYTES);

        shopId = ++shopCount;
        Shop storage s = _shops[shopId];
        s.owner = msg.sender;
        s.status = ShopStatus.Pending;
        s.createdAt = uint64(block.timestamp);
        s.name = name;
        s.category = category;
        s.city = city;

        emit ShopApplied(shopId, msg.sender, name, category, city);
    }

    function approveShop(uint256 shopId) external onlyOwner {
        _moveShop(shopId, ShopStatus.Pending, ShopStatus.Active);
    }

    function rejectShop(uint256 shopId) external onlyOwner {
        _moveShop(shopId, ShopStatus.Pending, ShopStatus.Rejected);
    }

    /// @notice A suspended shop cannot sell any more, but its customers can still review it.
    function suspendShop(uint256 shopId) external onlyOwner {
        _moveShop(shopId, ShopStatus.Active, ShopStatus.Suspended);
    }

    function reinstateShop(uint256 shopId) external onlyOwner {
        _moveShop(shopId, ShopStatus.Suspended, ShopStatus.Active);
    }

    // ───────────────────────────── Products ─────────────────────────────

    function addProduct(uint256 shopId, string calldata name, uint256 price)
        external
        onlyShopOwner(shopId)
        returns (uint256 productId)
    {
        if (_shops[shopId].status != ShopStatus.Active) revert WrongShopStatus(_shops[shopId].status);
        _checkText(name, 1, MAX_NAME_BYTES);
        _checkPrice(price);

        productId = ++productCount;
        Product storage p = _products[productId];
        p.shopId = uint64(shopId);
        p.active = true;
        p.price = uint128(price);
        p.name = name;

        emit ProductAdded(productId, shopId, name, price);
    }

    /// @notice Changing a price never affects past purchases, and a buyer who sends the old
    ///         price after a change is rejected instead of being charged another amount.
    function updateProduct(uint256 productId, uint256 price, bool active) external {
        Product storage p = _products[productId];
        if (p.shopId == 0) revert ProductNotFound();
        if (_shops[p.shopId].owner != msg.sender) revert NotShopOwner();
        _checkPrice(price);

        p.price = uint128(price);
        p.active = active;

        emit ProductUpdated(productId, p.shopId, price, active);
    }

    // ───────────────────────────── Purchases ─────────────────────────────

    /// @notice Pay for a product. The payment is the proof of purchase that gives the right
    ///         to review. 98 % is credited to the merchant, 2 % to the platform.
    function buy(uint256 productId) external payable returns (uint256 purchaseId) {
        Product storage p = _products[productId];
        if (p.shopId == 0) revert ProductNotFound();
        if (!p.active) revert ProductInactive();
        Shop storage s = _shops[p.shopId];
        if (s.status != ShopStatus.Active) revert WrongShopStatus(s.status);
        if (msg.sender == s.owner) revert SelfPurchase();
        if (msg.value != p.price) revert WrongAmount(p.price, msg.value);

        uint256 fee = (msg.value * FEE_BPS) / BPS;
        pendingWithdrawals[s.owner] += msg.value - fee;
        accruedFees += fee;

        purchaseId = ++purchaseCount;
        Purchase storage pu = _purchases[purchaseId];
        pu.buyer = msg.sender;
        pu.productId = uint64(productId);
        pu.shopId = p.shopId;
        pu.paidAt = uint64(block.timestamp);
        pu.amount = uint128(msg.value);
        pu.fee = uint128(fee);

        emit Purchased(purchaseId, p.shopId, msg.sender, productId, msg.value, fee);
    }

    /// @notice The merchant refunds the full amount paid. The platform keeps its commission,
    ///         so the merchant pays the difference from its balance or with `msg.value`.
    ///         A refund NEVER removes the customer's right to review (no "buying silence").
    function refund(uint256 purchaseId) external payable {
        Purchase storage pu = _purchases[purchaseId];
        if (pu.buyer == address(0)) revert PurchaseNotFound();
        address merchant = _shops[pu.shopId].owner;
        if (msg.sender != merchant) revert NotShopOwner();
        if (pu.refunded) revert AlreadyRefunded();
        if (block.timestamp > pu.paidAt + REFUND_WINDOW) revert RefundWindowClosed();

        uint256 amount = pu.amount;
        if (msg.value > amount) revert WrongAmount(amount, msg.value);
        uint256 fromBalance = amount - msg.value;
        if (pendingWithdrawals[merchant] < fromBalance) revert InsufficientBalance();

        pendingWithdrawals[merchant] -= fromBalance;
        pu.refunded = true;
        pendingWithdrawals[pu.buyer] += amount;

        emit Refunded(purchaseId, pu.shopId, pu.buyer, amount);
    }

    // ───────────────────────────── Reviews ─────────────────────────────

    function writeReview(uint256 purchaseId, uint8 rating, string calldata comment)
        external
        returns (uint256 reviewId)
    {
        Purchase storage pu = _purchases[purchaseId];
        if (pu.buyer == address(0)) revert PurchaseNotFound();
        if (pu.buyer != msg.sender) revert NotBuyer();
        if (pu.reviewId != 0) revert AlreadyReviewed();
        if (block.timestamp > pu.paidAt + REVIEW_WINDOW) revert ReviewWindowClosed();
        _checkRating(rating);
        _checkText(comment, 0, MAX_COMMENT_BYTES);

        uint256 shopId = pu.shopId;
        uint256 last = lastReviewAt[msg.sender][shopId];
        if (last != 0 && block.timestamp < last + REVIEW_COOLDOWN) {
            revert ReviewCooldown(last + REVIEW_COOLDOWN);
        }

        reviewId = ++reviewCount;
        pu.reviewId = uint64(reviewId);
        lastReviewAt[msg.sender][shopId] = block.timestamp;

        Review storage r = _reviews[reviewId];
        r.purchaseId = uint64(purchaseId);
        r.shopId = uint64(shopId);
        r.author = msg.sender;
        r.rating = rating;
        r.version = 1;
        r.createdAt = uint64(block.timestamp);
        r.comment = comment;

        Shop storage s = _shops[shopId];
        s.reviewCount += 1;
        s.visibleCount += 1;
        s.ratingSum += rating;

        emit ReviewPosted(reviewId, shopId, msg.sender, purchaseId, rating, comment);
    }

    /// @notice One edit, within 7 days. The original version stays readable on-chain.
    function editReview(uint256 reviewId, uint8 rating, string calldata comment) external {
        Review storage r = _reviews[reviewId];
        if (r.author == address(0)) revert ReviewNotFound();
        if (r.author != msg.sender) revert NotAuthor();
        if (r.version != 1) revert AlreadyEdited();
        if (block.timestamp > r.createdAt + EDIT_WINDOW) revert EditWindowClosed();
        if (_moderation[reviewId][Target.Review].hidden) revert ContentIsHidden();
        _checkRating(rating);
        _checkText(comment, 0, MAX_COMMENT_BYTES);

        Shop storage s = _shops[r.shopId];
        s.ratingSum = s.ratingSum - r.rating + rating;

        r.originalRating = r.rating;
        r.originalComment = r.comment;
        r.rating = rating;
        r.comment = comment;
        r.version = 2;
        r.editedAt = uint64(block.timestamp);

        emit ReviewEdited(reviewId, r.shopId, rating, comment);
    }

    /// @notice The merchant can answer each review once. The answer cannot be deleted either.
    function replyToReview(uint256 reviewId, string calldata text) external {
        Review storage r = _reviews[reviewId];
        if (r.author == address(0)) revert ReviewNotFound();
        if (_shops[r.shopId].owner != msg.sender) revert NotShopOwner();
        if (r.repliedAt != 0) revert AlreadyReplied();
        _checkText(text, 1, MAX_COMMENT_BYTES);

        r.reply = text;
        r.repliedAt = uint64(block.timestamp);

        emit ReplyPosted(reviewId, r.shopId, text);
    }

    // ───────────────────────────── Moderation ─────────────────────────────

    /// @notice Vote to hide a review or a reply. Hidden content is NOT deleted: it stays
    ///         readable on-chain, it is only collapsed in the interface and left out of the average.
    function voteHide(uint256 reviewId, Target target, HideReason reason) external onlyModerator {
        if (reason == HideReason.None) revert InvalidReason();
        _vote(reviewId, target, true, reason);
    }

    /// @notice Vote to show hidden content again (moderation mistakes can be corrected).
    function voteRestore(uint256 reviewId, Target target) external onlyModerator {
        _vote(reviewId, target, false, HideReason.None);
    }

    function _vote(uint256 reviewId, Target target, bool hide, HideReason reason) private {
        Review storage r = _reviews[reviewId];
        if (r.author == address(0)) revert ReviewNotFound();
        if (target == Target.Reply && r.repliedAt == 0) revert NoReply();
        if (msg.sender == r.author || msg.sender == _shops[r.shopId].owner) revert ConflictOfInterest();

        Moderation storage m = _moderation[reviewId][target];
        if (m.hidden == hide) revert AlreadyInState();
        if (_voted[reviewId][target][m.round][msg.sender]) revert AlreadyVoted();

        _voted[reviewId][target][m.round][msg.sender] = true;
        m.votes += 1;
        emit ModerationVote(reviewId, target, msg.sender, hide, reason, m.votes);

        if (m.votes < MODERATION_QUORUM) return;

        // Quorum reached: flip the state and open a fresh round for the opposite decision.
        m.hidden = hide;
        m.votes = 0;
        m.round += 1;
        m.reason = reason;

        if (target == Target.Review) {
            Shop storage s = _shops[r.shopId];
            if (hide) {
                s.visibleCount -= 1;
                s.hiddenCount += 1;
                s.ratingSum -= r.rating;
            } else {
                s.visibleCount += 1;
                s.hiddenCount -= 1;
                s.ratingSum += r.rating;
            }
        }

        if (hide) emit ContentHidden(reviewId, target, reason);
        else emit ContentRestored(reviewId, target);
    }

    // ───────────────────────────── Money out ─────────────────────────────

    /// @notice Withdraw merchant earnings or refunds. Checks → effects → interaction.
    function withdraw() external nonReentrant {
        uint256 amount = pendingWithdrawals[msg.sender];
        if (amount == 0) revert NothingToWithdraw();
        pendingWithdrawals[msg.sender] = 0;
        (bool ok, ) = payable(msg.sender).call{value: amount}("");
        if (!ok) revert TransferFailed();
        emit Withdrawn(msg.sender, amount);
    }

    function withdrawFees(address payable to) external onlyOwner nonReentrant {
        if (to == address(0)) revert InvalidAddress();
        uint256 amount = accruedFees;
        if (amount == 0) revert NothingToWithdraw();
        accruedFees = 0;
        (bool ok, ) = to.call{value: amount}("");
        if (!ok) revert TransferFailed();
        emit FeesWithdrawn(to, amount);
    }

    /// @notice Without an admin, no shop could ever be approved again.
    function renounceOwnership() public view override onlyOwner {
        revert RenounceDisabled();
    }

    // ───────────────────────────── Views ─────────────────────────────

    function isModerator(address account) public view returns (bool) {
        return account == moderator1 || account == moderator2 || account == moderator3;
    }

    function moderators() external view returns (address[3] memory) {
        return [moderator1, moderator2, moderator3];
    }

    function getShop(uint256 shopId) external view returns (Shop memory) {
        if (_shops[shopId].status == ShopStatus.None) revert ShopNotFound();
        return _shops[shopId];
    }

    function getProduct(uint256 productId) external view returns (Product memory) {
        if (_products[productId].shopId == 0) revert ProductNotFound();
        return _products[productId];
    }

    function getPurchase(uint256 purchaseId) external view returns (Purchase memory) {
        if (_purchases[purchaseId].buyer == address(0)) revert PurchaseNotFound();
        return _purchases[purchaseId];
    }

    function getReview(uint256 reviewId) external view returns (Review memory) {
        if (_reviews[reviewId].author == address(0)) revert ReviewNotFound();
        return _reviews[reviewId];
    }

    function getModeration(uint256 reviewId, Target target) external view returns (Moderation memory) {
        return _moderation[reviewId][target];
    }

    function hasVoted(uint256 reviewId, Target target, address moderator) external view returns (bool) {
        return _voted[reviewId][target][_moderation[reviewId][target].round][moderator];
    }

    /// @notice Average rating of visible reviews, multiplied by 100 (e.g. 425 = 4.25). 0 if none.
    function averageRating(uint256 shopId) external view returns (uint256) {
        Shop storage s = _shops[shopId];
        if (s.status == ShopStatus.None) revert ShopNotFound();
        if (s.visibleCount == 0) return 0;
        return (uint256(s.ratingSum) * 100) / s.visibleCount;
    }

    // ───────────────────────────── Internal checks ─────────────────────────────

    function _moveShop(uint256 shopId, ShopStatus from, ShopStatus to) private {
        Shop storage s = _shops[shopId];
        if (s.status == ShopStatus.None) revert ShopNotFound();
        if (s.status != from) revert WrongShopStatus(s.status);
        s.status = to;
        emit ShopStatusChanged(shopId, to);
    }

    function _checkText(string calldata text, uint256 minBytes, uint256 maxBytes) private pure {
        uint256 len = bytes(text).length;
        if (len < minBytes || len > maxBytes) revert InvalidText();
    }

    function _checkPrice(uint256 price) private pure {
        if (price == 0 || price > type(uint128).max) revert InvalidPrice();
    }

    function _checkRating(uint8 rating) private pure {
        if (rating < 1 || rating > 5) revert InvalidRating();
    }
}
