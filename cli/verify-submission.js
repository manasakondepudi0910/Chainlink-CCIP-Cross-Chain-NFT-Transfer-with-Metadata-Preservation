import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");

const requiredFiles = [
  "docker-compose.yml",
  ".env.example",
  "deployment.json",
  "src/CrossChainNFT.sol",
  "src/CCIPNFTBridge.sol",
  "script/Deploy.s.sol",
  "cli/transfer.js",
  "data/nft_transfers.json",
  "logs/transfers.log",
  "Dockerfile",
  "foundry.toml",
  "package.json",
  "README.md"
];

const requiredEnvKeys = [
  "PRIVATE_KEY",
  "FUJI_RPC_URL",
  "ARBITRUM_SEPOLIA_RPC_URL",
  "CCIP_ROUTER_FUJI",
  "CCIP_ROUTER_ARBITRUM_SEPOLIA",
  "LINK_TOKEN_FUJI"
];

const failures = [];
const ethAddressRegex = /^0x[a-fA-F0-9]{40}$/;

const check = (ok, msg) => { if (!ok) failures.push(msg); };
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");

for (const f of requiredFiles) check(fs.existsSync(path.join(ROOT, f)), `Missing file: ${f}`);

if (fs.existsSync(path.join(ROOT, ".env.example"))) {
  const env = read(".env.example");
  for (const key of requiredEnvKeys) check(new RegExp(`^${key}=`, "m").test(env), `Missing env key: ${key}`);
}

if (fs.existsSync(path.join(ROOT, "deployment.json"))) {
  try {
    const d = JSON.parse(read("deployment.json"));
    for (const chain of ["avalancheFuji", "arbitrumSepolia"]) {
      check(!!d[chain], `deployment.json missing ${chain}`);
      for (const key of ["nftContractAddress", "bridgeContractAddress"]) {
        const value = d?.[chain]?.[key];
        check(typeof value === "string" && ethAddressRegex.test(value), `Invalid address for ${chain}.${key}`);
      }
    }
  } catch {
    check(false, "deployment.json is invalid JSON");
  }
}

if (fs.existsSync(path.join(ROOT, "src/CrossChainNFT.sol"))) {
  const c = read("src/CrossChainNFT.sol");
  check(/function\s+mint\s*\(\s*address\s+to\s*,\s*uint256\s+tokenId\s*,\s*string\s+memory\s+tokenUri\s*\)/.test(c), "CrossChainNFT mint signature missing");
  check(/function\s+setBridge\s*\(\s*address\s+_bridge\s*\)\s+external\s+onlyOwner/.test(c), "setBridge missing or not onlyOwner");
  check(/function\s+burn\s*\(\s*uint256\s+tokenId\s*\)\s+external/.test(c), "burn function missing");
  check(/modifier\s+onlyBridge/.test(c) && /mint[\s\S]*onlyBridge/.test(c), "mint not bridge-restricted");
}

if (fs.existsSync(path.join(ROOT, "src/CCIPNFTBridge.sol"))) {
  const c = read("src/CCIPNFTBridge.sol");
  check(/is\s+CCIPReceiver/.test(c), "CCIPNFTBridge must inherit CCIPReceiver");
  check(/function\s+sendNFT\s*\(\s*uint64\s+destinationChainSelector\s*,\s*address\s+receiver\s*,\s*uint256\s+tokenId\s*\)/.test(c), "sendNFT signature missing");
  check(/function\s+_ccipReceive\s*\(\s*Client\.Any2EVMMessage\s+memory\s+message\s*\)\s+internal\s+override/.test(c), "_ccipReceive missing");
  check(/function\s+estimateTransferCost\s*\(\s*uint64\s+destinationChainSelector\s*\)\s+external\s+view\s+returns\s*\(\s*uint256\s*\)/.test(c), "estimateTransferCost missing");
}

if (fs.existsSync(path.join(ROOT, "data/nft_transfers.json"))) {
  try {
    const arr = JSON.parse(read("data/nft_transfers.json"));
    check(Array.isArray(arr), "data/nft_transfers.json must be array");
  } catch {
    check(false, "data/nft_transfers.json is invalid JSON");
  }
}

if (failures.length) {
  console.error("Submission verification failed:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log("Submission verification passed.");
