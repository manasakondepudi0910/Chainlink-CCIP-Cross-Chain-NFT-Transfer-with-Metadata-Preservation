import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { v4 as uuidv4 } from "uuid";
import dotenv from "dotenv";
import { ethers } from "ethers";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");
const DEPLOYMENT_FILE = path.join(ROOT, "deployment.json");
const LOG_FILE = path.join(ROOT, "logs", "transfers.log");
const TRANSFER_FILE = path.join(ROOT, "data", "nft_transfers.json");
const BRIDGE_ABI_FILE = path.join(ROOT, "abi", "CCIPNFTBridge.json");
const NFT_ABI_FILE = path.join(ROOT, "abi", "CrossChainNFT.json");

const CHAINS = {
  "avalanche-fuji": {
    deploymentKey: "avalancheFuji",
    rpcEnv: "FUJI_RPC_URL",
    selectorEnv: "FUJI_CHAIN_SELECTOR"
  },
  "arbitrum-sepolia": {
    deploymentKey: "arbitrumSepolia",
    rpcEnv: "ARBITRUM_SEPOLIA_RPC_URL",
    selectorEnv: "ARBITRUM_SEPOLIA_CHAIN_SELECTOR"
  }
};

function usage() {
  console.log(
    "Usage: npm run transfer -- --tokenId=<id> --from=<avalanche-fuji|arbitrum-sepolia> --to=<avalanche-fuji|arbitrum-sepolia> --receiver=<address>"
  );
}

function parseArgs(argv) {
  if (argv.includes("--help") || argv.includes("-h")) {
    usage();
    process.exit(0);
  }

  const args = {};
  for (const item of argv) {
    if (!item.startsWith("--")) continue;
    const [key, value] = item.slice(2).split("=");
    args[key] = value;
  }

  const tokenId = args.tokenId;
  const from = args.from;
  const to = args.to;
  const receiver = args.receiver;

  if (!tokenId || !from || !to || !receiver) {
    usage();
    throw new Error("Missing one or more required arguments: tokenId, from, to, receiver");
  }

  if (!CHAINS[from]) throw new Error(`Unsupported --from chain: ${from}`);
  if (!CHAINS[to]) throw new Error(`Unsupported --to chain: ${to}`);
  if (from === to) throw new Error("Source and destination chains must be different");
  if (!ethers.isAddress(receiver)) throw new Error("Invalid --receiver address");

  return { tokenId, from, to, receiver };
}

function ensureFile(filePath, defaultContent) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(filePath)) fs.writeFileSync(filePath, defaultContent);
}

function appendLog(line) {
  ensureFile(LOG_FILE, "");
  fs.appendFileSync(LOG_FILE, `${new Date().toISOString()} ${line}\n`);
}

function readJson(filePath, fallback) {
  if (!fs.existsSync(filePath)) return fallback;
  const raw = fs.readFileSync(filePath, "utf8").trim();
  if (!raw) return fallback;
  return JSON.parse(raw);
}

async function resolveMetadata(nftContract, tokenId) {
  let tokenUri = "";
  try {
    tokenUri = await nftContract.tokenURI(tokenId);
  } catch {
    return {
      metadata: { name: "", description: "", image: "" }
    };
  }

  let metadata = { name: `Token #${tokenId}`, description: "", image: tokenUri };

  try {
    if (tokenUri.startsWith("data:application/json;base64,")) {
      const b64 = tokenUri.replace("data:application/json;base64,", "");
      const decoded = Buffer.from(b64, "base64").toString("utf8");
      const parsed = JSON.parse(decoded);
      metadata = {
        name: String(parsed.name ?? ""),
        description: String(parsed.description ?? ""),
        image: String(parsed.image ?? "")
      };
    }
  } catch {
    metadata = { name: `Token #${tokenId}`, description: "", image: tokenUri };
  }

  return { metadata };
}

function writeTransferRecord(record) {
  ensureFile(TRANSFER_FILE, "[]");
  const current = readJson(TRANSFER_FILE, []);
  if (!Array.isArray(current)) throw new Error("Invalid data/nft_transfers.json format.");
  current.push(record);
  fs.writeFileSync(TRANSFER_FILE, JSON.stringify(current, null, 2));
}

async function main() {
  const { tokenId, from, to, receiver } = parseArgs(process.argv.slice(2));

  const privateKey = process.env.PRIVATE_KEY;
  if (!privateKey) throw new Error("Missing PRIVATE_KEY in environment");

  const fromConfig = CHAINS[from];
  const toConfig = CHAINS[to];

  const rpcUrl = process.env[fromConfig.rpcEnv];
  if (!rpcUrl) throw new Error(`Missing ${fromConfig.rpcEnv} in environment`);

  const destinationSelectorRaw = process.env[toConfig.selectorEnv];
  if (!destinationSelectorRaw) throw new Error(`Missing ${toConfig.selectorEnv} in environment`);

  const destinationSelector = BigInt(destinationSelectorRaw);

  const deployment = readJson(DEPLOYMENT_FILE, null);
  if (!deployment) throw new Error("Missing deployment.json");

  const fromDeployment = deployment[fromConfig.deploymentKey];
  if (!fromDeployment) throw new Error(`Missing deployment entry for ${fromConfig.deploymentKey}`);

  const bridgeAddress = fromDeployment.bridgeContractAddress;
  const nftAddress = fromDeployment.nftContractAddress;

  if (!ethers.isAddress(bridgeAddress) || !ethers.isAddress(nftAddress)) {
    throw new Error("Invalid contract addresses in deployment.json");
  }

  const bridgeAbi = readJson(BRIDGE_ABI_FILE, []);
  const nftAbi = readJson(NFT_ABI_FILE, []);

  const provider = new ethers.JsonRpcProvider(rpcUrl);
  const wallet = new ethers.Wallet(privateKey, provider);

  const bridge = new ethers.Contract(bridgeAddress, bridgeAbi, wallet);
  const nft = new ethers.Contract(nftAddress, nftAbi, provider);

  const sender = await wallet.getAddress();
  appendLog(`[START] tokenId=${tokenId} from=${from} to=${to} sender=${sender} receiver=${receiver}`);

  const { metadata } = await resolveMetadata(nft, tokenId);

  const tx = await bridge.sendNFT(destinationSelector, receiver, BigInt(tokenId));
  appendLog(`[SUBMITTED] sourceTxHash=${tx.hash}`);
  console.log(`Source transaction submitted: ${tx.hash}`);

  const receipt = await tx.wait();
  if (!receipt || Number(receipt.status) !== 1) throw new Error("Source transaction failed or reverted");

  let ccipMessageId = "0x" + "0".repeat(64);
  for (const log of receipt.logs) {
    try {
      const parsed = bridge.interface.parseLog(log);
      if (parsed && parsed.name === "NFTSent") {
        ccipMessageId = parsed.args.messageId;
        break;
      }
    } catch {}
  }

  appendLog(`[CCIP] messageId=${ccipMessageId}`);
  appendLog(`[DONE] sourceTxHash=${tx.hash} messageId=${ccipMessageId}`);

  writeTransferRecord({
    transferId: uuidv4(),
    tokenId: String(tokenId),
    sourceChain: from,
    destinationChain: to,
    sender,
    receiver,
    ccipMessageId,
    sourceTxHash: tx.hash,
    destinationTxHash: null,
    status: "initiated",
    metadata,
    timestamp: new Date().toISOString()
  });

  console.log(`CCIP message ID: ${ccipMessageId}`);
}

main().catch((error) => {
  appendLog(`[ERROR] ${error.message}`);
  console.error("Transfer failed:", error.message);
  process.exit(1);
});
