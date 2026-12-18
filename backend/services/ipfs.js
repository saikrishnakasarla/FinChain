const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const PDFDocument = require("pdfkit");

const os = require("os");
const IPFS_DIR = process.env.VERCEL
  ? path.join(os.tmpdir(), "ipfs_storage")
  : path.resolve(__dirname, "../../ipfs_storage");

function ensureIpfsDir() {
  if (!fs.existsSync(IPFS_DIR)) {
    fs.mkdirSync(IPFS_DIR, { recursive: true });
  }
}

function computeCid(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

function storeBuffer(buffer, metadata = {}) {
  ensureIpfsDir();
  const cid = computeCid(buffer);
  const filePath = path.join(IPFS_DIR, cid);
  const metaPath = path.join(IPFS_DIR, `${cid}.meta.json`);

  fs.writeFileSync(filePath, buffer);
  const meta = {
    cid,
    filename: metadata.filename || `${cid}.bin`,
    mimeType: metadata.mimeType || "application/octet-stream",
    sizeBytes: buffer.length,
    docType: metadata.docType || "DOCUMENT",
    memberId: metadata.memberId || null,
    loanId: metadata.loanId || null,
    uploadedAt: new Date().toISOString(),
  };
  fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2), "utf-8");
  return meta;
}

function retrieveByCid(cid) {
  if (!cid || !/^[a-f0-9]{64}$/i.test(cid)) {
    return null;
  }
  const filePath = path.join(IPFS_DIR, cid);
  if (!fs.existsSync(filePath)) {
    return null;
  }
  const buffer = fs.readFileSync(filePath);
  const metaPath = path.join(IPFS_DIR, `${cid}.meta.json`);
  let meta = {
    cid,
    filename: `${cid}.pdf`,
    mimeType: "application/pdf",
    sizeBytes: buffer.length,
  };
  if (fs.existsSync(metaPath)) {
    try {
      meta = JSON.parse(fs.readFileSync(metaPath, "utf-8"));
    } catch {
      // fallback to default meta
    }
  }
  const actualSha256 = computeCid(buffer);
  return {
    buffer,
    meta,
    integrityValid: actualSha256 === cid,
    actualSha256,
  };
}

function generateLoanAgreementPdfBuffer({ application, member, mlResult }) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 48, size: "A4" });
    const chunks = [];
    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    doc
      .fontSize(18)
      .fillColor("#0F172A")
      .text("FINCHAIN FORGE 2K26 — SMART LOAN AGREEMENT", { align: "center" });
    doc.moveDown(0.4);
    doc
      .fontSize(9)
      .fillColor("#64748B")
      .text(
        "SYNTHETIC HACKATHON DEMONSTRATION DOCUMENT — NOT A REAL FINANCIAL CONTRACT",
        { align: "center" }
      );
    doc.moveDown(1.2);

    doc.fontSize(12).fillColor("#0F172A").text("1. Loan & Borrower Summary");
    doc.moveDown(0.4);
    doc.fontSize(10).fillColor("#1E293B");
    const lines = [
      `Application ID: ${application.application_id}`,
      `Member ID: ${member.member_id}`,
      `Borrower Name: ${member.full_name}`,
      `Borrower Wallet: ${member.wallet_address || "N/A"}`,
      `Masked Aadhaar / PAN: ${member.masked_aadhaar} / ${member.masked_pan}`,
      `Loan Purpose: ${application.loan_purpose}`,
      `Requested Amount: INR ${Number(application.requested_amount).toLocaleString("en-IN")}`,
      `Tenure: ${application.requested_tenure_months} months`,
      `Proposed Monthly EMI: INR ${Number(application.proposed_emi).toLocaleString("en-IN")}`,
      `Application Date: ${application.application_date}`,
    ];
    lines.forEach((line) => doc.text(line));

    doc.moveDown(1);
    doc.fontSize(12).fillColor("#0F172A").text("2. Explainable AI Risk Assessment");
    doc.moveDown(0.4);
    doc.fontSize(10).fillColor("#1E293B");
    doc.text(`Predicted Risk Level: ${mlResult?.risk_level || application.risk_level}`);
    doc.text(
      `Model Confidence: ${((mlResult?.confidence || application.confidence || 0) * 100).toFixed(1)}%`
    );
    doc.text(`CIBIL Score: ${application.cibil_score} (${application.cibil_category || "N/A"})`);
    doc.text(`Protected Attributes Excluded: gender, age`);

    if (mlResult?.top_factors?.length) {
      doc.moveDown(0.5);
      doc.text("Top SHAP Explainability Drivers:");
      mlResult.top_factors.slice(0, 5).forEach((f, idx) => {
        doc.text(
          `  ${idx + 1}. ${f.label}: ${f.value} (${f.direction}, SHAP=${f.shap_value})`
        );
      });
    }

    doc.moveDown(1.2);
    doc.fontSize(12).fillColor("#0F172A").text("3. Cryptographic & Audit Binding");
    doc.moveDown(0.4);
    doc
      .fontSize(9)
      .fillColor("#334155")
      .text(
        "This PDF document is content-addressed using SHA-256 in local simulated IPFS storage " +
          "and anchored to the LoanPlatform smart contract on the local Hardhat EVM ledger."
      );

    doc.end();
  });
}

function generateKycPdfBuffer(member) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 48, size: "A4" });
    const chunks = [];
    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    doc
      .fontSize(18)
      .fillColor("#0F172A")
      .text("FINCHAIN FORGE 2K26 — SYNTHETIC KYC DOSSIER", { align: "center" });
    doc.moveDown(0.4);
    doc
      .fontSize(9)
      .fillColor("#64748B")
      .text("SYNTHETIC HACKATHON IDENTITY RECORD — FOR DEMO USE ONLY", {
        align: "center",
      });
    doc.moveDown(1.2);

    doc.fontSize(10).fillColor("#1E293B");
    [
      `Member ID: ${member.member_id}`,
      `Full Name: ${member.full_name}`,
      `Date of Birth: ${member.date_of_birth} (Age ${member.age})`,
      `Location: ${member.city}, ${member.state}`,
      `Masked Aadhaar: ${member.masked_aadhaar}`,
      `Masked PAN: ${member.masked_pan}`,
      `Employment: ${member.employment_type} (${member.employment_years} yrs)`,
      `Annual Income: INR ${Number(member.annual_income).toLocaleString("en-IN")}`,
      `Wallet Address: ${member.wallet_address}`,
      `Registration Date: ${member.registration_date}`,
    ].forEach((line) => doc.text(line));

    doc.end();
  });
}

module.exports = {
  IPFS_DIR,
  computeCid,
  storeBuffer,
  retrieveByCid,
  generateLoanAgreementPdfBuffer,
  generateKycPdfBuffer,
};
