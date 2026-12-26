import type { IDataObject } from 'n8n-workflow';
import type { Answer, Ayah, Book, BookText, Surah } from './types';

/** Puts the name of each book beside its text, so a post can always name its source. */
function withBook(texts: BookText[] | undefined, books: Book[] | undefined) {
	return texts?.map((text) => {
		const book = books?.find(({ id }) => id === text.id);
		return {
			...text,
			name_ar: book?.name_ar ?? null,
			name_en: book?.name_en ?? null,
			author_ar: book?.author_ar ?? null,
			author_en: book?.author_en ?? null,
			source: book?.source ?? null,
		};
	});
}

export function describeAyahs(answer: Answer<Ayah | Ayah[]>, surahs: Surah[]): IDataObject[] {
	const ayahs = Array.isArray(answer.data) ? answer.data : [answer.data];
	const { translations, tafsirs, recitation } = answer.meta ?? {};

	return ayahs.map((ayah) => {
		const surah = surahs.find((row) => row.surah === ayah.surah);
		const item: IDataObject = {
			...ayah,
			surah_name_ar: surah?.name_ar ?? null,
			surah_name_en: surah?.name_en ?? null,
		};
		if (ayah.translations) {
			item.translations = withBook(ayah.translations, translations);
		}
		if (ayah.tafsirs) {
			item.tafsirs = withBook(ayah.tafsirs, tafsirs);
		}
		if (ayah.audio) {
			item.audio = {
				...ayah.audio,
				reciter_ar: recitation?.reciter_ar ?? null,
				reciter_en: recitation?.reciter_en ?? null,
				style: recitation?.style ?? null,
			};
		}
		return item;
	});
}

type Named = BookText & Pick<Book, 'name_ar' | 'name_en' | 'author_ar'>;

const bookName = (book: Named) => (book.language === 'ar' ? book.name_ar : null) ?? book.name_en;

/** One paragraph for each book, with its name. Joined ayahs have the same text, so it is there once. */
function bookParagraphs(ayahs: IDataObject[], field: 'tafsirs' | 'translations'): string[] {
	const paragraphs = new Map<number, { name: string; texts: Set<string> }>();
	for (const ayah of ayahs) {
		for (const text of (ayah[field] ?? []) as Named[]) {
			const name = bookName(text);
			const paragraph = paragraphs.get(text.id) ?? { name, texts: new Set<string>() };
			paragraph.texts.add(text.text);
			paragraphs.set(text.id, paragraph);
		}
	}
	return [...paragraphs.values()].map(({ name, texts }) => `${name}:\n${[...texts].join('\n')}`);
}

/** A post in plain text. The ayahs are as the API gives them. */
export function writePost(ayahs: IDataObject[], withLink = false): string {
	const [first] = ayahs;
	const last = ayahs[ayahs.length - 1];
	const arabic = (number: unknown) => Number(number).toLocaleString('ar-EG');
	const text =
		ayahs.length === 1
			? first.text
			: ayahs.map((ayah) => `${ayah.text} (${arabic(ayah.ayah)})`).join(' ');
	const numbers =
		ayahs.length === 1 ? arabic(first.ayah) : `${arabic(first.ayah)}-${arabic(last.ayah)}`;

	return [
		`﴿${text}﴾\n[${first.surah_name_ar}: ${numbers}]`,
		...bookParagraphs(ayahs, 'tafsirs'),
		...bookParagraphs(ayahs, 'translations'),
		...(withLink ? [first.url] : []),
	].join('\n\n');
}

/** The fields that most workflows need, without lists. */
export function simplifyAyah(ayah: IDataObject): IDataObject {
	const join = (field: 'tafsirs' | 'translations') => {
		const books = (ayah[field] ?? []) as Named[];
		return books.length === 1 ? books[0].text : bookParagraphs([ayah], field).join('\n\n') || null;
	};
	const names = (field: 'tafsirs' | 'translations') =>
		((ayah[field] ?? []) as Named[]).map(bookName).join('، ') || null;

	return {
		key: ayah.key,
		text: ayah.text,
		surah_name_ar: ayah.surah_name_ar,
		surah_name_en: ayah.surah_name_en,
		tafsir: join('tafsirs'),
		tafsir_name: names('tafsirs'),
		translation: join('translations'),
		translation_name: names('translations'),
		audio_url: (ayah.audio as IDataObject | undefined)?.url ?? null,
		url: ayah.url,
	};
}
