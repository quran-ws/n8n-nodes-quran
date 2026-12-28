export interface AyahRange {
	surah: number;
	from: number;
	to: number;
	/** `255`, or `1-4`. */
	ayahs: string;
}

/** Reads `2:255` or `112:1-4`. The services check that the ayahs exist. */
export function parseRange(value: string): AyahRange | null {
	const match = /^\s*(\d{1,3})\s*:\s*(\d{1,3})(?:\s*-\s*(\d{1,3}))?\s*$/.exec(value);
	if (!match) {
		return null;
	}
	const surah = Number(match[1]);
	const from = Number(match[2]);
	const to = match[3] === undefined ? from : Number(match[3]);
	if (to < from) {
		return null;
	}
	return { surah, from, to, ayahs: from === to ? String(from) : `${from}-${to}` };
}

/** Multi-select fields give an array, expressions and AI agents give `en,ur`. */
export function toList(value: unknown): string {
	const parts = Array.isArray(value) ? value : String(value ?? '').split(',');
	return parts
		.map((part) => String(part).trim())
		.filter((part) => part !== '')
		.join(',');
}

export const isArabic = (text: string) => /\p{Script=Arabic}/u.test(text);

export type Match = 'exact' | 'letters_only' | 'none';

/** The signs of the quarter of a hizb and of the sajdah are not words of the ayah. */
const PAGE_SIGNS = /[\u06DE\u06E9]/gu;

const singleSpaced = (text: string) => text.replace(PAGE_SIGNS, ' ').replace(/\s+/gu, ' ').trim();

const lettersOnly = (text: string) =>
	singleSpaced(text.replace(/[^\p{L}\s]/gu, '').replace(/\u0640/gu, ''));

const isPartOfWord = (character: string | undefined) =>
	character !== undefined && /[\p{L}\p{M}\u0640]/u.test(character);

/** Finds `needle` as whole words, so an added letter or mark at an edge is not a match. */
function containsWords(haystack: string, needle: string): boolean {
	if (needle === '') {
		return false;
	}
	for (let at = haystack.indexOf(needle); at !== -1; at = haystack.indexOf(needle, at + 1)) {
		if (!isPartOfWord(haystack[at - 1]) && !isPartOfWord(haystack[at + needle.length])) {
			return true;
		}
	}
	return false;
}

/**
 * Looks for an ayah in a text, character for character. Only the spaces and line breaks can differ:
 * the text is never normalized, because that changes the order of the marks of the mushaf.
 */
export function matchAyah(text: string, ayah: string): Match {
	if (containsWords(singleSpaced(text), singleSpaced(ayah))) {
		return 'exact';
	}
	return containsWords(lettersOnly(text), lettersOnly(ayah)) ? 'letters_only' : 'none';
}

/** The names of reciters have many spellings (Husary, Al-Hussary). Only for names, never for Quran text. */
export const foldName = (name: string) =>
	name
		.toLowerCase()
		.normalize('NFD')
		.replace(/\p{M}/gu, '')
		.replace(/[-'’ʿʾ]/g, '')
		.replace(/ى/g, 'ي')
		.replace(/ة/g, 'ه')
		.replace(/y/g, 'i')
		.replace(/(.)\1+/gu, '$1');
