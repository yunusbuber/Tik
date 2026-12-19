import type { Address, Hex } from "viem";
import deployments from "./deployments.json";

const viteEnv = (import.meta as { env?: Record<string, string | undefined> }).env ?? {};

export const MONAD_TESTNET_CHAIN_ID = 10143;
export const HARDHAT_CHAIN_ID = 31337;

const envChainId = viteEnv.VITE_CHAIN_ID ? Number(viteEnv.VITE_CHAIN_ID) : undefined;
export const CHAIN_ID: number =
  envChainId && Number.isFinite(envChainId) ? envChainId : deployments.chainId || MONAD_TESTNET_CHAIN_ID;

export const IS_LOCAL = CHAIN_ID === HARDHAT_CHAIN_ID;

export const NETWORK_NAME = IS_LOCAL ? "Hardhat Local" : "Monad Testnet";

export const RPC_URL =
  viteEnv.VITE_RPC_URL || (IS_LOCAL ? "http://127.0.0.1:8545" : "https://testnet-rpc.monad.xyz");

export const EXPLORER_URL = IS_LOCAL ? "" : "https://testnet.monadvision.com";

export const CONTRACT_ADDRESS = (
  viteEnv.VITE_CONTRACT_ADDRESS ||
  deployments.ekIslerAddress ||
  "0x0000000000000000000000000000000000000000"
) as Address;

export const USDC_ADDRESS = (
  viteEnv.VITE_USDC_ADDRESS ||
  deployments.usdcAddress ||
  "0x0000000000000000000000000000000000000000"
) as Address;

export const SPONSOR_KEY = (viteEnv.VITE_SPONSOR_KEY?.trim() || "") as Hex | "";

export const IS_DEPLOYED =
  CONTRACT_ADDRESS !== "0x0000000000000000000000000000000000000000" &&
  USDC_ADDRESS !== "0x0000000000000000000000000000000000000000";

export const USDC_DECIMALS = 6;
export const PRESENCE_WINDOW_SECS = 15 * 60;

export const explorerTx = (hash: string) =>
  EXPLORER_URL ? `${EXPLORER_URL}/tx/${hash}` : "";

export const explorerAddress = (address: string) =>
  EXPLORER_URL ? `${EXPLORER_URL}/address/${address}` : "";
