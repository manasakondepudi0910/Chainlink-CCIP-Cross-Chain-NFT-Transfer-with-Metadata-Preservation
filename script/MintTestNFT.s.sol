// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {CrossChainNFT} from "../src/CrossChainNFT.sol";

contract MintTestNFT is Script {
    function run() external {
        uint256 deployerPrivateKey = vm.envUint("PRIVATE_KEY");
        address localNftAddress = vm.envAddress("LOCAL_NFT_ADDRESS");
        address localBridgeAddress = vm.envAddress("LOCAL_BRIDGE_ADDRESS");
        uint256 tokenId = vm.envUint("TEST_TOKEN_ID");
        address receiver = vm.envAddress("TEST_TOKEN_RECEIVER");
        string memory tokenUri = vm.envString("TEST_TOKEN_URI");

        vm.startBroadcast(deployerPrivateKey);

        CrossChainNFT nft = CrossChainNFT(localNftAddress);
        nft.setBridge(vm.addr(deployerPrivateKey));
        nft.mint(receiver, tokenId, tokenUri);
        nft.setBridge(localBridgeAddress);

        vm.stopBroadcast();

        console2.log("Minted test token", tokenId, "to", receiver);
        console2.log("Bridge restored to", localBridgeAddress);
    }
}
