/**
 * Levenshtein distance, two rows, no dependency.
 *
 * Used only to rank a suggestion: the nearest slug to one that does not exist, and the
 * container name a misspelt directive most plausibly meant. Never to accept anything. A
 * near miss is still refused, and the distance only decides what the refusal offers.
 */
export function editDistance(a: string, b: string): number {
	let previous = Array.from({ length: b.length + 1 }, (_unused, index) => index);
	for (let i = 1; i <= a.length; i += 1) {
		const current = [i];
		for (let j = 1; j <= b.length; j += 1) {
			const substitution = (previous[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1);
			const deletion = (previous[j] ?? 0) + 1;
			const insertion = (current[j - 1] ?? 0) + 1;
			current[j] = Math.min(substitution, deletion, insertion);
		}
		previous = current;
	}
	return previous[b.length] ?? Math.max(a.length, b.length);
}
