import { readFileSync, existsSync } from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { env } from "../config/env";

const here = path.dirname(fileURLToPath(import.meta.url));

export interface Deployment {
  address: string;
  chainId: number;
  deployBlock: number;
  genesisHash: string;
  admin: string;
  moderators: string[];
}

/** Written by blockchain/scripts/deploy.ts. Read at runtime (it changes on each deploy). */
export function loadDeployment(): Deployment | null {
  const file = env.DEPLOYMENT_FILE ?? path.join(here, "deployment.json");
  if (!existsSync(file)) return null;
  const d = JSON.parse(readFileSync(file, "utf8")) as Deployment;
  return {
    ...d,
    address: d.address.toLowerCase(),
    admin: d.admin.toLowerCase(),
    moderators: d.moderators.map((m) => m.toLowerCase()),
  };
}

export const contractAbi = JSON.parse(readFileSync(path.join(here, "abi.json"), "utf8"));
