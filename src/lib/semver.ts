// Версії доповнень і програми: 1.4.0, діапазони ^1.4.0, ~1.4.0, >=1.4.0 <2.0.0, *.
export type Version = [number, number, number];
export function parseVersion(text: string): Version | null {
  const m = /^(\d{1,5})\.(\d{1,5})\.(\d{1,5})$/.exec(String(text).trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}
export function compareVersions(a: string, b: string): number {
  const x = parseVersion(a), y = parseVersion(b);
  if (!x || !y) throw new Error(`Некоректна версія: ${x ? b : a}`);
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}
const PART = /^(\^|~|>=|<=|>|<|=)?(\d+\.\d+\.\d+)$/;
export const validRange = (range: string) => range.trim() === '*' || (range.trim() !== '' && range.trim().split(/\s+/).every((p) => PART.test(p)));
export function satisfies(version: string, range: string): boolean {
  if (!parseVersion(version) || !validRange(range)) return false;
  if (range.trim() === '*') return true;
  return range.trim().split(/\s+/).every((part) => {
    const [, op = '=', base] = PART.exec(part)!;
    const c = compareVersions(version, base), [major, minor, patch] = parseVersion(base)!;
    if (op === '>=') return c >= 0;
    if (op === '<=') return c <= 0;
    if (op === '>') return c > 0;
    if (op === '<') return c < 0;
    if (op === '=') return c === 0;
    // ^0.x рахується за другим числом: до версії 1.0 сумісність ламає воно.
    const top = op === '~' ? `${major}.${minor + 1}.0` : major ? `${major + 1}.0.0` : minor ? `0.${minor + 1}.0` : `0.0.${patch + 1}`;
    return c >= 0 && compareVersions(version, top) < 0;
  });
}
