const fs = require("fs");
const path = require("path");
const hre = require("hardhat");

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  console.log("Deploying LoanPlatform with account:", deployer.address);

  const LoanPlatform = await hre.ethers.getContractFactory("LoanPlatform");
  const loanPlatform = await LoanPlatform.deploy();
  await loanPlatform.waitForDeployment();

  const contractAddress = await loanPlatform.getAddress();
  console.log("LoanPlatform deployed to:", contractAddress);

  const artifact = await hre.artifacts.readArtifact("LoanPlatform");
  const config = {
    contractAddress,
    network: hre.network.name,
    chainId: Number((await hre.ethers.provider.getNetwork()).chainId),
    deployer: deployer.address,
    deployedAt: new Date().toISOString(),
    abi: artifact.abi
  };

  const backendConfigPath = path.resolve(__dirname, "../../backend/contract-config.json");
  fs.mkdirSync(path.dirname(backendConfigPath), { recursive: true });
  fs.writeFileSync(backendConfigPath, JSON.stringify(config, null, 2), "utf-8");
  console.log("Contract config written to:", backendConfigPath);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
