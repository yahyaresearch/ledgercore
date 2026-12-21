export interface BankRule {
  id: string;
  name: string;
  direction: 'IN' | 'OUT' | 'BOTH';
  matchField: 'description' | 'reference';
  pattern: string;
  accountCode: string;
  priority: number;
  enabled: boolean;
}

export interface BankLineCandidate {
  description: string;
  reference: string;
  amountMinor: number; // positive = inflow, negative = outflow
}

export function matchBankRule(line: BankLineCandidate, rules: BankRule[]): BankRule | null {
  const dir: 'IN' | 'OUT' = line.amountMinor >= 0 ? 'IN' : 'OUT';
  const sorted = [...rules]
    .filter((r) => r.enabled && (r.direction === 'BOTH' || r.direction === dir))
    .sort((a, b) => a.priority - b.priority);

  for (const rule of sorted) {
    const haystack = (rule.matchField === 'reference' ? line.reference : line.description).toLowerCase();
    const needle = rule.pattern.trim().toLowerCase();
    if (needle && haystack.includes(needle)) {
      return rule;
    }
  }
  return null;
}

