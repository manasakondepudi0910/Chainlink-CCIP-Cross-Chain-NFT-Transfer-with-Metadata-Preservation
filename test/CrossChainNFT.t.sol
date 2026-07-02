// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {CrossChainNFT} from "../src/CrossChainNFT.sol";

contract CrossChainNFTTest is Test {
    CrossChainNFT internal nft;

    address internal owner = address(0xABCD);
    address internal bridge = address(0xBEEF);
    address internal user = address(0xCAFE);

    function setUp() external {
        vm.prank(owner);
        nft = new CrossChainNFT("CrossChainNFT", "XNFT", owner);

        vm.prank(owner);
        nft.setBridge(bridge);
    }

    function testMintOnlyBridge() external {
        vm.prank(user);
        vm.expectRevert(CrossChainNFT.NotBridge.selector);
        nft.mint(user, 1, "ipfs://metadata/1");

        vm.prank(bridge);
        nft.mint(user, 1, "ipfs://metadata/1");

        assertEq(nft.ownerOf(1), user);
    }

    function testBurnByOwner() external {
        vm.prank(bridge);
        nft.mint(user, 2, "ipfs://metadata/2");

        vm.prank(user);
        nft.burn(2);

        vm.expectRevert();
        nft.ownerOf(2);
    }
}
