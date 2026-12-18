const express = require("express");
const bcrypt = require("bcryptjs");
const { ethers } = require("ethers");
const { dbGet, dbAll, dbRun, logActivity } = require("../database");
const {
  authenticateToken,
  signToken,
} = require("../middleware/auth");
const {
  issueVerifiableCredential,
  verifyVerifiableCredential,
  getPublicKeyInfo,
} = require("../services/identity");
const { generateKycPdfBuffer, storeBuffer } = require("../services/ipfs");
const { recordEventOnChain } = require("../services/blockchain");

const router = express.Router();

function computeAgeFromDob(dobStr) {
  const dob = new Date(dobStr);
  if (Number.isNaN(dob.getTime())) return -1;
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const m = today.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) {
    age--;
  }
  return age;
}

function getCibilCategory(score) {
  if (score >= 750) return "Excellent";
  if (score >= 700) return "Good";
  if (score >= 650) return "Fair";
  if (score >= 550) return "Poor";
  return "Very Poor";
}

// GET /api/auth/demo-borrower — MBR-0001 credentials for 1-click Quick-Login
router.get("/demo-borrower", async (_req, res) => {
  try {
    const member = await dbGet(
      "SELECT member_id, full_name, masked_aadhaar, masked_pan, email, city, state FROM members WHERE member_id = 'MBR-0001'"
    );
    if (!member) {
      return res.status(404).json({ error: "Demo borrower MBR-0001 not found" });
    }
    res.json(member);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/auth/borrower-login
router.post("/borrower-login", async (req, res) => {
  try {
    const { masked_aadhaar, masked_pan, member_id } = req.body || {};
    if (!masked_aadhaar || !masked_pan) {
      return res
        .status(400)
        .json({ error: "masked_aadhaar and masked_pan are required" });
    }

    const matches = await dbAll(
      `SELECT * FROM members
       WHERE UPPER(TRIM(masked_aadhaar)) = UPPER(TRIM(?))
         AND UPPER(TRIM(masked_pan)) = UPPER(TRIM(?))`,
      [masked_aadhaar, masked_pan]
    );

    if (!matches || matches.length === 0) {
      return res
        .status(401)
        .json({ error: "No member found with matching Aadhaar & PAN" });
    }

    let member = matches[0];
    if (member_id) {
      const exact = matches.find((m) => m.member_id === member_id);
      if (exact) member = exact;
    }

    if (Number(member.age) < 18) {
      return res.status(403).json({
        error: "Borrower must be at least 18 years old to access lending services",
      });
    }

    // Check duplicate Aadhaar or PAN across members table for Fraud Warning
    const dupAadhaar = await dbGet(
      "SELECT COUNT(*) as cnt FROM members WHERE UPPER(TRIM(masked_aadhaar)) = UPPER(TRIM(?))",
      [masked_aadhaar]
    );
    const dupPan = await dbGet(
      "SELECT COUNT(*) as cnt FROM members WHERE UPPER(TRIM(masked_pan)) = UPPER(TRIM(?))",
      [masked_pan]
    );

    const hasDuplicates =
      matches.length > 1 ||
      (dupAadhaar && dupAadhaar.cnt > 1) ||
      (dupPan && dupPan.cnt > 1);

    const fraudWarning = hasDuplicates
      ? {
          detected: true,
          severity: "HIGH",
          message:
            "FRAUD WARNING: Duplicate Masked Aadhaar or PAN detected across multiple member identities in dataset.",
          duplicateCount: Math.max(
            matches.length,
            dupAadhaar?.cnt || 1,
            dupPan?.cnt || 1
          ),
        }
      : { detected: false };

    const credential = issueVerifiableCredential({
      member_id: member.member_id,
      name: member.full_name,
      role: "borrower",
      checks: {
        id_verified: Boolean(member.id_verified),
        address_verified: Boolean(member.address_verified),
        income_verified: Boolean(member.income_verified),
        age_over_18: Number(member.age) >= 18,
      },
    });

    await dbRun(
      `INSERT INTO verifiable_credentials (member_id, role, credential_json, issued_at)
       VALUES (?, ?, ?, ?)`,
      [member.member_id, "borrower", JSON.stringify(credential), credential.timestamp]
    );

    const token = signToken({
      id: member.member_id,
      role: "borrower",
      name: member.full_name,
      email: member.email,
      wallet_address: member.wallet_address,
    });

    await logActivity({
      actorId: member.member_id,
      actorRole: "borrower",
      action: hasDuplicates ? "BORROWER_LOGIN_FRAUD_FLAG" : "BORROWER_LOGIN",
      targetId: member.member_id,
      details: { fraudWarning: fraudWarning.detected },
    });

    res.json({
      token,
      user: {
        id: member.member_id,
        member_id: member.member_id,
        name: member.full_name,
        role: "borrower",
        email: member.email,
        wallet_address: member.wallet_address,
        city: member.city,
        state: member.state,
      },
      credential,
      fraudWarning,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/auth/register — New Demo Borrower Registration
router.post("/register", async (req, res) => {
  try {
    const {
      full_name,
      date_of_birth,
      city,
      state,
      employment_type,
      employment_years,
      annual_income,
      monthly_expenses,
    } = req.body || {};

    if (!full_name || !date_of_birth || !city || !state || !employment_type) {
      return res.status(400).json({
        error:
          "full_name, date_of_birth, city, state, and employment_type are required",
      });
    }

    const age = computeAgeFromDob(date_of_birth);
    if (age < 18) {
      return res.status(400).json({
        error: "Applicant must be at least 18 years old (synthetic DOB check)",
      });
    }

    const annIncome = Math.max(60000, Number(annual_income) || 600000);
    const monIncome = Math.round(annIncome / 12);
    const monExpenses = Math.max(1000, Number(monthly_expenses) || Math.round(monIncome * 0.4));
    const empYears = Math.max(0, Number(employment_years) || 0);

    // Determine next MBR-XXXX id
    const lastRow = await dbGet(
      "SELECT member_id FROM members WHERE member_id LIKE 'MBR-%' ORDER BY CAST(SUBSTR(member_id, 5) AS INTEGER) DESC LIMIT 1"
    );
    const lastNum = lastRow ? parseInt(lastRow.member_id.split("-")[1], 10) : 500;
    const nextNum = Math.max(501, (Number.isFinite(lastNum) ? lastNum : 500) + 1);
    const member_id = `MBR-${String(nextNum).padStart(4, "0")}`;

    const rand4 = String(Math.floor(1000 + Math.random() * 9000));
    const masked_aadhaar = `XXXX-XXXX-${rand4}`;
    const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    const rChar = () => letters[Math.floor(Math.random() * letters.length)];
    const masked_pan = `DEMO${rChar()}${rand4}${rChar()}`;

    const wallet_address = ethers.Wallet.createRandom().address;
    const slug = full_name.toLowerCase().replace(/[^a-z0-9]+/g, ".").replace(/^\.|\.$/g, "");
    const email = `${slug}.${nextNum}@demo.finchain.io`;
    const phone = `+91-9${String(Math.floor(100000000 + Math.random() * 899999999))}`;
    const registration_date = new Date().toISOString().slice(0, 10);

    // Synthetic CIBIL (500-750)
    const cibil_score = Math.floor(500 + Math.random() * 251);
    const score_category = getCibilCategory(cibil_score);
    const debt_to_income_ratio = Number((0.1 + Math.random() * 0.35).toFixed(2));
    const credit_utilization = Number((0.15 + Math.random() * 0.4).toFixed(2));

    const memberRecord = {
      member_id,
      full_name,
      gender: "Not Disclosed",
      age,
      date_of_birth,
      city,
      state,
      phone,
      email,
      masked_aadhaar,
      masked_pan,
      employment_type,
      employment_years: empYears,
      employer_name: employment_type === "Salaried" ? "FinChain Partner Corp" : "Self",
      annual_income: annIncome,
      monthly_income: monIncome,
      monthly_expenses: monExpenses,
      id_verified: 1,
      address_verified: 1,
      income_verified: 1,
      verification_score: 1.0,
      registration_date,
      wallet_address,
    };

    // Generate Demo KYC PDF & store in simulated IPFS
    const kycPdfBuf = await generateKycPdfBuffer(memberRecord);
    const ipfsMeta = storeBuffer(kycPdfBuf, {
      filename: `kyc_${member_id}.pdf`,
      mimeType: "application/pdf",
      docType: "KYC_DOSSIER",
      memberId: member_id,
    });

    await dbRun(
      `INSERT INTO ipfs_documents (cid, filename, mime_type, size_bytes, doc_type, member_id, loan_id, uploaded_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        ipfsMeta.cid,
        ipfsMeta.filename,
        ipfsMeta.mimeType,
        ipfsMeta.sizeBytes,
        "KYC_DOSSIER",
        member_id,
        null,
        ipfsMeta.uploadedAt,
      ]
    );

    await dbRun(
      `INSERT INTO members (
        member_id, full_name, gender, age, date_of_birth, city, state, phone, email,
        masked_aadhaar, masked_pan, employment_type, employment_years, employer_name,
        annual_income, monthly_income, monthly_expenses, id_verified, address_verified,
        income_verified, verification_score, registration_date, wallet_address, kyc_cid
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        memberRecord.member_id,
        memberRecord.full_name,
        memberRecord.gender,
        memberRecord.age,
        memberRecord.date_of_birth,
        memberRecord.city,
        memberRecord.state,
        memberRecord.phone,
        memberRecord.email,
        memberRecord.masked_aadhaar,
        memberRecord.masked_pan,
        memberRecord.employment_type,
        memberRecord.employment_years,
        memberRecord.employer_name,
        memberRecord.annual_income,
        memberRecord.monthly_income,
        memberRecord.monthly_expenses,
        1,
        1,
        1,
        1.0,
        registration_date,
        wallet_address,
        ipfsMeta.cid,
      ]
    );

    await dbRun(
      `INSERT INTO cibil_scores (
        member_id, cibil_score, score_category, total_accounts, active_accounts,
        closed_accounts, past_defaults, late_payments_last_6m, on_time_payment_pct,
        total_credit_limit, credit_used, credit_utilization, outstanding_debt,
        debt_to_income_ratio, recent_enquiries_3m, oldest_account_years, last_updated
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        member_id,
        cibil_score,
        score_category,
        3,
        2,
        1,
        0,
        0,
        96.5,
        Math.round(annIncome * 0.4),
        Math.round(annIncome * 0.4 * credit_utilization),
        credit_utilization,
        Math.round(annIncome * debt_to_income_ratio),
        debt_to_income_ratio,
        1,
        Math.max(1, Math.round(empYears)),
        registration_date,
      ]
    );

    // Seed 6 months synthetic transaction history so charts render cleanly
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const monthStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const jitter = 0.92 + Math.random() * 0.16;
      const credits = Math.round(monIncome * jitter);
      const debits = Math.round(monExpenses * jitter);
      const savingsRate = Number(Math.max(0, (credits - debits) / Math.max(credits, 1)).toFixed(2));
      await dbRun(
        `INSERT INTO transaction_history (
          member_id, month, total_credits, salary_credit, other_credits, total_debits,
          rent, groceries, utilities, emi_payments, entertainment, other_debits,
          upi_transaction_count, upi_volume, avg_monthly_balance, min_balance,
          bounced_cheques, cash_withdrawals, large_debits_over_50k, savings_rate
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          member_id,
          monthStr,
          credits,
          credits,
          0,
          debits,
          Math.round(debits * 0.35),
          Math.round(debits * 0.2),
          Math.round(debits * 0.1),
          0,
          Math.round(debits * 0.1),
          Math.round(debits * 0.25),
          45,
          Math.round(debits * 0.4),
          Math.round((credits - debits) * 1.5),
          Math.round((credits - debits) * 0.5),
          0,
          2,
          0,
          savingsRate,
        ]
      );
    }

    const credential = issueVerifiableCredential({
      member_id,
      name: full_name,
      role: "borrower",
      checks: {
        id_verified: true,
        address_verified: true,
        income_verified: true,
        age_over_18: true,
      },
    });

    await dbRun(
      `INSERT INTO verifiable_credentials (member_id, role, credential_json, issued_at)
       VALUES (?, ?, ?, ?)`,
      [member_id, "borrower", JSON.stringify(credential), credential.timestamp]
    );

    let blockchainTx = null;
    try {
      blockchainTx = await recordEventOnChain(member_id, "BORROWER_REGISTERED", {
        member_id,
        masked_aadhaar,
        masked_pan,
        wallet_address,
        kyc_cid: ipfsMeta.cid,
        cibil_score,
        registered_at: registration_date,
      });
    } catch (bcErr) {
      blockchainTx = { warning: `Blockchain offline: ${bcErr.message}` };
    }

    const token = signToken({
      id: member_id,
      role: "borrower",
      name: full_name,
      email,
      wallet_address,
    });

    await logActivity({
      actorId: member_id,
      actorRole: "borrower",
      action: "BORROWER_REGISTERED",
      targetId: member_id,
      details: { kycCid: ipfsMeta.cid, cibil_score },
      txHash: blockchainTx?.txHash || null,
    });

    res.status(201).json({
      token,
      user: {
        id: member_id,
        member_id,
        name: full_name,
        role: "borrower",
        email,
        masked_aadhaar,
        masked_pan,
        wallet_address,
        city,
        state,
      },
      credential,
      kycCid: ipfsMeta.cid,
      cibil: { cibil_score, score_category },
      blockchainTx,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/auth/staff-login
router.post("/staff-login", async (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: "email and password are required" });
    }

    const staff = await dbGet(
      "SELECT * FROM staff_users WHERE LOWER(email) = LOWER(?)",
      [email]
    );
    if (!staff || !bcrypt.compareSync(password, staff.password_hash)) {
      return res.status(401).json({ error: "Invalid email or password" });
    }

    const credential = issueVerifiableCredential({
      member_id: `STAFF-${staff.id}`,
      name: staff.full_name,
      role: staff.role,
      checks: {
        id_verified: true,
        address_verified: true,
        income_verified: true,
        age_over_18: true,
      },
    });

    const token = signToken({
      id: `STAFF-${staff.id}`,
      role: staff.role,
      name: staff.full_name,
      email: staff.email,
    });

    await logActivity({
      actorId: staff.email,
      actorRole: staff.role,
      action: "STAFF_LOGIN",
      targetId: staff.role,
      details: { email: staff.email },
    });

    res.json({
      token,
      user: {
        id: `STAFF-${staff.id}`,
        name: staff.full_name,
        role: staff.role,
        email: staff.email,
      },
      credential,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/auth/verify-credential
router.post("/verify-credential", async (req, res) => {
  try {
    const payload = req.body?.credential || req.body;
    const result = verifyVerifiableCredential(payload);
    res.json({
      ...result,
      publicKeyInfo: getPublicKeyInfo(),
    });
  } catch (err) {
    res.status(400).json({ valid: false, reason: err.message });
  }
});

// GET /api/auth/public-key
router.get("/public-key", (_req, res) => {
  res.json(getPublicKeyInfo());
});

// GET /api/auth/me
router.get("/me", authenticateToken, async (req, res) => {
  try {
    if (req.user.role === "borrower") {
      const member = await dbGet("SELECT * FROM members WHERE member_id = ?", [
        req.user.id,
      ]);
      return res.json({ user: req.user, member });
    }
    res.json({ user: req.user });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
