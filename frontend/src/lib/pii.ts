/**
 * Warns BEFORE sending: a review is written on the blockchain, public and
 * permanent. This is a convenience check in the browser, not a security
 * boundary (moderators can still hide content, never delete it).
 */
const PATTERNS: { label: string; re: RegExp }[] = [
  { label: "une adresse email", re: /[^\s@]+@[^\s@]+\.[a-z]{2,}/i },
  { label: "un numéro de téléphone", re: /(?:\+?216[\s.-]?)?(?:\d[\s.-]?){8,}/ },
  { label: "un lien", re: /\bhttps?:\/\/|\bwww\.[a-z0-9-]+\./i },
];

export function personalDataWarnings(text: string): string[] {
  return PATTERNS.filter((p) => p.re.test(text)).map((p) => p.label);
}
