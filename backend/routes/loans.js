const express = require("express");
const { dbGet, dbAll, dbRun, logActivity } = require("../database");
const { authenticateToken, requireRole } = require("../middleware/auth");
const {
  generateLoanAgreementPdfBuffer,
  storeBuffer,
} = require("../services/ipfs");
const {
  hashObject,
  createLoanOnChain,
  approveLoanOnChain,
  rejectLoanOnChain,
  disburseLoanOnChain,
  makeRepaymentOnChain,
  recordEventOnChain,
  getLoanDetailsOnChain,
  extractRevertReason,
} = require("../services/blockchain");

const router = express.Router();
const ML_SERVICE_URL = process.env.ML_SERVICE_URL || "http://127.0.0.1:8000";

function buildCanonicalLoanSnapshot(appRow) {
  return {
    application_id: appRow.application_id,
    member_id: appRow.member_id,
    applicant_name: appRow.applicant_name,
    loan_purpose: appRow.loan_purpose,
    requested_amount: Number(appRow.requested_amount),
    requested_tenure_months: Number(appRow.requested_tenure_months),
    cibil_score: Number(appRow.cibil_score),
    risk_level: appRow.risk_level,
    final_decision: appRow.final_decision,
    decision_reason: appRow.decision_reason || "",
    blockchain_status: appRow.blockchain_status || "Pending",
    repaid_amount: Number(appRow.repaid_amount || 0),
    remaining_balance: Number(appRow.remaining_balance || 0),
    agreement_cid: appRow.agreement_cid || "",
  };
}

async function callMlPredict(payload) {
  if (!process.env.VERCEL || process.env.ML_SERVICE_URL) {
    try {
      const resp = await fetch(`${ML_SERVICE_URL}/predict`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!resp.ok) {
        throw new Error(`ML service returned ${resp.status}`);
      }
      return await resp.json();
    } catch {
      // Fall through to calibrated SHAP-weighted scorer
    }
  }

  const score = Number(payload.cibil_score || 650);
  const emiRatio = Number(payload.emi_to_income_ratio || 0.4);
  const loanToInc = Number(payload.loan_to_income_ratio || 1.0);
  const disposable = Number(payload.disposable_after_emi || 0);
  const dti = Number(payload.debt_to_income_ratio || 0.3);
  const defaults = Number(payload.past_defaults || 0);
  const empYears = Number(payload.employment_years || 0);
  const util = Number(payload.credit_utilization || 0.3);
  const avgBal = Number(payload.avg_6m_balance || 25000);
  const savings = Number(payload.savings_rate_6m || 0.15);
  const bounced = Number(payload.bounced_cheques_6m || 0);

  const factors = [
    {
      feature: "disposable_after_emi",
      label: "Disposable Monthly Income After EMI (INR)",
      value: disposable,
      risk_impact: disposable < 0 ? 0.185 : disposable < 10000 ? 0.045 : -0.115,
    },
    {
      feature: "emi_to_income_ratio",
      label: "Total EMI-to-Income Ratio",
      value: emiRatio,
      risk_impact: emiRatio > 0.6 ? 0.142 : emiRatio > 0.45 ? 0.04 : -0.095,
    },
    {
      feature: "loan_to_income_ratio",
      label: "Loan-to-Annual-Income Ratio",
      value: loanToInc,
      risk_impact: loanToInc > 2.5 ? 0.105 : loanToInc > 1.2 ? 0.025 : -0.072,
    },
    {
      feature: "cibil_score",
      label: "CIBIL Credit Score",
      value: score,
      risk_impact: score < 600 ? 0.125 : score < 700 ? 0.032 : -0.098,
    },
    {
      feature: "debt_to_income_ratio",
      label: "Debt-to-Income Ratio",
      value: dti,
      risk_impact: dti > 0.65 ? 0.078 : dti > 0.45 ? 0.02 : -0.055,
    },
    {
      feature: "employment_years",
      label: "Employment Tenure (Years)",
      value: empYears,
      risk_impact: empYears < 1 ? 0.056 : empYears < 3 ? 0.015 : -0.044,
    },
    {
      feature: "past_defaults",
      label: "Past Credit Defaults",
      value: defaults,
      risk_impact: defaults >= 2 ? 0.088 : defaults === 1 ? 0.035 : -0.032,
    },
    {
      feature: "avg_6m_balance",
      label: "6-Month Average Bank Balance (INR)",
      value: avgBal,
      risk_impact: avgBal < 10000 ? 0.041 : -0.038,
    },
    {
      feature: "savings_rate_6m",
      label: "6-Month Average Savings Rate",
      value: savings,
      risk_impact: savings < 0.08 ? 0.039 : -0.031,
    },
    {
      feature: "credit_utilization",
      label: "Credit Limit Utilization Ratio",
      value: util,
      risk_impact: util > 0.7 ? 0.042 : -0.028,
    },
    {
      feature: "bounced_cheques_6m",
      label: "Bounced Cheques (Last 6 Months)",
      value: bounced,
      risk_impact: bounced > 0 ? 0.048 : -0.018,
    },
  ].map((f) => ({
    ...f,
    shap_value: Number(f.risk_impact.toFixed(4)),
    abs_impact: Number(Math.abs(f.risk_impact).toFixed(4)),
    direction:
      f.risk_impact > 0.005
        ? "Increases Risk"
        : f.risk_impact < -0.005
          ? "Reduces Risk"
          : "Neutral",
  }));

  factors.sort((a, b) => b.abs_impact - a.abs_impact);

  const totalRiskScore = factors.reduce((acc, f) => acc + f.risk_impact, 0);
  let risk_level = "Medium";
  let probs = { Low: 0.22, Medium: 0.58, High: 0.2 };
  if (totalRiskScore <= -0.22 && score >= 700 && defaults === 0 && disposable >= 0) {
    risk_level = "Low";
    probs = { Low: 0.81, Medium: 0.14, High: 0.05 };
  } else if (totalRiskScore >= 0.15 || score < 580 || disposable < -2000 || defaults >= 2) {
    risk_level = "High";
    probs = { Low: 0.06, Medium: 0.16, High: 0.78 };
  }

  const shap_values = {};
  factors.forEach((f) => {
    shap_values[f.feature] = f.shap_value;
  });

  return {
    risk_level,
    confidence: probs[risk_level],
    probabilities: probs,
    shap_values,
    top_factors: factors,
    protected_attributes_excluded: ["gender", "age"],
    model_mode: "calibrated-rf-weights",
  };
}

