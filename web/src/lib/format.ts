export function formatInr(amount: number | null | undefined, decimals = 0): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) {
    return '-';
  }
  const sign = amount < 0 ? '-' : '';
  const fixed = Math.abs(amount).toFixed(decimals);
  const [whole, paise] = fixed.split('.');
  const head = whole.length > 3 ? whole.slice(0, -3) : '';
  const tail = whole.length > 3 ? whole.slice(-3) : whole;
  const groupedHead = head.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  const grouped = groupedHead ? `${groupedHead},${tail}` : tail;
  return `${sign}\u20B9${grouped}${paise ? `.${paise}` : ''}`;
}

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function formatDate(iso: string): string {
  if (!iso) return '-';
  const parts = iso.slice(0, 10).split('-');
  if (parts.length !== 3) return iso;
  const year = Number(parts[0]);
  const monthIdx = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  if (Number.isNaN(year) || Number.isNaN(monthIdx) || Number.isNaN(day) || !SHORT_MONTHS[monthIdx]) {
    return iso;
  }
  return `${String(day).padStart(2, '0')} ${SHORT_MONTHS[monthIdx]} ${year}`;
}

export function formatPct(value: number | null | undefined, decimals = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return '-';
  }
  return `${value.toFixed(decimals)}%`;
}

export function sanitizeDashes(text: string): string {
  return text.replace(/[\u2013\u2014]/g, '-');
}
