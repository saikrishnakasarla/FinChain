# FinChain Forge 2K26 — AI-Powered Smart Lending & Financial Trust Platform

> **HACKATHON DEMO DISCLAIMER:** All data is synthetic. No real identities, financial records, or transactions are used. AI risk scores and SHAP explanations are for demonstration only, not real credit decisions.

FinChain Forge 2K26 is a zero-budget, 100% locally runnable institutional prototype combining:
- **Hardhat EVM Smart Contract (`LoanPlatform.sol`)**: Strict Loan State Machine (`Applied -> Approved / Rejected -> Disbursed -> Repaid`), Checks-Effects-Interactions pattern, Role-Based Access Control (`onlyLender`, `onlyAuthorized`), and an append-only tamper-evident audit timeline.
- **Explainable AI Service (`ml-service/`)**: FastAPI + scikit-learn `RandomForestClassifier` trained on 15 financial features (strictly excluding `gender` and `age`) with live `shap.TreeExplainer` attributions.
- **Cybersecurity-Hardened Express Backend (`backend/`)**: SQLite seeded from 5 synthetic CSV datasets, RSA-2048 Verifiable Credentials, JWT + bcryptjs RBAC, `helmet`, `express-rate-limit`, PDFKit loan agreement/KYC generation, and content-addressed local IPFS (`ipfs_storage/{sha256_cid}`).
- **3D Enterprise Fintech Frontend (`frontend/`)**: Dark-mode React 18 + Tailwind CSS + Recharts + Lucide UI featuring tactile `<Button3D />` controls and dedicated dashboards for **Borrower**, **Lender**, **Admin**, and **Auditor**.

---

## Architecture Diagram

```mermaid
flowchart LR
    UI["React 18 + Vite UI (:5173)"] -->|"JWT + REST (/api/*)"| API["Express Backend (:5000)"]
    API -->|"POST /predict"| ML["FastAPI + RandomForest + SHAP (:8000)"]
    API -->|"Ethers.js v6"| EVM["Hardhat Local EVM Node (:8545)\nLoanPlatform.sol"]
    API -->|"Read / Write"| DB[("SQLite finchain.db\n5 Seeded CSV Datasets")]
    API -->|"SHA-256 CID"| IPFS[("Simulated IPFS\nipfs_storage/")]
    API -->|"RSA-2048 Sign/Verify"| VC["Verifiable Credentials"]
```

---

## Project Structure

```text
finchain-forge/
├── data/                        # 5 synthetic CSV datasets (members, CIBIL, tx, loan history, applications)
├── contracts/                   # Hardhat + Solidity ^0.8.20 (LoanPlatform.sol, deploy.js, tests)
├── ml-service/                  # Python FastAPI + RandomForest + SHAP TreeExplainer
├── backend/                     # Node.js + Express + SQLite + RSA-2048 + PDFKit + Local IPFS
├── frontend/                    # React 18 + Vite + Tailwind CSS + Recharts
├── start.bat                    # Windows 1-click multi-terminal launcher
└── start.sh                     # Linux / macOS / Git Bash launcher
```

---

## Quick Start (100% Local & Free)

Repository: https://github.com/saikrishnakasarla/FinChain

```bash
git clone https://github.com/saikrishnakasarla/FinChain.git && cd FinChain
```

> **Note on Generated Artifacts:** `backend/contract-config.json` and `ml-service/risk_model.joblib` (model artifact) are excluded from Git and automatically regenerated when running `deploy.js` / `start.sh` / `start.bat` and `python train_model.py`.

### Windows
Double-click or run from `finchain-forge/`:
```bat
start.bat
```

### Linux / macOS / Git Bash
```bash
chmod +x start.sh
./start.sh
```

### Manual Setup (Step-by-Step)
1. **Smart Contracts:**
   ```bash
   cd contracts && npm install && npx hardhat compile && npx hardhat test
   npx hardhat node
   # In another terminal:
   npx hardhat run scripts/deploy.js --network localhost
   ```
2. **Explainable AI Service:**
   ```bash
   cd ml-service
   python train_model.py
   python predict_api.py
   ```
3. **Express Backend:**
   ```bash
   cd backend && npm install && node server.js
   ```
4. **React Frontend:**
   ```bash
   cd frontend && npm install && npm run dev
   ```

Open **http://localhost:5173** in your browser.

---

## Demo Test Credentials (1-Click Quick-Login Available in UI)

| Role | Identifier / Email | Secret / Password |
| :--- | :--- | :--- |
| **Borrower (`MBR-0001`)** | Masked Aadhaar `XXXX-XXXX-2685` | Masked PAN `QAHFT1769V` |
| **Lender** | `lender@demo.finchain.io` | `Lender@123` |
| **Admin** | `admin@demo.finchain.io` | `Admin@123` |
| **Auditor** | `auditor@demo.finchain.io` | `Auditor@123` |

---

## AI / ML Model Details

- **Model:** `RandomForestClassifier` (`n_estimators=250`, `max_depth=10`, `class_weight="balanced"`)
- **Dataset:** `../data/05_loan_applications.csv` (339 rows, 80/20 stratified train/test split)
- **Test Accuracy:** `80.88%` (stored in `ml-service/model_metrics.json`)
- **Protected Attributes Excluded:** `gender`, `age`
- **Features Used (15):** `annual_income`, `employment_years`, `existing_emi`, `emi_to_income_ratio`, `loan_to_income_ratio`, `disposable_after_emi`, `cibil_score`, `past_defaults`, `debt_to_income_ratio`, `credit_utilization`, `avg_6m_balance`, `savings_rate_6m`, `bounced_cheques_6m`, `requested_amount`, `requested_tenure_months`
- **Explainability:** `shap.TreeExplainer` computes per-feature positive/negative contributions on every `POST /predict` call.
