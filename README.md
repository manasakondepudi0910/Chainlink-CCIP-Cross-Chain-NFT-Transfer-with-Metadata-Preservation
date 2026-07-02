# Chainlink CCIP Cross-Chain NFT Bridge

This repository implements a production-style burn-and-mint NFT bridge between Avalanche Fuji and Arbitrum Sepolia using Chainlink CCIP.

## Included Artifacts

- `src/CrossChainNFT.sol`
- `src/CCIPNFTBridge.sol`
- `script/Deploy.s.sol`
- `script/ConfigureBridges.s.sol`
- `script/MintTestNFT.s.sol`
- `cli/transfer.js`
- `cli/verify-submission.js`
- `cli/verify-onchain.js`
- `cli/verify-contracts.js`
- `data/nft_transfers.json`
- `logs/transfers.log`
- `Dockerfile`
- `docker-compose.yml`
- `.env.example`
- `deployment.json`
- `foundry.toml`
- `package.json`

## Overview

This project enables secure cross-chain NFT transfers using Chainlink CCIP with a burn-and-mint mechanism. NFTs are burned on Avalanche Fuji and re-minted on Arbitrum Sepolia while preserving token ID and metadata.

## Core Contract Behavior

### CrossChainNFT

- ERC-721 token with URI storage
- `mint(address to, uint256 tokenId, string memory tokenURI)` callable only by bridge
- `setBridge(address _bridge)` callable only by owner
- `burn(uint256 tokenId)` callable by owner or approved address

### CCIPNFTBridge

- Inherits `CCIPReceiver`
- `sendNFT(uint64 destinationChainSelector, address receiver, uint256 tokenId)` burns NFT and sends metadata through CCIP
- `_ccipReceive(Client.Any2EVMMessage memory message)` validates and mints NFT on destination chain
- `estimateTransferCost(uint64 destinationChainSelector)` returns LINK fee estimate

## Test Token Documentation

- Source Chain: Avalanche Fuji
- Pre-minted Token ID: `1`

## Setup

Install dependencies:

```bash
npm install
forge install
forge build
````

## Environment Variables

Create a `.env` file using `.env.example`.

Required variables:

```env
PRIVATE_KEY=
FUJI_RPC_URL=
ARBITRUM_SEPOLIA_RPC_URL=
CCIP_ROUTER_FUJI=
CCIP_ROUTER_ARBITRUM_SEPOLIA=
LINK_TOKEN_FUJI=
LINK_TOKEN_ARBITRUM_SEPOLIA=
FUJI_CHAIN_SELECTOR=
ARBITRUM_SEPOLIA_CHAIN_SELECTOR=
```

## CLI Transfer

```bash
npm run transfer -- --tokenId=1 --from=avalanche-fuji --to=arbitrum-sepolia --receiver=0xYourReceiver
```

## Verification Commands

```bash
npm run verify:submission
npm run verify:contracts
```

## Docker

```bash
docker-compose up -d --build
```

Execute transfer from container:

```bash
docker exec ccip-nft-bridge-cli npm run transfer -- --tokenId=1 --from=avalanche-fuji --to=arbitrum-sepolia --receiver=0xYourReceiver
```



