const express = require("express");
const { dbGet, dbRun, logActivity } = require("../database");
const { authenticateToken, requireRole } = require("../middleware/auth");
const { buildCanonicalLoanSnapshot } = require("./loans");
const {
  getBlockchainStatus,
  getLoanDetailsOnChain,
  getLoanTimelineOnChain,
  recordEventOnChain,
  verifyEventOnChain,
  createLoanOnChain,
  approveLoanOnChain,
  disburseLoanOnChain,
  rejectLoanOnChain,
  hashObject,
} = require("../services/blockchain");

const router = express.Router();

// GET /api/blockchain/status
router.get("/status", async (_req, res) => {
  const status = await getBlockchainStatus();
  res.json(status);
});

async function ensureLoanAnchored(appRow) {
  if (appRow.onchain_hash) {
    return {
      anchoredNow: false,
      onChainHash: appRow.onchain_hash,
    };
  }
  const member = await dbGet(
    "SELECT wallet_address FROM members WHERE member_id = ?",
    [appRow.member_id]
  );
  try {
    await getLoanDetailsOnChain(appRow.application_id);
  } catch {
    await createLoanOnChain(
      appRow.application_id,
      member?.wallet_address,
      appRow.requested_amount,
      appRow.requested_tenure_months
    );
    if (
      appRow.final_decision === "APPROVED" ||
      appRow.final_decision === "APPROVED_WITH_CONDITIONS" ||
      appRow.blockchain_status === "Disbursed"
    ) {
      await approveLoanOnChain(appRow.application_id);
      await disburseLoanOnChain(appRow.application_id);
    } else if (appRow.final_decision === "REJECTED") {
      await rejectLoanOnChain(
        appRow.application_id,
        appRow.decision_reason || "Seeded historical rejection"
      );
    }
  }

  const snapshotHash = hashObject(buildCanonicalLoanSnapshot(appRow));
  const eventRes = await recordEventOnChain(
    appRow.application_id,
    "LEDGER_SNAPSHOT_ANCHORED",
    snapshotHash
  );
  await dbRun(
    "UPDATE loan_applications SET onchain_hash = ?, tx_hash = COALESCE(tx_hash, ?) WHERE application_id = ?",
    [snapshotHash, eventRes.txHash, appRow.application_id]
  );
  return {
    anchoredNow: true,
    onChainHash: snapshotHash,
    txHash: eventRes.txHash,
  };
}

