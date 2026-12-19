import { loadFixture, time } from "@nomicfoundation/hardhat-toolbox-viem/network-helpers";
import { expect } from "chai";
import hre from "hardhat";
import { createHash } from "node:crypto";
import { getAddress, stringToHex, toHex, zeroAddress, type Hex } from "viem";

const CODES = 2;
const CODE_ARRIVAL = 0;
const CODE_FINAL = 1;
const ALERT_REPORTED_ABSENT = 1;
const ALERT_LEFT_AREA = 2;
const TOTAL = 1_000_000n; // 1.000000 USDC (6 decimals)

function makeCode(stakeholderIdx: number, kind: number, tag = 0): Hex {
  return stringToHex(`S${stakeholderIdx}-K${kind}-T${tag}-SECRET`);
}

function sha256Hex(hexData: Hex): Hex {
  const bytes = Buffer.from(hexData.slice(2), "hex");
  return `0x${createHash("sha256").update(bytes).digest("hex")}` as Hex;
}

function buildCommitments(count: number, tag = 0): Hex[] {
  const out: Hex[] = [];
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < CODES; k++) {
      out.push(sha256Hex(makeCode(i, k, tag)));
    }
  }
  return out;
}

describe("EkIsler (Monad EVM)", function () {
  async function deployFixture() {
    const [deployer, client, contractor, arbiter, w1, w2, stranger] = await hre.viem.getWalletClients();
    const publicClient = await hre.viem.getPublicClient();

    const usdc = await hre.viem.deployContract("MockUSDC");
    const ekIsler = await hre.viem.deployContract("EkIsler");

    await usdc.write.faucet([client.account.address, 10_000_000n]);

    const now = BigInt(await time.latest());
    const workStart = now;
    const workEnd = now + 800n;
    const deadline = now + 1_200n;
    const presenceAt = workStart + (workEnd - workStart) / 2n;

    function makeTerms(amount = TOTAL, overrides: Record<string, unknown> = {}) {
      return {
        client: client.account.address,
        arbiter: arbiter.account.address,
        token: usdc.address,
        totalAmount: amount,
        shares: [
          { account: contractor.account.address, shareBps: 5000 },
          { account: w1.account.address, shareBps: 3200 },
          { account: w2.account.address, shareBps: 1800 },
        ],
        deadline,
        workStart,
        workEnd,
        venueLatE6: 38_709_600,
        venueLngE6: 35_524_500,
        radiusM: 300,
        ...overrides,
      };
    }

    async function createApprovedJob(amount = TOTAL) {
      await ekIsler.write.createJob([makeTerms(amount)], { account: contractor.account });
      const jobId = await ekIsler.read.jobCount();
      await ekIsler.write.acceptJob([jobId], { account: w1.account });
      await ekIsler.write.acceptJob([jobId], { account: w2.account });
      return jobId;
    }

    async function createFundedJob(amount = TOTAL) {
      const jobId = await createApprovedJob(amount);
      const job = await ekIsler.read.getJob([jobId]);
      await usdc.write.approve([job.escrow, amount], { account: client.account });
      await ekIsler.write.deposit([jobId], { account: client.account });
      await ekIsler.write.setCodes([jobId, buildCommitments(3)], { account: contractor.account });
      return jobId;
    }

    async function escrowAt(address: Hex) {
      return hre.viem.getContractAt("JobEscrow", address);
    }

    return {
      deployer,
      client,
      contractor,
      arbiter,
      w1,
      w2,
      stranger,
      publicClient,
      usdc,
      ekIsler,
      workStart,
      workEnd,
      deadline,
      presenceAt,
      makeTerms,
      createApprovedJob,
      createFundedJob,
      escrowAt,
    };
  }

  it("creates one isolated JobEscrow milestone per stakeholder", async () => {
    const f = await loadFixture(deployFixture);
    await f.ekIsler.write.createJob([f.makeTerms()], { account: f.contractor.account });
    const jobId = await f.ekIsler.read.jobCount();
    const job = await f.ekIsler.read.getJob([jobId]);
    const escrow = await f.escrowAt(job.escrow);
    const milestones = await escrow.read.getMilestones();

    expect(milestones.length).to.equal(3);
    expect(getAddress(await escrow.read.controller())).to.equal(getAddress(f.ekIsler.address));
    expect(getAddress(await escrow.read.client())).to.equal(getAddress(f.client.account.address));
    expect(getAddress(await escrow.read.arbiter())).to.equal(getAddress(f.arbiter.account.address));
    expect(milestones[0].amount).to.equal(500_000n);
    expect(getAddress(milestones[0].receiver)).to.equal(getAddress(f.contractor.account.address));
    expect(milestones[1].amount).to.equal(320_000n);
    expect(getAddress(milestones[1].receiver)).to.equal(getAddress(f.w1.account.address));
    expect(milestones[2].amount).to.equal(180_000n);
    expect(getAddress(milestones[2].receiver)).to.equal(getAddress(f.w2.account.address));
  });

  it("anti-fraud: deposit reverts until every worker accepts their own share", async () => {
    const f = await loadFixture(deployFixture);
    await f.ekIsler.write.createJob([f.makeTerms()], { account: f.contractor.account });
    const jobId = await f.ekIsler.read.jobCount();
    const job = await f.ekIsler.read.getJob([jobId]);
    expect(job.status).to.equal(0); // PendingApproval

    await f.usdc.write.approve([job.escrow, TOTAL], { account: f.client.account });
    await expect(f.ekIsler.write.deposit([jobId], { account: f.client.account })).to.be.rejectedWith("NotAllAccepted");

    await f.ekIsler.write.acceptJob([jobId], { account: f.w1.account });
    expect((await f.ekIsler.read.getJob([jobId])).status).to.equal(0);
    await expect(f.ekIsler.write.deposit([jobId], { account: f.client.account })).to.be.rejectedWith("NotAllAccepted");

    await f.ekIsler.write.acceptJob([jobId], { account: f.w2.account });
    expect((await f.ekIsler.read.getJob([jobId])).status).to.equal(1); // Approved

    await f.ekIsler.write.deposit([jobId], { account: f.client.account });
    expect((await f.ekIsler.read.getJob([jobId])).status).to.equal(2); // Funded
    expect(await f.usdc.read.balanceOf([job.escrow])).to.equal(TOTAL);
    expect(await f.usdc.read.balanceOf([f.ekIsler.address])).to.equal(0n);
  });

  it("stranger cannot accept and contractor cannot accept for workers", async () => {
    const f = await loadFixture(deployFixture);
    await f.ekIsler.write.createJob([f.makeTerms()], { account: f.contractor.account });
    const jobId = await f.ekIsler.read.jobCount();

    await expect(f.ekIsler.write.acceptJob([jobId], { account: f.stranger.account })).to.be.rejectedWith("NotStakeholder");
    // Contractor already marked accepted; calling acceptJob again doesn't affect workers
    await f.ekIsler.write.acceptJob([jobId], { account: f.contractor.account });
    expect((await f.ekIsler.read.getJob([jobId])).status).to.equal(0);
  });

  it("happy path pays everyone atomically in ONE transaction with 0% fee", async () => {
    const f = await loadFixture(deployFixture);
    const jobId = await f.createFundedJob();
    const job = await f.ekIsler.read.getJob([jobId]);

    expect(await f.usdc.read.balanceOf([job.escrow])).to.equal(TOTAL);
    expect(await f.usdc.read.balanceOf([f.ekIsler.address])).to.equal(0n);

    await f.ekIsler.write.completeAndSplit([jobId], { account: f.client.account });

    expect(await f.usdc.read.balanceOf([f.contractor.account.address])).to.equal(500_000n);
    expect(await f.usdc.read.balanceOf([f.w1.account.address])).to.equal(320_000n);
    expect(await f.usdc.read.balanceOf([f.w2.account.address])).to.equal(180_000n);
    expect(await f.usdc.read.balanceOf([job.escrow])).to.equal(0n);
    expect((await f.ekIsler.read.getJob([jobId])).status).to.equal(3); // Completed
  });

  it("Code 1 proves arrival without moving money and rejects replay", async () => {
    const f = await loadFixture(deployFixture);
    const jobId = await f.createFundedJob();

    await f.ekIsler.write.checkIn([jobId, makeCode(1, CODE_ARRIVAL)], { account: f.w1.account });
    const job = await f.ekIsler.read.getJob([jobId]);
    expect(job.stakeholders[1].arrived).to.equal(true);
    expect(job.stakeholders[1].released).to.equal(false);
    expect(job.stakeholders[1].paid).to.equal(0n);
    expect(await f.usdc.read.balanceOf([f.w1.account.address])).to.equal(0n);

    await expect(f.ekIsler.write.checkIn([jobId, makeCode(1, CODE_ARRIVAL)], { account: f.w1.account })).to.be.rejectedWith(
      "AlreadyArrived",
    );
  });

  it("End-of-day QR releases full share once and prevents double payment on close", async () => {
    const f = await loadFixture(deployFixture);
    const jobId = await f.createFundedJob();

    await f.ekIsler.write.checkIn([jobId, makeCode(1, CODE_ARRIVAL)], { account: f.w1.account });
    await f.ekIsler.write.claim([jobId, makeCode(1, CODE_FINAL)], { account: f.w1.account });

    expect(await f.usdc.read.balanceOf([f.w1.account.address])).to.equal(320_000n);
    await expect(f.ekIsler.write.claim([jobId, makeCode(1, CODE_FINAL)], { account: f.w1.account })).to.be.rejectedWith(
      "AlreadyReleased",
    );

    await f.ekIsler.write.completeAndSplit([jobId], { account: f.client.account });
    expect(await f.usdc.read.balanceOf([f.w1.account.address])).to.equal(320_000n);
    expect(await f.usdc.read.balanceOf([f.contractor.account.address])).to.equal(500_000n);
    expect(await f.usdc.read.balanceOf([f.w2.account.address])).to.equal(180_000n);
  });

  it("End-of-day QR alone also marks worker arrived", async () => {
    const f = await loadFixture(deployFixture);
    const jobId = await f.createFundedJob();

    await f.ekIsler.write.claim([jobId, makeCode(2, CODE_FINAL)], { account: f.w2.account });
    const w2 = (await f.ekIsler.read.getJob([jobId])).stakeholders[2];
    expect(w2.arrived).to.equal(true);
    expect(w2.released).to.equal(true);
    expect(await f.usdc.read.balanceOf([f.w2.account.address])).to.equal(180_000n);
  });

  it("rejects wrong, foreign, or swapped codes", async () => {
    const f = await loadFixture(deployFixture);
    const jobId = await f.createFundedJob();

    await expect(f.ekIsler.write.checkIn([jobId, stringToHex("WRONG")], { account: f.w1.account })).to.be.rejectedWith(
      "InvalidCode",
    );
    await expect(
      f.ekIsler.write.checkIn([jobId, makeCode(2, CODE_ARRIVAL)], { account: f.w1.account }),
    ).to.be.rejectedWith("InvalidCode");
    await expect(f.ekIsler.write.checkIn([jobId, makeCode(1, CODE_FINAL)], { account: f.w1.account })).to.be.rejectedWith(
      "InvalidCode",
    );
    await expect(f.ekIsler.write.claim([jobId, makeCode(1, CODE_ARRIVAL)], { account: f.w1.account })).to.be.rejectedWith(
      "InvalidCode",
    );
  });

  it("codes must be set by contractor and support safe rotation without touching paid shares", async () => {
    const f = await loadFixture(deployFixture);
    const jobId = await f.createApprovedJob();
    const job = await f.ekIsler.read.getJob([jobId]);
    await f.usdc.write.approve([job.escrow, TOTAL], { account: f.client.account });
    await f.ekIsler.write.deposit([jobId], { account: f.client.account });

    await expect(
      f.ekIsler.write.checkIn([jobId, makeCode(1, CODE_ARRIVAL)], { account: f.w1.account }),
    ).to.be.rejectedWith("CodesNotSet");

    // Non-contractor cannot set codes
    await expect(
      f.ekIsler.write.setCodes([jobId, buildCommitments(3)], { account: f.client.account }),
    ).to.be.rejectedWith("Unauthorized");

    // Wrong length rejected
    await expect(
      f.ekIsler.write.setCodes([jobId, buildCommitments(3).slice(0, 5)], { account: f.contractor.account }),
    ).to.be.rejectedWith("InvalidCommitments");

    // Set initial codes & pay w1
    await f.ekIsler.write.setCodes([jobId, buildCommitments(3, 0)], { account: f.contractor.account });
    await f.ekIsler.write.claim([jobId, makeCode(1, CODE_FINAL, 0)], { account: f.w1.account });

    // Contractor switches device & rotates codes
    await f.ekIsler.write.setCodes([jobId, buildCommitments(3, 9)], { account: f.contractor.account });
    await expect(
      f.ekIsler.write.checkIn([jobId, makeCode(2, CODE_ARRIVAL, 0)], { account: f.w2.account }),
    ).to.be.rejectedWith("InvalidCode");
    await f.ekIsler.write.checkIn([jobId, makeCode(2, CODE_ARRIVAL, 9)], { account: f.w2.account });
    expect((await f.ekIsler.read.getJob([jobId])).stakeholders[2].arrived).to.equal(true);
    expect(await f.usdc.read.balanceOf([f.w1.account.address])).to.equal(320_000n);
  });

  it("Code 2 roll call enforces midpoint window, flags only absent workers, and moves no money", async () => {
    const f = await loadFixture(deployFixture);
    const jobId = await f.createFundedJob();
    await f.ekIsler.write.checkIn([jobId, makeCode(1, CODE_ARRIVAL)], { account: f.w1.account });
    await f.ekIsler.write.checkIn([jobId, makeCode(2, CODE_ARRIVAL)], { account: f.w2.account });

    // Before midpoint -> rejected
    await expect(
      f.ekIsler.write.confirmPresence([jobId, f.w1.account.address, true], { account: f.contractor.account }),
    ).to.be.rejectedWith("PresenceWindowClosed");

    // Open window at midpoint
    await time.increaseTo(f.presenceAt);

    // Rejects stranger & contractor
    await expect(
      f.ekIsler.write.confirmPresenceAll([jobId, [f.stranger.account.address]], { account: f.contractor.account }),
    ).to.be.rejectedWith("NotStakeholder");
    await expect(
      f.ekIsler.write.confirmPresence([jobId, f.contractor.account.address, true], { account: f.contractor.account }),
    ).to.be.rejectedWith("NotStakeholder");

    // Mark w2 absent, w1 present
    await f.ekIsler.write.confirmPresenceAll([jobId, [f.w2.account.address]], { account: f.contractor.account });
    const job = await f.ekIsler.read.getJob([jobId]);
    expect(job.alerts.length).to.equal(1);
    expect(job.alerts[0].kind).to.equal(ALERT_REPORTED_ABSENT);
    expect(getAddress(job.alerts[0].worker)).to.equal(getAddress(f.w2.account.address));
    expect(job.stakeholders[1].checks).to.equal(1);
    expect(job.stakeholders[2].checks).to.equal(0);
    expect(await f.usdc.read.balanceOf([f.w1.account.address])).to.equal(0n);
    expect(await f.usdc.read.balanceOf([f.w2.account.address])).to.equal(0n);

    // After 15 min window closes -> rejected
    await time.increaseTo(f.presenceAt + 900n);
    await expect(
      f.ekIsler.write.confirmPresence([jobId, f.w1.account.address, true], { account: f.contractor.account }),
    ).to.be.rejectedWith("PresenceWindowClosed");
  });

  it("submitLocation raises alert only outside radius and stores only distance + hash", async () => {
    const f = await loadFixture(deployFixture);
    const jobId = await f.createFundedJob();
    const readingHash = sha256Hex(toHex("38.7096,35.5245,1000,salt"));

    await f.ekIsler.write.submitLocation([jobId, 120, readingHash], { account: f.w1.account });
    expect((await f.ekIsler.read.getJob([jobId])).alerts.length).to.equal(0);

    await f.ekIsler.write.submitLocation([jobId, 850, readingHash], { account: f.w1.account });
    const job = await f.ekIsler.read.getJob([jobId]);
    expect(job.locations.length).to.equal(2);
    expect(job.alerts.length).to.equal(1);
    expect(job.alerts[0].kind).to.equal(ALERT_LEFT_AREA);
    expect(job.alerts[0].distanceM).to.equal(850);
  });

  it("arbiter can confirm arrival on location proof (no payment) or release directly", async () => {
    const f = await loadFixture(deployFixture);
    const jobId = await f.createFundedJob();
    const readingHash = sha256Hex(toHex("proof"));

    await f.ekIsler.write.submitLocation([jobId, 37, readingHash], { account: f.w1.account });
    await f.ekIsler.write.arbiterConfirmArrival([jobId, f.w1.account.address], { account: f.arbiter.account });
    expect((await f.ekIsler.read.getJob([jobId])).stakeholders[1].arrived).to.equal(true);
    expect(await f.usdc.read.balanceOf([f.w1.account.address])).to.equal(0n);

    // Direct release for w2
    await f.ekIsler.write.arbiterRelease([jobId, f.w2.account.address], { account: f.arbiter.account });
    expect(await f.usdc.read.balanceOf([f.w2.account.address])).to.equal(180_000n);

    // Deadline pays w1 (marked arrived by arbiter) and contractor
    await time.increaseTo(f.deadline);
    await f.ekIsler.write.releaseAfterDeadline([jobId], { account: f.stranger.account });
    expect(await f.usdc.read.balanceOf([f.w1.account.address])).to.equal(320_000n);
    expect(await f.usdc.read.balanceOf([f.contractor.account.address])).to.equal(500_000n);
  });

  it("deadline pays arrived workers, disputes no-shows, and arbiter refunds client", async () => {
    const f = await loadFixture(deployFixture);
    const jobId = await f.createFundedJob();
    const jobBefore = await f.ekIsler.read.getJob([jobId]);

    await f.ekIsler.write.checkIn([jobId, makeCode(1, CODE_ARRIVAL)], { account: f.w1.account });
    await expect(f.ekIsler.write.releaseAfterDeadline([jobId], { account: f.stranger.account })).to.be.rejectedWith(
      "DeadlineNotReached",
    );

    await time.increaseTo(f.deadline);
    await f.ekIsler.write.releaseAfterDeadline([jobId], { account: f.stranger.account });

    expect(await f.usdc.read.balanceOf([f.w1.account.address])).to.equal(320_000n);
    expect(await f.usdc.read.balanceOf([f.contractor.account.address])).to.equal(500_000n);
    expect(await f.usdc.read.balanceOf([f.w2.account.address])).to.equal(0n);

    const escrow = await f.escrowAt(jobBefore.escrow);
    const ms = await escrow.read.getMilestones();
    expect(ms[2].disputed).to.equal(true);

    const clientBefore = await f.usdc.read.balanceOf([f.client.account.address]);
    await escrow.write.resolveDispute([2n, f.client.account.address], { account: f.arbiter.account });
    const clientAfter = await f.usdc.read.balanceOf([f.client.account.address]);

    expect(clientAfter - clientBefore).to.equal(180_000n);
    expect(await f.usdc.read.balanceOf([jobBefore.escrow])).to.equal(0n);
  });

  it("mutual refund requires both client and contractor and preserves paid shares", async () => {
    const f = await loadFixture(deployFixture);
    const jobId = await f.createFundedJob();
    await f.ekIsler.write.claim([jobId, makeCode(1, CODE_FINAL)], { account: f.w1.account });

    // First signature records consent only
    await f.ekIsler.write.refund([jobId], { account: f.client.account });
    let job = await f.ekIsler.read.getJob([jobId]);
    expect(job.status).to.equal(2); // still Funded
    expect(job.clientRefundApproved).to.equal(true);
    expect(job.contractorRefundApproved).to.equal(false);

    // Second signature executes mutual cancellation
    await f.ekIsler.write.refund([jobId], { account: f.contractor.account });
    job = await f.ekIsler.read.getJob([jobId]);
    expect(job.status).to.equal(4); // Refunded

    const escrow = await f.escrowAt(job.escrow);
    const ms = await escrow.read.getMilestones();
    expect(ms[0].disputed).to.equal(true);
    expect(ms[1].released).to.equal(true);
    expect(ms[1].disputed).to.equal(false);
    expect(ms[2].disputed).to.equal(true);
    expect(await f.usdc.read.balanceOf([f.w1.account.address])).to.equal(320_000n);
  });

  it("rejects invalid jobs, assigns rounding dust to contractor, and blocks post-close actions", async () => {
    const f = await loadFixture(deployFixture);

    await expect(
      f.ekIsler.write.createJob(
        [f.makeTerms(TOTAL, { shares: [{ account: f.contractor.account.address, shareBps: 5000 }] })],
        { account: f.contractor.account },
      ),
    ).to.be.rejectedWith("InvalidShares");

    await expect(
      f.ekIsler.write.createJob(
        [
          f.makeTerms(TOTAL, {
            shares: [
              { account: f.w1.account.address, shareBps: 5000 },
              { account: f.w1.account.address, shareBps: 5000 },
            ],
          }),
        ],
        { account: f.contractor.account },
      ),
    ).to.be.rejectedWith("DuplicateStakeholder");

    await expect(
      f.ekIsler.write.createJob([f.makeTerms(0n)], { account: f.contractor.account }),
    ).to.be.rejectedWith("InvalidAmount");

    await expect(
      f.ekIsler.write.createJob([f.makeTerms(TOTAL, { deadline: 100n })], { account: f.contractor.account }),
    ).to.be.rejectedWith("InvalidDeadline");

    await expect(
      f.ekIsler.write.createJob([f.makeTerms(TOTAL, { arbiter: f.client.account.address })], {
        account: f.contractor.account,
      }),
    ).to.be.rejectedWith("InvalidArbiter");

    await expect(
      f.ekIsler.write.createJob([f.makeTerms(TOTAL, { arbiter: zeroAddress })], { account: f.contractor.account }),
    ).to.be.rejectedWith("InvalidArbiter");

    await expect(
      f.ekIsler.write.createJob([f.makeTerms(TOTAL, { workStart: f.workEnd, workEnd: f.workStart })], {
        account: f.contractor.account,
      }),
    ).to.be.rejectedWith("InvalidWorkHours");

    await expect(
      f.ekIsler.write.createJob([f.makeTerms(TOTAL, { workEnd: f.deadline + 10n })], {
        account: f.contractor.account,
      }),
    ).to.be.rejectedWith("InvalidWorkHours");

    // Dust goes to contractor
    await f.ekIsler.write.createJob([f.makeTerms(1_000_001n)], { account: f.contractor.account });
    const dustId = await f.ekIsler.read.jobCount();
    const dustJob = await f.ekIsler.read.getJob([dustId]);
    expect(dustJob.stakeholders[0].amount).to.equal(500_001n);
    const sum = dustJob.stakeholders.reduce((acc, s) => acc + s.amount, 0n);
    expect(sum).to.equal(1_000_001n);

    // Block post-close actions
    const jobId = await f.createFundedJob();
    await f.ekIsler.write.completeAndSplit([jobId], { account: f.client.account });
    await expect(f.ekIsler.write.completeAndSplit([jobId], { account: f.client.account })).to.be.rejectedWith(
      "InvalidStatus",
    );
    await expect(f.ekIsler.write.refund([jobId], { account: f.client.account })).to.be.rejectedWith("InvalidStatus");
    await expect(
      f.ekIsler.write.checkIn([jobId, makeCode(1, CODE_ARRIVAL)], { account: f.w1.account }),
    ).to.be.rejectedWith("InvalidStatus");
    await expect(f.ekIsler.write.claim([jobId, makeCode(1, CODE_FINAL)], { account: f.w1.account })).to.be.rejectedWith(
      "InvalidStatus",
    );
  });
});
