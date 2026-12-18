const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");

const { initDatabase } = require("./database");
const { ensureKeyPair } = require("./services/identity");
const { sanitizeBodyMiddleware } = require("./middleware/auth");
const { getBlockchainStatus } = require("./services/blockchain");

const authRoutes = require("./routes/auth");
const ipfsRoutes = require("./routes/ipfs");
const { router: loanRoutes } = require("./routes/loans");
const blockchainRoutes = require("./routes/blockchain");
const adminRoutes = require("./routes/admin");

const PORT = process.env.PORT || 5000;
const app = express();
app.set("trust proxy", 1);

// Security headers (allow embedding PDFs from same/frontend origins)
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
    contentSecurityPolicy: false,
  })
);

app.use(
  cors({
    origin: true,
    credentials: true,
  })
);

app.use(express.json({ limit: "2mb" }));
app.use(sanitizeBodyMiddleware);

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many authentication requests, please try again shortly." },
});

app.use("/api/auth", authLimiter, authRoutes);
app.use("/api/ipfs", ipfsRoutes);
app.use("/api/loans", loanRoutes);
app.use("/api/blockchain", blockchainRoutes);
app.use("/api/admin", adminRoutes);

app.get("/api/health", async (_req, res) => {
  const blockchain = await getBlockchainStatus();
  res.json({
    status: "ok",
    service: "finchain-forge-backend",
    blockchain,
    timestamp: new Date().toISOString(),
  });
});

app.use((err, _req, res, _next) => {
  console.error("Unhandled error:", err);
  res.status(err.status || 500).json({
    error: err.message || "Internal server error",
  });
});

let initPromise = null;

function ensureInitialized() {
  if (!initPromise) {
    initPromise = (async () => {
      ensureKeyPair();
      await initDatabase();
    })();
  }
  return initPromise;
}

if (require.main === module) {
  ensureInitialized()
    .then(() => {
      app.listen(PORT, () => {
        console.log(`FinChain Forge Backend listening on http://localhost:${PORT}`);
      });
    })
    .catch((err) => {
      console.error("Failed to start backend:", err);
      process.exit(1);
    });
}

module.exports = { app, ensureInitialized };