// POST /api/blockchain/anchor/:loanId
router.post(
  "/anchor/:loanId",
  authenticateToken,
  requireRole(["auditor", "admin", "lender"]),
  async (req, res) => {
    try {
      const appRow = await dbGet(
        "SELECT * FROM loan_applications WHERE application_id = ?",
        [req.params.loanId]
      );
      if (!appRow) {
        return res.status(404).json({ error: "Loan not found" });
      }
      const anchored = await ensureLoanAnchored(appRow);
      res.json({ loanId: req.params.loanId, ...anchored });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }
);

// GET /api/blockchain/verify/:loanId
router.get("/verify/:loanId", authenticateToken, async (req, res) => {
  try {
    const { loanId } = req.params;
    const appRow = await dbGet(
      "SELECT * FROM loan_applications WHERE application_id = ?",
      [loanId]
    );
    if (!appRow) {
      return res.status(404).json({ error: "Loan application not found in SQLite" });
    }
    if (req.user.role === "borrower" && appRow.member_id !== req.user.id) {
      return res.status(403).json({ error: "Access denied" });
    }

    // Auto-anchor seeded records on first audit check if blockchain is live
    if (!appRow.onchain_hash) {
      try {
        const anchored = await ensureLoanAnchored(appRow);
        appRow.onchain_hash = anchored.onChainHash;
      } catch {
        // Proceed with local status if blockchain is offline
      }
    }

    const computedHash = hashObject(buildCanonicalLoanSnapshot(appRow));
    let onChainLoan = null;
    let timeline = [];
    let latestEventHash = null;
    let onChainVerified = false;

    try {
      timeline = await getLoanTimelineOnChain(loanId);
      if (timeline.length > 0) {
        const lastIdx = timeline.length - 1;
        latestEventHash = timeline[lastIdx].dataHash;
        onChainVerified = await verifyEventOnChain(loanId, lastIdx, computedHash);
      }
      onChainLoan = await getLoanDetailsOnChain(loanId);
    } catch {
      // Loan might be member ID or blockchain temporarily unavailable
    }

    const expectedHash = latestEventHash || appRow.onchain_hash;
    let status = "NOT_ANCHORED";
    if (expectedHash) {
      status =
        computedHash === expectedHash && (timeline.length === 0 || onChainVerified)
          ? "VERIFIED"
          : "TAMPERED";
    }

    res.json({
      loanId,
      status,
      computedHash,
      onChainHash: expectedHash,
      onChainVerified,
      onChainLoan,
      timeline,
      snapshot: buildCanonicalLoanSnapshot(appRow),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/blockchain/simulate-tamper/:loanId
router.post(
  "/simulate-tamper/:loanId",
  authenticateToken,
  requireRole(["auditor", "admin"]),
  async (req, res) => {
    const { loanId } = req.params;
    let originalRow = null;
    try {
      originalRow = await dbGet(
        "SELECT * FROM loan_applications WHERE application_id = ?",
        [loanId]
      );
      if (!originalRow) {
        return res.status(404).json({ error: "Loan application not found" });
      }

      // Ensure original clean state is anchored on-chain before tampering SQLite
      const anchorResult = await ensureLoanAnchored(originalRow);
      const expectedOnChainHash = anchorResult.onChainHash;
      const timelineBefore = await getLoanTimelineOnChain(loanId);
      const lastIdx = Math.max(0, timelineBefore.length - 1);

      const originalAmount = Number(originalRow.requested_amount);
      const tamperedAmount = originalAmount + 500000;
      const originalReason = originalRow.decision_reason || "";
      const tamperedReason = "[UNAUTHORIZED SQLITE TAMPER INJECTION]";

      // Temporarily alter SQLite record
      await dbRun(
        `UPDATE loan_applications
         SET requested_amount = ?, decision_reason = ?
         WHERE application_id = ?`,
        [tamperedAmount, tamperedReason, loanId]
      );

      const tamperedRow = await dbGet(
        "SELECT * FROM loan_applications WHERE application_id = ?",
        [loanId]
      );
      const tamperedComputedHash = hashObject(
        buildCanonicalLoanSnapshot(tamperedRow)
      );

      const eventVerifiedOnChain = await verifyEventOnChain(
        loanId,
        lastIdx,
        tamperedComputedHash
      );

      // Immediately restore original SQLite values
      await dbRun(
        `UPDATE loan_applications
         SET requested_amount = ?, decision_reason = ?
         WHERE application_id = ?`,
        [originalAmount, originalReason, loanId]
      );

      const restoredRow = await dbGet(
        "SELECT * FROM loan_applications WHERE application_id = ?",
        [loanId]
      );
      const restoredHash = hashObject(buildCanonicalLoanSnapshot(restoredRow));
      const restoredVerified = await verifyEventOnChain(
        loanId,
        lastIdx,
        restoredHash
      );

      await logActivity({
        actorId: req.user.email || req.user.id,
        actorRole: req.user.role,
        action: "TAMPER_DETECTION_TEST",
        targetId: loanId,
        details: {
          originalAmount,
          tamperedAmount,
          expectedOnChainHash,
          tamperedComputedHash,
          tamperDetected: !eventVerifiedOnChain,
          restoredVerified,
        },
      });

      res.json({
        loanId,
        status: !eventVerifiedOnChain ? "TAMPERED" : "VERIFIED",
        tamperDetected: !eventVerifiedOnChain,
        originalAmount,
        tamperedAmount,
        expectedOnChainHash,
        tamperedComputedHash,
        eventVerifiedOnChain,
        restored: true,
        restoredHash,
        restoredVerified,
        timeline: timelineBefore,
      });
    } catch (err) {
      // Safety restoration if any error occurs mid-test
      if (originalRow) {
        await dbRun(
          `UPDATE loan_applications
           SET requested_amount = ?, decision_reason = ?
           WHERE application_id = ?`,
          [
            originalRow.requested_amount,
            originalRow.decision_reason || "",
            loanId,
          ]
        ).catch(() => {});
      }
      res.status(500).json({ error: err.message });
    }
  }
);

module.exports = router;
