const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("LoanPlatform", function () {
  let loanPlatform;
  let owner, lender, borrower, attacker;

  beforeEach(async function () {
    [owner, lender, borrower, attacker] = await ethers.getSigners();
    const LoanPlatform = await ethers.getContractFactory("LoanPlatform");
    loanPlatform = await LoanPlatform.deploy();
    await loanPlatform.waitForDeployment();
    await loanPlatform.setLender(lender.address, true);
  });

  it("executes valid full loan lifecycle and tamper-evident event trail", async function () {
    const loanId = "APP-1001";
    const amount = 200000n;
    const tenure = 24n;

    await expect(
      loanPlatform.createLoan(loanId, borrower.address, amount, tenure)
    )
      .to.emit(loanPlatform, "LoanCreated")
      .withArgs(loanId, loanId, borrower.address, amount, tenure, (v) => v > 0n);

    let details = await loanPlatform.getLoanDetails(loanId);
    expect(details.status).to.equal(0n); // Applied
    expect(details.remainingBalance).to.equal(amount);

    await expect(loanPlatform.connect(lender).approveLoan(loanId)).to.emit(
      loanPlatform,
      "LoanApproved"
    );
    details = await loanPlatform.getLoanDetails(loanId);
    expect(details.status).to.equal(1n); // Approved

    await expect(loanPlatform.connect(lender).disburseLoan(loanId)).to.emit(
      loanPlatform,
      "LoanDisbursed"
    );
    details = await loanPlatform.getLoanDetails(loanId);
    expect(details.status).to.equal(3n); // Disbursed

    await expect(loanPlatform.connect(borrower).makeRepayment(loanId, 50000n))
      .to.emit(loanPlatform, "RepaymentMade")
      .withArgs(loanId, loanId, borrower.address, 50000n, 150000n, (v) => v > 0n);

    await loanPlatform.connect(borrower).makeRepayment(loanId, 150000n);
    details = await loanPlatform.getLoanDetails(loanId);
    expect(details.status).to.equal(4n); // Repaid
    expect(details.remainingBalance).to.equal(0n);
    expect(details.totalRepaid).to.equal(amount);

    const payloadHash = ethers.keccak256(ethers.toUtf8Bytes("APP-1001:RISK:LOW"));
    await expect(
      loanPlatform.recordEvent(loanId, "AI_RISK_SCORED", payloadHash)
    ).to.emit(loanPlatform, "EventRecorded");

    const isValid = await loanPlatform.verifyEvent(loanId, 0, payloadHash);
    expect(isValid).to.equal(true);

    const tamperedHash = ethers.keccak256(ethers.toUtf8Bytes("TAMPERED"));
    const isTamperedValid = await loanPlatform.verifyEvent(loanId, 0, tamperedHash);
    expect(isTamperedValid).to.equal(false);

    const timeline = await loanPlatform.getLoanTimeline(loanId);
    expect(timeline.length).to.equal(1);
    expect(timeline[0].eventType).to.equal("AI_RISK_SCORED");
    expect(timeline[0].dataHash).to.equal(payloadHash);
  });

  it("supports rejection state transition with mandatory reason", async function () {
    const loanId = "APP-1002";
    await loanPlatform.createLoan(loanId, borrower.address, 100000n, 12n);
    await expect(
      loanPlatform.connect(lender).rejectLoan(loanId, "High DTI ratio")
    ).to.emit(loanPlatform, "LoanRejected");

    const details = await loanPlatform.getLoanDetails(loanId);
    expect(details.status).to.equal(2n); // Rejected
    expect(details.rejectionReason).to.equal("High DTI ratio");
  });

  it("reverts when repaying an unapproved or undisbursed loan", async function () {
    const loanId = "APP-2001";
    await loanPlatform.createLoan(loanId, borrower.address, 100000n, 12n);

    await expect(
      loanPlatform.connect(borrower).makeRepayment(loanId, 10000n)
    ).to.be.revertedWith("Loan not disbursed");

    await loanPlatform.connect(lender).approveLoan(loanId);
    await expect(
      loanPlatform.connect(borrower).makeRepayment(loanId, 10000n)
    ).to.be.revertedWith("Loan not disbursed");
  });

  it("reverts when repayment amount exceeds remaining balance", async function () {
    const loanId = "APP-2002";
    await loanPlatform.createLoan(loanId, borrower.address, 50000n, 6n);
    await loanPlatform.connect(lender).approveLoan(loanId);
    await loanPlatform.connect(lender).disburseLoan(loanId);

    await expect(
      loanPlatform.connect(borrower).makeRepayment(loanId, 60000n)
    ).to.be.revertedWith("Amount exceeds remaining balance");
  });

  it("reverts when an unauthorized caller invokes protected functions", async function () {
    const loanId = "APP-2003";

    await expect(
      loanPlatform.connect(attacker).createLoan(loanId, borrower.address, 50000n, 6n)
    ).to.be.revertedWith("Not authorized");

    await loanPlatform.createLoan(loanId, borrower.address, 50000n, 6n);

    await expect(
      loanPlatform.connect(attacker).approveLoan(loanId)
    ).to.be.revertedWith("Not authorized");

    await expect(
      loanPlatform.connect(attacker).rejectLoan(loanId, "Fake reason")
    ).to.be.revertedWith("Not authorized");

    await loanPlatform.connect(lender).approveLoan(loanId);
    await expect(
      loanPlatform.connect(attacker).disburseLoan(loanId)
    ).to.be.revertedWith("Not authorized");

    await loanPlatform.connect(lender).disburseLoan(loanId);
    await expect(
      loanPlatform.connect(attacker).makeRepayment(loanId, 1000n)
    ).to.be.revertedWith("Not authorized");

    const hash = ethers.keccak256(ethers.toUtf8Bytes("evil"));
    await expect(
      loanPlatform.connect(attacker).recordEvent(loanId, "FAKE", hash)
    ).to.be.revertedWith("Not authorized");
  });
});
