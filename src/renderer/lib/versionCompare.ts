/** Compare WinBoat version tokens such as `0.9.3-ryokubaka` and `0.9.0-smartcard.2`. */
export function compareVersionTokens(left: string, right: string): number {
    const normalize = (token: string) => token.trim().replace(/^v/i, "");
    const a = normalize(left);
    const b = normalize(right);
    if (a === b) return 0;

    const core = (token: string) => {
        const split = token.indexOf("-");
        const numeric = split === -1 ? token : token.slice(0, split);
        const tag = split === -1 ? "" : token.slice(split + 1);
        const parts = numeric.split(".").map(part => Number.parseInt(part, 10) || 0);
        while (parts.length < 3) parts.push(0);
        return { parts, tag };
    };

    const A = core(a);
    const B = core(b);
    for (let i = 0; i < 3; i++) {
        if (A.parts[i] !== B.parts[i]) {
            return A.parts[i] > B.parts[i] ? 1 : -1;
        }
    }
    if (A.tag === B.tag) return 0;
    if (!A.tag && B.tag) return 1;
    if (A.tag && !B.tag) return -1;
    return a.localeCompare(b);
}

export function isVersionNewer(candidate: string, current: string): boolean {
    return compareVersionTokens(candidate, current) > 0;
}