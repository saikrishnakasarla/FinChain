const fs = require("fs");
const path = require("path");
const sqlite3 = require("sqlite3").verbose();
const csv = require("csv-parser");
const bcrypt = require("bcryptjs");
const { ethers } = require("ethers");

const os = require("os");
const DB_PATH = process.env.VERCEL
  ? path.join(os.tmpdir(), "finchain.db")
  : path.resolve(__dirname, "finchain.db");
const DATA_DIR = path.resolve(__dirname, "../data");

let db = null;

function getDb() {
  if (!db) {
    db = new sqlite3.Database(DB_PATH);
  }
  return db;
}

function dbRun(sql, params = []) {
  return new Promise((resolve, reject) => {
    getDb().run(sql, params, function (err) {
      if (err) return reject(err);
      resolve({ lastID: this.lastID, changes: this.changes });
    });
  });
}

function dbGet(sql, params = []) {
  return new Promise((resolve, reject) => {
    getDb().get(sql, params, (err, row) => {
      if (err) return reject(err);
      resolve(row);
    });
  });
}

function dbAll(sql, params = []) {
  return new Promise((resolve, reject) => {
    getDb().all(sql, params, (err, rows) => {
      if (err) return reject(err);
      resolve(rows);
    });
  });
}

function dbExec(sql) {
  return new Promise((resolve, reject) => {
    getDb().exec(sql, (err) => {
      if (err) return reject(err);
      resolve();
    });
  });
}

function readCsv(filePath) {
  return new Promise((resolve, reject) => {
    const rows = [];
    if (!fs.existsSync(filePath)) {
      return reject(new Error(`CSV not found: ${filePath}`));
    }
    fs.createReadStream(filePath)
      .pipe(csv())
      .on("data", (data) => rows.push(data))
      .on("end", () => resolve(rows))
      .on("error", reject);
  });
}

function toBoolInt(val) {
  if (typeof val === "boolean") return val ? 1 : 0;
  return String(val).toLowerCase() === "true" || String(val) === "1" ? 1 : 0;
}

