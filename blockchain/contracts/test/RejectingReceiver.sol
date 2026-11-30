// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {TrustReview} from "../TrustReview.sol";

/// @dev Test helper: a customer/merchant contract that can buy, review and withdraw,
///      and that can be switched to refuse ETH or to try a reentrant withdraw.
contract RejectingReceiver {
    TrustReview public immutable target;
    bool public refuse;
    bool public reenter;
    uint256 public reentryAttempts;

    constructor(TrustReview target_) {
        target = target_;
    }

    function setRefuse(bool value) external {
        refuse = value;
    }

    function setReenter(bool value) external {
        reenter = value;
    }

    function applyShop(string calldata name) external returns (uint256) {
        return target.applyShop(name, "Test", "Tunis");
    }

    function addProduct(uint256 shopId, uint256 price) external returns (uint256) {
        return target.addProduct(shopId, "Item", price);
    }

    function buy(uint256 productId) external payable returns (uint256) {
        return target.buy{value: msg.value}(productId);
    }

    function withdraw() external {
        target.withdraw();
    }

    receive() external payable {
        if (refuse) revert("no ETH please");
        if (reenter && reentryAttempts == 0) {
            reentryAttempts++;
            target.withdraw(); // must fail: nonReentrant + balance already zeroed
        }
    }
}
