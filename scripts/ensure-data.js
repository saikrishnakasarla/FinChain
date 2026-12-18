const fs = require("fs");
const path = require("path");

const DATA_DIR = path.resolve(__dirname, "../data");
const RAW_BASE =
  "https://raw.githubusercontent.com/saikrishnakasarla/FinChain/main/data";
const FILES = [
  "01_members.csv",
  "02_cibil_scores.csv",
  "03_transaction_history.csv",
  "04_loan_history.csv",
  "05_loan_applications.csv",
];

async function main() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  for (const file of FILES) {
    const dest = path.join(DATA_DIR, file);
    if (fs.existsSync(dest) && fs.statSync(dest).size > 0) {
      continue;
    }
    console.log(`Fetching ${file} from GitHub...`);
    const res = await fetch(`${RAW_BASE}/${file}`);
    if (!res.ok) {
      throw new Error(`Failed to fetch ${file}: ${res.status}`);
    }
    const text = await res.text();
    fs.writeFileSync(dest, text, "utf-8");
  }
  console.log("All 5 synthetic CSV datasets ready.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
