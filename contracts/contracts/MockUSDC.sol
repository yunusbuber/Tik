// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/// @title MockUSDC
/// @notice Minimal 6-decimal ERC-20 testnet stablecoin for Ek Isler on Monad Testnet.
/// Includes an open capped faucet for onboarding and burn() for the TRY IBAN withdrawal flow.
contract MockUSDC {
    string public constant name = "Ek Isler Test USDC";
    string public constant symbol = "USDC";
    uint8 public constant decimals = 6;
    uint256 public constant MAX_FAUCET_AMOUNT = 100_000 * 10 ** 6;

    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);

    error ZeroAddress();
    error InsufficientBalance();
    error InsufficientAllowance();
    error FaucetCapExceeded();

    function approve(address spender, uint256 value) external returns (bool) {
        if (spender == address(0)) revert ZeroAddress();
        allowance[msg.sender][spender] = value;
        emit Approval(msg.sender, spender, value);
        return true;
    }

    function transfer(address to, uint256 value) external returns (bool) {
        _transfer(msg.sender, to, value);
        return true;
    }

    function transferFrom(address from, address to, uint256 value) external returns (bool) {
        uint256 allowed = allowance[from][msg.sender];
        if (allowed != type(uint256).max) {
            if (allowed < value) revert InsufficientAllowance();
            unchecked {
                allowance[from][msg.sender] = allowed - value;
            }
        }
        _transfer(from, to, value);
        return true;
    }

    /// @notice Mints testnet USDC (capped at 100,000 USDC per call).
    function faucet(address to, uint256 amount) external {
        if (to == address(0)) revert ZeroAddress();
        if (amount == 0 || amount > MAX_FAUCET_AMOUNT) revert FaucetCapExceeded();
        totalSupply += amount;
        balanceOf[to] += amount;
        emit Transfer(address(0), to, amount);
    }

    /// @notice Burns caller's USDC (used by the simulated TRY IBAN withdrawal flow).
    function burn(uint256 amount) external {
        if (balanceOf[msg.sender] < amount) revert InsufficientBalance();
        unchecked {
            balanceOf[msg.sender] -= amount;
            totalSupply -= amount;
        }
        emit Transfer(msg.sender, address(0), amount);
    }

    function _transfer(address from, address to, uint256 value) internal {
        if (to == address(0)) revert ZeroAddress();
        if (balanceOf[from] < value) revert InsufficientBalance();
        unchecked {
            balanceOf[from] -= value;
            balanceOf[to] += value;
        }
        emit Transfer(from, to, value);
    }
}
