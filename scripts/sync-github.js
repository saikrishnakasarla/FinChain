const { execSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const REPO_URL = "https://github.com/saikrishnakasarla/FinChain.git";

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDir(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function main() {
  const hasFrontend = fs.existsSync(path.join(ROOT, "frontend", "package.json"));
  const hasBackend = fs.existsSync(path.join(ROOT, "backend", "server.js"));
  const hasData = fs.existsSync(path.join(ROOT, "data", "01_members.csv"));

  if (hasFrontend && hasBackend && hasData) {
    console.log("Workspace directories already present.");
    return;
  }

  const tmpClone = path.join(ROOT, "_gh_sync");
  fs.rmSync(tmpClone, { recursive: true, force: true });
  console.log(`Syncing project directories from ${REPO_URL}...`);
  execSync(`git clone --depth 1 ${REPO_URL} "${tmpClone}"`, {
    stdio: "inherit",
  });

  for (const dir of ["backend", "data", "frontend"]) {
    const src = path.join(tmpClone, dir);
    const dest = path.join(ROOT, dir);
    if (fs.existsSync(src) && !fs.existsSync(dest)) {
      copyDir(src, dest);
      console.log(`Synced ${dir}/`);
    }
  }

  fs.rmSync(tmpClone, { recursive: true, force: true });
}

main();
