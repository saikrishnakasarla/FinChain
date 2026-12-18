import React, { useEffect, useState } from "react";
import {
  PieChart,
  Pie,
  Cell,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";
import {
  Users,
  FileSpreadsheet,
  Activity,
  ShieldCheck,
  Search,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import Layout from "../components/Layout";
import Button3D from "../components/Button3D";
import { RiskBadge, StatusBadge } from "../components/StatusBadge";
import { apiRequest, formatINR, shortenHash } from "../api";

const RISK_COLORS = {
  Low: "#10B981",
  Medium: "#F59E0B",
  High: "#EF4444",
};

export default function AdminDashboard() {
  const [overview, setOverview] = useState(null);
  const [members, setMembers] = useState([]);
  const [membersTotal, setMembersTotal] = useState(0);
  const [memberSearch, setMemberSearch] = useState("");
  const [page, setPage] = useState(0);
  const [loans, setLoans] = useState([]);
  const [loading, setLoading] = useState(true);

  const pageSize = 25;

  const loadOverviewAndLoans = async () => {
    try {
      const [ov, ln] = await Promise.all([
        apiRequest("/admin/overview"),
        apiRequest("/loans?limit=100"),
      ]);
      setOverview(ov);
      setLoans(ln.loans || []);
    } finally {
      setLoading(false);
    }
  };

  const loadMembers = async (searchVal = memberSearch, pageVal = page) => {
    const res = await apiRequest(
      `/admin/members?search=${encodeURIComponent(searchVal)}&limit=${pageSize}&offset=${
        pageVal * pageSize
      }`
    );
    setMembers(res.members || []);
    setMembersTotal(res.total || 0);
  };

  useEffect(() => {
    loadOverviewAndLoans();
  }, []);

  useEffect(() => {
    loadMembers(memberSearch, page);
  }, [page]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setPage(0);
    loadMembers(memberSearch, 0);
  };

  const kpis = overview?.kpis || {};
  const pieData = (overview?.riskDistribution || []).map((r) => ({
    name: `${r.risk_level} Risk`,
    level: r.risk_level,
    value: r.count,
  }));
  const activity = overview?.recentActivity || [];

  return (
    <Layout
      title="Platform Administration & Telemetry"
      subtitle="500+ Member Directory, Portfolio Risk Analytics & Live Audit Stream"
    >
      {/* Top KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <div className="enterprise-card rounded-2xl p-4 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-400">Total Members</div>
            <div className="text-2xl font-bold text-white mt-1">
              {kpis.totalMembers || 0}
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-blue-500/15 border border-blue-500/30 flex items-center justify-center">
            <Users className="w-5 h-5 text-blue-400" />
          </div>
        </div>

        <div className="enterprise-card rounded-2xl p-4 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-400">Total Applications</div>
            <div className="text-2xl font-bold text-white mt-1">
              {kpis.totalApplications || 0}
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
            <FileSpreadsheet className="w-5 h-5 text-emerald-400" />
          </div>
        </div>

        <div className="enterprise-card rounded-2xl p-4 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-400">Disbursed Capital</div>
            <div className="text-xl font-bold text-emerald-300 mt-1">
              {formatINR(kpis.totalDisbursedVolume || 0)}
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
            <ShieldCheck className="w-5 h-5 text-emerald-400" />
          </div>
        </div>

        <div className="enterprise-card rounded-2xl p-4 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-400">IPFS Documents</div>
            <div className="text-2xl font-bold text-blue-300 mt-1">
              {kpis.ipfsDocumentsCount || 0}
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-blue-500/15 border border-blue-500/30 flex items-center justify-center">
            <Activity className="w-5 h-5 text-blue-400" />
          </div>
        </div>
      </div>

      {/* Risk Distribution Pie Chart + System Activity Log */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mb-6">
        <div className="lg:col-span-5 enterprise-card rounded-2xl p-5">
          <h3 className="text-sm font-bold text-white mb-1">
            AI Risk Distribution (Low / Medium / High)
          </h3>
          <p className="text-xs text-slate-400 mb-3">
            Across all synthetic loan applications
          </p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={pieData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={55}
                  outerRadius={88}
                  paddingAngle={4}
                >
                  {pieData.map((entry, idx) => (
                    <Cell
                      key={`pie-${idx}`}
                      fill={RISK_COLORS[entry.level] || "#3B82F6"}
                    />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0F172A",
                    borderColor: "rgba(255,255,255,0.12)",
                    borderRadius: "10px",
                    fontSize: "12px",
                  }}
                />
                <Legend wrapperStyle={{ fontSize: "12px" }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-7 enterprise-card rounded-2xl p-5 flex flex-col h-[340px]">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Activity className="w-4 h-4 text-blue-400" />
              System Activity Log
            </h3>
            <Button3D variant="slate" size="sm" onClick={loadOverviewAndLoans}>
              Refresh
            </Button3D>
          </div>
          <div className="flex-1 overflow-y-auto space-y-2 pr-1">
            {activity.length === 0 ? (
              <div className="text-center py-8 text-xs text-slate-500">
                No runtime activity logged yet. Perform logins or loan actions to
                see live telemetry.
              </div>
            ) : (
              activity.map((log) => (
                <div
                  key={log.id}
                  className="p-2.5 rounded-xl bg-[#0B1120] border border-white/5 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-blue-300">
                        {log.action}
                      </span>
                      <span className="text-slate-400">
                        by {log.actor_id} ({log.actor_role})
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      Target: {log.target_id || "—"} • {log.details}
                    </div>
                  </div>
                  <div className="text-right shrink-0 text-[10px] font-mono text-slate-400">
                    {log.tx_hash ? `Tx ${shortenHash(log.tx_hash, 6, 4)}` : ""}
                    <div>{new Date(log.created_at).toLocaleTimeString()}</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Searchable 500-Member Directory */}
      <div className="enterprise-card rounded-2xl p-5 mb-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-sm font-bold text-white">
              Verified Member Directory ({membersTotal} records)
            </h3>
            <p className="text-xs text-slate-400">
              Includes Ethereum wallet mappings, masked KYC IDs &amp; CIBIL tiers
            </p>
          </div>

          <form onSubmit={handleSearchSubmit} className="flex gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                placeholder="Search name, MBR ID, city, PAN..."
                className="pl-8 pr-3 py-2 rounded-xl bg-[#0B1120] border border-white/10 text-xs text-white w-64"
              />
            </div>
            <Button3D type="submit" variant="primary" size="sm">
              Search
            </Button3D>
          </form>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/10 text-slate-400">
                <th className="py-2.5 pr-3">Member ID</th>
                <th className="py-2.5 pr-3">Full Name</th>
                <th className="py-2.5 pr-3">Location</th>
                <th className="py-2.5 pr-3">Employment</th>
                <th className="py-2.5 pr-3">Annual Income</th>
                <th className="py-2.5 pr-3">CIBIL</th>
                <th className="py-2.5">Wallet Address</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {members.map((m) => (
                <tr key={m.member_id} className="hover:bg-white/[0.02]">
                  <td className="py-2.5 pr-3 font-mono font-bold text-white">
                    {m.member_id}
                  </td>
                  <td className="py-2.5 pr-3 text-slate-200">{m.full_name}</td>
                  <td className="py-2.5 pr-3 text-slate-400">
                    {m.city}, {m.state}
                  </td>
                  <td className="py-2.5 pr-3 text-slate-300">
                    {m.employment_type} ({m.employment_years}y)
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-slate-200">
                    {formatINR(m.annual_income)}
                  </td>
                  <td className="py-2.5 pr-3">
                    <span className="font-mono font-semibold text-blue-300">
                      {m.cibil_score || "—"}
                    </span>{" "}
                    <span className="text-slate-500">
                      ({m.score_category || "N/A"})
                    </span>
                  </td>
                  <td className="py-2.5 font-mono text-[11px] text-slate-400">
                    {shortenHash(m.wallet_address, 8, 6)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-4 flex items-center justify-between text-xs text-slate-400">
          <span>
            Page {page + 1} of {Math.max(1, Math.ceil(membersTotal / pageSize))}
          </span>
          <div className="flex gap-2">
            <Button3D
              variant="slate"
              size="sm"
              disabled={page === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              Prev
            </Button3D>
            <Button3D
              variant="slate"
              size="sm"
              disabled={(page + 1) * pageSize >= membersTotal}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
              <ChevronRight className="w-3.5 h-3.5" />
            </Button3D>
          </div>
        </div>
      </div>

      {/* All Loans Overview */}
      <div className="enterprise-card rounded-2xl p-5">
        <h3 className="text-sm font-bold text-white mb-4">
          All Loans Overview (Latest {loans.length})
        </h3>
        <div className="overflow-x-auto max-h-96 overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/10 text-slate-400">
                <th className="py-2 pr-3">App ID</th>
                <th className="py-2 pr-3">Applicant</th>
                <th className="py-2 pr-3">Purpose</th>
                <th className="py-2 pr-3">Amount</th>
                <th className="py-2 pr-3">AI Risk</th>
                <th className="py-2 pr-3">Decision</th>
                <th className="py-2">Ledger Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {loading ? (
                <tr>
                  <td colSpan="7" className="py-6 text-center text-slate-400">
                    Loading loans...
                  </td>
                </tr>
              ) : (
                loans.map((l) => (
                  <tr key={l.application_id} className="hover:bg-white/[0.02]">
                    <td className="py-2 pr-3 font-mono text-white">
                      {l.application_id}
                    </td>
                    <td className="py-2 pr-3 text-slate-200">
                      {l.applicant_name}
                    </td>
                    <td className="py-2 pr-3 text-slate-400">
                      {l.loan_purpose}
                    </td>
                    <td className="py-2 pr-3 font-mono text-slate-200">
                      {formatINR(l.requested_amount)}
                    </td>
                    <td className="py-2 pr-3">
                      <RiskBadge level={l.risk_level} />
                    </td>
                    <td className="py-2 pr-3 text-slate-300">
                      {l.final_decision}
                    </td>
                    <td className="py-2">
                      <StatusBadge status={l.blockchain_status || "Pending"} />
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