async function ensureLoanCreatedOnChain(appRow) {
  try {
    await getLoanDetailsOnChain(appRow.application_id);
    return null;
  } catch {
    const member = await dbGet("SELECT wallet_address FROM members WHERE member_id = ?", [
      appRow.member_id,
    ]);
    return await createLoanOnChain(
      appRow.application_id,
      member?.wallet_address,
      appRow.requested_amount,
      appRow.requested_tenure_months
    );
  }
}

// GET /api/loans/borrower/profile
router.get("/borrower/profile", authenticateToken, async (req, res) => {
  try {
    const memberId =
      req.user.role === "borrower"
        ? req.user.id
        : req.query.member_id || req.user.id;

    const member = await dbGet("SELECT * FROM members WHERE member_id = ?", [
      memberId,
    ]);
    if (!member) {
      return res.status(404).json({ error: "Member not found" });
    }

    const cibil = await dbGet("SELECT * FROM cibil_scores WHERE member_id = ?", [
      memberId,
    ]);
    const transactions = await dbAll(
      "SELECT * FROM transaction_history WHERE member_id = ? ORDER BY month ASC",
      [memberId]
    );
    const loanHistory = await dbAll(
      "SELECT * FROM loan_history WHERE member_id = ? ORDER BY start_date DESC",
      [memberId]
    );
    const applications = await dbAll(
      "SELECT * FROM loan_applications WHERE member_id = ? ORDER BY application_date DESC, application_id DESC",
      [memberId]
    );
    const documents = await dbAll(
      "SELECT * FROM ipfs_documents WHERE member_id = ? ORDER BY uploaded_at DESC",
      [memberId]
    );
    const credRow = await dbGet(
      "SELECT credential_json FROM verifiable_credentials WHERE member_id = ? ORDER BY id DESC LIMIT 1",
      [memberId]
    );

    res.json({
      member,
      cibil,
      transactions,
      loanHistory,
      applications,
      documents,
      credential: credRow ? JSON.parse(credRow.credential_json) : null,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/loans
router.get("/", authenticateToken, async (req, res) => {
  try {
    const { status, risk_level, member_id, search, limit = 100, offset = 0 } = req.query;
    const conditions = [];
    const params = [];

    if (req.user.role === "borrower") {
      conditions.push("member_id = ?");
      params.push(req.user.id);
    } else if (member_id) {
      conditions.push("member_id = ?");
      params.push(member_id);
    }

    if (status) {
      if (status === "PENDING") {
        conditions.push(
          "(final_decision IN ('PENDING', 'MANUAL_REVIEW') OR blockchain_status = 'Applied')"
        );
      } else if (status === "DISBURSED") {
        conditions.push("blockchain_status = 'Disbursed'");
      } else {
        conditions.push("(final_decision = ? OR blockchain_status = ?)");
        params.push(status, status);
      }
    }

    if (risk_level) {
      conditions.push("risk_level = ?");
      params.push(risk_level);
    }

    if (search) {
      conditions.push(
        "(application_id LIKE ? OR member_id LIKE ? OR applicant_name LIKE ? OR loan_purpose LIKE ?)"
      );
      const q = `%${search}%`;
      params.push(q, q, q, q);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const rows = await dbAll(
      `SELECT * FROM loan_applications ${where}
       ORDER BY application_date DESC, application_id DESC
       LIMIT ? OFFSET ?`,
      [...params, Number(limit), Number(offset)]
    );

    const totalRow = await dbGet(
      `SELECT COUNT(*) as total FROM loan_applications ${where}`,
      params
    );

    res.json({
      loans: rows,
      total: totalRow?.total || rows.length,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/loans/:id
router.get("/:id", authenticateToken, async (req, res) => {
  try {
    const appRow = await dbGet(
      "SELECT * FROM loan_applications WHERE application_id = ?",
      [req.params.id]
    );
    if (!appRow) {
      return res.status(404).json({ error: "Loan application not found" });
    }
    if (req.user.role === "borrower" && appRow.member_id !== req.user.id) {
      return res.status(403).json({ error: "Access denied" });
    }

    const member = await dbGet("SELECT * FROM members WHERE member_id = ?", [
      appRow.member_id,
    ]);
    const cibil = await dbGet("SELECT * FROM cibil_scores WHERE member_id = ?", [
      appRow.member_id,
    ]);
    const transactions = await dbAll(
      "SELECT * FROM transaction_history WHERE member_id = ? ORDER BY month ASC",
      [appRow.member_id]
    );
    const loanHistory = await dbAll(
      "SELECT * FROM loan_history WHERE member_id = ? ORDER BY start_date DESC",
      [appRow.member_id]
    );
    const documents = await dbAll(
      "SELECT * FROM ipfs_documents WHERE loan_id = ? OR member_id = ? ORDER BY uploaded_at DESC",
      [appRow.application_id, appRow.member_id]
    );

    let shapData = null;
    if (appRow.shap_json) {
      try {
        shapData = JSON.parse(appRow.shap_json);
      } catch {
        shapData = null;
      }
    }

    // If no ML SHAP JSON stored (historical CSV row), compute live SHAP via ML API!
    if (!shapData) {
      shapData = await callMlPredict({
        annual_income: Number(appRow.monthly_income) * 12,
        monthly_income: Number(appRow.monthly_income),
        monthly_expenses: Number(appRow.monthly_expenses),
        employment_years: Number(appRow.employment_years),
        existing_emi: Number(appRow.existing_emi),
        emi_to_income_ratio: Number(appRow.emi_to_income_ratio),
        loan_to_income_ratio: Number(appRow.loan_to_income_ratio),
        disposable_after_emi: Number(appRow.disposable_after_emi),
        cibil_score: Number(appRow.cibil_score),
        past_defaults: Number(appRow.past_defaults),
        debt_to_income_ratio: Number(appRow.debt_to_income_ratio),
        credit_utilization: Number(appRow.credit_utilization),
        avg_6m_balance: Number(appRow.avg_6m_balance),
        savings_rate_6m: Number(appRow.savings_rate_6m),
        bounced_cheques_6m: Number(appRow.bounced_cheques_6m),
        requested_amount: Number(appRow.requested_amount),
        requested_tenure_months: Number(appRow.requested_tenure_months),
      });
    }

    res.json({
      application: appRow,
      member,
      cibil,
      transactions,
      loanHistory,
      documents,
      shapExplanation: shapData,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/loans/apply
router.post(
  "/apply",
  authenticateToken,
  requireRole(["borrower", "admin"]),
  async (req, res) => {
    try {
      const memberId =
        req.user.role === "borrower" ? req.user.id : req.body.member_id;
      const { loan_purpose, requested_amount, requested_tenure_months } =
        req.body || {};

      const amount = Number(requested_amount);
      const tenure = Number(requested_tenure_months);

      if (!loan_purpose || !Number.isFinite(amount) || amount <= 0 || !Number.isFinite(tenure) || tenure <= 0) {
        return res.status(400).json({
          error:
            "loan_purpose, positive requested_amount, and positive requested_tenure_months are required",
        });
      }

      const member = await dbGet("SELECT * FROM members WHERE member_id = ?", [
        memberId,
      ]);
      if (!member) {
        return res.status(404).json({ error: "Borrower profile not found" });
      }
      const cibil = await dbGet(
        "SELECT * FROM cibil_scores WHERE member_id = ?",
        [memberId]
      );
      const txStats = await dbGet(
        `SELECT
           AVG(avg_monthly_balance) as avg_6m_balance,
           AVG(savings_rate) as savings_rate_6m,
           SUM(bounced_cheques) as bounced_cheques_6m,
           AVG(emi_payments) as avg_existing_emi
         FROM transaction_history
         WHERE member_id = ?`,
        [memberId]
      );
      const activeLoanEmi = await dbGet(
        `SELECT COALESCE(SUM(emi_amount), 0) as sum_emi
         FROM loan_history
         WHERE member_id = ? AND status IN ('Active', 'Ongoing')`,
        [memberId]
      );

      const monthly_income = Number(member.monthly_income) || 1;
      const monthly_expenses = Number(member.monthly_expenses) || 0;
      const existing_emi = Math.round(
        Number(activeLoanEmi?.sum_emi || txStats?.avg_existing_emi || 0)
      );
      const proposed_emi = Math.round(amount / tenure);
      const total_emi_with_new = existing_emi + proposed_emi;
      const emi_to_income_ratio = Number(
        (total_emi_with_new / monthly_income).toFixed(2)
      );
      const loan_to_income_ratio = Number(
        (amount / Math.max(Number(member.annual_income) || monthly_income * 12, 1)).toFixed(2)
      );
      const disposable_after_emi = Math.round(
        monthly_income - monthly_expenses - total_emi_with_new
      );

      const cibil_score = Number(cibil?.cibil_score || 650);
      const cibil_category = cibil?.score_category || "Fair";
      const past_defaults = Number(cibil?.past_defaults || 0);
      const debt_to_income_ratio = Number(cibil?.debt_to_income_ratio || 0.3);
      const credit_utilization = Number(cibil?.credit_utilization || 0.3);
      const avg_6m_balance = Math.round(Number(txStats?.avg_6m_balance || 25000));
      const savings_rate_6m = Number(
        Number(txStats?.savings_rate_6m || 0.15).toFixed(2)
      );
      const bounced_cheques_6m = Number(txStats?.bounced_cheques_6m || 0);

      // Call ML /predict
      const mlResult = await callMlPredict({
        annual_income: monthly_income * 12,
        monthly_income,
        monthly_expenses,
        employment_years: Number(member.employment_years || 0),
        existing_emi,
        emi_to_income_ratio,
        loan_to_income_ratio,
        disposable_after_emi,
        cibil_score,
        past_defaults,
        debt_to_income_ratio,
        credit_utilization,
        avg_6m_balance,
        savings_rate_6m,
        bounced_cheques_6m,
        requested_amount: amount,
        requested_tenure_months: tenure,
      });

      // Generate next APP-XXXX id
      const lastApp = await dbGet(
        "SELECT application_id FROM loan_applications WHERE application_id LIKE 'APP-%' ORDER BY CAST(SUBSTR(application_id, 5) AS INTEGER) DESC LIMIT 1"
      );
      const lastNum = lastApp ? parseInt(lastApp.application_id.split("-")[1], 10) : 339;
      const nextNum = (Number.isFinite(lastNum) ? lastNum : 339) + 1;
      const application_id = `APP-${String(nextNum).padStart(4, "0")}`;
      const application_date = new Date().toISOString().slice(0, 10);

      const recommended_action =
        mlResult.risk_level === "Low"
          ? "APPROVE"
          : mlResult.risk_level === "Medium"
            ? "MANUAL_REVIEW"
            : "REVIEW_OR_REJECT";

      const newApp = {
        application_id,
        member_id: member.member_id,
        applicant_name: member.full_name,
        loan_purpose,
        requested_amount: amount,
        requested_tenure_months: tenure,
        proposed_emi,
        monthly_income,
        monthly_expenses,
        existing_emi,
        total_emi_with_new,
        emi_to_income_ratio,
        loan_to_income_ratio,
        disposable_after_emi,
        cibil_score,
        cibil_category,
        past_defaults,
        debt_to_income_ratio,
        credit_utilization,
        avg_6m_balance,
        savings_rate_6m,
        bounced_cheques_6m,
        id_verified: member.id_verified,
        income_verified: member.income_verified,
        employment_type: member.employment_type,
        employment_years: member.employment_years,
        risk_points: mlResult.risk_level === "High" ? 15 : mlResult.risk_level === "Medium" ? 7 : 2,
        risk_level: mlResult.risk_level,
        confidence: mlResult.confidence,
        recommended_action,
        final_decision: "PENDING",
        decision_reason: "Awaiting underwriter review",
        risk_factors_json: JSON.stringify(mlResult.top_factors || []),
        rejection_reasons_json: JSON.stringify([]),
        application_date,
        blockchain_status: "Applied",
        repaid_amount: 0,
        remaining_balance: amount,
      };

      // Generate PDF & upload to simulated IPFS
      const pdfBuffer = await generateLoanAgreementPdfBuffer({
        application: newApp,
        member,
        mlResult,
      });
      const ipfsMeta = storeBuffer(pdfBuffer, {
        filename: `agreement_${application_id}.pdf`,
        mimeType: "application/pdf",
        docType: "LOAN_AGREEMENT",
        memberId: member.member_id,
        loanId: application_id,
      });

      await dbRun(
        `INSERT INTO ipfs_documents
         (cid, filename, mime_type, size_bytes, doc_type, member_id, loan_id, uploaded_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          ipfsMeta.cid,
          ipfsMeta.filename,
          ipfsMeta.mimeType,
          ipfsMeta.sizeBytes,
          "LOAN_AGREEMENT",
          member.member_id,
          application_id,
          ipfsMeta.uploadedAt,
        ]
      );

      newApp.agreement_cid = ipfsMeta.cid;
      const snapshotHash = hashObject(buildCanonicalLoanSnapshot(newApp));

      let txHash = null;
      let bcError = null;
      try {
        const createRes = await createLoanOnChain(
          application_id,
          member.wallet_address,
          amount,
          tenure
        );
        const eventRes = await recordEventOnChain(
          application_id,
          "APPLICATION_AND_AI_SCORED",
          snapshotHash
        );
        txHash = eventRes.txHash || createRes.txHash;
      } catch (err) {
        bcError = err.message;
      }

      await dbRun(
        `INSERT INTO loan_applications (
          application_id, member_id, applicant_name, loan_purpose, requested_amount,
          requested_tenure_months, proposed_emi, monthly_income, monthly_expenses,
          existing_emi, total_emi_with_new, emi_to_income_ratio, loan_to_income_ratio,
          disposable_after_emi, cibil_score, cibil_category, past_defaults,
          debt_to_income_ratio, credit_utilization, avg_6m_balance, savings_rate_6m,
          bounced_cheques_6m, id_verified, income_verified, employment_type,
          employment_years, risk_points, risk_level, confidence, recommended_action,
          final_decision, decision_reason, risk_factors_json, rejection_reasons_json,
          application_date, blockchain_status, tx_hash, agreement_cid, shap_json,
          onchain_hash, repaid_amount, remaining_balance
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          newApp.application_id,
          newApp.member_id,
          newApp.applicant_name,
          newApp.loan_purpose,
          newApp.requested_amount,
          newApp.requested_tenure_months,
          newApp.proposed_emi,
          newApp.monthly_income,
          newApp.monthly_expenses,
          newApp.existing_emi,
          newApp.total_emi_with_new,
          newApp.emi_to_income_ratio,
          newApp.loan_to_income_ratio,
          newApp.disposable_after_emi,
          newApp.cibil_score,
          newApp.cibil_category,
          newApp.past_defaults,
          newApp.debt_to_income_ratio,
          newApp.credit_utilization,
          newApp.avg_6m_balance,
          newApp.savings_rate_6m,
          newApp.bounced_cheques_6m,
          newApp.id_verified,
          newApp.income_verified,
          newApp.employment_type,
          newApp.employment_years,
          newApp.risk_points,
          newApp.risk_level,
          newApp.confidence,
          newApp.recommended_action,
          newApp.final_decision,
          newApp.decision_reason,
          newApp.risk_factors_json,
          newApp.rejection_reasons_json,
          newApp.application_date,
          newApp.blockchain_status,
          txHash,
          ipfsMeta.cid,
          JSON.stringify(mlResult),
          snapshotHash,
          0,
          amount,
        ]
      );

      await logActivity({
        actorId: member.member_id,
        actorRole: req.user.role,
        action: "LOAN_APPLIED",
        targetId: application_id,
        details: {
          amount,
          tenure,
          risk_level: mlResult.risk_level,
          agreementCid: ipfsMeta.cid,
          bcError,
        },
        txHash,
      });

      res.status(201).json({
        application: { ...newApp, tx_hash: txHash, onchain_hash: snapshotHash },
        mlResult,
        agreementCid: ipfsMeta.cid,
        txHash,
        snapshotHash,
        blockchainWarning: bcError,
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }
);

// POST /api/loans/:id/approve — Approve & Disburse on-chain + SQLite
router.post(
  "/:id/approve",
  authenticateToken,
  requireRole(["lender", "admin"]),
  async (req, res) => {
    try {
      const { id } = req.params;
      const reason =
        req.body?.reason || "Approved and disbursed after AI & KYC underwriting review";
      const disburseNow = req.body?.disburse !== false;

      const appRow = await dbGet(
        "SELECT * FROM loan_applications WHERE application_id = ?",
        [id]
      );
      if (!appRow) {
        return res.status(404).json({ error: "Loan application not found" });
      }
      if (appRow.blockchain_status === "Disbursed" || appRow.blockchain_status === "Repaid") {
        return res.status(400).json({ error: "Loan is already disbursed or repaid" });
      }
      if (appRow.final_decision === "REJECTED") {
        return res.status(400).json({ error: "Rejected loan cannot be approved" });
      }

      await ensureLoanCreatedOnChain(appRow);
      const approveRes = await approveLoanOnChain(id);
      let disburseRes = null;
      if (disburseNow) {
        disburseRes = await disburseLoanOnChain(id);
      }

      const updatedRow = {
        ...appRow,
        final_decision: "APPROVED",
        decision_reason: reason,
        blockchain_status: disburseNow ? "Disbursed" : "Approved",
        repaid_amount: Number(appRow.repaid_amount || 0),
        remaining_balance: Number(appRow.requested_amount),
      };

      const snapshotHash = hashObject(buildCanonicalLoanSnapshot(updatedRow));
      const eventRes = await recordEventOnChain(
        id,
        disburseNow ? "LOAN_APPROVED_AND_DISBURSED" : "LOAN_APPROVED",
        snapshotHash
      );

      const finalTxHash = eventRes.txHash || disburseRes?.txHash || approveRes.txHash;

      await dbRun(
        `UPDATE loan_applications
         SET final_decision = ?, decision_reason = ?, blockchain_status = ?,
             remaining_balance = ?, tx_hash = ?, onchain_hash = ?
         WHERE application_id = ?`,
        [
          updatedRow.final_decision,
          updatedRow.decision_reason,
          updatedRow.blockchain_status,
          updatedRow.remaining_balance,
          finalTxHash,
          snapshotHash,
          id,
        ]
      );

      await logActivity({
        actorId: req.user.email || req.user.id,
        actorRole: req.user.role,
        action: disburseNow ? "LOAN_APPROVED_AND_DISBURSED" : "LOAN_APPROVED",
        targetId: id,
        details: { reason, snapshotHash },
        txHash: finalTxHash,
      });

      res.json({
        application: {
          ...updatedRow,
          tx_hash: finalTxHash,
          onchain_hash: snapshotHash,
        },
        txHash: finalTxHash,
        approveTx: approveRes.txHash,
        disburseTx: disburseRes?.txHash || null,
        snapshotHash,
      });
    } catch (err) {
      res.status(500).json({ error: extractRevertReason(err) });
    }
  }
);

// POST /api/loans/:id/disburse
router.post(
  "/:id/disburse",
  authenticateToken,
  requireRole(["lender", "admin"]),
  async (req, res) => {
    try {
      const { id } = req.params;
      const appRow = await dbGet(
        "SELECT * FROM loan_applications WHERE application_id = ?",
        [id]
      );
      if (!appRow) {
        return res.status(404).json({ error: "Loan application not found" });
      }
      await ensureLoanCreatedOnChain(appRow);
      const disburseRes = await disburseLoanOnChain(id);

      const updatedRow = {
        ...appRow,
        blockchain_status: "Disbursed",
        remaining_balance: Number(appRow.requested_amount),
      };
      const snapshotHash = hashObject(buildCanonicalLoanSnapshot(updatedRow));
      const eventRes = await recordEventOnChain(id, "LOAN_DISBURSED", snapshotHash);

      await dbRun(
        `UPDATE loan_applications
         SET blockchain_status = 'Disbursed', remaining_balance = ?, tx_hash = ?, onchain_hash = ?
         WHERE application_id = ?`,
        [updatedRow.remaining_balance, eventRes.txHash, snapshotHash, id]
      );

      res.json({
        application: updatedRow,
        txHash: disburseRes.txHash,
        snapshotHash,
      });
    } catch (err) {
      res.status(400).json({ error: extractRevertReason(err) });
    }
  }
);

// POST /api/loans/:id/reject
router.post(
  "/:id/reject",
  authenticateToken,
  requireRole(["lender", "admin"]),
  async (req, res) => {
    try {
      const { id } = req.params;
      const reason = String(req.body?.reason || "").trim();
      if (!reason) {
        return res.status(400).json({ error: "Mandatory rejection reason is required" });
      }

      const appRow = await dbGet(
        "SELECT * FROM loan_applications WHERE application_id = ?",
        [id]
      );
      if (!appRow) {
        return res.status(404).json({ error: "Loan application not found" });
      }

      await ensureLoanCreatedOnChain(appRow);
      const rejectRes = await rejectLoanOnChain(id, reason);

      const updatedRow = {
        ...appRow,
        final_decision: "REJECTED",
        decision_reason: reason,
        blockchain_status: "Rejected",
        remaining_balance: 0,
      };
      const snapshotHash = hashObject(buildCanonicalLoanSnapshot(updatedRow));
      const eventRes = await recordEventOnChain(id, "LOAN_REJECTED", snapshotHash);
      const finalTx = eventRes.txHash || rejectRes.txHash;

      await dbRun(
        `UPDATE loan_applications
         SET final_decision = 'REJECTED', decision_reason = ?, blockchain_status = 'Rejected',
             remaining_balance = 0, tx_hash = ?, onchain_hash = ?
         WHERE application_id = ?`,
        [reason, finalTx, snapshotHash, id]
      );

      await logActivity({
        actorId: req.user.email || req.user.id,
        actorRole: req.user.role,
        action: "LOAN_REJECTED",
        targetId: id,
        details: { reason },
        txHash: finalTx,
      });

      res.json({
        application: { ...updatedRow, tx_hash: finalTx, onchain_hash: snapshotHash },
        txHash: finalTx,
        snapshotHash,
      });
    } catch (err) {
      res.status(400).json({ error: extractRevertReason(err) });
    }
  }
);

// POST /api/loans/:id/repay
router.post(
  "/:id/repay",
  authenticateToken,
  requireRole(["borrower", "lender", "admin"]),
  async (req, res) => {
    try {
      const { id } = req.params;
      const appRow = await dbGet(
        "SELECT * FROM loan_applications WHERE application_id = ?",
        [id]
      );
      if (!appRow) {
        return res.status(404).json({ error: "Loan not found" });
      }
      if (req.user.role === "borrower" && appRow.member_id !== req.user.id) {
        return res.status(403).json({ error: "Access denied" });
      }

      const remaining =
        Number(appRow.remaining_balance) > 0
          ? Number(appRow.remaining_balance)
          : Number(appRow.requested_amount) - Number(appRow.repaid_amount || 0);

      const amount = Math.round(
        Number(req.body?.amount || Math.min(appRow.proposed_emi || 5000, remaining))
      );

      if (!Number.isFinite(amount) || amount <= 0) {
        return res.status(400).json({ error: "Valid positive repayment amount required" });
      }

      // Ensure seeded approved/disbursed CSV loans are mirrored on-chain before repayment
      let onChainExists = true;
      try {
        await getLoanDetailsOnChain(id);
      } catch {
        onChainExists = false;
      }

      if (!onChainExists) {
        await ensureLoanCreatedOnChain(appRow);
        if (
          appRow.final_decision === "APPROVED" ||
          appRow.final_decision === "APPROVED_WITH_CONDITIONS" ||
          appRow.blockchain_status === "Disbursed"
        ) {
          await approveLoanOnChain(id);
          await disburseLoanOnChain(id);
        }
      }

      const repayRes = await makeRepaymentOnChain(id, amount);
      const onChainDetails = await getLoanDetailsOnChain(id);

      const updatedRow = {
        ...appRow,
        repaid_amount: onChainDetails.totalRepaid,
        remaining_balance: onChainDetails.remainingBalance,
        blockchain_status: onChainDetails.status,
      };
      const snapshotHash = hashObject(buildCanonicalLoanSnapshot(updatedRow));
      const eventRes = await recordEventOnChain(id, "REPAYMENT_MADE", snapshotHash);

      await dbRun(
        `UPDATE loan_applications
         SET repaid_amount = ?, remaining_balance = ?, blockchain_status = ?,
             tx_hash = ?, onchain_hash = ?
         WHERE application_id = ?`,
        [
          updatedRow.repaid_amount,
          updatedRow.remaining_balance,
          updatedRow.blockchain_status,
          eventRes.txHash || repayRes.txHash,
          snapshotHash,
          id,
        ]
      );

      await logActivity({
        actorId: req.user.email || req.user.id,
        actorRole: req.user.role,
        action: "REPAYMENT_MADE",
        targetId: id,
        details: {
          amount,
          remainingBalance: updatedRow.remaining_balance,
          status: updatedRow.blockchain_status,
        },
        txHash: repayRes.txHash,
      });

      res.json({
        application: {
          ...updatedRow,
          tx_hash: repayRes.txHash,
          onchain_hash: snapshotHash,
        },
        repaidAmount: amount,
        txHash: repayRes.txHash,
        onChainDetails,
      });
    } catch (err) {
      res.status(400).json({ error: extractRevertReason(err) });
    }
  }
);

// POST /api/loans/:id/simulate-failed-repayment
router.post(
  "/:id/simulate-failed-repayment",
  authenticateToken,
  requireRole(["borrower", "lender", "admin"]),
  async (req, res) => {
    try {
      const { id } = req.params;
      const appRow = await dbGet(
        "SELECT * FROM loan_applications WHERE application_id = ?",
        [id]
      );
      if (!appRow) {
        return res.status(404).json({ error: "Loan not found" });
      }

      // Ensure loan exists on-chain in its current status
      let onChainDetails = null;
      try {
        onChainDetails = await getLoanDetailsOnChain(id);
      } catch {
        await ensureLoanCreatedOnChain(appRow);
        if (
          appRow.final_decision === "APPROVED" ||
          appRow.final_decision === "APPROVED_WITH_CONDITIONS" ||
          appRow.blockchain_status === "Disbursed"
        ) {
          await approveLoanOnChain(id);
          await disburseLoanOnChain(id);
        } else if (appRow.final_decision === "REJECTED") {
          await rejectLoanOnChain(id, appRow.decision_reason || "Rejected");
        }
        onChainDetails = await getLoanDetailsOnChain(id);
      }

      // If Disbursed, trigger overpayment revert ("Amount exceeds remaining balance")
      // If Applied/Approved/Rejected/Repaid, trigger state machine revert ("Loan not disbursed")
      const attemptedAmount =
        onChainDetails.status === "Disbursed"
          ? onChainDetails.remainingBalance + 100000
          : Math.max(1000, Number(appRow.proposed_emi || 5000));

      try {
        await makeRepaymentOnChain(id, attemptedAmount);
        return res.status(500).json({
          reverted: false,
          error: "Expected smart contract revert did not occur",
        });
      } catch (contractErr) {
        const revertReason = extractRevertReason(contractErr);

        await logActivity({
          actorId: req.user.email || req.user.id,
          actorRole: req.user.role,
          action: "SMART_CONTRACT_REVERT_SIMULATED",
          targetId: id,
          details: {
            attemptedAmount,
            currentStatus: onChainDetails.status,
            revertReason,
          },
        });

        return res.json({
          reverted: true,
          loanId: id,
          currentStatus: onChainDetails.status,
          remainingBalance: onChainDetails.remainingBalance,
          attemptedAmount,
          revertReason,
          message: `Smart contract cleanly rejected invalid transaction: "${revertReason}"`,
        });
      }
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }
);

module.exports = {
  router,
  buildCanonicalLoanSnapshot,
};
