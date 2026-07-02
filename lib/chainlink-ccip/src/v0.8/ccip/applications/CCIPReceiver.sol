// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

import {Client} from "../libraries/Client.sol";

abstract contract CCIPReceiver {
    address internal immutable i_router;

    error InvalidRouter(address router);

    constructor(address router) {
        i_router = router;
    }

    function getRouter() public view returns (address) {
        return i_router;
    }

    function ccipReceive(Client.Any2EVMMessage calldata message) external {
        if (msg.sender != i_router) revert InvalidRouter(msg.sender);
        _ccipReceive(message);
    }

    function _ccipReceive(Client.Any2EVMMessage memory message) internal virtual;
}
