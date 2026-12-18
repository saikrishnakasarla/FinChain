import React, { useEffect, useState } from "react";
import {
  Search,
  ShieldCheck,
  AlertOctagon,
  Blocks,
  FileCheck2,
  KeyRound,
  ArrowRight,
  RefreshCw,
  CheckCircle2,
  XCircle,
} from "lucide-react";
import Layout from "../components/Layout";
import Button3D from "../components/Button3D";
import { StatusBadge } from "../components/StatusBadge";
import { apiRequest, formatINR, shortenHash } from "../api";

export default function AuditorDashboard() {
  const [loanId, setLoanId] = useState("APP-0001");
  const [recentLoans, setRecentLoans] = useState([]);
  const [verification, setVerification] = useState(null);
  const [tamperReport, setTamperReport] = useState(null);
  const [loadingVerify, setLoadingVerify] = useState(false);
  const [loadingTamper, setLoadingTamper] = useState(false);
  const [error, setError] = useState("");

  // IPFS CID verifier
  const [cidInput, setCidInput] = useState("");
  const [cidResult, setCidResult] = useState(null);

  // RSA Credential verifier
  const [credInput, setCredInput] = useState("");
  const [credResult, setCredResult] = useState(null);

  useEffect(() => {
    apiRequest("/loans?limit=15")
      .then((res) => {
        const list = res.loans || [];
        setRecentLoans(list);
        if (list.length > 0) {
          setLoanId(list[0].application_id);
          if (list[0].agreement_cid) {
            setCidInput(list[0].agreement_cid);
          }
        }
      })
      .catch(() => {});
  }, []);

  const handleVerifyIntegrity = async (targetId = loanId) => {
    if (!targetId.trim()) return;
    setError("");
    setTamperReport(null);
    setLoadingVerify(true);
    try {
      const res = await apiRequest(`/blockchain/verify/${targetId.trim()}`);
      setVerification(res);
      if (res.snapshot?.agreement_cid) {
        setCidInput(res.snapshot.agreement_cid);
      }
    } catch (err) {
      setError(err.message);
      setVerification(null);
    } finally {
      setLoadingVerify(false);
    }
  };

  const handleSimulateTamper = async () => {
    if (!loanId.trim()) return;
    setError("");
    setLoadingTamper(true);
    try {
      const res = await apiRequest(
        `/blockchain/simulate-tamper/${loanId.trim()}`,
        {
          method: "POST",
          body: JSON.stringify({}),
        }
      );
      setTamperReport(res);
      // Also refresh verification panel after restoration
      const postRestore = await apiRequest(
        `/blockchain/verify/${loanId.trim()}`
      );
      setVerification(postRestore);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingTamper(false);
    }
  };

  const handleVerifyCid = async (e) => {
    e.preventDefault();
    if (!cidInput.trim()) return;
    try {
      const res = await apiRequest(`/ipfs/verify/${cidInput.trim()}`);
      setCidResult(res);
    } catch (err) {
      setCidResult({ exists: false, integrityValid: false, error: err.message });
    }
  };

  const handleVerifyCredential = async (e) => {
    e.preventDefault();
    try {
      const parsed = JSON.parse(credInput);
      const res = await apiRequest("/auth/verify-credential", {
        method: "POST",
        body: JSON.stringify({ credential: parsed }),
      });
      setCredResult(res);
    } catch (err) {
      setCredResult({ valid: false, reason: err.message });
    }
  };

  const loadSampleStoredCredential = () => {
    const stored = localStorage.getItem("finchain_credential");
    if (stored) {
      setCredInput(JSON.stringify(JSON.parse(stored), null, 2));
    }
  };

  const timeline = verification?.timeline || [];

  return (
    <Layout
      title="Cryptographic Compliance & Tamper Audit Console"
      subtitle="Zero-Trust SQLite vs. Hardhat EVM Hash Verification, IPFS CID Audit & RSA Signature Inspector"
    >
      {/* Search & Controls */}
      <div className="enterprise-card rounded-2xl p-5 mb-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={loanId}
                onChange={(e) => setLoanId(e.target.value)}
                placeholder="Enter Loan ID (e.g. APP-0001)"
                className="pl-9 pr-3 py-2 rounded-xl bg-[#0B1120] border border-white/10 text-sm font-mono text-white w-60 focus:outline-none focus:border-blue-500"
              />
            </div>

            <Button3D
              variant="primary"
              disabled={loadingVerify}
              onClick={() => handleVerifyIntegrity(loanId)}
            >
              <ShieldCheck className="w-4 h-4" />
              {loadingVerify ? "Verifying..." : "Verify Ledger Integrity"}
            </Button3D>

            <Button3D
              variant="danger"
              disabled={loadingTamper}
              onClick={handleSimulateTamper}
            >
              <AlertOctagon className="w-4 h-4" />
              {loadingTamper
                ? "Injecting & Auditing Tamper..."
                : "Simulate Database Tamper Test"}
            </Button3D>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-slate-400 mr-1">Quick IDs:</span>
            {recentLoans.slice(0, 5).map((l) => (
              <button
                key={l.application_id}
                type="button"
                onClick={() => {
                  setLoanId(l.application_id);
                  handleVerifyIntegrity(l.application_id);
                }}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-mono border transition-all ${
                  loanId === l.application_id
                    ? "bg-blue-500/20 border-blue-500/50 text-blue-200"
                    : "bg-[#0B1120] border-white/10 text-slate-400 hover:text-white"
                }`}
              >
                {l.application_id}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-xs text-red-200">
            {error}
          </div>
        )}
      </div>

      {/* Live Green-to-Red Tamper Detection Demo Card */}
      {tamperReport && (
        <div className="enterprise-card rounded-2xl p-5 mb-6 border-2 border-red-500/50 bg-red-950/20 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-red-500/20 border border-red-500/40 flex items-center justify-center">
                <AlertOctagon className="w-5 h-5 text-red-400" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-red-300">
                  TAMPERING DETECTED — CRYPTOGRAPHIC HASH MISMATCH PROVEN
                </h3>
                <p className="text-xs text-slate-300">
                  SQLite was temporarily altered (+₹5,00,000), audited against
                  Hardhat EVM, and safely restored.
                </p>
              </div>
            </div>
            <StatusBadge status="TAMPERED" />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="p-3.5 rounded-xl bg-[#0B1120] border border-emerald-500/30 space-y-1">
              <div className="text-emerald-300 font-semibold">
                Immutable On-Chain Hash (Original: {formatINR(tamperReport.originalAmount)})
              </div>
              <div className="font-mono text-slate-200 break-all">
                {tamperReport.expectedOnChainHash}
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-[#0B1120] border border-red-500/40 space-y-1">
              <div className="text-red-300 font-semibold">
                Tampered SQLite Computed Hash (Injected: {formatINR(tamperReport.tamperedAmount)})
              </div>
              <div className="font-mono text-red-200 break-all">
                {tamperReport.tamperedComputedHash}
              </div>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200 flex items-center gap-2">
            <RefreshCw className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>
              Original SQLite record automatically restored &amp; re-verified on
              chain:{" "}
              <strong>
                {tamperReport.restoredVerified ? "VERIFIED CLEAN" : "RESTORED"}
              </strong>
            </span>
          </div>
        </div>
      )}

      {/* Verification Status & 3D Linked-Block Timeline */}
      {verification && (
        <div className="space-y-6 mb-6">
          <div className="enterprise-card rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <ShieldCheck
                    className={`w-4 h-4 ${
                      verification.status === "VERIFIED"
                        ? "text-emerald-400"
                        : "text-red-400"
                    }`}
                  />
                  Integrity Audit Result — {verification.loanId}
                </h3>
                <p className="text-xs text-slate-400">
                  Compares live canonical SQLite keccak256 hash against Hardhat
                  LoanPlatform contract.
                </p>
              </div>
              <StatusBadge status={verification.status} />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="p-3.5 rounded-xl bg-[#0B1120] border border-white/10">
                <div className="text-slate-400 mb-1">Live SQLite Computed Hash</div>
                <div className="font-mono text-blue-300 break-all">
                  {verification.computedHash}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-[#0B1120] border border-white/10">
                <div className="text-slate-400 mb-1">On-Chain Anchored Hash</div>
                <div className="font-mono text-emerald-300 break-all">
                  {verification.onChainHash || "Not anchored"}
                </div>
              </div>
            </div>
          </div>

          {/* 3D Linked-Block Blockchain Event Timeline */}
          <div className="enterprise-card rounded-2xl p-5">
            <h3 className="text-sm font-bold text-white mb-4 flex items-center gap-2">
              <Blocks className="w-4 h-4 text-blue-400" />
              3D Linked-Block On-Chain Event Timeline ({timeline.length} blocks)
            </h3>

            {timeline.length === 0 ? (
              <div className="p-6 rounded-xl bg-[#0B1120] border border-white/5 text-center text-xs text-slate-400">
                No on-chain timeline events found yet for this ID.
              </div>
            ) : (
              <div className="flex items-stretch gap-3 overflow-x-auto pb-3">
                {timeline.map((ev, idx) => (
                  <React.Fragment key={idx}>
                    <div className="min-w-[260px] max-w-[280px] rounded-2xl p-4 bg-gradient-to-b from-slate-800/90 to-[#0B1120] border border-blue-500/30 border-b-4 border-b-blue-900 shadow-[0_10px_25px_-10px_rgba(59,130,246,0.4),inset_0_1px_0_rgba(255,255,255,0.15)] flex flex-col justify-between gap-2">
                      <div className="flex items-center justify-between">
                        <span className="px-2 py-0.5 rounded-md bg-blue-500/20 text-blue-300 font-mono text-[10px] font-bold">
                          EVENT #{ev.index}
                        </span>
                        <span className="text-[10px] text-slate-400">
                          {new Date(ev.isoTimestamp).toLocaleTimeString()}
                        </span>
                      </div>
                      <div className="text-xs font-bold text-white">
                        {ev.eventType}
                      </div>
                      <div className="bg-[#0B1120] p-2 rounded-lg border border-white/5 text-[10px] font-mono text-emerald-300 break-all">
                        {ev.dataHash}
                      </div>
                      <div className="text-[10px] font-mono text-slate-400">
                        Signer: {shortenHash(ev.actor, 8, 6)}
                      </div>
                    </div>
                    {idx < timeline.length - 1 && (
                      <div className="flex items-center justify-center shrink-0 text-blue-400">
                        <ArrowRight className="w-5 h-5" />
                      </div>
                    )}
                  </React.Fragment>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Bottom Tools: IPFS CID Verifier & RSA Credential Signature Verifier */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* IPFS CID Verifier */}
        <div className="enterprise-card rounded-2xl p-5 space-y-4">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <FileCheck2 className="w-4 h-4 text-emerald-400" />
              IPFS Content-Addressed CID Verifier
            </h3>
            <p className="text-xs text-slate-400">
              Re-hashes stored file bytes with SHA-256 to prove zero tampering.
            </p>
          </div>

          <form onSubmit={handleVerifyCid} className="flex gap-2">
            <input
              type="text"
              value={cidInput}
              onChange={(e) => setCidInput(e.target.value)}
              placeholder="Paste 64-char SHA-256 IPFS CID..."
              className="flex-1 px-3 py-2 rounded-xl bg-[#0B1120] border border-white/10 text-xs font-mono text-white"
            />
            <Button3D type="submit" variant="emerald" size="sm">
              Verify CID
            </Button3D>
          </form>

          {cidResult && (
            <div
              className={`p-3.5 rounded-xl border text-xs space-y-1.5 ${
                cidResult.integrityValid
                  ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-200"
                  : "bg-red-500/10 border-red-500/30 text-red-200"
              }`}
            >
              <div className="font-bold flex items-center gap-1.5">
                {cidResult.integrityValid ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                ) : (
                  <XCircle className="w-4 h-4 text-red-400" />
                )}
                {cidResult.integrityValid
                  ? "IPFS File Integrity Verified (SHA-256 Matches CID)"
                  : cidResult.error || "CID Integrity Check Failed"}
              </div>
              {cidResult.meta && (
                <div className="text-[11px] text-slate-300 font-mono">
                  File: {cidResult.meta.filename} •{" "}
                  {(cidResult.meta.sizeBytes / 1024).toFixed(1)} KB
                </div>
              )}
            </div>
          )}
        </div>

        {/* RSA Credential Signature Verifier */}
        <div className="enterprise-card rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-blue-400" />
                RSA-2048 Credential Signature Verifier
              </h3>
              <p className="text-xs text-slate-400">
                Verify any issued JSON Verifiable Credential against the
                authority public key.
              </p>
            </div>
            <Button3D
              variant="slate"
              size="sm"
              onClick={loadSampleStoredCredential}
            >
              Load My Credential
            </Button3D>
          </div>

          <form onSubmit={handleVerifyCredential} className="space-y-3">
            <textarea
              rows={4}
              value={credInput}
              onChange={(e) => setCredInput(e.target.value)}
              placeholder='{"member_id":"MBR-0001", ... "rsaSignature":"..."}'
              className="w-full p-3 rounded-xl bg-[#0B1120] border border-white/10 text-xs font-mono text-slate-200"
            />
            <Button3D type="submit" variant="primary" size="sm">
              Verify RSA-2048 Signature
            </Button3D>
          </form>

          {credResult && (
            <div
              className={`p-3.5 rounded-xl border text-xs ${
                credResult.valid
                  ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-200"
                  : "bg-red-500/10 border-red-500/30 text-red-200"
              }`}
            >
              <div className="font-bold flex items-center gap-1.5">
                {credResult.valid ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                ) : (
                  <XCircle className="w-4 h-4 text-red-400" />
                )}
                {credResult.valid
                  ? "Valid RSA-2048 Signature"
                  : "Invalid / Forged Signature"}
              </div>
              <div className="mt-1 text-[11px]">{credResult.reason}</div>
            </div>
          )}
        </div>
      </div>
    </Layout>
  );
}
