const express = require("express");
const { dbGet, dbAll } = require("../database");
const { authenticateToken, requireRole } = require("../middleware/auth");

const router = express.Router();

// GET /api/admin/overview
router.get(
  "/overview",
  authenticateToken,
  requireRole(["admin", "lender", "auditor"]),
  async (_req, res) => {
    try {
      const membersCount = await dbGet("SELECT COUNT(*) as cnt FROM members");
      const appsSummary = await dbGet(`
        SELECT
          COUNT(*) as total_applications,
          SUM(CASE WHEN final_decision IN ('PENDING', 'MANUAL_REVIEW') OR blockchain_status = 'Applied' THEN 1 ELSE 0 END) as pending_applications,
          SUM(CASE WHEN final_decision IN ('APPROVED', 'APPROVED_WITH_CONDITIONS') OR blockchain_status IN ('Approved', 'Disbursed', 'Repaid') THEN 1 ELSE 0 END) as approved_applications,
          SUM(CASE WHEN final_decision = 'REJECTED' THEN 1 ELSE 0 END) as rejected_applications,
          COALESCE(SUM(CASE WHEN final_decision IN ('APPROVED', 'APPROVED_WITH_CONDITIONS') OR blockchain_status IN ('Disbursed', 'Repaid') THEN requested_amount ELSE 0 END), 0) as total_disbursed_volume,
          COALESCE(SUM(repaid_amount), 0) as total_repaid_volume
        FROM loan_applications
      `);

      const riskDistribution = await dbAll(`
        SELECT risk_level, COUNT(*) as count
        FROM loan_applications
        GROUP BY risk_level
      `);

      const recentActivity = await dbAll(
        "SELECT * FROM activity_logs ORDER BY id DESC LIMIT 40"
      );

      const ipfsCount = await dbGet("SELECT COUNT(*) as cnt FROM ipfs_documents");

      res.json({
        kpis: {
          totalMembers: membersCount?.cnt || 0,
          totalApplications: appsSummary?.total_applications || 0,
          pendingApplications: appsSummary?.pending_applications || 0,
          approvedApplications: appsSummary?.approved_applications || 0,
          rejectedApplications: appsSummary?.rejected_applications || 0,
          totalDisbursedVolume: appsSummary?.total_disbursed_volume || 0,
          totalRepaidVolume: appsSummary?.total_repaid_volume || 0,
          ipfsDocumentsCount: ipfsCount?.cnt || 0,
        },
        riskDistribution,
        recentActivity,
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }
);

// GET /api/admin/members
router.get(
  "/members",
  authenticateToken,
  requireRole(["admin", "lender", "auditor"]),
  async (req, res) => {
    try {
      const { search = "", limit = 50, offset = 0 } = req.query;
      const q = `%${search}%`;
      const where = search
        ? `WHERE m.member_id LIKE ? OR m.full_name LIKE ? OR m.city LIKE ? OR m.state LIKE ? OR m.masked_pan LIKE ?`
        : "";
      const params = search ? [q, q, q, q, q] : [];

      const members = await dbAll(
        `SELECT m.*, c.cibil_score, c.score_category, c.past_defaults, c.debt_to_income_ratio
         FROM members m
         LEFT JOIN cibil_scores c ON m.member_id = c.member_id
         ${where}
         ORDER BY CAST(SUBSTR(m.member_id, 5) AS INTEGER) ASC
         LIMIT ? OFFSET ?`,
        [...params, Number(limit), Number(offset)]
      );

      const totalRow = await dbGet(
        `SELECT COUNT(*) as total FROM members m ${where}`,
        params
      );

      res.json({
        members,
        total: totalRow?.total || members.length,
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }
);

// GET /api/admin/activity
router.get(
  "/activity",
  authenticateToken,
  requireRole(["admin", "auditor", "lender"]),
  async (_req, res) => {
    try {
      const logs = await dbAll(
        "SELECT * FROM activity_logs ORDER BY id DESC LIMIT 100"
      );
      res.json({ logs });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }
);

module.exports = router;
