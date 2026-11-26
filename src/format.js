const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const shareCount = new Intl.NumberFormat('en-US', { maximumFractionDigits: 8 });
export const money = (value) => value == null ? '—' : dollars.format(Math.abs(value) < 0.005 ? 0 : value);
export const signedMoney = (value) => value > 0.0049 ? `+${money(value)}` : money(value);
export const percent = (value) => `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(value)}%`;
export const quantity = (value) => shareCount.format(value);
export function displayDate(date, options = { month: 'short', day: 'numeric', year: 'numeric' }) {
  return new Date(`${date}T12:00:00`).toLocaleDateString('en-US', options);
}
