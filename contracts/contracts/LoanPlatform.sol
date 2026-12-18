// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * @title LoanPlatform
 * @notice Tamper-evident smart lending state machine and cryptographic audit trail
 *         for FinChain Forge 2K26. Implements Checks-Effects-Interactions, RBAC,
 *         and strict lifecycle state transitions.
 */
contract LoanPlatform {
    enum LoanStatus {
        Applied,
        Approved,
        Rejected,
        Disbursed,
        Repaid
    }

    struct Loan {
        string loanId;
        address borrower;
        uint256 amount;
        uint256 tenure;
        uint256 remainingBalance;
        uint256 totalRepaid;
        LoanStatus status;
        string rejectionReason;
        uint256 createdAt;
        uint256 updatedAt;
        bool exists;
    }

    struct AuditEvent {
        string eventType;
        bytes32 dataHash;
        uint256 timestamp;
        address actor;
    }

    address public owner;
    mapping(address => bool) public lenders;
    mapping(address => bool) public authorized;

    mapping(string => Loan) private loans;
    mapping(string => AuditEvent[]) private loanTimelines;
    string[] private allLoanIds;

    event LoanCreated(
        string indexed loanIdIndex,
        string loanId,
        address indexed borrower,
        uint256 amount,
        uint256 tenure,
        uint256 timestamp
    );
    event LoanApproved(
        string indexed loanIdIndex,
        string loanId,
        address indexed approver,
        uint256 timestamp
    );
    event LoanRejected(
        string indexed loanIdIndex,
        string loanId,
        address indexed reviewer,
        string reason,
        uint256 timestamp
    );
    event LoanDisbursed(
        string indexed loanIdIndex,
        string loanId,
        address indexed borrower,
        uint256 amount,
        uint256 timestamp
    );
    event RepaymentMade(
        string indexed loanIdIndex,
        string loanId,
        address indexed payer,
        uint256 amount,
        uint256 remainingBalance,
        uint256 timestamp
    );
    event EventRecorded(
        string indexed loanIdIndex,
        string loanId,
        string eventType,
        bytes32 dataHash,
        uint256 eventIndex,
        uint256 timestamp
    );
    event RoleUpdated(address indexed account, string role, bool active);

    modifier onlyOwner() {
        require(msg.sender == owner, "Not authorized");
        _;
    }

    modifier onlyLender() {
        require(lenders[msg.sender] || msg.sender == owner, "Not authorized");
        _;
    }

    modifier onlyAuthorized() {
        require(
            authorized[msg.sender] || lenders[msg.sender] || msg.sender == owner,
            "Not authorized"
        );
        _;
    }

    constructor() {
        owner = msg.sender;
        lenders[msg.sender] = true;
        authorized[msg.sender] = true;
    }

    function setLender(address account, bool active) external onlyOwner {
        require(account != address(0), "Invalid address");
        lenders[account] = active;
        emit RoleUpdated(account, "LENDER", active);
    }

    function setAuthorized(address account, bool active) external onlyOwner {
        require(account != address(0), "Invalid address");
        authorized[account] = active;
        emit RoleUpdated(account, "AUTHORIZED", active);
    }

    /**
     * @notice Create a new loan application in Applied state.
     */
    function createLoan(
        string calldata loanId,
        address borrower,
        uint256 amount,
        uint256 tenure
    ) external onlyAuthorized {
        // Checks
        require(bytes(loanId).length > 0, "Invalid loan ID");
        require(!loans[loanId].exists, "Loan already exists");
        require(borrower != address(0), "Invalid borrower address");
        require(amount > 0, "Amount must be greater than zero");
        require(tenure > 0, "Tenure must be greater than zero");

        // Effects
        loans[loanId] = Loan({
            loanId: loanId,
            borrower: borrower,
            amount: amount,
            tenure: tenure,
            remainingBalance: amount,
            totalRepaid: 0,
            status: LoanStatus.Applied,
            rejectionReason: "",
            createdAt: block.timestamp,
            updatedAt: block.timestamp,
            exists: true
        });
        allLoanIds.push(loanId);

        // Interactions / Events
        emit LoanCreated(loanId, loanId, borrower, amount, tenure, block.timestamp);
    }

    /**
     * @notice Approve a loan in Applied state.
     */
    function approveLoan(string calldata loanId) external onlyLender {
        // Checks
        Loan storage loan = loans[loanId];
        require(loan.exists, "Loan does not exist");
        require(loan.status == LoanStatus.Applied, "Loan not in Applied state");

        // Effects
        loan.status = LoanStatus.Approved;
        loan.updatedAt = block.timestamp;

        // Interactions / Events
        emit LoanApproved(loanId, loanId, msg.sender, block.timestamp);
    }

    /**
     * @notice Reject a loan in Applied state with a mandatory reason.
     */
    function rejectLoan(
        string calldata loanId,
        string calldata reason
    ) external onlyLender {
        // Checks
        Loan storage loan = loans[loanId];
        require(loan.exists, "Loan does not exist");
        require(loan.status == LoanStatus.Applied, "Loan not in Applied state");
        require(bytes(reason).length > 0, "Rejection reason required");

        // Effects
        loan.status = LoanStatus.Rejected;
        loan.rejectionReason = reason;
        loan.updatedAt = block.timestamp;

        // Interactions / Events
        emit LoanRejected(loanId, loanId, msg.sender, reason, block.timestamp);
    }

    /**
     * @notice Disburse an Approved loan, transitioning it to Disbursed state.
     */
    function disburseLoan(string calldata loanId) external onlyLender {
        // Checks
        Loan storage loan = loans[loanId];
        require(loan.exists, "Loan does not exist");
        require(loan.status == LoanStatus.Approved, "Loan not approved");

        // Effects
        loan.status = LoanStatus.Disbursed;
        loan.updatedAt = block.timestamp;

        // Interactions / Events
        emit LoanDisbursed(loanId, loanId, loan.borrower, loan.amount, block.timestamp);
    }

    /**
     * @notice Record a repayment against a Disbursed loan.
     */
    function makeRepayment(
        string calldata loanId,
        uint256 amount
    ) external {
        // Checks
        Loan storage loan = loans[loanId];
        require(loan.exists, "Loan does not exist");
        require(
            authorized[msg.sender] ||
                lenders[msg.sender] ||
                msg.sender == owner ||
                msg.sender == loan.borrower,
            "Not authorized"
        );
        require(loan.status == LoanStatus.Disbursed, "Loan not disbursed");
        require(amount > 0, "Amount must be greater than zero");
        require(amount <= loan.remainingBalance, "Amount exceeds remaining balance");

        // Effects
        loan.remainingBalance -= amount;
        loan.totalRepaid += amount;
        loan.updatedAt = block.timestamp;

        if (loan.remainingBalance == 0) {
            loan.status = LoanStatus.Repaid;
        }

        // Interactions / Events
        emit RepaymentMade(
            loanId,
            loanId,
            msg.sender,
            amount,
            loan.remainingBalance,
            block.timestamp
        );
    }

    /**
     * @notice Append a tamper-evident cryptographic hash event to the entity timeline.
     */
    function recordEvent(
        string calldata loanId,
        string calldata eventType,
        bytes32 dataHash
    ) external onlyAuthorized {
        // Checks
        require(bytes(loanId).length > 0, "Invalid loan ID");
        require(bytes(eventType).length > 0, "Invalid event type");
        require(dataHash != bytes32(0), "Invalid data hash");

        // Effects
        uint256 eventIndex = loanTimelines[loanId].length;
        loanTimelines[loanId].push(
            AuditEvent({
                eventType: eventType,
                dataHash: dataHash,
                timestamp: block.timestamp,
                actor: msg.sender
            })
        );

        // Interactions / Events
        emit EventRecorded(
            loanId,
            loanId,
            eventType,
            dataHash,
            eventIndex,
            block.timestamp
        );
    }

    /**
     * @notice Verify a hash against a stored on-chain timeline event.
     */
    function verifyEvent(
        string calldata loanId,
        uint256 eventIndex,
        bytes32 providedHash
    ) external view returns (bool) {
        if (eventIndex >= loanTimelines[loanId].length) {
            return false;
        }
        return loanTimelines[loanId][eventIndex].dataHash == providedHash;
    }

    /**
     * @notice Retrieve full on-chain details for a loan.
     */
    function getLoanDetails(
        string calldata loanId
    ) external view returns (Loan memory) {
        require(loans[loanId].exists, "Loan does not exist");
        return loans[loanId];
    }

    /**
     * @notice Retrieve full append-only audit timeline for a loan or member ID.
     */
    function getLoanTimeline(
        string calldata loanId
    ) external view returns (AuditEvent[] memory) {
        return loanTimelines[loanId];
    }

    /**
     * @notice Total count of loans created on-chain.
     */
    function getLoanCount() external view returns (uint256) {
        return allLoanIds.length;
    }
}
