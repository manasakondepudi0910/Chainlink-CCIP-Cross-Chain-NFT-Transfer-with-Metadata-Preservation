// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IRouterClient} from "@chainlink/contracts-ccip/src/v0.8/ccip/interfaces/IRouterClient.sol";
import {Client} from "@chainlink/contracts-ccip/src/v0.8/ccip/libraries/Client.sol";
import {CCIPReceiver} from "@chainlink/contracts-ccip/src/v0.8/ccip/applications/CCIPReceiver.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC721Receiver} from "@openzeppelin/contracts/token/ERC721/IERC721Receiver.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {CrossChainNFT} from "./CrossChainNFT.sol";

contract CCIPNFTBridge is CCIPReceiver, IERC721Receiver, Ownable {
    CrossChainNFT public immutable nft;
    IRouterClient public immutable router;
    IERC20 public immutable linkToken;

    uint256 public ccipGasLimit = 500_000;

    mapping(uint64 => address) public allowedSourceBridge;
    mapping(uint64 => address) public destinationBridge;

    event NFTSent(
        bytes32 indexed messageId,
        uint64 indexed destinationChainSelector,
        address indexed receiver,
        uint256 tokenId,
        string tokenURI
    );

    event NFTReceived(
        bytes32 indexed messageId,
        uint64 indexed sourceChainSelector,
        address indexed receiver,
        uint256 tokenId,
        string tokenURI
    );

    event SourceBridgeUpdated(uint64 indexed chainSelector, address bridge, bool enabled);
    event DestinationBridgeUpdated(uint64 indexed chainSelector, address bridge);
    event GasLimitUpdated(uint256 gasLimit);

    error InvalidReceiver();
    error InvalidBridge();
    error UnknownDestinationBridge();
    error UnknownSourceBridge();
    error UnauthorizedSourceSender();
    error InsufficientLink(uint256 available, uint256 required);
    error SenderNotTokenOwner();

    constructor(address _router, address _link, address _nft, address initialOwner)
        CCIPReceiver(_router)
        Ownable(initialOwner)
    {
        router = IRouterClient(_router);
        linkToken = IERC20(_link);
        nft = CrossChainNFT(_nft);
    }

    function setDestinationBridge(uint64 chainSelector, address bridge) external onlyOwner {
        if (bridge == address(0)) revert InvalidBridge();
        destinationBridge[chainSelector] = bridge;
        emit DestinationBridgeUpdated(chainSelector, bridge);
    }

    function setAllowedSourceBridge(uint64 chainSelector, address bridge, bool enabled) external onlyOwner {
        if (enabled && bridge == address(0)) revert InvalidBridge();
        allowedSourceBridge[chainSelector] = enabled ? bridge : address(0);
        emit SourceBridgeUpdated(chainSelector, bridge, enabled);
    }

    function setGasLimit(uint256 gasLimit) external onlyOwner {
        ccipGasLimit = gasLimit;
        emit GasLimitUpdated(gasLimit);
    }

    function sendNFT(uint64 destinationChainSelector, address receiver, uint256 tokenId)
        external
        returns (bytes32 messageId)
    {
        if (receiver == address(0)) revert InvalidReceiver();

        address destBridge = destinationBridge[destinationChainSelector];
        if (destBridge == address(0)) revert UnknownDestinationBridge();

        address owner = nft.ownerOf(tokenId);
        if (owner != msg.sender) revert SenderNotTokenOwner();

        string memory tokenUri = nft.tokenURI(tokenId);
        nft.bridgeBurn(tokenId);

        Client.EVM2AnyMessage memory ccipMessage = _buildMessage(
            destinationChainSelector,
            receiver,
            tokenId,
            tokenUri
        );

        uint256 fee = router.getFee(destinationChainSelector, ccipMessage);
        uint256 balance = linkToken.balanceOf(address(this));
        if (balance < fee) revert InsufficientLink(balance, fee);

        linkToken.approve(address(router), fee);
        messageId = router.ccipSend(destinationChainSelector, ccipMessage);

        emit NFTSent(messageId, destinationChainSelector, receiver, tokenId, tokenUri);
    }

    function _ccipReceive(Client.Any2EVMMessage memory message) internal override {
        address sourceBridge = allowedSourceBridge[message.sourceChainSelector];
        if (sourceBridge == address(0)) revert UnknownSourceBridge();

        if (keccak256(message.sender) != keccak256(abi.encode(sourceBridge))) {
            revert UnauthorizedSourceSender();
        }

        (address receiver, uint256 tokenId, string memory tokenUri) = abi.decode(
            message.data,
            (address, uint256, string)
        );

        try nft.ownerOf(tokenId) returns (address) {
            return;
        } catch {
            nft.mint(receiver, tokenId, tokenUri);
            emit NFTReceived(
                message.messageId,
                message.sourceChainSelector,
                receiver,
                tokenId,
                tokenUri
            );
        }
    }

    function estimateTransferCost(uint64 destinationChainSelector) external view returns (uint256) {
        address destBridge = destinationBridge[destinationChainSelector];
        if (destBridge == address(0)) revert UnknownDestinationBridge();

        Client.EVM2AnyMessage memory ccipMessage = _buildMessage(
            destinationChainSelector,
            address(1),
            1,
            "ipfs://placeholder"
        );

        return router.getFee(destinationChainSelector, ccipMessage);
    }

    function _buildMessage(
        uint64 destinationChainSelector,
        address receiver,
        uint256 tokenId,
        string memory tokenUri
    ) internal view returns (Client.EVM2AnyMessage memory) {
        return Client.EVM2AnyMessage({
            receiver: abi.encode(destinationBridge[destinationChainSelector]),
            data: abi.encode(receiver, tokenId, tokenUri),
            tokenAmounts: new Client.EVMTokenAmount[](0),
            extraArgs: Client._argsToBytes(
                Client.EVMExtraArgsV1({gasLimit: ccipGasLimit, strict: false})
            ),
            feeToken: address(linkToken)
        });
    }

    function withdrawLink(address to, uint256 amount) external onlyOwner {
        linkToken.transfer(to, amount);
    }

    function onERC721Received(address, address, uint256, bytes calldata)
        external
        pure
        override
        returns (bytes4)
    {
        return this.onERC721Received.selector;
    }
}
