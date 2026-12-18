const express = require("express");
const multer = require("multer");
const { dbRun, dbAll, dbGet, logActivity } = require("../database");
const { authenticateToken } = require("../middleware/auth");
const { storeBuffer, retrieveByCid, computeCid } = require("../services/ipfs");

const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

// POST /api/ipfs/upload
router.post(
  "/upload",
  authenticateToken,
  upload.single("file"),
  async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: "No file uploaded" });
      }
      const docType = req.body?.docType || "SUPPORTING_DOCUMENT";
      const loanId = req.body?.loanId || null;
      const memberId =
        req.user.role === "borrower"
          ? req.user.id
          : req.body?.memberId || req.user.id;

      const meta = storeBuffer(req.file.buffer, {
        filename: req.file.originalname,
        mimeType: req.file.mimetype,
        docType,
        memberId,
        loanId,
      });

      await dbRun(
        `INSERT OR REPLACE INTO ipfs_documents
         (cid, filename, mime_type, size_bytes, doc_type, member_id, loan_id, uploaded_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          meta.cid,
          meta.filename,
          meta.mimeType,
          meta.sizeBytes,
          meta.docType,
          meta.memberId,
          meta.loanId,
          meta.uploadedAt,
        ]
      );

      await logActivity({
        actorId: req.user.id,
        actorRole: req.user.role,
        action: "IPFS_UPLOAD",
        targetId: meta.cid,
        details: { filename: meta.filename, loanId, docType },
      });

      res.status(201).json(meta);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }
);

// GET /api/ipfs/documents
router.get("/documents", authenticateToken, async (req, res) => {
  try {
    let docs;
    if (req.user.role === "borrower") {
      docs = await dbAll(
        "SELECT * FROM ipfs_documents WHERE member_id = ? ORDER BY uploaded_at DESC",
        [req.user.id]
      );
    } else if (req.query.memberId) {
      docs = await dbAll(
        "SELECT * FROM ipfs_documents WHERE member_id = ? ORDER BY uploaded_at DESC",
        [req.query.memberId]
      );
    } else if (req.query.loanId) {
      docs = await dbAll(
        "SELECT * FROM ipfs_documents WHERE loan_id = ? ORDER BY uploaded_at DESC",
        [req.query.loanId]
      );
    } else {
      docs = await dbAll(
        "SELECT * FROM ipfs_documents ORDER BY uploaded_at DESC LIMIT 100"
      );
    }
    res.json({ documents: docs });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/ipfs/verify/:cid
router.get("/verify/:cid", async (req, res) => {
  try {
    const { cid } = req.params;
    const found = retrieveByCid(cid);
    if (!found) {
      return res.status(404).json({
        exists: false,
        cid,
        integrityValid: false,
        error: "CID not found in local IPFS storage",
      });
    }
    const dbRecord = await dbGet("SELECT * FROM ipfs_documents WHERE cid = ?", [
      cid,
    ]);
    res.json({
      exists: true,
      cid,
      integrityValid: found.integrityValid,
      actualSha256: found.actualSha256,
      meta: dbRecord || found.meta,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/ipfs/retrieve/:cid
router.get("/retrieve/:cid", async (req, res) => {
  try {
    const { cid } = req.params;
    const found = retrieveByCid(cid);
    if (!found) {
      return res.status(404).json({ error: "Document CID not found in IPFS storage" });
    }
    const safeFilename = (found.meta.filename || `${cid}.pdf`).replace(
      /[^a-zA-Z0-9._-]/g,
      "_"
    );
    res.setHeader("Content-Type", found.meta.mimeType || "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `inline; filename="${safeFilename}"`
    );
    res.setHeader(
      "X-IPFS-Integrity",
      found.integrityValid ? "VERIFIED" : "TAMPERED"
    );
    res.setHeader("X-IPFS-SHA256", computeCid(found.buffer));
    res.send(found.buffer);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
