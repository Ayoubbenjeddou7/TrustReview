import { ethers } from "hardhat";
import * as fs from "fs";
import * as path from "path";

/**
 * Pédagogie (npm run blocs) : montre sur NOTRE blockchain locale ce que le
 * cours décrit (CH1, CH2, CH4) :
 *  1. le chaînage : chaque bloc contient le hash du bloc précédent ;
 *  2. le hash d'un bloc = keccak256(RLP(en-tête)) : on le recalcule et on
 *     retrouve exactement celui du nœud ;
 *  3. l'effet d'avalanche : un seul octet modifié change tout le hash, et le
 *     bloc suivant ne pointe plus vers lui (chaîne cassée) ;
 *  4. le bloc qui contient l'avis n° 1 : transaction, sélecteur, événement.
 * Lecture seule : ne modifie rien sur la chaîne.
 */
type RawBlock = Record<string, string> & { transactions: string[] };

const q = (h: string) => (BigInt(h) === 0n ? "0x" : ethers.toBeHex(BigInt(h)));

/** Champs de l'en-tête, dans l'ordre défini par Ethereum (jusqu'à la mise à jour Prague). */
function headerFields(b: RawBlock): string[] {
  const f = [
    b.parentHash, b.sha3Uncles, b.miner, b.stateRoot, b.transactionsRoot, b.receiptsRoot, b.logsBloom,
    q(b.difficulty), q(b.number), q(b.gasLimit), q(b.gasUsed), q(b.timestamp), b.extraData, b.mixHash, b.nonce,
  ];
  if (b.baseFeePerGas) f.push(q(b.baseFeePerGas)); // London (EIP-1559)
  if (b.withdrawalsRoot) f.push(b.withdrawalsRoot); // Shanghai
  if (b.blobGasUsed !== undefined) f.push(q(b.blobGasUsed), q(b.excessBlobGas)); // Cancun
  if (b.parentBeaconBlockRoot) f.push(b.parentBeaconBlockRoot); // Cancun
  if (b.requestsHash) f.push(b.requestsHash); // Prague
  return f;
}
const blockHash = (b: RawBlock) => ethers.keccak256(ethers.encodeRlp(headerFields(b)));
const short = (h: string) => `${h.slice(0, 10)}…${h.slice(-6)}`;

async function main() {
  const p = ethers.provider;
  const raw = (n: number) => p.send("eth_getBlockByNumber", [ethers.toBeHex(n), false]) as Promise<RawBlock>;
  const head = await p.getBlockNumber();
  console.log(`Notre blockchain locale contient ${head + 1} blocs (genesis #0 → #${head}).\n`);

  console.log("1) Chaînage et 2) recalcul du hash de chaque bloc");
  let prev: RawBlock | null = null;
  for (let n = 0; n <= Math.min(head, 4); n++) {
    const b = await raw(n);
    const ok = blockHash(b) === b.hash;
    const link = prev ? (b.parentHash === prev.hash ? "pointe vers le bloc précédent ✓" : "CHAÎNE CASSÉE ✗") : "genesis (parentHash = 0x00…00)";
    console.log(`   #${n}  hash ${short(b.hash)}  parentHash ${short(b.parentHash)}  ${link}`);
    console.log(`        ${b.transactions.length} transaction(s) · recalcul keccak256(RLP(en-tête)) ${ok ? "= hash du nœud ✓" : "≠ ✗"}`);
    prev = b;
  }

  console.log("\n3) Falsification : on change UN octet du stateRoot du bloc #1");
  const b1 = await raw(1);
  const b2 = await raw(2);
  const forged = { ...b1, stateRoot: b1.stateRoot.slice(0, -2) + (b1.stateRoot.endsWith("00") ? "01" : "00") } as RawBlock;
  console.log(`   hash d'origine  ${b1.hash}`);
  console.log(`   hash falsifié   ${blockHash(forged)}   (effet d'avalanche)`);
  console.log(`   le bloc #2 pointe toujours vers ${short(b2.parentHash)} → ${b2.parentHash === blockHash(forged) ? "ok" : "ne correspond plus : la chaîne est cassée ✗"}`);

  const file = path.resolve(__dirname, "..", "..", "backend", "src", "chain", "deployment.json");
  if (!fs.existsSync(file)) return;
  const { address } = JSON.parse(fs.readFileSync(file, "utf8"));
  const tr = await ethers.getContractAt("TrustReview", address);
  const logs = await tr.queryFilter(tr.filters.ReviewPosted(1n));
  if (!logs.length) return;
  const log = logs[0];
  const b = await raw(log.blockNumber);
  const tx = await p.getTransaction(log.transactionHash);
  const rc = await p.getTransactionReceipt(log.transactionHash);
  const parsed = tr.interface.parseLog(log)!;
  console.log(`\n4) Le bloc #${log.blockNumber} contient l'avis n° 1`);
  console.log(`   hash du bloc     ${b.hash}  (recalcul ${blockHash(b) === b.hash ? "✓" : "✗"})`);
  console.log(`   transaction      ${tx!.hash}`);
  console.log(`   de (EOA)         ${tx!.from}   → vers (contrat) ${tx!.to}`);
  console.log(`   data             ${tx!.data.slice(0, 10)}… = sélecteur keccak256("writeReview(uint256,uint8,string)")[0..4]`);
  console.log(`   gas utilisé      ${rc!.gasUsed}`);
  console.log(`   événement        topic0 ${short(log.topics[0])} = keccak256("ReviewPosted(...)")`);
  console.log(`   contenu décodé   avis ${parsed.args.reviewId}, ${parsed.args.rating}★, « ${parsed.args.comment} »`);
  console.log(`   transactionsRoot ${short(b.transactionsRoot)} (racine de l'arbre des transactions du bloc)`);
  console.log(`   stateRoot        ${short(b.stateRoot)} (racine de l'arbre de l'état : soldes, stockage du contrat…)`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