function toNum(val, fallback = 0) {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

async function createTables() {
  await dbExec(`
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS members (
      member_id TEXT PRIMARY KEY,
      full_name TEXT NOT NULL,
      gender TEXT,
      age INTEGER,
      date_of_birth TEXT,
      city TEXT,
      state TEXT,
      phone TEXT,
      email TEXT,
      masked_aadhaar TEXT,
      masked_pan TEXT,
      employment_type TEXT,
      employment_years REAL,
      employer_name TEXT,
      annual_income REAL,
      monthly_income REAL,
      monthly_expenses REAL,
      id_verified INTEGER,
      address_verified INTEGER,
      income_verified INTEGER,
      verification_score REAL,
      registration_date TEXT,
      wallet_address TEXT NOT NULL,
      kyc_cid TEXT
    );

    CREATE TABLE IF NOT EXISTS cibil_scores (
      member_id TEXT PRIMARY KEY,
      cibil_score INTEGER,
      score_category TEXT,
      total_accounts INTEGER,
      active_accounts INTEGER,
      closed_accounts INTEGER,
      past_defaults INTEGER,
      late_payments_last_6m INTEGER,
      on_time_payment_pct REAL,
      total_credit_limit REAL,
      credit_used REAL,
      credit_utilization REAL,
      outstanding_debt REAL,
      debt_to_income_ratio REAL,
      recent_enquiries_3m INTEGER,
      oldest_account_years REAL,
      last_updated TEXT
    );

    CREATE TABLE IF NOT EXISTS transaction_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      member_id TEXT,
      month TEXT,
      total_credits REAL,
      salary_credit REAL,
      other_credits REAL,
      total_debits REAL,
      rent REAL,
      groceries REAL,
      utilities REAL,
      emi_payments REAL,
      entertainment REAL,
      other_debits REAL,
      upi_transaction_count INTEGER,
      upi_volume REAL,
      avg_monthly_balance REAL,
      min_balance REAL,
      bounced_cheques INTEGER,
      cash_withdrawals INTEGER,
      large_debits_over_50k INTEGER,
      savings_rate REAL
    );

    CREATE TABLE IF NOT EXISTS loan_history (
      loan_id TEXT PRIMARY KEY,
      member_id TEXT,
      loan_type TEXT,
      loan_amount REAL,
      interest_rate REAL,
      tenure_months INTEGER,
      emi_amount REAL,
      status TEXT,
      amount_paid REAL,
      remaining_months INTEGER,
      missed_emis INTEGER,
      payment_rating TEXT,
      start_date TEXT,
      lender_name TEXT
    );

    CREATE TABLE IF NOT EXISTS loan_applications (
      application_id TEXT PRIMARY KEY,
      member_id TEXT,
      applicant_name TEXT,
      loan_purpose TEXT,
      requested_amount REAL,
      requested_tenure_months INTEGER,
      proposed_emi REAL,
      monthly_income REAL,
      monthly_expenses REAL,
      existing_emi REAL,
      total_emi_with_new REAL,
      emi_to_income_ratio REAL,
      loan_to_income_ratio REAL,
      disposable_after_emi REAL,
      cibil_score INTEGER,
      cibil_category TEXT,
      past_defaults INTEGER,
      debt_to_income_ratio REAL,
      credit_utilization REAL,
      avg_6m_balance REAL,
      savings_rate_6m REAL,
      bounced_cheques_6m INTEGER,
      id_verified INTEGER,
      income_verified INTEGER,
      employment_type TEXT,
      employment_years REAL,
      risk_points INTEGER,
      risk_level TEXT,
      confidence REAL,
      recommended_action TEXT,
      final_decision TEXT,
      decision_reason TEXT,
      risk_factors_json TEXT,
      rejection_reasons_json TEXT,
      application_date TEXT,
      blockchain_status TEXT DEFAULT 'Pending',
      tx_hash TEXT,
      agreement_cid TEXT,
      shap_json TEXT,
      onchain_hash TEXT,
      repaid_amount REAL DEFAULT 0,
      remaining_balance REAL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS staff_users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL,
      full_name TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ipfs_documents (
      cid TEXT PRIMARY KEY,
      filename TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      doc_type TEXT,
      member_id TEXT,
      loan_id TEXT,
      uploaded_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS activity_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_id TEXT,
      actor_role TEXT,
      action TEXT NOT NULL,
      target_id TEXT,
      details TEXT,
      tx_hash TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS verifiable_credentials (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      member_id TEXT NOT NULL,
      role TEXT NOT NULL,
      credential_json TEXT NOT NULL,
      issued_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sim_chain_loans (
      loan_id TEXT PRIMARY KEY,
      borrower TEXT NOT NULL,
      amount REAL NOT NULL,
      tenure INTEGER NOT NULL,
      remaining_balance REAL NOT NULL,
      total_repaid REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL,
      rejection_reason TEXT DEFAULT '',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sim_chain_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      loan_id TEXT NOT NULL,
      event_index INTEGER NOT NULL,
      event_type TEXT NOT NULL,
      data_hash TEXT NOT NULL,
      timestamp INTEGER NOT NULL,
      actor TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_tx_member ON transaction_history(member_id);
    CREATE INDEX IF NOT EXISTS idx_lh_member ON loan_history(member_id);
    CREATE INDEX IF NOT EXISTS idx_app_member ON loan_applications(member_id);
    CREATE INDEX IF NOT EXISTS idx_app_decision ON loan_applications(final_decision);
  `);
}

async function seedStaffUsers() {
  const staff = [
    {
      email: "lender@demo.finchain.io",
      password: "Lender@123",
      role: "lender",
      full_name: "Arjun Mehta (Senior Underwriter)",
    },
    {
      email: "admin@demo.finchain.io",
      password: "Admin@123",
      role: "admin",
      full_name: "Kavya Iyer (Platform Administrator)",
    },
    {
      email: "auditor@demo.finchain.io",
      password: "Auditor@123",
      role: "auditor",
      full_name: "Vikram Rao (Compliance Auditor)",
    },
  ];

  const now = new Date().toISOString();
  for (const s of staff) {
    const existing = await dbGet("SELECT id FROM staff_users WHERE email = ?", [
      s.email,
    ]);
    if (!existing) {
      const hash = bcrypt.hashSync(s.password, 10);
      await dbRun(
        "INSERT INTO staff_users (email, password_hash, role, full_name, created_at) VALUES (?, ?, ?, ?, ?)",
        [s.email, hash, s.role, s.full_name, now]
      );
    }
  }
}

async function runInTransaction(fn) {
  await dbRun("BEGIN TRANSACTION");
  try {
    await fn();
    await dbRun("COMMIT");
  } catch (err) {
    await dbRun("ROLLBACK");
    throw err;
  }
}

function insertPrepared(sql, rows, mapRow) {
  return new Promise((resolve, reject) => {
    const database = getDb();
    database.serialize(() => {
      database.run("BEGIN TRANSACTION");
      const stmt = database.prepare(sql);
      for (const row of rows) {
        stmt.run(mapRow(row));
      }
      stmt.finalize((err) => {
        if (err) {
          database.run("ROLLBACK");
          return reject(err);
        }
        database.run("COMMIT", (commitErr) => {
          if (commitErr) return reject(commitErr);
          resolve();
        });
      });
    });
  });
}

async function seedCsvDatasets() {
  const countRow = await dbGet("SELECT COUNT(*) as cnt FROM members");
  if (countRow && countRow.cnt > 0) {
    return;
  }

  console.log("Seeding SQLite database from CSV datasets in ../data/ ...");

  const members = await readCsv(path.join(DATA_DIR, "01_members.csv"));
  await insertPrepared(
    `INSERT OR IGNORE INTO members (
      member_id, full_name, gender, age, date_of_birth, city, state, phone, email,
      masked_aadhaar, masked_pan, employment_type, employment_years, employer_name,
      annual_income, monthly_income, monthly_expenses, id_verified, address_verified,
      income_verified, verification_score, registration_date, wallet_address
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    members,
    (r) => [
      r.member_id,
      r.full_name,
      r.gender,
      toNum(r.age),
      r.date_of_birth,
      r.city,
      r.state,
      r.phone,
      r.email,
      r.masked_aadhaar,
      r.masked_pan,
      r.employment_type,
      toNum(r.employment_years),
      r.employer_name,
      toNum(r.annual_income),
      toNum(r.monthly_income),
      toNum(r.monthly_expenses),
      toBoolInt(r.id_verified),
      toBoolInt(r.address_verified),
      toBoolInt(r.income_verified),
      toNum(r.verification_score),
      r.registration_date,
      ethers.Wallet.createRandom().address,
    ]
  );

  const cibil = await readCsv(path.join(DATA_DIR, "02_cibil_scores.csv"));
  await insertPrepared(
    `INSERT OR IGNORE INTO cibil_scores (
      member_id, cibil_score, score_category, total_accounts, active_accounts,
      closed_accounts, past_defaults, late_payments_last_6m, on_time_payment_pct,
      total_credit_limit, credit_used, credit_utilization, outstanding_debt,
      debt_to_income_ratio, recent_enquiries_3m, oldest_account_years, last_updated
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    cibil,
    (r) => [
      r.member_id,
      toNum(r.cibil_score),
      r.score_category,
      toNum(r.total_accounts),
      toNum(r.active_accounts),
      toNum(r.closed_accounts),
      toNum(r.past_defaults),
      toNum(r.late_payments_last_6m),
      toNum(r.on_time_payment_pct),
      toNum(r.total_credit_limit),
      toNum(r.credit_used),
      toNum(r.credit_utilization),
      toNum(r.outstanding_debt),
      toNum(r.debt_to_income_ratio),
      toNum(r.recent_enquiries_3m),
      toNum(r.oldest_account_years),
      r.last_updated || "2026-12-01",
    ]
  );

  const txs = await readCsv(path.join(DATA_DIR, "03_transaction_history.csv"));
  await insertPrepared(
    `INSERT INTO transaction_history (
      member_id, month, total_credits, salary_credit, other_credits, total_debits,
      rent, groceries, utilities, emi_payments, entertainment, other_debits,
      upi_transaction_count, upi_volume, avg_monthly_balance, min_balance,
      bounced_cheques, cash_withdrawals, large_debits_over_50k, savings_rate
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    txs,
    (r) => [
      r.member_id,
      r.month,
      toNum(r.total_credits),
      toNum(r.salary_credit),
      toNum(r.other_credits),
      toNum(r.total_debits),
      toNum(r.rent),
      toNum(r.groceries),
      toNum(r.utilities),
      toNum(r.emi_payments),
      toNum(r.entertainment),
      toNum(r.other_debits),
      toNum(r.upi_transaction_count),
      toNum(r.upi_volume),
      toNum(r.avg_monthly_balance),
      toNum(r.min_balance),
      toNum(r.bounced_cheques),
      toNum(r.cash_withdrawals),
      toNum(r.large_debits_over_50k),
      toNum(r.savings_rate),
    ]
  );

  const loans = await readCsv(path.join(DATA_DIR, "04_loan_history.csv"));
  await insertPrepared(
    `INSERT OR IGNORE INTO loan_history (
      loan_id, member_id, loan_type, loan_amount, interest_rate, tenure_months,
      emi_amount, status, amount_paid, remaining_months, missed_emis,
      payment_rating, start_date, lender_name
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    loans,
    (r) => [
      r.loan_id,
      r.member_id,
      r.loan_type,
      toNum(r.loan_amount),
      toNum(r.interest_rate),
      toNum(r.tenure_months),
      toNum(r.emi_amount),
      r.status,
      toNum(r.amount_paid),
      toNum(r.remaining_months),
      toNum(r.missed_emis),
      r.payment_rating,
      r.start_date,
      r.lender_name,
    ]
  );

  const apps = await readCsv(path.join(DATA_DIR, "05_loan_applications.csv"));
  await insertPrepared(
    `INSERT OR IGNORE INTO loan_applications (
      application_id, member_id, applicant_name, loan_purpose, requested_amount,
      requested_tenure_months, proposed_emi, monthly_income, monthly_expenses,
      existing_emi, total_emi_with_new, emi_to_income_ratio, loan_to_income_ratio,
      disposable_after_emi, cibil_score, cibil_category, past_defaults,
      debt_to_income_ratio, credit_utilization, avg_6m_balance, savings_rate_6m,
      bounced_cheques_6m, id_verified, income_verified, employment_type,
      employment_years, risk_points, risk_level, confidence, recommended_action,
      final_decision, decision_reason, risk_factors_json, rejection_reasons_json,
      application_date, blockchain_status, repaid_amount, remaining_balance
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    apps,
    (r) => {
      const amt = toNum(r.requested_amount);
      const isApproved =
        r.final_decision === "APPROVED" ||
        r.final_decision === "APPROVED_WITH_CONDITIONS";
      const bcStatus = isApproved
        ? "Disbursed"
        : r.final_decision === "REJECTED"
          ? "Rejected"
          : "Pending";
      return [
        r.application_id,
        r.member_id,
        r.applicant_name,
        r.loan_purpose,
        amt,
        toNum(r.requested_tenure_months),
        toNum(r.proposed_emi),
        toNum(r.monthly_income),
        toNum(r.monthly_expenses),
        toNum(r.existing_emi),
        toNum(r.total_emi_with_new),
        toNum(r.emi_to_income_ratio),
        toNum(r.loan_to_income_ratio),
        toNum(r.disposable_after_emi),
        toNum(r.cibil_score),
        r.cibil_category,
        toNum(r.past_defaults),
        toNum(r.debt_to_income_ratio),
        toNum(r.credit_utilization),
        toNum(r.avg_6m_balance),
        toNum(r.savings_rate_6m),
        toNum(r.bounced_cheques_6m),
        toBoolInt(r.id_verified),
        toBoolInt(r.income_verified),
        r.employment_type,
        toNum(r.employment_years),
        toNum(r.risk_points),
        r.risk_level,
        toNum(r.confidence),
        r.recommended_action,
        r.final_decision,
        r.decision_reason,
        r.risk_factors_json,
        r.rejection_reasons_json,
        r.application_date,
        bcStatus,
        0,
        isApproved ? amt : 0,
      ];
    }
  );

  console.log(
    `Seeded ${members.length} members, ${cibil.length} CIBIL records, ${txs.length} transactions, ${loans.length} loan history rows, ${apps.length} applications.`
  );
}

async function logActivity({ actorId, actorRole, action, targetId, details, txHash }) {
  await dbRun(
    `INSERT INTO activity_logs (actor_id, actor_role, action, target_id, details, tx_hash, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      actorId || "system",
      actorRole || "system",
      action,
      targetId || null,
      typeof details === "string" ? details : JSON.stringify(details || {}),
      txHash || null,
      new Date().toISOString(),
    ]
  );
}

async function initDatabase() {
  await createTables();
  await seedStaffUsers();
  await seedCsvDatasets();
}

module.exports = {
  getDb,
  dbRun,
  dbGet,
  dbAll,
  dbExec,
  runInTransaction,
  initDatabase,
  logActivity,
};
