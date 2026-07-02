import dotenv from "dotenv";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { ethers } from "ethers";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");
const deployment = JSON.parse(fs.readFileSync(path.join(ROOT, "deployment.json"), "utf8"));
const transferFile = path.join(ROOT, "data", "nft_transfers.json");

const CHAINS = {
  "avalanche-fuji": { deploymentKey: "avalancheFuji", rpcEnv: "FUJI_RPC_URL" },
  "arbitrum-sepolia": { deploymentKey: "arbitrumSepolia", rpcEnv: "ARBITRUM_SEPOLIA_RPC_URL" }
};

const NFT_ABI = [
  "function ownerOf(uint256 tokenId) view returns (address)",
  "function tokenURI(uint256 tokenId) view returns (string)"
];

function parseArgs() {
  const args = {};
  for (const item of process.argv.slice(2)) {
    if (!item.startsWith("--")) continue;
    const [key, ...rest] = item.slice(2).split("=");
    args[key] = rest.join("=");
  }

  if (args.help || args.h) {
    console.log("Usage: npm run verify:onchain -- --tokenId=<id> --sender=<address> --receiver=<address> --sourceTxHash=<hash> --expectedTokenURI=<uri> [--from=avalanche-fuji] [--to=arbitrum-sepolia]");
    process.exit(0);
  }

  const from = args.from ?? "avalanche-fuji";
  const to = args.to ?? "arbitrum-sepolia";

  for (const k of ["tokenId", "sender", "receiver", "sourceTxHash", "expectedTokenURI"]) {
    if (!args[k]) throw new Error(`Missing --${k}`);
  }

  return {
    tokenId: BigInt(args.tokenId),
    sender: ethers.getAddress(args.sender),
    receiver: ethers.getAddress(args.receiver),
    sourceTxHash: args.sourceTxHash,
    expectedTokenURI: args.expectedTokenURI,
    from,
    to
  };
}

async function ownerOfSafe(contract, tokenId) {
  try { return await contract.ownerOf(tokenId); } catch { return null; }
}

async function main() {
  const args = parseArgs();
  const fromConf = CHAINS[args.from];
  const toConf = CHAINS[args.to];

  if (!fromConf || !toConf) throw new Error("Unsupported chain names");

  const fromProvider = new ethers.JsonRpcProvider(process.env[fromConf.rpcEnv]);
  const toProvider = new ethers.JsonRpcProvider(process.env[toConf.rpcEnv]);

  const fromDep = deployment[fromConf.deploymentKey];
  const toDep = deployment[toConf.deploymentKey];

  const sourceNft = new ethers.Contract(fromDep.nftContractAddress, NFT_ABI, fromProvider);
  const destinationNft = new ethers.Contract(toDep.nftContractAddress, NFT_ABI, toProvider);

  const receipt = await fromProvider.getTransactionReceipt(args.sourceTxHash);
  if (!receipt) throw new Error("Source tx receipt not found");

  const sourceTxSuccess = Number(receipt.status) === 1;
  const sourceTxToBridgeMatches = receipt.to?.toLowerCase() === fromDep.bridgeContractAddress.toLowerCase();

  const sourceOwnerAfter = await ownerOfSafe(sourceNft, args.tokenId);
  const sourceOwnershipChanged = !sourceOwnerAfter || sourceOwnerAfter.toLowerCase() !== args.sender.toLowerCase();

  const destinationOwner = await ownerOfSafe(destinationNft, args.tokenId);
  const destinationMintedToReceiver = destinationOwner?.toLowerCase() === args.receiver.toLowerCase();

  let destinationURI = null;
  try { destinationURI = await destinationNft.tokenURI(args.tokenId); } catch {}
  const tokenUriMatches = destinationURI === args.expectedTokenURI;

  const checks = { sourceTxSuccess, sourceTxToBridgeMatches, sourceOwnershipChanged, destinationMintedToReceiver, tokenUriMatches };
  console.log(JSON.stringify(checks, null, 2));

  if (fs.existsSync(transferFile)) {
    const arr = JSON.parse(fs.readFileSync(transferFile, "utf8"));
    if (Array.isArray(arr) && arr.length) {
      const last = arr[arr.length - 1];
      if (last.sourceTxHash === args.sourceTxHash) {
        last.status = destinationMintedToReceiver && tokenUriMatches ? "completed" : "in-progress";
        fs.writeFileSync(transferFile, JSON.stringify(arr, null, 2));
      }
    }
  }

  if (!Object.values(checks).every(Boolean)) process.exit(1);
}

main().catch((e) => {
  console.error("On-chain verification failed:", e.message);
  process.exit(1);
});
