import type { IDataObject } from 'n8n-workflow';

export interface BookText extends IDataObject {
	id: number;
	language: string;
	text: string;
}

export interface Book extends IDataObject {
	id: number;
	name_ar: string | null;
	name_en: string;
	author_ar: string | null;
	author_en: string | null;
	language: string;
	language_name: string;
	source: IDataObject | null;
}

export interface Ayah extends IDataObject {
	key: string;
	surah: number;
	ayah: number;
	text: string;
	translations?: BookText[];
	tafsirs?: BookText[];
	audio?: { recitation: number; url: string };
}

export interface Surah extends IDataObject {
	surah: number;
	name_ar: string;
	name_en: string;
}

export interface Recitation extends IDataObject {
	id: number;
	reciter_ar: string | null;
	reciter_en: string | null;
	style: string | null;
	riwayah: string;
}

export interface Answer<T> {
	data: T;
	meta: {
		total?: number;
		translations?: Book[];
		tafsirs?: Book[];
		recitation?: Recitation;
		/** The credit that the licence of the data asks for. */
		source?: IDataObject | null;
	};
}

/** A recitation of the MP3Quran API. */
export interface AudioRecitation extends IDataObject {
	code: string;
	style: string | null;
	reciter: { name: string };
	riwayahs: Array<{ name: string }>;
}

export interface SurahAudio {
	duration_ms: number | null;
	timings?: string[];
	files: { original: { url: string } };
}
