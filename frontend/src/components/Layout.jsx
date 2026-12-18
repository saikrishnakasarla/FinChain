import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ShieldCheck,
  LogOut,
  Cpu,
  Blocks,
  AlertTriangle,
  UserCheck,
} from "lucide-react";
import Button3D from "./Button3D";
import { apiRequest, clearAuthSession, getStoredUser } from "../api";

export function DisclaimerBanner() {
  return (
    <div className="w-full bg-amber-500/10 border-b border-amber-500/25 px-4 py-2 text-xs text-amber-200 flex items-center justify-center gap-2 text-center">
      <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
      <span>
        <strong>HACKATHON DEMO</strong> — All data is synthetic. No real
        identities, financial records, or transactions. AI risk scores are for
        demonstration only, not real credit decisions.
      </span>
    </div>
  );
}

export default function Layout({ title, subtitle, children }) {
  const navigate = useNavigate();
  const user = getStoredUser();
  const [chainStatus, setChainStatus] = useState(null);

  useEffect(() => {
    let active = true;
    apiRequest("/blockchain/status")
      .then((res) => {
        if (active) setChainStatus(res);
      })
      .catch(() => {
        if (active) setChainStatus({ connected: false });
      });
    return () => {
      active = false;
    };
  }, []);

  const handleLogout = () => {
    clearAuthSession();
    navigate("/");
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#0B1120] text-slate-100">
      <DisclaimerBanner />

      <header className="sticky top-0 z-30 backdrop-blur-xl bg-[#0B1120]/85 border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-700 border border-white/20 shadow-[0_6px_18px_-4px_rgba(59,130,246,0.5),inset_0_1px_0_rgba(255,255,255,0.35)] flex items-center justify-center">
              <ShieldCheck className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold tracking-tight text-white text-base">
                  FinChain Forge <span className="text-blue-400">2K26</span>
                </span>
                <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider bg-blue-500/15 text-blue-300 border border-blue-500/30">
                  Zero-Budget Institutional Prototype
                </span>
              </div>
              {subtitle && (
                <p className="text-xs text-slate-400 hidden sm:block">
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#111827] border border-white/10 text-xs">
              <Blocks className="w-3.5 h-3.5 text-blue-400" />
              <span className="text-slate-400">Hardhat EVM:</span>
              {chainStatus?.connected ? (
                <span className="text-emerald-400 font-semibold flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  Block #{chainStatus.blockNumber}
                </span>
              ) : (
                <span className="text-amber-400 font-medium">Offline</span>
              )}
            </div>

            <div className="hidden lg:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#111827] border border-white/10 text-xs">
              <Cpu className="w-3.5 h-3.5 text-emerald-400" />
              <span className="text-slate-300 font-medium">SHAP XAI</span>
            </div>

            {user && (
              <div className="flex items-center gap-2.5 pl-2 border-l border-white/10">
                <div className="text-right hidden sm:block">
                  <div className="text-xs font-semibold text-white flex items-center justify-end gap-1">
                    <UserCheck className="w-3.5 h-3.5 text-emerald-400" />
                    {user.name}
                  </div>
                  <div className="text-[11px] text-slate-400 uppercase tracking-wider font-mono">
                    {user.role} {user.member_id ? `• ${user.member_id}` : ""}
                  </div>
                </div>
                <Button3D
                  variant="slate"
                  size="sm"
                  onClick={handleLogout}
                  title="Sign out"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Logout</span>
                </Button3D>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6">
        {title && (
          <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-white">
              {title}
            </h1>
          </div>
        )}
        {children}
      </main>
    </div>
  );
}
