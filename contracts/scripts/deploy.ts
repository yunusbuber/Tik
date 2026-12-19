import hre from "hardhat";
import fs from "node:fs";
import path from "node:path";

async function main() {
  const [deployer] = await hre.viem.getWalletClients();
  const publicClient = await hre.viem.getPublicClient();
  const chainId = await publicClient.getChainId();
  const network = hre.network.name;

  console.log(`Deploying TIK to ${network} (chainId: ${chainId})`);
  console.log(`Deployer: ${deployer.account.address}`);

  const usdc = await hre.viem.deployContract("MockUSDC");
  console.log(`MockUSDC deployed at: ${usdc.address}`);

  const tik = await hre.viem.deployContract("Tik");
  console.log(`Tik deployed at:  ${tik.address}`);

  const deployment = {
    chainId,
    network,
    usdcAddress: usdc.address,
    tikAddress: tik.address,
    deployer: deployer.account.address,
    deployedAt: new Date().toISOString(),
  };

  const outPath = path.resolve(__dirname, "../../frontend/src/lib/deployments.json");
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(deployment, null, 2) + "\n", "utf8");
  console.log(`Wrote deployment manifest -> ${outPath}`);

  if (chainId === 10143) {
    console.log(`MonadVision MockUSDC: https://testnet.monadvision.com/address/${usdc.address}`);
    console.log(`MonadVision Tik:  https://testnet.monadvision.com/address/${tik.address}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
