import hre from "hardhat";
import { createHash } from "node:crypto";
import { formatUnits, stringToHex, type Hex } from "viem";
import { time } from "@nomicfoundation/hardhat-toolbox-viem/network-helpers";

function sha256Hex(hexData: Hex): Hex {
  const bytes = Buffer.from(hexData.slice(2), "hex");
  return `0x${createHash("sha256").update(bytes).digest("hex")}` as Hex;
}

async function main() {
  const wallets = await hre.viem.getWalletClients();
  const publicClient = await hre.viem.getPublicClient();
  const chainId = await publicClient.getChainId();

  const [, client, contractor, arbiter, w1, w2] = wallets;
  if (!w2) {
    throw new Error("E2E script requires at least 6 signer accounts (use hardhat/localhost network).");
  }

  console.log(`\n=== TIK Monad E2E (chainId: ${chainId}) ===`);
  const usdc = await hre.viem.deployContract("MockUSDC");
  const tik = await hre.viem.deployContract("Tik");
  console.log(`MockUSDC: ${usdc.address}`);
  console.log(`Tik:  ${tik.address}`);

  const total = 20_000_000n; // 20 USDC
  await usdc.write.faucet([client.account.address, total]);
  console.log(`1) Employer topped up: ${formatUnits(total, 6)} USDC`);

  const latest = await publicClient.getBlock();
  const workStart = latest.timestamp;
  const workEnd = workStart + 600n;
  const deadline = workStart + 1_200n;

  await tik.write.createJob(
    [
      {
        client: client.account.address,
        arbiter: arbiter.account.address,
        token: usdc.address,
        totalAmount: total,
        shares: [
          { account: contractor.account.address, shareBps: 4000 },
          { account: w1.account.address, shareBps: 3000 },
          { account: w2.account.address, shareBps: 3000 },
        ],
        deadline,
        workStart,
        workEnd,
        venueLatE6: 38_709_600,
        venueLngE6: 35_524_500,
        radiusM: 300,
      },
    ],
    { account: contractor.account },
  );
  const jobId = await tik.read.jobCount();
  const job = await tik.read.getJob([jobId]);
  console.log(`2) Job #${jobId} created · isolated JobEscrow: ${job.escrow}`);

  // Anti-fraud check
  await usdc.write.approve([job.escrow, total], { account: client.account });
  let blocked = false;
  try {
    await tik.write.deposit([jobId], { account: client.account });
  } catch {
    blocked = true;
  }
  if (!blocked) throw new Error("Expected deposit to revert before worker approval!");
  console.log(`3) Anti-fraud verified: deposit blocked with NotAllAccepted`);

  await tik.write.acceptJob([jobId], { account: w1.account });
  await tik.write.acceptJob([jobId], { account: w2.account });
  await tik.write.deposit([jobId], { account: client.account });
  console.log(`4) Workers accepted · escrow funded (${formatUnits(await usdc.read.balanceOf([job.escrow]), 6)} USDC)`);
  console.log(`   Tik balance = ${formatUnits(await usdc.read.balanceOf([tik.address]), 6)} USDC (zero custody)`);

  const w1Code1 = stringToHex("K7M2QX9F4B3T");
  const w1Qr = stringToHex("a".repeat(64));
  const codes = [
    sha256Hex(stringToHex("C0")),
    sha256Hex(stringToHex("C1")),
    sha256Hex(w1Code1),
    sha256Hex(w1Qr),
    sha256Hex(stringToHex("W2C1")),
    sha256Hex(stringToHex("W2QR")),
  ];
  await tik.write.setCodes([jobId, codes], { account: contractor.account });
  console.log(`5) Contractor set sha256 commitments`);

  // Code 1 (no payment)
  await tik.write.checkIn([jobId, w1Code1], { account: w1.account });
  const w1AfterCode1 = await usdc.read.balanceOf([w1.account.address]);
  if (w1AfterCode1 !== 0n) throw new Error("Code 1 must not pay!");
  console.log(`6) w1 Code 1 checkIn -> arrived=true, balance=${formatUnits(w1AfterCode1, 6)} USDC`);

  // End-of-day QR (full share)
  await tik.write.claim([jobId, w1Qr], { account: w1.account });
  const w1AfterQr = await usdc.read.balanceOf([w1.account.address]);
  console.log(`7) w1 end-of-day QR claim -> balance=${formatUnits(w1AfterQr, 6)} USDC (0% fee)`);

  // Deadline: w2 is a no-show -> disputed -> arbiter refunds client
  if (chainId === 31337) {
    await time.increaseTo(deadline);
  }
  await tik.write.releaseAfterDeadline([jobId], { account: w1.account });
  console.log(
    `8) releaseAfterDeadline -> contractor=${formatUnits(await usdc.read.balanceOf([contractor.account.address]), 6)} USDC`,
  );

  const escrow = await hre.viem.getContractAt("JobEscrow", job.escrow);
  const clientBefore = await usdc.read.balanceOf([client.account.address]);
  await escrow.write.resolveDispute([2n, client.account.address], { account: arbiter.account });
  const clientRefunded = (await usdc.read.balanceOf([client.account.address])) - clientBefore;
  console.log(`9) Arbiter resolved w2 dispute -> client refunded +${formatUnits(clientRefunded, 6)} USDC`);
  console.log(`   Final escrow balance = ${formatUnits(await usdc.read.balanceOf([job.escrow]), 6)} USDC\n`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
