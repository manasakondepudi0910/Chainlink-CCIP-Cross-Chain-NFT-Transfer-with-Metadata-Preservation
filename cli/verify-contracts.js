import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import solc from "solc";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");

const entryFiles = [
  "src/CrossChainNFT.sol",
  "src/CCIPNFTBridge.sol",
  "script/Deploy.s.sol",
  "script/ConfigureBridges.s.sol",
  "script/MintTestNFT.s.sol",
  "test/CrossChainNFT.t.sol"
];

function readIfExists(filePath) {
  if (!fs.existsSync(filePath)) return null;
  return fs.readFileSync(filePath, "utf8");
}

function resolveImport(importPath, fromFile) {
  const localRelative = (p) => path.resolve(path.dirname(fromFile), p);

  if (importPath.startsWith("@openzeppelin/")) {
    const rel = importPath.replace("@openzeppelin/contracts/", "");
    return path.join(ROOT, "lib", "openzeppelin-contracts", "contracts", rel);
  }

  if (importPath.startsWith("@chainlink/contracts-ccip/")) {
    const rel = importPath.replace("@chainlink/contracts-ccip/", "");
    return path.join(ROOT, "lib", "chainlink-ccip", rel);
  }

  if (importPath.startsWith("forge-std/")) {
    const rel = importPath.replace("forge-std/", "src/");
    return path.join(ROOT, "lib", "forge-std", rel);
  }

  if (importPath.startsWith("./") || importPath.startsWith("../")) {
    return localRelative(importPath);
  }

  return path.join(ROOT, importPath);
}

function importCallback(importPath, context) {
  const from = context?.path ? path.resolve(ROOT, context.path) : path.join(ROOT, "src", "CCIPNFTBridge.sol");
  const resolved = resolveImport(importPath, from);
  const content = readIfExists(resolved);

  if (content === null) return { error: `File not found: ${importPath} -> ${resolved}` };
  return { contents: content };
}

function compile() {
  const sources = {};
  for (const rel of entryFiles) {
    const abs = path.join(ROOT, rel);
    if (fs.existsSync(abs)) sources[rel] = { content: fs.readFileSync(abs, "utf8") };
  }

  const input = {
    language: "Solidity",
    sources,
    settings: {
      optimizer: { enabled: true, runs: 200 },
      outputSelection: { "*": { "*": ["abi", "evm.bytecode.object"] } }
    }
  };

  const output = JSON.parse(solc.compile(JSON.stringify(input), { import: importCallback }));
  const errors = (output.errors || []).filter((e) => e.severity === "error");

  if (errors.length) {
    for (const e of errors) console.error(e.formattedMessage);
    process.exit(1);
  }

  const compiled = [];
  for (const [file, cs] of Object.entries(output.contracts || {})) {
    for (const name of Object.keys(cs)) compiled.push(`${file}:${name}`);
  }

  console.log("Solidity compile verification passed.");
  console.log(`Compiled contracts: ${compiled.length}`);
}

compile();
