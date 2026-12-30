export { cn } from "cn"

/** "2026-12-31" -> "31. 12. 2026" */
export function formatIsoDate(iso: string): string {
  const [year, month, day] = iso.slice(0, 10).split('-').map(Number);
  return `${day}. ${month}. ${year}`;
}

/** First letter of the actual name, skipping academic titles ("doc. Ing. Petr Dvořák, Ph.D." -> "P") */
export function nameInitial(name: string): string {
  const word = name.split(',')[0].split(/\s+/).find((w) => w && !w.includes('.')) ?? name;
  return word.charAt(0).toUpperCase();
}
