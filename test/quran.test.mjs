import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const { matchAyah, parseRange, toList } = require('../dist/nodes/Quran/quran.js');
const { writePost } = require('../dist/nodes/Quran/ayahs.js');
const { properties } = require('../dist/nodes/Quran/properties.js');
/** Text of the API, saved as it is. Never type the text of an ayah here. */
const ayahs = JSON.parse(readFileSync(new URL('./fixtures/ayahs.json', import.meta.url)));
const text = (key) => ayahs.find((ayah) => ayah.key === key).text;
const letter = '\u0628';

test('finds each ayah in a post', () => {
	for (const ayah of ayahs) {
		assert.equal(
			matchAyah(`Today:\n﴿${ayah.text}﴾ [${ayah.key}]\nMore`, ayah.text),
			'exact',
			ayah.key,
		);
	}
});

test('accepts other spaces and line breaks', () => {
	assert.equal(matchAyah(text('2:255').replaceAll(' ', '\n'), text('2:255')), 'exact');
});

test('accepts a quote without the signs of the page', () => {
	for (const key of ['2:26', '7:206']) {
		assert.match(text(key), /[\u06DE\u06E9]/u);
		assert.equal(matchAyah(text(key).replace(/\s*[\u06DE\u06E9]\s*/gu, ''), text(key)), 'exact');
	}
});

test('refuses a change of any single character', () => {
	const ayah = text('2:255');
	for (let at = 0; at < ayah.length; at++) {
		if (ayah[at] === ' ') continue;
		assert.notEqual(
			matchAyah(ayah.slice(0, at) + ayah.slice(at + 1), ayah),
			'exact',
			`character ${at}`,
		);
	}
});

test('says when only the marks are different', () => {
	const bare = text('112:1').replace(/\p{M}/gu, '');
	assert.equal(matchAyah(bare, text('112:1')), 'letters_only');
});

test('refuses missing words, added letters and added marks', () => {
	const ayah = text('112:1');
	assert.equal(matchAyah(ayah.split(' ').slice(1).join(' '), ayah), 'none');
	assert.equal(matchAyah(ayah + letter, ayah), 'none');
	assert.equal(matchAyah(letter + ayah, ayah), 'none');
	assert.notEqual(matchAyah(`${ayah}\u064B`, ayah), 'exact');
	assert.equal(matchAyah('', ayah), 'none');
});

test('refuses text that was normalized', () => {
	const changed = ayahs.filter((ayah) => ayah.text.normalize('NFC') !== ayah.text);
	assert.ok(changed.length > 0);
	for (const ayah of changed) {
		assert.notEqual(matchAyah(ayah.text.normalize('NFC'), ayah.text), 'exact');
	}
});

test('reads ayahs and ranges', () => {
	assert.deepEqual(parseRange('2:255'), { surah: 2, from: 255, to: 255, ayahs: '255' });
	assert.equal(parseRange(' 112:1 - 4 ').ayahs, '1-4');
	for (const wrong of ['', '2', '2:', '112:4-1', '2:1,3:1', '../2:1']) {
		assert.equal(parseRange(wrong), null, wrong);
	}
});

test('reads lists of the editor and of expressions', () => {
	assert.equal(toList(['2003', 'en']), '2003,en');
	assert.equal(toList('en, ur,'), 'en,ur');
	assert.equal(toList(undefined), '');
});

test('writes a post that passes the check, with each book and shared text one time', () => {
	const tafsir = { id: 1, language: 'ar', name_ar: 'BOOK', name_en: 'book', text: 'COMMENT' };
	const ikhlas = ayahs
		.filter(({ key }) => key.startsWith('112:'))
		.map((ayah) => ({
			...ayah,
			ayah: Number(ayah.key.split(':')[1]),
			surah_name_ar: 'SURAH',
			url: 'URL',
			tafsirs: [tafsir],
		}));
	const post = writePost(ikhlas);
	for (const ayah of ikhlas) {
		assert.equal(matchAyah(post, ayah.text), 'exact');
	}
	assert.equal(post.split('COMMENT').length, 2);
	assert.equal(matchAyah(writePost([ikhlas[0]]), ikhlas[0].text), 'exact');
});

test('each field belongs to operations that exist, and each operation has its fields', () => {
	const operations = new Map(
		properties
			.filter(({ name }) => name === 'operation')
			.map((field) => [
				field.displayOptions.show.resource[0],
				field.options.map(({ value }) => value),
			]),
	);
	for (const { name, displayOptions } of properties) {
		const { resource, operation } = displayOptions?.show ?? {};
		for (const value of operation ?? []) {
			assert.ok(
				resource.some((key) => operations.get(key).includes(value)),
				`${name}: ${value}`,
			);
		}
	}
	const fields = (operation) =>
		properties
			.filter(
				({ displayOptions: { show } = { show: {} } }) =>
					show.resource?.includes('ayah') && show.operation?.includes(operation),
			)
			.map(({ name }) => name);
	assert.deepEqual(fields('getMany'), [
		'by',
		'number',
		'translations',
		'recitation',
		'simplify',
		'ayahOptions',
	]);
	assert.deepEqual(fields('getPost'), ['ayahs', 'tafsirs', 'translations', 'ayahOptions']);
	assert.deepEqual(fields('verify'), ['ayahs', 'text', 'ayahOptions']);
});

test('a reciter is found with the common spellings of the name', () => {
	const { foldName } = require('../dist/nodes/Quran/quran.js');
	for (const [name, typed] of [
		['Mahmoud Khalil Al-Hussary', 'husary'],
		['Mahmoud Khalil Al-Hussary', 'Al Hussary'],
		['Mishary Alafasi', 'alafasy'],
		['أحمد العجمي', 'احمد'],
	]) {
		for (const word of typed.split(' ')) assert.ok(foldName(name).includes(foldName(word)), typed);
	}
	assert.ok(!foldName('Mishary Alafasi').includes(foldName('husary')));
});

test('the package name has no dot: n8n takes the text before the first dot as the package', () => {
	const { name } = require('../package.json');
	assert.equal(`${name}.quran`.split('.')[0], name);
});
