#!/usr/bin/env bash
set -e

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
echo "=== Starting FinChain Forge 2K26 ==="

# 1. Start Hardhat local EVM node on port 8545
echo "[1/5] Starting Hardhat local node (port 8545)..."
(cd "$ROOT_DIR/contracts" && npx hardhat node) &
HARDHAT_PID=$!

# Wait for Hardhat node to listen
sleep 5

# 2. Deploy LoanPlatform smart contract
echo "[2/5] Deploying LoanPlatform.sol to localhost..."
(cd "$ROOT_DIR/contracts" && npx hardhat run scripts/deploy.js --network localhost)

# 3. Start Python FastAPI ML Service on port 8000
echo "[3/5] Starting Explainable AI ML Service (port 8000)..."
if [ -x "$ROOT_DIR/ml-service/.venv/bin/python" ]; then
  PY_BIN="$ROOT_DIR/ml-service/.venv/bin/python"
elif [ -x "$ROOT_DIR/ml-service/.venv/Scripts/python.exe" ]; then
  PY_BIN="$ROOT_DIR/ml-service/.venv/Scripts/python.exe"
else
  PY_BIN="python3"
fi
(cd "$ROOT_DIR/ml-service" && "$PY_BIN" predict_api.py) &
ML_PID=$!

# 4. Start Express Backend on port 5000
echo "[4/5] Starting Cybersecurity-Hardened Express Backend (port 5000)..."
(cd "$ROOT_DIR/backend" && node server.js) &
BACKEND_PID=$!

# 5. Start React + Vite Frontend on port 5173
echo "[5/5] Starting React Frontend (port 5173)..."
(cd "$ROOT_DIR/frontend" && npm run dev) &
FRONTEND_PID=$!

echo ""
echo "FinChain Forge 2K26 is running:"
echo "  Frontend:   http://localhost:5173"
echo "  Backend:    http://localhost:5000"
echo "  ML API:     http://localhost:8000/docs"
echo "  Blockchain: http://127.0.0.1:8545"
echo "Press Ctrl+C to stop all services."

trap "kill $HARDHAT_PID $ML_PID $BACKEND_PID $FRONTEND_PID 2>/dev/null || true" EXIT
wait
