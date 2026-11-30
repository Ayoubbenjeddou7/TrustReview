import { ethers, artifacts } from "hardhat";
import * as fs from "fs";
import * as path from "path";

/**
 * Deploys TrustReview on the local Hardhat node and writes:
 *  - backend/src/chain/deployment.json       (address, chainId, deploy block, genesis hash)
 *  - backend/src/chain/abi.json              (contract ABI)
 *  - frontend/src/lib/contract/abi.json      (contract ABI)
 *  - frontend/src/lib/contract/deployment.json (address + chainId, for direct browser reads)
 *
 * The deployer (Hardhat account #0) becomes the admin.
 * Moderators: MODERATOR_ADDRESSES (comma separated) or Hardhat accounts #1, #2, #3.
 */
async function main() {
  const signers = await ethers.getSigners();
  const fromEnv = (process.env.MODERATOR_ADDRESSES || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const moderators = fromEnv.length ? fromEnv : [signers[1].address, signers[2].address, signers[3].address];
  if (moderators.length !== 3 || !moderators.every((m) => ethers.isAddress(m))) {
    throw new Error("MODERATOR_ADDRESSES must contain exactly 3 valid addresses");
  }

  const contract = await ethers.deployContract("TrustReview", [moderators]);
  await contract.waitForDeployment();
  const receipt = await contract.deploymentTransaction()!.wait();

  const network = await ethers.provider.getNetwork();
  const genesis = await ethers.provider.getBlock(0);
  const address = await contract.getAddress();

  const deployment = {
    contract: "TrustReview",
    address,
    chainId: Number(network.chainId),
    deployBlock: receipt!.blockNumber,
    genesisHash: genesis!.hash,
    admin: signers[0].address,
    moderators,
    deployedAt: new Date().toISOString(),
  };

  const { abi } = await artifacts.readArtifact("TrustReview");
  const root = path.resolve(__dirname, "..", "..");
  const write = (file: string, data: unknown) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(data, null, 2));
  };
  write(path.join(root, "backend", "src", "chain", "deployment.json"), deployment);
  write(path.join(root, "backend", "src", "chain", "abi.json"), abi);
  write(path.join(root, "frontend", "src", "lib", "contract", "abi.json"), abi);
  write(path.join(root, "frontend", "src", "lib", "contract", "deployment.json"), {
    address,
    chainId: deployment.chainId,
    deployBlock: deployment.deployBlock,
  });

  console.log("TrustReview deployed");
  console.table({ address, chainId: deployment.chainId, deployBlock: deployment.deployBlock, admin: deployment.admin });
  console.log("Moderators:", moderators.join(", "));
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
