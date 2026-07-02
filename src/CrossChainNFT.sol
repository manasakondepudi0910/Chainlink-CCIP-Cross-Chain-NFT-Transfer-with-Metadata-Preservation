// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC721URIStorage} from "@openzeppelin/contracts/token/ERC721/extensions/ERC721URIStorage.sol";
import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

contract CrossChainNFT is ERC721URIStorage, Ownable {
    address public bridge;

    error NotBridge();
    error InvalidBridge();
    error NotOwnerOrApproved();

    constructor(string memory name, string memory symbol, address initialOwner)
        ERC721(name, symbol)
        Ownable(initialOwner)
    {}

    modifier onlyBridge() {
        if (msg.sender != bridge) revert NotBridge();
        _;
    }

    function setBridge(address _bridge) external onlyOwner {
        if (_bridge == address(0)) revert InvalidBridge();
        bridge = _bridge;
    }

    function mint(address to, uint256 tokenId, string memory tokenUri) external onlyBridge {
        _safeMint(to, tokenId);
        _setTokenURI(tokenId, tokenUri);
    }

    function burn(uint256 tokenId) external {
        address owner = ownerOf(tokenId);
        bool isAuthorized = msg.sender == owner
            || getApproved(tokenId) == msg.sender
            || isApprovedForAll(owner, msg.sender);

        if (!isAuthorized) revert NotOwnerOrApproved();
        _burn(tokenId);
    }

    function bridgeBurn(uint256 tokenId) external onlyBridge {
        _burn(tokenId);
    }
}
