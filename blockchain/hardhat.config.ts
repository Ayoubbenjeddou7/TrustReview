import { HardhatUserConfig } from "hardhat/config";
import "@nomicfoundation/hardhat-toolbox";
import * as dotenv from "dotenv";

dotenv.config();

const config: HardhatUserConfig = {
  solidity: {
    version: "0.8.28",
    settings: {
      optimizer: { enabled: true, runs: 200 },
      evmVersion: "cancun",
    },
  },
  networks: {
    hardhat: {
      chainId: 31337,
      // For `hardhat node` (demo + backend tests), behave like a real network:
      // a reverted transaction is mined with status 0 instead of making the
      // RPC call fail (eth_call / gas estimation still revert, so wallets
      // still see the error first). Contract unit tests keep the default.
      throwOnTransactionFailures: !process.argv.includes("node"),
    },
    localhost: {
      url: process.env.RPC_URL ?? "http://127.0.0.1:8545",
      chainId: 31337,
    },
  },
  gasReporter: {
    enabled: process.env.REPORT_GAS === "true",
    currency: "USD",
  },
};

export default config;
