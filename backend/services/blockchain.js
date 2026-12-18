const fs = require("fs");
const path = require("path");
const { ethers } = require("ethers");

const RPC_URL = process.env.RPC_URL || "http://127.0.0.1:8545";
const CONFIG_PATH = path.resolve(__dirname, "../contract-config.json");

let provider = null;
let contract = null;
let contractConfig = null;
let txQueue = Promise.resolve();

function canonicalStringify(value) {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalStringify(item)).join(",")}]`;
  }
  const keys = Object.keys(value).sort();
  return `{${keys
    .map((k) => `${JSON.stringify(k)}:${canonicalStringify(value[k])}`)
    .join(",")}}`;
}

function hashObject(obj) {
  const serialized = typeof obj === "string" ? obj : canonicalStringify(obj);
  return ethers.keccak256(ethers.toUtf8Bytes(serialized));
}

function loadConfig() {
  if (!fs.existsSync(CONFIG_PATH)) {
    return null;
  }
  try {
    contractConfig = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf-8"));
    return contractConfig;
  } catch {
    return null;
  }
}

async function getContract() {
  const cfg = loadConfig();
  if (!cfg || !cfg.contractAddress || !cfg.abi) {
    throw new Error(
      "contract-config.json not found. Start Hardhat node and run deploy.js first."
    );
  }
  if (!provider) {
    provider = new ethers.JsonRpcProvider(RPC_URL);
  }
  // Use Hardhat pre-funded account [0]
  const signer = await provider.getSigner(0);
  contract = new ethers.Contract(cfg.contractAddress, cfg.abi, signer);
  return { contract, provider, config: cfg };
}

function enqueueTx(fn) {
  const next = txQueue.then(fn, fn);
  txQueue = next.catch(() => {});
  return next;
}

async function getBlockchainStatus() {
  const cfg = loadConfig();
  if (!cfg) {
    return {
      connected: false,
      reason: "contract-config.json missing",
      contractAddress: null,
    };
  }
  try {
    if (!provider) {
      provider = new ethers.JsonRpcProvider(RPC_URL);
    }
    const blockNumber = await provider.getBlockNumber();
    const network = await provider.getNetwork();
    return {
      connected: true,
      rpcUrl: RPC_URL,
      contractAddress: cfg.contractAddress,
      chainId: Number(network.chainId),
      blockNumber,
    };
  } catch (err) {
    return {
      connected: false,
      contractAddress: cfg.contractAddress,
      reason: err.message,
    };
  }
}

async function createLoanOnChain(loanId, borrowerAddress, amount, tenure) {
  return enqueueTx(async () => {
    const { contract: c } = await getContract();
    const validAddr = ethers.isAddress(borrowerAddress)
      ? borrowerAddress
      : ethers.Wallet.createRandom().address;
    const tx = await c.createLoan(
      String(loanId),
      validAddr,
      BigInt(Math.max(1, Math.round(Number(amount)))),
      BigInt(Math.max(1, Math.round(Number(tenure))))
    );
    const receipt = await tx.wait();
    return { txHash: receipt.hash, blockNumber: receipt.blockNumber };
  });
}

async function approveLoanOnChain(loanId) {
  return enqueueTx(async () => {
    const { contract: c } = await getContract();
    const tx = await c.approveLoan(String(loanId));
    const receipt = await tx.wait();
    return { txHash: receipt.hash, blockNumber: receipt.blockNumber };
  });
}

async function rejectLoanOnChain(loanId, reason) {
  return enqueueTx(async () => {
    const { contract: c } = await getContract();
    const tx = await c.rejectLoan(String(loanId), String(reason || "Policy rejection"));
    const receipt = await tx.wait();
    return { txHash: receipt.hash, blockNumber: receipt.blockNumber };
  });
}

async function disburseLoanOnChain(loanId) {
  return enqueueTx(async () => {
    const { contract: c } = await getContract();
    const tx = await c.disburseLoan(String(loanId));
    const receipt = await tx.wait();
    return { txHash: receipt.hash, blockNumber: receipt.blockNumber };
  });
}

async function makeRepaymentOnChain(loanId, amount) {
  return enqueueTx(async () => {
    const { contract: c } = await getContract();
    const tx = await c.makeRepayment(
      String(loanId),
      BigInt(Math.round(Number(amount)))
    );
    const receipt = await tx.wait();
    return { txHash: receipt.hash, blockNumber: receipt.blockNumber };
  });
}

async function recordEventOnChain(loanId, eventType, dataOrHash) {
  return enqueueTx(async () => {
    const { contract: c } = await getContract();
    const dataHash =
      typeof dataOrHash === "string" && /^0x[a-fA-F0-9]{64}$/.test(dataOrHash)
        ? dataOrHash
        : hashObject(dataOrHash);
    const tx = await c.recordEvent(String(loanId), String(eventType), dataHash);
    const receipt = await tx.wait();
    return {
      txHash: receipt.hash,
      blockNumber: receipt.blockNumber,
      dataHash,
    };
  });
}

async function verifyEventOnChain(loanId, eventIndex, dataOrHash) {
  const { contract: c } = await getContract();
  const providedHash =
    typeof dataOrHash === "string" && /^0x[a-fA-F0-9]{64}$/.test(dataOrHash)
      ? dataOrHash
      : hashObject(dataOrHash);
  return await c.verifyEvent(String(loanId), BigInt(eventIndex), providedHash);
}

async function getLoanDetailsOnChain(loanId) {
  const { contract: c } = await getContract();
  const d = await c.getLoanDetails(String(loanId));
  const statusMap = ["Applied", "Approved", "Rejected", "Disbursed", "Repaid"];
  return {
    loanId: d.loanId,
    borrower: d.borrower,
    amount: Number(d.amount),
    tenure: Number(d.tenure),
    remainingBalance: Number(d.remainingBalance),
    totalRepaid: Number(d.totalRepaid),
    status: statusMap[Number(d.status)] || "Unknown",
    rejectionReason: d.rejectionReason,
    createdAt: Number(d.createdAt),
    updatedAt: Number(d.updatedAt),
    exists: d.exists,
  };
}

async function getLoanTimelineOnChain(loanId) {
  const { contract: c } = await getContract();
  const events = await c.getLoanTimeline(String(loanId));
  return events.map((ev, index) => ({
    index,
    eventType: ev.eventType,
    dataHash: ev.dataHash,
    timestamp: Number(ev.timestamp),
    isoTimestamp: new Date(Number(ev.timestamp) * 1000).toISOString(),
    actor: ev.actor,
  }));
}

function extractRevertReason(err) {
  if (!err) return "Transaction reverted";
  if (err.reason) return err.reason;
  if (err.shortMessage) return err.shortMessage;
  if (err.info?.error?.message) return err.info.error.message;
  const msg = err.message || "";
  const match = msg.match(/reverted with reason string '([^']+)'/);
  if (match) return match[1];
  return msg || "Transaction reverted";
}

module.exports = {
  hashObject,
  canonicalStringify,
  getBlockchainStatus,
  createLoanOnChain,
  approveLoanOnChain,
  rejectLoanOnChain,
  disburseLoanOnChain,
  makeRepaymentOnChain,
  recordEventOnChain,
  verifyEventOnChain,
  getLoanDetailsOnChain,
  getLoanTimelineOnChain,
  extractRevertReason,
};
