import React, { useEffect, useState } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
  ReferenceLine,
} from "recharts";
import {
  CheckCircle2,
  XCircle,
  AlertOctagon,
  FileText,
  ExternalLink,
  Search,
  Coins,
  ShieldAlert,
  TrendingUp,
  Clock,
  Cpu,
} from "lucide-react";
import Layout from "../components/Layout";
import Button3D from "../components/Button3D";
import { RiskBadge, StatusBadge } from "../components/StatusBadge";
import { apiRequest, formatINR, shortenHash } from "../api";

export default function LenderDashboard() {
  const [loans, setLoans] = useState([]);
  const [selectedLoanId, setSelectedLoanId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);

  const [filterTab, setFilterTab] = useState("ALL"); // ALL | PENDING | DISBURSED | REJECTED
  const [search, setSearch] = useState("");
  const [rejectReason, setRejectReason] = useState("");
  const [showRejectBox, setShowRejectBox] = useState(false);

  const [actionMsg, setActionMsg] = useState(null);
  const [revertResult, setRevertResult] = useState(null);
  const [acting, setActing] = useState(false);

  const loadLoans = async () => {
    try {
      const res = await apiRequest("/loans?limit=150");
      const list = res.loans || [];
      setLoans(list);
      if (list.length > 0 && !selectedLoanId) {
        setSelectedLoanId(list[0].application_id);
      }
    } catch (err) {
      setActionMsg({ type: "error", text: err.message });
    } finally {
      setLoading(false);
    }
  };

  const loadDetail = async (id) => {
    if (!id) return;
    setDetailLoading(true);
    try {
      const res = await apiRequest(`/loans/${id}`);
      setDetail(res);
      setShowRejectBox(false);
      setRejectReason("");
    } catch (err) {
      setActionMsg({ type: "error", text: err.message });
    } finally {
      setDetailLoading(false);
    }
  };

  useEffect(() => {
    loadLoans();
  }, []);

  useEffect(() => {
    if (selectedLoanId) {
      loadDetail(selectedLoanId);
    }
  }, [selectedLoanId]);

  const handleApproveAndDisburse = async (id) => {
    setActing(true);
    setActionMsg(null);
    setRevertResult(null);
    try {
      const res = await apiRequest(`/loans/${id}/approve`, {
        method: "POST",
        body: JSON.stringify({
          disburse: true,
          reason: "Underwriter approved & disbursed via smart contract",
        }),
      });
      setActionMsg({
        type: "success",
        text: `Approved & Disbursed ${id} on Hardhat EVM! Tx: ${shortenHash(res.txHash)}`,
      });
      await loadLoans();
      await loadDetail(id);
    } catch (err) {
      setActionMsg({ type: "error", text: err.message });
    } finally {
      setActing(false);
    }
  };

  const handleReject = async (id) => {
    if (!rejectReason.trim()) {
      setActionMsg({
        type: "error",
        text: "A mandatory rejection reason must be provided.",
      });
      return;
    }
    setActing(true);
    setActionMsg(null);
    try {
      const res = await apiRequest(`/loans/${id}/reject`, {
        method: "POST",
        body: JSON.stringify({ reason: rejectReason.trim() }),
      });
      setActionMsg({
        type: "success",
        text: `Rejected ${id} on-chain with reason recorded. Tx: ${shortenHash(res.txHash)}`,
      });
      setShowRejectBox(false);
      setRejectReason("");
      await loadLoans();
      await loadDetail(id);
    } catch (err) {
      setActionMsg({ type: "error", text: err.message });
    } finally {
      setActing(false);
    }
  };

  const handleSimulateValidRepayment = async (loan) => {
    setActing(true);
    setActionMsg(null);
    setRevertResult(null);
    try {
      const amt = Math.min(
        Number(loan.proposed_emi || 10000),
        Number(loan.remaining_balance || loan.requested_amount)
      );
      const res = await apiRequest(`/loans/${loan.application_id}/repay`, {
        method: "POST",
        body: JSON.stringify({ amount: amt }),
      });
      setActionMsg({
        type: "success",
        text: `Valid EMI Repayment of ${formatINR(res.repaidAmount)} recorded on-chain for ${
          loan.application_id
        }! Remaining: ${formatINR(res.application.remaining_balance)} • Tx: ${shortenHash(
          res.txHash
        )}`,
      });
      await loadLoans();
      if (selectedLoanId === loan.application_id) {
        await loadDetail(loan.application_id);
      }
    } catch (err) {
      setActionMsg({ type: "error", text: err.message });
    } finally {
      setActing(false);
    }
  };

  const handleSimulateFailedRepayment = async (loan) => {
    setActing(true);
    setActionMsg(null);
    setRevertResult(null);
    try {
      const res = await apiRequest(
        `/loans/${loan.application_id}/simulate-failed-repayment`,
        {
          method: "POST",
          body: JSON.stringify({}),
        }
      );
      setRevertResult(res);
    } catch (err) {
      setActionMsg({ type: "error", text: err.message });
    } finally {
      setActing(false);
    }
  };

  const filteredLoans = loans.filter((l) => {
    const matchesSearch =
      !search ||
      l.application_id.toLowerCase().includes(search.toLowerCase()) ||
      l.applicant_name.toLowerCase().includes(search.toLowerCase()) ||
      l.member_id.toLowerCase().includes(search.toLowerCase());

    if (!matchesSearch) return false;
    if (filterTab === "PENDING") {
      return (
        l.final_decision === "PENDING" ||
        l.final_decision === "MANUAL_REVIEW" ||
        l.blockchain_status === "Applied"
      );
    }
    if (filterTab === "DISBURSED") {
      return (
        l.blockchain_status === "Disbursed" ||
        l.blockchain_status === "Repaid" ||
        l.final_decision === "APPROVED" ||
        l.final_decision === "APPROVED_WITH_CONDITIONS"
      );
    }
    if (filterTab === "REJECTED") {
      return l.final_decision === "REJECTED" || l.blockchain_status === "Rejected";
    }
    return true;
  });

  const pendingCount = loans.filter(
    (l) =>
      l.final_decision === "PENDING" ||
      l.final_decision === "MANUAL_REVIEW" ||
      l.blockchain_status === "Applied"
  ).length;
  const approvedList = loans.filter(
    (l) =>
      l.blockchain_status === "Disbursed" ||
      l.blockchain_status === "Repaid" ||
      l.final_decision === "APPROVED" ||
      l.final_decision === "APPROVED_WITH_CONDITIONS"
  );
  const highRiskCount = loans.filter((l) => l.risk_level === "High").length;
  const totalVolume = approvedList.reduce(
    (acc, l) => acc + Number(l.requested_amount || 0),
    0
  );

  const app = detail?.application;
  const member = detail?.member;
  const cibil = detail?.cibil;
  const docs = detail?.documents || [];
  const shapFactors = (detail?.shapExplanation?.top_factors || [])
    .slice(0, 8)
    .map((f) => ({
      name: f.label.length > 24 ? `${f.label.slice(0, 22)}..` : f.label,
      impact: Number(f.risk_impact ?? f.shap_value ?? 0),
      direction: f.direction,
    }));

  return (
    <Layout
      title="Lender Underwriting Console"
      subtitle="AI-Assisted Risk Queue, SHAP Explainability & Smart Contract Disbursement"
    >
      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <div className="enterprise-card rounded-2xl p-4 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-400">Pending Review</div>
            <div className="text-2xl font-bold text-amber-300 mt-1">
              {pendingCount}
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center">
            <Clock className="w-5 h-5 text-amber-400" />
          </div>
        </div>

        <div className="enterprise-card rounded-2xl p-4 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-400">Approved &amp; Disbursed</div>
            <div className="text-2xl font-bold text-emerald-300 mt-1">
              {approvedList.length}
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
            <CheckCircle2 className="w-5 h-5 text-emerald-400" />
          </div>
        </div>

        <div className="enterprise-card rounded-2xl p-4 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-400">High Risk Flagged</div>
            <div className="text-2xl font-bold text-red-300 mt-1">
              {highRiskCount}
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-red-500/15 border border-red-500/30 flex items-center justify-center">
            <ShieldAlert className="w-5 h-5 text-red-400" />
          </div>
        </div>

        <div className="enterprise-card rounded-2xl p-4 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-400">Disbursed Volume</div>
            <div className="text-xl font-bold text-blue-300 mt-1">
              {formatINR(totalVolume)}
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-blue-500/15 border border-blue-500/30 flex items-center justify-center">
            <TrendingUp className="w-5 h-5 text-blue-400" />
          </div>
        </div>
      </div>

      {actionMsg && (
        <div
          className={`mb-4 p-3.5 rounded-xl text-xs border flex items-center gap-2 ${
            actionMsg.type === "error"
              ? "bg-red-500/15 border-red-500/30 text-red-200"
              : "bg-emerald-500/15 border-emerald-500/30 text-emerald-200"
          }`}
        >
          {actionMsg.type === "error" ? (
            <AlertOctagon className="w-4 h-4 text-red-400 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          )}
          <span>{actionMsg.text}</span>
        </div>
      )}

      {revertResult && (
        <div className="mb-4 p-4 rounded-xl bg-red-500/15 border border-red-500/40 text-xs space-y-1.5">
          <div className="font-bold text-red-300 flex items-center gap-2">
            <AlertOctagon className="w-4 h-4" />
            EVM Smart Contract Revert Triggered &amp; Blocked!
          </div>
          <div className="text-slate-200">
            Loan <span className="font-mono">{revertResult.loanId}</span> (State:{" "}
            <strong>{revertResult.currentStatus}</strong>, Remaining:{" "}
            {formatINR(revertResult.remainingBalance)}) rejected repayment of{" "}
            {formatINR(revertResult.attemptedAmount)}.
          </div>
          <div className="font-mono text-red-200 bg-[#0B1120] p-2 rounded-lg border border-red-500/30">
            Revert Reason: &quot;{revertResult.revertReason}&quot;
          </div>
        </div>
      )}

      {/* Main Underwriting Split: Queue Left + Detail Right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mb-6">
        {/* Queue */}
        <div className="lg:col-span-5 enterprise-card rounded-2xl p-4 flex flex-col h-[640px]">
          <div className="space-y-3 mb-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search APP ID, member, applicant..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#0B1120] border border-white/10 text-xs text-white focus:outline-none focus:border-blue-500"
              />
            </div>

            <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#0B1120] border border-white/10 text-[11px]">
              {["ALL", "PENDING", "DISBURSED", "REJECTED"].map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setFilterTab(t)}
                  className={`py-1.5 rounded-lg font-semibold transition-all ${
                    filterTab === t
                      ? "bg-slate-800 text-white"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto space-y-2 pr-1">
            {loading ? (
              <div className="text-center py-10 text-xs text-slate-400">
                Loading loan queue...
              </div>
            ) : filteredLoans.length === 0 ? (
              <div className="text-center py-10 text-xs text-slate-500">
                No matching applications.
              </div>
            ) : (
              filteredLoans.map((l) => (
                <div
                  key={l.application_id}
                  onClick={() => setSelectedLoanId(l.application_id)}
                  className={`p-3 rounded-xl border cursor-pointer transition-all ${
                    selectedLoanId === l.application_id
                      ? "bg-slate-800/90 border-blue-500/50"
                      : "bg-[#0B1120]/70 border-white/10 hover:border-white/20"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-white">
                      {l.application_id}
                    </span>
                    <RiskBadge level={l.risk_level} />
                  </div>
                  <div className="text-xs font-semibold text-slate-200 mt-1">
                    {l.applicant_name} ({l.member_id})
                  </div>
                  <div className="flex items-center justify-between mt-1.5 text-[11px] text-slate-400">
                    <span>
                      {formatINR(l.requested_amount)} • {l.requested_tenure_months}m
                    </span>
                    <StatusBadge
                      status={l.blockchain_status || l.final_decision}
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Full Underwriting Detail Panel */}
        <div className="lg:col-span-7 enterprise-card rounded-2xl p-5 flex flex-col justify-between min-h-[640px]">
          {detailLoading || !app ? (
            <div className="flex-1 flex items-center justify-center text-xs text-slate-400">
              Select an application from the queue to inspect underwriting
              telemetry &amp; SHAP drivers.
            </div>
          ) : (
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-white/10">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-bold text-white font-mono">
                      {app.application_id}
                    </h2>
                    <RiskBadge level={app.risk_level} />
                    <StatusBadge
                      status={app.blockchain_status || app.final_decision}
                    />
                  </div>
                  <p className="text-xs text-slate-400 mt-1">
                    {app.applicant_name} ({app.member_id}) • {app.loan_purpose} •{" "}
                    {member?.city}, {member?.state}
                  </p>
                </div>

                <div className="text-right">
                  <div className="text-lg font-bold text-white">
                    {formatINR(app.requested_amount)}
                  </div>
                  <div className="text-xs text-slate-400">
                    {app.requested_tenure_months} mos • EMI{" "}
                    {formatINR(app.proposed_emi)}
                  </div>
                </div>
              </div>

              {/* Borrower & CIBIL Snapshot */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="bg-[#0B1120] p-3 rounded-xl border border-white/5">
                  <div className="text-slate-400">CIBIL Score</div>
                  <div className="text-base font-bold text-white mt-0.5">
                    {app.cibil_score}{" "}
                    <span className="text-[11px] text-slate-400">
                      ({cibil?.score_category || app.cibil_category})
                    </span>
                  </div>
                </div>
                <div className="bg-[#0B1120] p-3 rounded-xl border border-white/5">
                  <div className="text-slate-400">EMI / Income</div>
                  <div className="text-base font-bold text-amber-300 mt-0.5">
                    {((app.emi_to_income_ratio || 0) * 100).toFixed(0)}%
                  </div>
                </div>
                <div className="bg-[#0B1120] p-3 rounded-xl border border-white/5">
                  <div className="text-slate-400">Disposable Income</div>
                  <div
                    className={`text-base font-bold mt-0.5 ${
                      Number(app.disposable_after_emi) < 0
                        ? "text-red-400"
                        : "text-emerald-400"
                    }`}
                  >
                    {formatINR(app.disposable_after_emi)}
                  </div>
                </div>
                <div className="bg-[#0B1120] p-3 rounded-xl border border-white/5">
                  <div className="text-slate-400">Past Defaults</div>
                  <div className="text-base font-bold text-white mt-0.5">
                    {app.past_defaults}
                  </div>
                </div>
              </div>

              {/* SHAP Horizontal Bar Chart */}
              <div className="bg-[#0B1120]/80 rounded-xl p-4 border border-white/10">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-white flex items-center gap-1.5">
                    <Cpu className="w-3.5 h-3.5 text-blue-400" />
                    SHAP Risk Attribution (Red = Increases Risk, Green = Reduces
                    Risk)
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Protected attrs excluded
                  </span>
                </div>
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={shapFactors}
                      layout="vertical"
                      margin={{ top: 4, right: 16, left: 10, bottom: 4 }}
                    >
                      <XAxis type="number" stroke="#64748B" fontSize={10} />
                      <YAxis
                        type="category"
                        dataKey="name"
                        width={145}
                        stroke="#CBD5E1"
                        fontSize={10}
                      />
                      <ReferenceLine x={0} stroke="#475569" />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#0F172A",
                          borderColor: "rgba(255,255,255,0.12)",
                          borderRadius: "10px",
                          fontSize: "11px",
                        }}
                      />
                      <Bar dataKey="impact" radius={[4, 4, 4, 4]}>
                        {shapFactors.map((entry, index) => (
                          <Cell
                            key={`cell-${index}`}
                            fill={entry.impact > 0 ? "#EF4444" : "#10B981"}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* IPFS Docs */}
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-emerald-400" />
                  IPFS Linked Documents ({docs.length})
                </div>
                <div className="flex flex-wrap gap-2">
                  {docs.length === 0 ? (
                    <span className="text-xs text-slate-500">
                      No IPFS documents attached to this historical record.
                    </span>
                  ) : (
                    docs.map((d) => (
                      <a
                        key={d.cid}
                        href={`/api/ipfs/retrieve/${d.cid}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs bg-[#0B1120] border border-white/10 text-blue-300 hover:border-blue-500/40"
                      >
                        {d.filename}
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    ))
                  )}
                </div>
              </div>

              {/* Action Buttons */}
              <div className="pt-4 border-t border-white/10 space-y-3">
                {showRejectBox && (
                  <div className="space-y-2 p-3 rounded-xl bg-red-500/10 border border-red-500/30">
                    <label className="block text-xs font-semibold text-red-200">
                      Mandatory On-Chain Rejection Reason
                    </label>
                    <input
                      type="text"
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      placeholder="e.g., High DTI ratio and negative disposable income"
                      className="w-full px-3 py-2 rounded-lg bg-[#0B1120] border border-red-500/30 text-xs text-white"
                    />
                    <div className="flex gap-2">
                      <Button3D
                        variant="danger"
                        size="sm"
                        disabled={acting}
                        onClick={() => handleReject(app.application_id)}
                      >
                        Confirm On-Chain Reject
                      </Button3D>
                      <Button3D
                        variant="slate"
                        size="sm"
                        onClick={() => setShowRejectBox(false)}
                      >
                        Cancel
                      </Button3D>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap gap-3">
                  <Button3D
                    variant="emerald"
                    disabled={
                      acting ||
                      app.blockchain_status === "Disbursed" ||
                      app.blockchain_status === "Repaid" ||
                      app.final_decision === "REJECTED"
                    }
                    onClick={() => handleApproveAndDisburse(app.application_id)}
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    Approve &amp; Disburse on Chain
                  </Button3D>

                  <Button3D
                    variant="danger"
                    disabled={
                      acting ||
                      app.blockchain_status === "Disbursed" ||
                      app.blockchain_status === "Repaid" ||
                      app.final_decision === "REJECTED"
                    }
                    onClick={() => setShowRejectBox(true)}
                  >
                    <XCircle className="w-4 h-4" />
                    Reject Application
                  </Button3D>

                  <Button3D
                    variant="amber"
                    disabled={acting}
                    onClick={() => handleSimulateFailedRepayment(app)}
                  >
                    <AlertOctagon className="w-4 h-4" />
                    Simulate Failed Repayment (Trigger Revert)
                  </Button3D>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Approved Loans Table with Repayment Simulation Controls */}
      <div className="enterprise-card rounded-2xl p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Coins className="w-4 h-4 text-emerald-400" />
              Active &amp; Approved Loans — Smart Contract Repayment Simulator
            </h3>
            <p className="text-xs text-slate-400">
              Simulate valid EMI repayments or trigger intentional EVM reverts
              (overpayment / non-disbursed).
            </p>
          </div>
          <span className="text-xs text-slate-400">
            Showing top {Math.min(20, approvedList.length)} of{" "}
            {approvedList.length}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/10 text-slate-400">
                <th className="py-2.5 pr-3">Loan ID</th>
                <th className="py-2.5 pr-3">Borrower</th>
                <th className="py-2.5 pr-3">Principal</th>
                <th className="py-2.5 pr-3">Repaid</th>
                <th className="py-2.5 pr-3">Remaining</th>
                <th className="py-2.5 pr-3">Status</th>
                <th className="py-2.5">Smart Contract Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {approvedList.slice(0, 20).map((loan) => (
                <tr key={loan.application_id} className="hover:bg-white/[0.02]">
                  <td className="py-2.5 pr-3 font-mono font-bold text-white">
                    {loan.application_id}
                  </td>
                  <td className="py-2.5 pr-3 text-slate-200">
                    {loan.applicant_name}
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-slate-200">
                    {formatINR(loan.requested_amount)}
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-emerald-300">
                    {formatINR(loan.repaid_amount || 0)}
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-amber-300">
                    {formatINR(
                      loan.remaining_balance ?? loan.requested_amount
                    )}
                  </td>
                  <td className="py-2.5 pr-3">
                    <StatusBadge
                      status={loan.blockchain_status || loan.final_decision}
                    />
                  </td>
                  <td className="py-2.5 flex flex-wrap gap-2">
                    <Button3D
                      variant="emerald"
                      size="sm"
                      disabled={
                        acting || loan.blockchain_status === "Repaid"
                      }
                      onClick={() => handleSimulateValidRepayment(loan)}
                    >
                      Simulate Valid EMI Repayment
                    </Button3D>
                    <Button3D
                      variant="danger"
                      size="sm"
                      disabled={acting}
                      onClick={() => handleSimulateFailedRepayment(loan)}
                    >
                      Simulate Failed Repayment
                    </Button3D>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </Layout>
  );
}
