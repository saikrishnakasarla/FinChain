const fs = require("fs");
const path = require("path");
const { ethers } = require("ethers");
const { dbGet, dbAll, dbRun } = require("../database");

const RPC_URL = process.env.RPC_URL || "http://127.0.0.1:8545";
const CONFIG_PATH = path.resolve(__dirname, "../contract-config.json");
const SIM_CONTRACT_ADDRESS = "0x5FbDB2315678afecb367f032d93F642f64180aa3";
const SIM_SIGNER_ADDRESS = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";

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

async function shouldUseHardhat() {
  if (process.env.VERCEL && !process.env.RPC_URL) {
    return false;
  }
  const cfg = loadConfig();
  if (!cfg || !cfg.contractAddress || !cfg.abi) {
    return false;
  }
  try {
    if (!provider) {
      provider = new ethers.JsonRpcProvider(RPC_URL);
    }
    await provider.getBlockNumber();
    return true;
  } catch {
    return false;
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
  const signer = await provider.getSigner(0);
  contract = new ethers.Contract(cfg.contractAddress, cfg.abi, signer);
  return { contract, provider, config: cfg };
}

function enqueueTx(fn) {
  const next = txQueue.then(fn, fn);
  txQueue = next.catch(() => {});
  return next;
}

function makeSimTxHash(seed) {
  return ethers.keccak256(
    ethers.toUtf8Bytes(`${seed}:${Date.now()}:${Math.random()}`)
  );
}

async function getSimBlockNumber() {
  const row = await dbGet("SELECT COUNT(*) as cnt FROM sim_chain_events");
  return 1 + (row?.cnt || 0);
}

async function getBlockchainStatus() {
  const cfg = loadConfig();
  if (!(process.env.VERCEL && !process.env.RPC_URL) && cfg) {
    try {
      if (!provider) {
        provider = new ethers.JsonRpcProvider(RPC_URL);
      }
      const blockNumber = await provider.getBlockNumber();
      const network = await provider.getNetwork();
      return {
        connected: true,
        mode: "hardhat-local",
        rpcUrl: RPC_URL,
        contractAddress: cfg.contractAddress,
        chainId: Number(network.chainId),
        blockNumber,
      };
    } catch {
      // Fall through to simulator when Hardhat isn't running
    }
  }

  return {
    connected: true,
    mode: "evm-state-machine-simulator",
    rpcUrl: "serverless://sim-evm",
    contractAddress: cfg?.contractAddress || SIM_CONTRACT_ADDRESS,
    chainId: 31337,
    blockNumber: await getSimBlockNumber(),
  };
}

async function createLoanOnChain(loanId, borrowerAddress, amount, tenure) {
  return enqueueTx(async () => {
    const validAddr = ethers.isAddress(borrowerAddress)
      ? borrowerAddress
      : ethers.Wallet.createRandom().address;
    const cleanAmount = Math.max(1, Math.round(Number(amount)));
    const cleanTenure = Math.max(1, Math.round(Number(tenure)));

    if (await shouldUseHardhat()) {
      const { contract: c } = await getContract();
      const tx = await c.createLoan(
        String(loanId),
        validAddr,
        BigInt(cleanAmount),
        BigInt(cleanTenure)
      );
      const receipt = await tx.wait();
      return { txHash: receipt.hash, blockNumber: receipt.blockNumber };
    }

    const existing = await dbGet(
      "SELECT loan_id FROM sim_chain_loans WHERE loan_id = ?",
      [String(loanId)]
    );
    if (existing) {
      throw new Error("Loan already exists");
    }
    const nowSec = Math.floor(Date.now() / 1000);
    await dbRun(
      `INSERT INTO sim_chain_loans
       (loan_id, borrower, amount, tenure, remaining_balance, total_repaid, status, rejection_reason, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 0, 'Applied', '', ?, ?)`,
      [String(loanId), validAddr, cleanAmount, cleanTenure, cleanAmount, nowSec, nowSec]
    );
    return {
      txHash: makeSimTxHash(`create:${loanId}`),
      blockNumber: await getSimBlockNumber(),
    };
  });
}

async function approveLoanOnChain(loanId) {
  return enqueueTx(async () => {
    if (await shouldUseHardhat()) {
      const { contract: c } = await getContract();
      const tx = await c.approveLoan(String(loanId));
      const receipt = await tx.wait();
      return { txHash: receipt.hash, blockNumber: receipt.blockNumber };
    }

    const loan = await dbGet(
      "SELECT * FROM sim_chain_loans WHERE loan_id = ?",
      [String(loanId)]
    );
    if (!loan) throw new Error("Loan does not exist");
    if (loan.status !== "Applied") throw new Error("Loan not in Applied state");

    const nowSec = Math.floor(Date.now() / 1000);
    await dbRun(
      "UPDATE sim_chain_loans SET status = 'Approved', updated_at = ? WHERE loan_id = ?",
      [nowSec, String(loanId)]
    );
    return {
      txHash: makeSimTxHash(`approve:${loanId}`),
      blockNumber: await getSimBlockNumber(),
    };
  });
}

async function rejectLoanOnChain(loanId, reason) {
  return enqueueTx(async () => {
    const cleanReason = String(reason || "Policy rejection");
    if (await shouldUseHardhat()) {
      const { contract: c } = await getContract();
      const tx = await c.rejectLoan(String(loanId), cleanReason);
      const receipt = await tx.wait();
      return { txHash: receipt.hash, blockNumber: receipt.blockNumber };
    }

    const loan = await dbGet(
      "SELECT * FROM sim_chain_loans WHERE loan_id = ?",
      [String(loanId)]
    );
    if (!loan) throw new Error("Loan does not exist");
    if (loan.status !== "Applied") throw new Error("Loan not in Applied state");
    if (!cleanReason) throw new Error("Rejection reason required");

    const nowSec = Math.floor(Date.now() / 1000);
    await dbRun(
      "UPDATE sim_chain_loans SET status = 'Rejected', rejection_reason = ?, updated_at = ? WHERE loan_id = ?",
      [cleanReason, nowSec, String(loanId)]
    );
    return {
      txHash: makeSimTxHash(`reject:${loanId}`),
      blockNumber: await getSimBlockNumber(),
    };
  });
}

async function disburseLoanOnChain(loanId) {
  return enqueueTx(async () => {
    if (await shouldUseHardhat()) {
      const { contract: c } = await getContract();
      const tx = await c.disburseLoan(String(loanId));
      const receipt = await tx.wait();
      return { txHash: receipt.hash, blockNumber: receipt.blockNumber };
    }

    const loan = await dbGet(
      "SELECT * FROM sim_chain_loans WHERE loan_id = ?",
      [String(loanId)]
    );
    if (!loan) throw new Error("Loan does not exist");
    if (loan.status !== "Approved") throw new Error("Loan not approved");

    const nowSec = Math.floor(Date.now() / 1000);
    await dbRun(
      "UPDATE sim_chain_loans SET status = 'Disbursed', updated_at = ? WHERE loan_id = ?",
      [nowSec, String(loanId)]
    );
    return {
      txHash: makeSimTxHash(`disburse:${loanId}`),
      blockNumber: await getSimBlockNumber(),
    };
  });
}

async function makeRepaymentOnChain(loanId, amount) {
  return enqueueTx(async () => {
    const cleanAmount = Math.round(Number(amount));
    if (await shouldUseHardhat()) {
      const { contract: c } = await getContract();
      const tx = await c.makeRepayment(String(loanId), BigInt(cleanAmount));
      const receipt = await tx.wait();
      return { txHash: receipt.hash, blockNumber: receipt.blockNumber };
    }

    const loan = await dbGet(
      "SELECT * FROM sim_chain_loans WHERE loan_id = ?",
      [String(loanId)]
    );
    if (!loan) throw new Error("Loan does not exist");
    if (loan.status !== "Disbursed") throw new Error("Loan not disbursed");
    if (cleanAmount <= 0) throw new Error("Amount must be greater than zero");
    if (cleanAmount > Number(loan.remaining_balance)) {
      throw new Error("Amount exceeds remaining balance");
    }

    const nextRemaining = Number(loan.remaining_balance) - cleanAmount;
    const nextRepaid = Number(loan.total_repaid) + cleanAmount;
    const nextStatus = nextRemaining === 0 ? "Repaid" : "Disbursed";
    const nowSec = Math.floor(Date.now() / 1000);

    await dbRun(
      `UPDATE sim_chain_loans
       SET remaining_balance = ?, total_repaid = ?, status = ?, updated_at = ?
       WHERE loan_id = ?`,
      [nextRemaining, nextRepaid, nextStatus, nowSec, String(loanId)]
    );
    return {
      txHash: makeSimTxHash(`repay:${loanId}:${cleanAmount}`),
      blockNumber: await getSimBlockNumber(),
    };
  });
}

async function recordEventOnChain(loanId, eventType, dataOrHash) {
  return enqueueTx(async () => {
    const dataHash =
      typeof dataOrHash === "string" && /^0x[a-fA-F0-9]{64}$/.test(dataOrHash)
        ? dataOrHash
        : hashObject(dataOrHash);

    if (await shouldUseHardhat()) {
      const { contract: c } = await getContract();
      const tx = await c.recordEvent(String(loanId), String(eventType), dataHash);
      const receipt = await tx.wait();
      return {
        txHash: receipt.hash,
        blockNumber: receipt.blockNumber,
        dataHash,
      };
    }

    const cntRow = await dbGet(
      "SELECT COUNT(*) as cnt FROM sim_chain_events WHERE loan_id = ?",
      [String(loanId)]
    );
    const eventIndex = cntRow?.cnt || 0;
    const nowSec = Math.floor(Date.now() / 1000);

    await dbRun(
      `INSERT INTO sim_chain_events (loan_id, event_index, event_type, data_hash, timestamp, actor)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [String(loanId), eventIndex, String(eventType), dataHash, nowSec, SIM_SIGNER_ADDRESS]
    );

    return {
      txHash: makeSimTxHash(`event:${loanId}:${eventIndex}`),
      blockNumber: await getSimBlockNumber(),
      dataHash,
    };
  });
}

async function verifyEventOnChain(loanId, eventIndex, dataOrHash) {
  const providedHash =
    typeof dataOrHash === "string" && /^0x[a-fA-F0-9]{64}$/.test(dataOrHash)
      ? dataOrHash
      : hashObject(dataOrHash);

  if (await shouldUseHardhat()) {
    const { contract: c } = await getContract();
    return await c.verifyEvent(String(loanId), BigInt(eventIndex), providedHash);
  }

  const ev = await dbGet(
    "SELECT data_hash FROM sim_chain_events WHERE loan_id = ? AND event_index = ?",
    [String(loanId), Number(eventIndex)]
  );
  if (!ev) return false;
  return ev.data_hash === providedHash;
}

async function getLoanDetailsOnChain(loanId) {
  if (await shouldUseHardhat()) {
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

  const d = await dbGet(
    "SELECT * FROM sim_chain_loans WHERE loan_id = ?",
    [String(loanId)]
  );
  if (!d) {
    throw new Error("Loan does not exist");
  }
  return {
    loanId: d.loan_id,
    borrower: d.borrower,
    amount: Number(d.amount),
    tenure: Number(d.tenure),
    remainingBalance: Number(d.remaining_balance),
    totalRepaid: Number(d.total_repaid),
    status: d.status,
    rejectionReason: d.rejection_reason,
    createdAt: Number(d.created_at),
    updatedAt: Number(d.updated_at),
    exists: true,
  };
}

async function getLoanTimelineOnChain(loanId) {
  if (await shouldUseHardhat()) {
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

  const events = await dbAll(
    "SELECT * FROM sim_chain_events WHERE loan_id = ? ORDER BY event_index ASC",
    [String(loanId)]
  );
  return events.map((ev) => ({
    index: Number(ev.event_index),
    eventType: ev.event_type,
    dataHash: ev.data_hash,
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
