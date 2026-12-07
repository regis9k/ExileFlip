export function formatInt(n: number): string {
  if (!Number.isFinite(n)) return '0';
  return Math.round(n).toLocaleString('en-US');
}

export function formatSignedInt(n: number): string {
  if (!Number.isFinite(n)) return '0';
  const rounded = Math.round(n);
  if (rounded > 0) return `+${rounded.toLocaleString('en-US')}`;
  return rounded.toLocaleString('en-US');
}

export function formatPct(n: number, signed = true): string {
  if (!Number.isFinite(n)) return '0.0%';
  const prefix = signed && n > 0 ? '+' : '';
  return `${prefix}${n.toFixed(1)}%`;
}

export function formatGold(gold: number): string {
  if (!Number.isFinite(gold) || gold <= 0) return '0g';
  return `${Math.round(gold).toLocaleString('en-US')}g`;
}

export function formatProfitPer1kGold(
  profitPer1kGold: number | null,
  totalGold: number,
  netProfit: number,
  unitShort: string
): string {
  if (totalGold === 0) {
    return netProfit > 0 ? '0g (∞)' : '0g';
  }
  if (profitPer1kGold === null || !Number.isFinite(profitPer1kGold)) {
    return '—';
  }
  const abs = Math.abs(profitPer1kGold);
  const formatted = abs >= 100 ? profitPer1kGold.toFixed(1) : profitPer1kGold.toFixed(2);
  return `${formatted} ${unitShort}/1kg`;
}

export function formatVolumeEx(vol: number): string {
  if (!Number.isFinite(vol)) return '0 Ex/h';
  return `${Math.round(vol).toLocaleString('en-US')} Ex/h`;
}

export function formatTimestamp(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString('en-GB', {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return iso;
  }
}
