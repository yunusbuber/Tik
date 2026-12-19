// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

interface IERC20Minimal {
    function transfer(address to, uint256 value) external returns (bool);
    function transferFrom(address from, address to, uint256 value) external returns (bool);
    function balanceOf(address account) external view returns (uint256);
}

/// @title JobEscrow
/// @notice Isolated per-job escrow contract deployed by EkIsler.
/// Holds funds for a single job so parallel jobs never contend on shared storage slots.
/// Zero protocol fee; EkIsler itself never holds user funds.
contract JobEscrow {
    /// @dev MIP-8 friendly packing: receiver (20B) + amount (12B) = 1 slot (32B);
    /// released (1B) + disputed (1B) + resolved (1B) = 1 slot.
    struct Milestone {
        address receiver;
        uint96 amount;
        bool released;
        bool disputed;
        bool resolved;
        string label;
    }

    address public immutable controller;
    address public immutable client;
    address public immutable arbiter;
    address public immutable token;
    uint256 public immutable jobId;
    uint96 public immutable totalAmount;

    bool public funded;
    Milestone[] private _milestones;

    event EscrowFunded(uint256 indexed jobId, address indexed from, uint256 amount);
    event MilestoneReleased(uint256 indexed jobId, uint256 indexed milestoneIndex, address indexed receiver, uint96 amount);
    event MilestoneDisputed(uint256 indexed jobId, uint256 indexed milestoneIndex, address indexed receiver, uint96 amount);
    event DisputeResolved(uint256 indexed jobId, uint256 indexed milestoneIndex, address indexed recipient, uint96 amount);

    error OnlyController();
    error OnlyArbiter();
    error AlreadyFunded();
    error NotFunded();
    error InvalidMilestone();
    error AlreadySettled();
    error NotDisputed();
    error InvalidRecipient();
    error TransferFailed();

    modifier onlyController() {
        if (msg.sender != controller) revert OnlyController();
        _;
    }

    constructor(
        address controller_,
        address client_,
        address arbiter_,
        address token_,
        uint256 jobId_,
        uint96 totalAmount_,
        address[] memory receivers,
        uint96[] memory amounts,
        string[] memory labels
    ) {
        controller = controller_;
        client = client_;
        arbiter = arbiter_;
        token = token_;
        jobId = jobId_;
        totalAmount = totalAmount_;

        uint256 len = receivers.length;
        for (uint256 i = 0; i < len; ) {
            _milestones.push(
                Milestone({
                    receiver: receivers[i],
                    amount: amounts[i],
                    released: false,
                    disputed: false,
                    resolved: false,
                    label: labels[i]
                })
            );
            unchecked {
                ++i;
            }
        }
    }

    function fund(address from) external onlyController {
        if (funded) revert AlreadyFunded();
        funded = true;
        bool ok = IERC20Minimal(token).transferFrom(from, address(this), totalAmount);
        if (!ok) revert TransferFailed();
        emit EscrowFunded(jobId, from, totalAmount);
    }

    function release(uint256 milestoneIndex) external onlyController {
        if (!funded) revert NotFunded();
        if (milestoneIndex >= _milestones.length) revert InvalidMilestone();
        Milestone storage m = _milestones[milestoneIndex];
        if (m.released || m.disputed) revert AlreadySettled();

        m.released = true;
        bool ok = IERC20Minimal(token).transfer(m.receiver, m.amount);
        if (!ok) revert TransferFailed();
        emit MilestoneReleased(jobId, milestoneIndex, m.receiver, m.amount);
    }

    function dispute(uint256 milestoneIndex) external onlyController {
        if (!funded) revert NotFunded();
        if (milestoneIndex >= _milestones.length) revert InvalidMilestone();
        Milestone storage m = _milestones[milestoneIndex];
        if (m.released || m.disputed) revert AlreadySettled();

        m.disputed = true;
        emit MilestoneDisputed(jobId, milestoneIndex, m.receiver, m.amount);
    }

    /// @notice Arbiter resolves a disputed milestone by sending funds either back to client or to the stakeholder.
    function resolveDispute(uint256 milestoneIndex, address recipient) external {
        if (msg.sender != arbiter) revert OnlyArbiter();
        if (milestoneIndex >= _milestones.length) revert InvalidMilestone();
        Milestone storage m = _milestones[milestoneIndex];
        if (!m.disputed || m.resolved || m.released) revert NotDisputed();
        if (recipient != client && recipient != m.receiver) revert InvalidRecipient();

        m.resolved = true;
        bool ok = IERC20Minimal(token).transfer(recipient, m.amount);
        if (!ok) revert TransferFailed();
        emit DisputeResolved(jobId, milestoneIndex, recipient, m.amount);
    }

    function getMilestones() external view returns (Milestone[] memory) {
        return _milestones;
    }

    function milestoneCount() external view returns (uint256) {
        return _milestones.length;
    }
}
