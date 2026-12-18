import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ShieldCheck,
  KeyRound,
  UserPlus,
  Building2,
  Fingerprint,
  Sparkles,
  AlertOctagon,
  CheckCircle2,
  Lock,
  ArrowRight,
  Cpu,
  Blocks,
} from "lucide-react";
import Button3D from "../components/Button3D";
import { DisclaimerBanner } from "../components/Layout";
import { apiRequest, setAuthSession, shortenHash } from "../api";

export default function LoginPage() {
  const navigate = useNavigate();
  const [tab, setTab] = useState("borrower"); // borrower | register | staff
  const [demoBorrower, setDemoBorrower] = useState(null);
  const [publicKeyInfo, setPublicKeyInfo] = useState(null);

  // Borrower login state
  const [aadhaar, setAadhaar] = useState("");
  const [pan, setPan] = useState("");
  const [fraudWarning, setFraudWarning] = useState(null);

  // Register state
  const [regForm, setRegForm] = useState({
    full_name: "",
    date_of_birth: "1996-06-15",
    city: "Hyderabad",
    state: "Telangana",
    employment_type: "Salaried",
    employment_years: 4,
    annual_income: 840000,
    monthly_expenses: 24000,
  });
  const [registeredResult, setRegisteredResult] = useState(null);

  // Staff login state
  const [staffEmail, setStaffEmail] = useState("");
  const [staffPassword, setStaffPassword] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    apiRequest("/auth/demo-borrower")
      .then((d) => {
        setDemoBorrower(d);
        setAadhaar(d.masked_aadhaar || "");
        setPan(d.masked_pan || "");
      })
      .catch(() => {});

    apiRequest("/auth/public-key")
      .then(setPublicKeyInfo)
      .catch(() => {});
  }, []);

  const routeForRole = (role) => {
    if (role === "borrower") return "/borrower";
    if (role === "lender") return "/lender";
    if (role === "admin") return "/admin";
    if (role === "auditor") return "/auditor";
    return "/";
  };

  const handleBorrowerLogin = async (e) => {
    if (e) e.preventDefault();
    setError("");
    setFraudWarning(null);
    setLoading(true);
    try {
      const res = await apiRequest("/auth/borrower-login", {
        method: "POST",
        body: JSON.stringify({
          masked_aadhaar: aadhaar,
          masked_pan: pan,
        }),
      });
      setAuthSession(res);
      if (res.fraudWarning?.detected) {
        setFraudWarning(res.fraudWarning);
        setTimeout(() => navigate("/borrower"), 1800);
      } else {
        navigate("/borrower");
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleQuickBorrower = async () => {
    if (!demoBorrower) return;
    setAadhaar(demoBorrower.masked_aadhaar);
    setPan(demoBorrower.masked_pan);
    setError("");
    setLoading(true);
    try {
      const res = await apiRequest("/auth/borrower-login", {
        method: "POST",
        body: JSON.stringify({
          masked_aadhaar: demoBorrower.masked_aadhaar,
          masked_pan: demoBorrower.masked_pan,
          member_id: demoBorrower.member_id,
        }),
      });
      setAuthSession(res);
      navigate("/borrower");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await apiRequest("/auth/register", {
        method: "POST",
        body: JSON.stringify({
          ...regForm,
          employment_years: Number(regForm.employment_years),
          annual_income: Number(regForm.annual_income),
          monthly_expenses: Number(regForm.monthly_expenses),
        }),
      });
      setAuthSession(res);
      setRegisteredResult(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleStaffLogin = async (e, overrideEmail, overridePassword) => {
    if (e) e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await apiRequest("/auth/staff-login", {
        method: "POST",
        body: JSON.stringify({
          email: overrideEmail || staffEmail,
          password: overridePassword || staffPassword,
        }),
      });
      setAuthSession(res);
      navigate(routeForRole(res.user.role));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#0B1120] text-slate-100">
      <DisclaimerBanner />

      <div className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        {/* Left Institutional Hero & RSA Identity Badge */}
        <div className="lg:col-span-5 space-y-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/10 border border-blue-500/30 text-blue-300 text-xs font-semibold">
            <ShieldCheck className="w-4 h-4" />
            FINCHAIN FORGE 2K26
          </div>

          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-white leading-tight">
            AI-Powered Blockchain Smart Lending &amp; Financial Trust Ledger
          </h1>

          <p className="text-sm text-slate-400 leading-relaxed">
            Zero-budget institutional prototype combining a Solidity state-machine
            smart contract, SHAP-explainable Random Forest underwriting,
            content-addressed local IPFS, and RSA-2048 Verifiable Credentials.
          </p>

          {/* Visual RSA-2048 Identity Verification Badge */}
          <div className="enterprise-card rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
                  <KeyRound className="w-4 h-4 text-emerald-400" />
                </div>
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-emerald-300">
                    RSA-2048 Identity Authority
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Cryptographic Verifiable Credentials Active
                  </div>
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                VERIFIED
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/10 text-xs">
              <div className="bg-[#0B1120]/70 rounded-lg p-2.5 border border-white/5">
                <div className="text-[10px] text-slate-500 uppercase">
                  Algorithm
                </div>
                <div className="font-mono text-slate-200 mt-0.5">
                  RSA-2048-SHA256
                </div>
              </div>
              <div className="bg-[#0B1120]/70 rounded-lg p-2.5 border border-white/5">
                <div className="text-[10px] text-slate-500 uppercase">
                  Key Fingerprint
                </div>
                <div className="font-mono text-blue-300 mt-0.5">
                  {publicKeyInfo?.fingerprint || "Loading..."}
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="enterprise-panel rounded-xl p-3.5 flex items-start gap-2.5">
              <Blocks className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-white">Hardhat EVM Ledger</div>
                <div className="text-slate-400 mt-0.5">
                  Strict state transitions &amp; tamper-evident audit hashes
                </div>
              </div>
            </div>
            <div className="enterprise-panel rounded-xl p-3.5 flex items-start gap-2.5">
              <Cpu className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-white">Fair SHAP XAI</div>
                <div className="text-slate-400 mt-0.5">
                  Protected attributes (gender, age) strictly excluded
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Auth Panel */}
        <div className="lg:col-span-7">
          <div className="enterprise-card rounded-2xl p-6 sm:p-8 space-y-6">
            {/* 3 Tabs */}
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#0B1120] border border-white/10">
              <button
                type="button"
                onClick={() => {
                  setTab("borrower");
                  setError("");
                }}
                className={`py-2.5 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                  tab === "borrower"
                    ? "bg-slate-800 text-white shadow-sm border border-white/10"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Fingerprint className="w-3.5 h-3.5" />
                Borrower Login
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab("register");
                  setError("");
                }}
                className={`py-2.5 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                  tab === "register"
                    ? "bg-slate-800 text-white shadow-sm border border-white/10"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <UserPlus className="w-3.5 h-3.5" />
                Register Demo
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab("staff");
                  setError("");
                }}
                className={`py-2.5 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                  tab === "staff"
                    ? "bg-slate-800 text-white shadow-sm border border-white/10"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Building2 className="w-3.5 h-3.5" />
                Staff Login
              </button>
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-red-200 text-xs flex items-center gap-2">
                <AlertOctagon className="w-4 h-4 text-red-400 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {fraudWarning?.detected && (
              <div className="p-3.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-200 text-xs flex items-start gap-2.5">
                <AlertOctagon className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold">IDENTITY FRAUD WARNING</div>
                  <div>{fraudWarning.message}</div>
                </div>
              </div>
            )}

            {/* TAB 1: BORROWER LOGIN */}
            {tab === "borrower" && (
              <form onSubmit={handleBorrowerLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Masked Aadhaar (Synthetic)
                  </label>
                  <input
                    type="text"
                    value={aadhaar}
                    onChange={(e) => setAadhaar(e.target.value)}
                    placeholder="XXXX-XXXX-2685"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B1120] border border-white/10 text-sm font-mono text-white focus:outline-none focus:border-blue-500"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Masked PAN (Synthetic)
                  </label>
                  <input
                    type="text"
                    value={pan}
                    onChange={(e) => setPan(e.target.value)}
                    placeholder="QAHFT1769V"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B1120] border border-white/10 text-sm font-mono text-white focus:outline-none focus:border-blue-500"
                    required
                  />
                </div>

                <Button3D
                  type="submit"
                  variant="primary"
                  className="w-full"
                  disabled={loading}
                >
                  <Lock className="w-4 h-4" />
                  {loading
                    ? "Verifying Identity & Issuing RSA Credential..."
                    : "Sign In as Verified Borrower"}
                </Button3D>
              </form>
            )}

            {/* TAB 2: REGISTER NEW DEMO BORROWER */}
            {tab === "register" && (
              <div>
                {registeredResult ? (
                  <div className="space-y-4 p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30">
                    <div className="flex items-center gap-2 text-emerald-300 font-semibold text-sm">
                      <CheckCircle2 className="w-5 h-5" />
                      Demo Identity Created &amp; Anchored on Blockchain!
                    </div>
                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <div className="bg-[#0B1120] p-2.5 rounded-lg border border-white/10">
                        <div className="text-slate-400">Member ID</div>
                        <div className="font-mono text-white font-bold">
                          {registeredResult.user.member_id}
                        </div>
                      </div>
                      <div className="bg-[#0B1120] p-2.5 rounded-lg border border-white/10">
                        <div className="text-slate-400">Synthetic CIBIL</div>
                        <div className="font-mono text-emerald-300 font-bold">
                          {registeredResult.cibil.cibil_score} (
                          {registeredResult.cibil.score_category})
                        </div>
                      </div>
                      <div className="bg-[#0B1120] p-2.5 rounded-lg border border-white/10">
                        <div className="text-slate-400">Masked Aadhaar / PAN</div>
                        <div className="font-mono text-slate-200">
                          {registeredResult.user.masked_aadhaar} •{" "}
                          {registeredResult.user.masked_pan}
                        </div>
                      </div>
                      <div className="bg-[#0B1120] p-2.5 rounded-lg border border-white/10">
                        <div className="text-slate-400">IPFS KYC CID</div>
                        <div className="font-mono text-blue-300">
                          {shortenHash(registeredResult.kycCid, 10, 6)}
                        </div>
                      </div>
                    </div>
                    <Button3D
                      variant="emerald"
                      className="w-full"
                      onClick={() => navigate("/borrower")}
                    >
                      Enter Borrower Dashboard
                      <ArrowRight className="w-4 h-4" />
                    </Button3D>
                  </div>
                ) : (
                  <form onSubmit={handleRegister} className="space-y-3.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs text-slate-300 mb-1">
                          Full Name
                        </label>
                        <input
                          type="text"
                          value={regForm.full_name}
                          onChange={(e) =>
                            setRegForm({ ...regForm, full_name: e.target.value })
                          }
                          placeholder="Rohan Kulkarni"
                          className="w-full px-3 py-2 rounded-xl bg-[#0B1120] border border-white/10 text-sm text-white"
                          required
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-300 mb-1">
                          Date of Birth (18+)
                        </label>
                        <input
                          type="date"
                          value={regForm.date_of_birth}
                          onChange={(e) =>
                            setRegForm({
                              ...regForm,
                              date_of_birth: e.target.value,
                            })
                          }
                          className="w-full px-3 py-2 rounded-xl bg-[#0B1120] border border-white/10 text-sm text-white"
                          required
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-300 mb-1">
                          City
                        </label>
                        <input
                          type="text"
                          value={regForm.city}
                          onChange={(e) =>
                            setRegForm({ ...regForm, city: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-xl bg-[#0B1120] border border-white/10 text-sm text-white"
                          required
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-300 mb-1">
                          State
                        </label>
                        <input
                          type="text"
                          value={regForm.state}
                          onChange={(e) =>
                            setRegForm({ ...regForm, state: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-xl bg-[#0B1120] border border-white/10 text-sm text-white"
                          required
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-300 mb-1">
                          Employment Type
                        </label>
                        <select
                          value={regForm.employment_type}
                          onChange={(e) =>
                            setRegForm({
                              ...regForm,
                              employment_type: e.target.value,
                            })
                          }
                          className="w-full px-3 py-2 rounded-xl bg-[#0B1120] border border-white/10 text-sm text-white"
                        >
                          <option value="Salaried">Salaried</option>
                          <option value="Self-Employed">Self-Employed</option>
                          <option value="Freelancer">Freelancer</option>
                          <option value="Business Owner">Business Owner</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs text-slate-300 mb-1">
                          Employment Years
                        </label>
                        <input
                          type="number"
                          min="0"
                          max="45"
                          value={regForm.employment_years}
                          onChange={(e) =>
                            setRegForm({
                              ...regForm,
                              employment_years: e.target.value,
                            })
                          }
                          className="w-full px-3 py-2 rounded-xl bg-[#0B1120] border border-white/10 text-sm text-white"
                          required
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-300 mb-1">
                          Annual Income (INR)
                        </label>
                        <input
                          type="number"
                          min="60000"
                          value={regForm.annual_income}
                          onChange={(e) =>
                            setRegForm({
                              ...regForm,
                              annual_income: e.target.value,
                            })
                          }
                          className="w-full px-3 py-2 rounded-xl bg-[#0B1120] border border-white/10 text-sm text-white"
                          required
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-300 mb-1">
                          Monthly Expenses (INR)
                        </label>
                        <input
                          type="number"
                          min="1000"
                          value={regForm.monthly_expenses}
                          onChange={(e) =>
                            setRegForm({
                              ...regForm,
                              monthly_expenses: e.target.value,
                            })
                          }
                          className="w-full px-3 py-2 rounded-xl bg-[#0B1120] border border-white/10 text-sm text-white"
                          required
                        />
                      </div>
                    </div>

                    <Button3D
                      type="submit"
                      variant="emerald"
                      className="w-full"
                      disabled={loading}
                    >
                      <UserPlus className="w-4 h-4" />
                      {loading
                        ? "Minting Synthetic ID, IPFS KYC & Blockchain Anchor..."
                        : "Register Demo Borrower & Issue RSA Credential"}
                    </Button3D>
                  </form>
                )}
              </div>
            )}

            {/* TAB 3: STAFF LOGIN */}
            {tab === "staff" && (
              <form onSubmit={handleStaffLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Institutional Email
                  </label>
                  <input
                    type="email"
                    value={staffEmail}
                    onChange={(e) => setStaffEmail(e.target.value)}
                    placeholder="lender@demo.finchain.io"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B1120] border border-white/10 text-sm text-white focus:outline-none focus:border-blue-500"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Password
                  </label>
                  <input
                    type="password"
                    value={staffPassword}
                    onChange={(e) => setStaffPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B1120] border border-white/10 text-sm text-white focus:outline-none focus:border-blue-500"
                    required
                  />
                </div>
                <Button3D
                  type="submit"
                  variant="primary"
                  className="w-full"
                  disabled={loading}
                >
                  <Building2 className="w-4 h-4" />
                  {loading ? "Authenticating..." : "Sign In to Institutional Portal"}
                </Button3D>
              </form>
            )}

            {/* 1-Click Quick Login Buttons for All 4 Roles */}
            <div className="pt-4 border-t border-white/10 space-y-2.5">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span className="flex items-center gap-1.5 font-semibold uppercase tracking-wider text-[11px]">
                  <Sparkles className="w-3.5 h-3.5 text-blue-400" />
                  1-Click Hackathon Quick-Login (All 4 Roles)
                </span>
                <span className="font-mono text-[10px] text-slate-500">
                  Demo Credentials
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <Button3D
                  variant="emerald"
                  size="sm"
                  onClick={handleQuickBorrower}
                  disabled={loading || !demoBorrower}
                >
                  Borrower
                </Button3D>
                <Button3D
                  variant="primary"
                  size="sm"
                  onClick={() =>
                    handleStaffLogin(null, "lender@demo.finchain.io", "Lender@123")
                  }
                  disabled={loading}
                >
                  Lender
                </Button3D>
                <Button3D
                  variant="amber"
                  size="sm"
                  onClick={() =>
                    handleStaffLogin(null, "admin@demo.finchain.io", "Admin@123")
                  }
                  disabled={loading}
                >
                  Admin
                </Button3D>
                <Button3D
                  variant="slate"
                  size="sm"
                  onClick={() =>
                    handleStaffLogin(
                      null,
                      "auditor@demo.finchain.io",
                      "Auditor@123"
                    )
                  }
                  disabled={loading}
                >
                  Auditor
                </Button3D>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
