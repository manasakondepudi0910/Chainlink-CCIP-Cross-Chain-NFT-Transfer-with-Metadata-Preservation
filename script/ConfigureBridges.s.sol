// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {CCIPNFTBridge} from "../src/CCIPNFTBridge.sol";

contract ConfigureBridges is Script {
    function run() external {
        uint256 deployerPrivateKey = vm.envUint("PRIVATE_KEY");

        address localBridgeAddress = vm.envAddress("LOCAL_BRIDGE_ADDRESS");
        uint64 remoteSelector = uint64(vm.envUint("REMOTE_CHAIN_SELECTOR"));
        address remoteBridgeAddress = vm.envAddress("REMOTE_BRIDGE_ADDRESS");

        vm.startBroadcast(deployerPrivateKey);

        CCIPNFTBridge localBridge = CCIPNFTBridge(localBridgeAddress);
        localBridge.setDestinationBridge(remoteSelector, remoteBridgeAddress);
        localBridge.setAllowedSourceBridge(remoteSelector, remoteBridgeAddress, true);

        vm.stopBroadcast();

        console2.log("Configured local bridge:", localBridgeAddress);
        console2.log("Remote selector:", remoteSelector);
        console2.log("Remote bridge:", remoteBridgeAddress);
    }
}
