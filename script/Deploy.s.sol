// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {CrossChainNFT} from "../src/CrossChainNFT.sol";
import {CCIPNFTBridge} from "../src/CCIPNFTBridge.sol";

contract Deploy is Script {
    function run() external returns (address nftAddress, address bridgeAddress) {
        uint256 deployerPrivateKey = vm.envUint("PRIVATE_KEY");
        address deployer = vm.addr(deployerPrivateKey);

        address router = vm.envAddress("CCIP_ROUTER");
        address link = vm.envAddress("LINK_TOKEN");

        string memory nftName = vm.envOr("NFT_NAME", string("CrossChainNFT"));
        string memory nftSymbol = vm.envOr("NFT_SYMBOL", string("XNFT"));

        vm.startBroadcast(deployerPrivateKey);

        CrossChainNFT nft = new CrossChainNFT(nftName, nftSymbol, deployer);
        CCIPNFTBridge bridge = new CCIPNFTBridge(router, link, address(nft), deployer);

        nft.setBridge(address(bridge));

        vm.stopBroadcast();

        console2.log("Deployer:", deployer);
        console2.log("NFT:", address(nft));
        console2.log("Bridge:", address(bridge));

        return (address(nft), address(bridge));
    }
}
