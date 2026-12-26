import type {
	IDataObject,
	IExecuteFunctions,
	ILoadOptionsFunctions,
	INodeExecutionData,
	INodeListSearchResult,
	INodePropertyOptions,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';
import { NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';
import { getClipUrl, getFile, getJson, toNodeError } from './http';
import { isArabic, matchAyah, parseRange, toList, foldName } from './quran';
import { describeAyahs, simplifyAyah, writePost } from './ayahs';
import { properties } from './properties';
import type { Answer, AudioRecitation, Ayah, Book, Recitation, Surah, SurahAudio } from './types';

const API = 'https://api.quranpedia.net/v2';
const AUDIO = 'https://api.mp3quran.net/v4';
const IMAGES = 'https://png.quran.ws/api/v1/image';

async function bookOptions(
	context: ILoadOptionsFunctions,
	path: string,
): Promise<INodePropertyOptions[]> {
	const { data } = await getJson<Answer<Book[]>>(context, `${API}/${path}`);
	return data
		.map((book) => ({
			name: [`${book.language_name}: ${book.name_en}`, book.language === 'ar' ? book.name_ar : null]
				.filter(Boolean)
				.join(' · '),
			value: String(book.id),
		}))
		.sort((a, b) => a.name.localeCompare(b.name));
}

const simplifyRadio = (radio: IDataObject): IDataObject => ({
	id: radio.id,
	name: radio.name,
	stream_url: radio.stream_url,
	category: (radio.category as IDataObject | null)?.name ?? null,
});

const simplifyRecitation = (row: IDataObject): IDataObject => ({
	recitation: row.code,
	reciter: (row.reciter as IDataObject).name,
	riwayah: (row.riwayahs as IDataObject[]).map(({ name }) => name).join(', '),
	style: row.style,
	surahs: (row.coverage as IDataObject | undefined)?.surahs ?? [],
});

interface ListRow {
	names: Array<string | null>;
	/** The Arabic name, to find a reciter in either language. */
	search?: string | null;
	value: string | number;
}

function searchList(list: ListRow[], filter = ''): INodeListSearchResult {
	const words = filter.split(/\s+/).map(foldName).filter(Boolean);
	const results = list
		.map(({ names, search, value }) => ({ name: names.filter(Boolean).join(' · '), search, value }))
		.filter(({ name, search }) => {
			const text = foldName(`${name} ${search ?? ''}`);
			return words.every((word) => text.includes(word));
		})
		.map(({ name, value }) => ({ name, value }))
		.sort((a, b) => a.name.localeCompare(b.name));
	return { results };
}

const PAGED_DETAILS = ['fatwas', 'reflections', 'tafsir-mathur'];

const rows = (data: IDataObject | IDataObject[]) => (Array.isArray(data) ? data : [data]);

export class Quran implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Quran',
		name: 'quran',
		icon: { light: 'file:quran.svg', dark: 'file:quran.dark.svg' },
		group: ['input'],
		version: [1],
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description:
			'Get Quran text, tafsir, translations, recitations and mushaf images, and check a Quran quote before you publish it',
		defaults: { name: 'Quran' },
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		usableAsTool: true,
		properties,
	};

	methods = {
		loadOptions: {
			async getTafsirs(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				return await bookOptions(this, 'tafsirs');
			},
			async getTranslations(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				return await bookOptions(this, 'translations');
			},
		},
		listSearch: {
			async searchAyahReciters(
				this: ILoadOptionsFunctions,
				filter?: string,
			): Promise<INodeListSearchResult> {
				const options = this.getCurrentNodeParameter('ayahOptions') as
					| { mushaf?: string }
					| undefined;
				const { data } = await getJson<Answer<Recitation[]>>(this, `${API}/recitations`, {
					files: 'ayah',
					riwayah: options?.mushaf ?? 'hafs',
				});
				return searchList(
					data.map((row) => ({
						names: [row.reciter_en ?? row.reciter_ar, row.style],
						search: row.reciter_ar,
						value: row.id,
					})),
					filter,
				);
			},
			async searchReciters(
				this: ILoadOptionsFunctions,
				filter?: string,
			): Promise<INodeListSearchResult> {
				const load = async (locale: string) =>
					(
						await getJson<{ data: AudioRecitation[] }>(this, `${AUDIO}/recitations`, {
							all: true,
							locale,
						})
					).data;
				const [english, arabic] = await Promise.all([load('en'), load('ar')]);
				const arabicNames = new Map(arabic.map((row) => [row.code, row.reciter.name]));
				return searchList(
					english.map((row) => ({
						names: [row.reciter.name, row.riwayahs.map(({ name }) => name).join(', '), row.style],
						search: arabicNames.get(row.code),
						value: row.code,
					})),
					filter,
				);
			},
		},
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const output: INodeExecutionData[] = [];
		let surahs: Surah[] | undefined;

		const getSurahs = async (itemIndex: number) => {
			surahs ??= (await getJson<Answer<Surah[]>>(this, `${API}/surahs`, {}, itemIndex)).data;
			return surahs;
		};

		const getRange = (itemIndex: number) => {
			const value = this.getNodeParameter('ayahs', itemIndex) as string;
			const range = parseRange(value);
			if (!range) {
				throw new NodeOperationError(
					this.getNode(),
					`The 'Ayahs' field has "${value}", which is not an ayah or a range`,
					{
						description:
							'Write the surah and the ayah as 2:255, or a range in one surah as 112:1-4.',
						itemIndex,
					},
				);
			}
			return range;
		};

		const run = async (i: number): Promise<INodeExecutionData[]> => {
			const operation = this.getNodeParameter('operation', i) as string;
			const resource = this.getNodeParameter('resource', i) as string;

			if (resource === 'image') {
				const { surah, ayahs } = getRange(i);
				const options = this.getNodeParameter('imageOptions', i, {}) as IDataObject;
				const layout = this.getNodeParameter('layout', i) as string;
				const query: IDataObject = {
					layout,
					width: options.width ?? 1080,
					color: options.color ?? '#231f20',
					...(options.transparent ? {} : { background: options.background ?? '#ffffff' }),
					...(options.padding === undefined ? {} : { padding: options.padding }),
					...(layout === 'fit' ? { aspect: this.getNodeParameter('aspect', i) as string } : {}),
				};
				const url = `${IMAGES}/${surah}/${ayahs}.png`;
				const search = new URLSearchParams(
					Object.entries(query).map(([name, value]): [string, string] => [name, String(value)]),
				);
				const image = await getFile(this, url, `${surah}-${ayahs}.png`, 'image/png', i, query);
				const key = `${surah}:${ayahs}`;
				return [
					{
						json: { key, url: `${url}?${search}` },
						binary: { data: image },
						pairedItem: { item: i },
					},
				];
			}

			if (resource === 'surah') {
				if (operation === 'getMany') {
					return (await getSurahs(i)).map((json) => ({ json, pairedItem: { item: i } }));
				}
				const path = `${API}/surahs/${this.getNodeParameter('surah', i)}`;
				const { data } = await getJson<Answer<IDataObject | IDataObject[]>>(
					this,
					operation === 'getIntroduction' ? `${path}/introduction` : path,
					{},
					i,
				);
				return rows(data).map((json) => ({ json, pairedItem: { item: i } }));
			}

			if (operation === 'getDetails') {
				const key = (this.getNodeParameter('key', i) as string).trim();
				const range = parseRange(key);
				if (!range || range.from !== range.to) {
					throw new NodeOperationError(
						this.getNode(),
						`The 'Ayah' field has "${key}", which is not an ayah`,
						{
							description: 'Write the surah and the ayah, as 2:255.',
							itemIndex: i,
						},
					);
				}
				const detail = this.getNodeParameter('detail', i) as string;
				const { data, meta } = await getJson<Answer<IDataObject | IDataObject[]>>(
					this,
					`${API}/ayahs/${range.surah}:${range.from}/${detail}`,
					PAGED_DETAILS.includes(detail) ? { per_page: 100 } : {},
					i,
				);
				return rows(data).map((row) => ({
					json: {
						ayah_key: `${range.surah}:${range.from}`,
						...row,
						...(meta?.source ? { credit: meta.source } : {}),
					},
					pairedItem: { item: i },
				}));
			}

			if (operation === 'getMany' && resource !== 'ayah') {
				const path = resource === 'radio' ? 'radios' : 'recitations';
				const page: IDataObject = this.getNodeParameter('returnAll', i)
					? { all: true }
					: { limit: this.getNodeParameter('limit', i) as number };
				const { data } = await getJson<{ data: IDataObject[] }>(
					this,
					`${AUDIO}/${path}`,
					{ ...page, locale: 'en' },
					i,
				);
				const simplify = this.getNodeParameter('simplify', i, true) as boolean;
				const simple = resource === 'radio' ? simplifyRadio : simplifyRecitation;
				return data.map((json) => ({
					json: simplify ? simple(json) : json,
					pairedItem: { item: i },
				}));
			}

			if (resource === 'recitation') {
				const code = this.getNodeParameter('recitationCode', i, '', {
					extractValue: true,
				}) as string;
				if (!/^[a-z0-9-]+\/r\d+$/.test(code)) {
					throw new NodeOperationError(
						this.getNode(),
						`The 'Reciter' field has "${code}", which is not the ID of a recitation`,
						{
							description: 'Choose one from the list, or write its ID, such as mishary-alafasy/r1.',
							itemIndex: i,
						},
					);
				}
				const json: IDataObject = { recitation: code };
				let url: string;
				let fileName: string;

				if (operation === 'getClip') {
					const { surah, ayahs } = getRange(i);
					const clip = `${AUDIO}/recitations/${code}/surahs/${surah}/clip`;
					url = await getClipUrl(this, clip, ayahs, i);
					json.key = `${surah}:${ayahs}`;
					fileName = `${surah}-${ayahs}.mp3`;
				} else {
					const surah = this.getNodeParameter('surah', i) as number;
					const path = `${AUDIO}/recitations/${code}/surahs/${surah}`;
					const { data } = await getJson<{ data: SurahAudio }>(this, path, {}, i);
					url = data.files.original.url;
					json.surah = surah;
					json.duration_ms = data.duration_ms;
					json.ayahs = data.timings?.includes('ayah')
						? (
								await getJson<{ data: { ayahs: number[][] } }>(this, `${path}/ayah-timings`, {}, i)
							).data.ayahs
								.filter(([ayah]) => ayah > 0)
								.map(([ayah, start, end]) => ({
									key: `${surah}:${ayah}`,
									start_ms: start,
									end_ms: end,
								}))
						: [];
					fileName = `${surah}.mp3`;
				}

				json.url = url;
				const { download } = this.getNodeParameter('audioOptions', i, {}) as IDataObject;
				if (!download) {
					return [{ json, pairedItem: { item: i } }];
				}
				const audio = await getFile(this, url, fileName, 'audio/mpeg', i);
				return [{ json, binary: { data: audio }, pairedItem: { item: i } }];
			}

			const options = this.getNodeParameter('ayahOptions', i, {}) as {
				mushaf?: string;
				searchLanguage?: string;
				link?: boolean;
			};
			const mushaf = options.mushaf ?? 'hafs';

			if (operation === 'verify') {
				const { surah, ayahs } = getRange(i);
				const text = this.getNodeParameter('text', i) as string;
				const { data } = await getJson<Answer<Ayah[]>>(
					this,
					`${API}/ayahs`,
					{ keys: `${surah}:${ayahs}`, mushaf },
					i,
				);
				const results = data.map((ayah) => ({
					key: ayah.key,
					match: matchAyah(text, ayah.text),
					correct_text: ayah.text,
				}));
				return [
					{
						json: {
							verified: results.length > 0 && results.every(({ match }) => match === 'exact'),
							key: `${surah}:${ayahs}`,
							mushaf,
							text,
							ayahs: results,
						},
						pairedItem: { item: i },
					},
				];
			}

			const qs: IDataObject = { mushaf };
			const tafsirs = toList(this.getNodeParameter('tafsirs', i, []));
			const translations = toList(this.getNodeParameter('translations', i, []));
			// n8n cannot read a resource locator that the operation does not show.
			const recitation =
				operation === 'getPost'
					? 0
					: Number(this.getNodeParameter('recitation', i, 0, { extractValue: true }));
			if (tafsirs) {
				qs.tafsirs = tafsirs;
			}
			if (translations) {
				qs.translations = translations;
			}
			if (recitation) {
				qs.recitation = recitation;
			}

			let path = '/ayahs';
			if (operation === 'get') {
				qs.keys = toList(this.getNodeParameter('keys', i));
			} else if (operation === 'getPost') {
				const { surah, ayahs } = getRange(i);
				qs.keys = `${surah}:${ayahs}`;
			} else if (operation === 'getMany') {
				const by = this.getNodeParameter('by', i) as string;
				path = `/${by}s/${this.getNodeParameter('number', i)}/ayahs`;
			} else if (operation === 'getRandom') {
				path = '/ayahs/random';
			} else if (operation === 'search') {
				path = '/search';
				qs.q = this.getNodeParameter('query', i) as string;
				qs.per_page = this.getNodeParameter('limit', i) as number;
				const language = options.searchLanguage || (isArabic(String(qs.q)) ? '' : 'en');
				if (language) {
					qs.translation = language;
				}
			} else {
				throw new NodeOperationError(this.getNode(), `Unknown operation: ${operation}`, {
					itemIndex: i,
				});
			}

			const answer = await getJson<Answer<Ayah | Ayah[]>>(this, `${API}${path}`, qs, i);
			const ayahs = describeAyahs(answer, await getSurahs(i));
			if (operation === 'getPost') {
				return [
					{
						json: {
							key: String(qs.keys),
							text: writePost(ayahs, options.link),
							ayahs: ayahs.map(simplifyAyah),
						},
						pairedItem: { item: i },
					},
				];
			}
			const simplify = this.getNodeParameter('simplify', i, true) as boolean;
			return ayahs.map((json) => ({
				json: simplify ? simplifyAyah(json) : json,
				pairedItem: { item: i },
			}));
		};

		for (let i = 0; i < items.length; i++) {
			try {
				output.push(...(await run(i)));
			} catch (error) {
				if (!this.continueOnFail()) {
					throw toNodeError(this.getNode(), error, i);
				}
				output.push({ json: { error: (error as Error).message }, pairedItem: { item: i } });
			}
		}
		return [output];
	}
}
