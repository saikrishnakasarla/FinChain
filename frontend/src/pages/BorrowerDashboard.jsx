import React, { useEffect, useState } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  Legend,
} from "recharts";
import {
  ShieldCheck,
  FileText,
  Upload,
  ExternalLink,
  Wallet,
  Send,
  History,
  Cpu,
  CheckCircle2,
  Copy,
  CreditCard,
} from "lucide-react";
import Layout from "../components/Layout";
import Button3D from "../components/Button3D";
import CibilGauge3D from "../components/CibilGauge3D";
import { RiskBadge, StatusBadge } from "../components/StatusBadge";
import {
  apiRequest,
  formatINR,
  getStoredCredential,
  shortenHash,
} from "../api";

export default function BorrowerDashboard() {
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [showCredModal, setShowCredModal] = useState(false);

  // Loan Application Form State
  const [purpose, setPurpose] = useState("Home Renovation");
  const [amount, setAmount] = useState(250000);
  const [tenure, setTenure] = useState(24);
  const [submittingLoan, setSubmittingLoan] = useState(false);

  // IPFS upload state
  const [uploading, setUploading] = useState(false);
  const [selectedApp, setSelectedApp] = useState(null);
  const [repayingId, setRepayingId] = useState(null);

  const loadProfile = async () => {
    try {
      const data = await apiRequest("/loans/borrower/profile");
      setProfile(data);
      if (data.applications?.length && !selectedApp) {
        setSelectedApp(data.applications[0]);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProfile();
  }, []);

  const handleApplyLoan = async (e) => {
    e.preventDefault();
    setError("");
    setSuccessMsg("");
    setSubmittingLoan(true);
    try {
      const res = await apiRequest("/loans/apply", {
        method: "POST",
        body: JSON.stringify({
          loan_purpose: purpose,
          requested_amount: Number(amount),
          requested_tenure_months: Number(tenure),
        }),
      });
      setSuccessMsg(
        `Application ${res.application.application_id} submitted! AI Risk: ${res.mlResult.risk_level} (${(
          res.mlResult.confidence * 100
        ).toFixed(1)}% conf). Agreement stored on IPFS & anchored on-chain.`
      );
      await loadProfile();
      setSelectedApp(res.application);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmittingLoan(false);
    }
  };

  const handleIpfsUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError("");
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("docType", "BORROWER_KYC_SUPPORT");
      const meta = await apiRequest("/ipfs/upload", {
        method: "POST",
        body: formData,
      });
      setSuccessMsg(`Uploaded ${meta.filename} to IPFS (CID: ${shortenHash(meta.cid)})`);
      await loadProfile();
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const handleRepay = async (loan) => {
    setRepayingId(loan.application_id);
    setError("");
    setSuccessMsg("");
    try {
      const emi = Math.min(
        Number(loan.proposed_emi || 10000),
        Number(loan.remaining_balance || loan.requested_amount)
      );
      const res = await apiRequest(`/loans/${loan.application_id}/repay`, {
        method: "POST",
        body: JSON.stringify({ amount: emi }),
      });
      setSuccessMsg(
        `Paid ${formatINR(res.repaidAmount)} on ${loan.application_id}. Remaining balance: ${formatINR(
          res.application.remaining_balance
        )} (Tx: ${shortenHash(res.txHash)})`
      );
      await loadProfile();
    } catch (err) {
      setError(err.message);
    } finally {
      setRepayingId(null);
    }
  };

  if (loading) {
    return (
      <Layout title="Borrower Portal" subtitle="Loading synthetic credit profile...">
        <div className="enterprise-card rounded-2xl p-12 text-center text-slate-400">
          Loading Borrower Identity, CIBIL Score &amp; Ledger State...
        </div>
      </Layout>
    );
  }

  const member = profile?.member || {};
  const cibil = profile?.cibil || {};
  const transactions = profile?.transactions || [];
  const loanHistory = profile?.loanHistory || [];
  const applications = profile?.applications || [];
  const documents = profile?.documents || [];
  const credential = profile?.credential || getStoredCredential();

  const proposedEmi = Math.round(Number(amount) / Math.max(Number(tenure), 1));
  const chartData = transactions.map((t) => ({
    month: t.month,
    Income: Math.round(t.total_credits),
    Expenses: Math.round(t.total_debits),
    Balance: Math.round(t.avg_monthly_balance),
  }));

  const parseTopFactors = (app) => {
    if (!app) return [];
    if (app.shap_json) {
      try {
        const parsed = JSON.parse(app.shap_json);
        if (parsed.top_factors) return parsed.top_factors.slice(0, 6);
      } catch {
        // ignore
      }
    }
    if (app.risk_factors_json) {
      try {
        const parsed = JSON.parse(app.risk_factors_json);
        if (Array.isArray(parsed)) return parsed.slice(0, 6);
        return Object.entries(parsed).map(([k, v]) => ({
          label: k.replace(/_/g, " "),
          value: v.value,
          direction: v.impact,
          shap_value: v.weight,
        }));
      } catch {
        return [];
      }
    }
    return [];
  };

  return (
    <Layout
      title={`Welcome, ${member.full_name || "Borrower"}`}
      subtitle={`Member ID: ${member.member_id} • ${member.city}, ${member.state} • Wallet ${shortenHash(
        member.wallet_address,
        8,
        6
      )}`}
    >
      {error && (
        <div className="mb-4 p-3.5 rounded-xl bg-red-500/15 border border-red-500/30 text-red-200 text-xs">
          {error}
        </div>
      )}
      {successMsg && (
        <div className="mb-4 p-3.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-200 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Top Grid: Profile + RSA Credential + 3D CIBIL Gauge */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mb-6">
        <div className="lg:col-span-8 enterprise-card rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  RSA-2048 Verifiable Credential Active
                </span>
                <span className="text-xs text-slate-400 font-mono">
                  {member.masked_aadhaar} • {member.masked_pan}
                </span>
              </div>
              <h2 className="text-lg font-bold text-white">
                {member.employment_type} • {member.employer_name} (
                {member.employment_years} yrs)
              </h2>
              <p className="text-xs text-slate-400 flex items-center gap-1.5">
                <Wallet className="w-3.5 h-3.5 text-blue-400" />
                On-Chain Borrower Wallet:{" "}
                <span className="font-mono text-slate-200">
                  {member.wallet_address}
                </span>
              </p>
            </div>

            <Button3D
              variant="slate"
              size="sm"
              onClick={() => setShowCredModal(!showCredModal)}
            >
              {showCredModal ? "Hide Credential JSON" : "Inspect RSA Credential"}
            </Button3D>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-[#0B1120]/80 rounded-xl p-3 border border-white/5">
              <div className="text-[11px] text-slate-400">Monthly Income</div>
              <div className="text-base font-bold text-white mt-0.5">
                {formatINR(member.monthly_income)}
              </div>
            </div>
            <div className="bg-[#0B1120]/80 rounded-xl p-3 border border-white/5">
              <div className="text-[11px] text-slate-400">Monthly Expenses</div>
              <div className="text-base font-bold text-white mt-0.5">
                {formatINR(member.monthly_expenses)}
              </div>
            </div>
            <div className="bg-[#0B1120]/80 rounded-xl p-3 border border-white/5">
              <div className="text-[11px] text-slate-400">Debt-to-Income</div>
              <div className="text-base font-bold text-amber-300 mt-0.5">
                {((cibil.debt_to_income_ratio || 0) * 100).toFixed(0)}%
              </div>
            </div>
            <div className="bg-[#0B1120]/80 rounded-xl p-3 border border-white/5">
              <div className="text-[11px] text-slate-400">Past Defaults</div>
              <div className="text-base font-bold text-white mt-0.5">
                {cibil.past_defaults ?? 0}
              </div>
            </div>
          </div>

          {showCredModal && credential && (
            <div className="bg-[#0B1120] border border-emerald-500/30 rounded-xl p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-emerald-300 font-semibold">
                  Signed Verifiable Credential Payload
                </span>
                <button
                  type="button"
                  onClick={() =>
                    navigator.clipboard?.writeText(
                      JSON.stringify(credential, null, 2)
                    )
                  }
                  className="text-blue-400 hover:text-blue-300 flex items-center gap-1"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Copy JSON
                </button>
              </div>
              <pre className="text-[11px] font-mono text-slate-300 overflow-x-auto max-h-40">
                {JSON.stringify(credential, null, 2)}
              </pre>
            </div>
          )}
        </div>

        <div className="lg:col-span-4 enterprise-card rounded-2xl p-5 flex flex-col justify-center">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">
            CIBIL Credit Risk Gauge
          </div>
          <CibilGauge3D
            score={cibil.cibil_score}
            category={cibil.score_category}
          />
        </div>
      </div>

      {/* Middle Row: 6-Month Cashflow Chart & Interactive Loan Application Form */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mb-6">
        {/* 6-Month Income vs Expenses Recharts BarChart */}
        <div className="lg:col-span-7 enterprise-card rounded-2xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-white">
                6-Month Income vs. Expenses Cashflow
              </h3>
              <p className="text-xs text-slate-400">
                Verified bank statement telemetry ({transactions.length} months)
              </p>
            </div>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis dataKey="month" stroke="#94A3B8" fontSize={11} />
                <YAxis stroke="#94A3B8" fontSize={11} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0F172A",
                    borderColor: "rgba(255,255,255,0.12)",
                    borderRadius: "12px",
                    fontSize: "12px",
                  }}
                />
                <Legend wrapperStyle={{ fontSize: "12px" }} />
                <Bar dataKey="Income" fill="#10B981" radius={[6, 6, 0, 0]} />
                <Bar dataKey="Expenses" fill="#3B82F6" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Interactive Loan Application Form */}
        <div className="lg:col-span-5 enterprise-card rounded-2xl p-5">
          <h3 className="text-sm font-bold text-white mb-1">
            Apply for AI-Underwritten Smart Loan
          </h3>
          <p className="text-xs text-slate-400 mb-4">
            Triggers RandomForest + SHAP scoring, IPFS PDF agreement &amp; EVM
            contract creation.
          </p>

          <form onSubmit={handleApplyLoan} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Loan Purpose
              </label>
              <select
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-[#0B1120] border border-white/10 text-sm text-white"
              >
                <option value="Home Renovation">Home Renovation</option>
                <option value="Business Expansion">Business Expansion</option>
                <option value="Education">Education</option>
                <option value="Medical Emergency">Medical Emergency</option>
                <option value="Debt Consolidation">Debt Consolidation</option>
                <option value="Vehicle Purchase">Vehicle Purchase</option>
              </select>
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-300">Requested Amount</span>
                <span className="font-mono font-bold text-blue-300">
                  {formatINR(amount)}
                </span>
              </div>
              <input
                type="range"
                min="25000"
                max="1500000"
                step="25000"
                value={amount}
                onChange={(e) => setAmount(Number(e.target.value))}
                className="w-full accent-blue-500"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-300">Tenure (Months)</span>
                <span className="font-mono font-bold text-blue-300">
                  {tenure} months
                </span>
              </div>
              <input
                type="range"
                min="6"
                max="60"
                step="6"
                value={tenure}
                onChange={(e) => setTenure(Number(e.target.value))}
                className="w-full accent-blue-500"
              />
            </div>

            <div className="p-3 rounded-xl bg-[#0B1120] border border-white/10 flex items-center justify-between text-xs">
              <span className="text-slate-400">Estimated Monthly EMI</span>
              <span className="font-mono font-bold text-emerald-400 text-sm">
                {formatINR(proposedEmi)} / mo
              </span>
            </div>

            <Button3D
              type="submit"
              variant="primary"
              className="w-full"
              disabled={submittingLoan}
            >
              <Send className="w-4 h-4" />
              {submittingLoan
                ? "Scoring AI Risk & Anchoring on Chain..."
                : "Submit Loan Application"}
            </Button3D>
          </form>
        </div>
      </div>

      {/* Applications + SHAP Explanation + IPFS Document Vault */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mb-6">
        <div className="lg:col-span-7 enterprise-card rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Cpu className="w-4 h-4 text-blue-400" />
              Loan Applications &amp; SHAP Explainability
            </h3>
            <span className="text-xs text-slate-400">
              {applications.length} application(s)
            </span>
          </div>

          {applications.length === 0 ? (
            <div className="p-6 rounded-xl bg-[#0B1120] border border-white/5 text-center text-xs text-slate-400">
              No applications submitted yet. Use the form above to apply.
            </div>
          ) : (
            <div className="space-y-3">
              {applications.map((app) => {
                const isSelected =
                  selectedApp?.application_id === app.application_id;
                const canRepay = app.blockchain_status === "Disbursed";
                return (
                  <div
                    key={app.application_id}
                    onClick={() => setSelectedApp(app)}
                    className={`p-4 rounded-xl border cursor-pointer transition-all ${
                      isSelected
                        ? "bg-slate-800/80 border-blue-500/50"
                        : "bg-[#0B1120]/70 border-white/10 hover:border-white/20"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-white text-sm">
                            {app.application_id}
                          </span>
                          <span className="text-xs text-slate-300">
                            {app.loan_purpose}
                          </span>
                        </div>
                        <div className="text-xs text-slate-400 mt-0.5">
                          Amount: {formatINR(app.requested_amount)} •{" "}
                          {app.requested_tenure_months}m • EMI{" "}
                          {formatINR(app.proposed_emi)}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <RiskBadge level={app.risk_level} />
                        <StatusBadge
                          status={app.blockchain_status || app.final_decision}
                        />
                      </div>
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                      <span>
                        Decision: <strong className="text-slate-200">{app.final_decision}</strong> —{" "}
                        {app.decision_reason}
                      </span>
                      {canRepay && (
                        <Button3D
                          variant="emerald"
                          size="sm"
                          disabled={repayingId === app.application_id}
                          onClick={(ev) => {
                            ev.stopPropagation();
                            handleRepay(app);
                          }}
                        >
                          <CreditCard className="w-3.5 h-3.5" />
                          {repayingId === app.application_id
                            ? "Paying..."
                            : `Pay EMI (${formatINR(app.proposed_emi)})`}
                        </Button3D>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {selectedApp && (
            <div className="p-4 rounded-xl bg-[#0B1120] border border-white/10 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-blue-300">
                  SHAP Factor Breakdown — {selectedApp.application_id}
                </span>
                <span className="text-[11px] text-slate-400">
                  Confidence: {((selectedApp.confidence || 0.8) * 100).toFixed(1)}%
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {parseTopFactors(selectedApp).map((f, idx) => (
                  <div
                    key={idx}
                    className="p-2.5 rounded-lg bg-slate-900/80 border border-white/5 flex items-center justify-between text-xs"
                  >
                    <div>
                      <div className="text-slate-200 font-medium capitalize">
                        {f.label || f.feature}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Value: {String(f.value)}
                      </div>
                    </div>
                    <span
                      className={`font-mono text-[11px] px-2 py-0.5 rounded ${
                        String(f.direction).includes("Increase") ||
                        String(f.direction).includes("Negative")
                          ? "bg-red-500/15 text-red-300"
                          : "bg-emerald-500/15 text-emerald-300"
                      }`}
                    >
                      {f.direction}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* IPFS Document Vault */}
        <div className="lg:col-span-5 enterprise-card rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <FileText className="w-4 h-4 text-emerald-400" />
                IPFS Document Vault
              </h3>
              <p className="text-xs text-slate-400">
                SHA-256 content-addressed storage
              </p>
            </div>
            <label className="cursor-pointer">
              <input
                type="file"
                className="hidden"
                onChange={handleIpfsUpload}
                disabled={uploading}
              />
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-gradient-to-b from-slate-700 to-slate-800 hover:from-slate-600 hover:to-slate-700 text-white border-b-4 border-slate-950 active:translate-y-[2px] active:border-b-2 transition-all">
                <Upload className="w-3.5 h-3.5" />
                {uploading ? "Uploading..." : "Upload Doc"}
              </span>
            </label>
          </div>

          <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
            {documents.length === 0 ? (
              <div className="p-6 rounded-xl bg-[#0B1120] border border-white/5 text-center text-xs text-slate-400">
                Submit a loan application or upload KYC docs to populate your
                content-addressed IPFS vault.
              </div>
            ) : (
              documents.map((doc) => (
                <div
                  key={doc.cid}
                  className="p-3 rounded-xl bg-[#0B1120] border border-white/10 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white truncate">
                      {doc.filename}
                    </div>
                    <div className="text-[11px] font-mono text-blue-300 truncate">
                      CID: {shortenHash(doc.cid, 12, 8)}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {doc.doc_type} • {(doc.size_bytes / 1024).toFixed(1)} KB
                    </div>
                  </div>
                  <a
                    href={`/api/ipfs/retrieve/${doc.cid}`}
                    target="_blank"
                    rel="noreferrer"
                    className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs bg-blue-500/15 text-blue-300 border border-blue-500/30 hover:bg-blue-500/25"
                  >
                    View
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Past Loan History Table */}
      <div className="enterprise-card rounded-2xl p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <History className="w-4 h-4 text-slate-400" />
            Historical Credit &amp; Loan Repayment Record
          </h3>
          <span className="text-xs text-slate-400">
            {loanHistory.length} historical record(s)
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/10 text-slate-400">
                <th className="py-2.5 pr-4">Loan ID</th>
                <th className="py-2.5 pr-4">Type</th>
                <th className="py-2.5 pr-4">Lender</th>
                <th className="py-2.5 pr-4">Amount</th>
                <th className="py-2.5 pr-4">EMI</th>
                <th className="py-2.5 pr-4">Missed EMIs</th>
                <th className="py-2.5 pr-4">Rating</th>
                <th className="py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {loanHistory.length === 0 ? (
                <tr>
                  <td colSpan="8" className="py-6 text-center text-slate-500">
                    No prior loan history found for this member.
                  </td>
                </tr>
              ) : (
                loanHistory.map((h) => (
                  <tr key={h.loan_id} className="hover:bg-white/[0.02]">
                    <td className="py-2.5 pr-4 font-mono text-white">
                      {h.loan_id}
                    </td>
                    <td className="py-2.5 pr-4 text-slate-200">{h.loan_type}</td>
                    <td className="py-2.5 pr-4 text-slate-400">
                      {h.lender_name}
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-slate-200">
                      {formatINR(h.loan_amount)}
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-slate-300">
                      {formatINR(h.emi_amount)}
                    </td>
                    <td className="py-2.5 pr-4">{h.missed_emis}</td>
                    <td className="py-2.5 pr-4">{h.payment_rating}</td>
                    <td className="py-2.5">
                      <StatusBadge status={h.status} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </Layout>
  );
}
