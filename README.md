# Quran for n8n

The Quran in your n8n workflows: text, tafsir, translations, recitations, radio and mushaf images. It also checks that a Quran quote is exact before you publish it. Free, with no API key.

[npm](https://www.npmjs.com/package/@quran-ws/n8n-nodes-quran) · [Examples](examples) · [Changelog](CHANGELOG.md)

<img src="https://png.quran.ws/api/v1/image/112/1-4.png?layout=fit&aspect=square&width=1080&background=%23ffffff" width="420" alt="Surah Al-Ikhlas, in the script of the printed Madinah mushaf">

The content comes from published sources through APIs. No language model writes it.

## Install

n8n verified this node, so you can install it on n8n Cloud and on your own server. An owner or an admin of the n8n instance does this one time:

1. On the canvas, select **+** to open the nodes panel, then search for **Quran**.
2. Under **More from the community**, select the node, then select **Install**.

On your own server, you can also open **Settings > Community nodes > Install** and enter the package name:

```
@quran-ws/n8n-nodes-quran
```

Then add the **Quran** node to a workflow. More: [install community nodes](https://docs.n8n.io/integrations/community-nodes/installation/).

## Operations

| Resource | Operation | Returns |
| --- | --- | --- |
| Ayah | Get | Ayahs by number (`2:255`, `112:1-4`, `2:255,3:18`), with tafsirs, translations and an MP3 file for each |
| Ayah | Get Post | One text that is ready to publish: the ayahs, their reference, the tafsir and the translation |
| Ayah | Get Details | Word meanings, words, grammar, topics, fatwas, reflections, readings, similar ayahs, narrated tafsir or numbering |
| Ayah | Get Many | All the ayahs of a surah, a page or a juz |
| Ayah | Get Random | One ayah |
| Ayah | Search | Ayahs that have some words, in Arabic, English or another language |
| Ayah | Verify Quote | Whether a text has the ayah exactly |
| Surah | Get, Get Many | Names, number of ayahs, pages and place of revelation |
| Surah | Get Introduction | Names, merits and topics of a surah, in Arabic |
| Image | Get | A PNG of an ayah or a range, for a post, a story or a banner |
| Recitation | Get Clip | One MP3 file of an ayah, or of a range of up to 30 ayahs |
| Recitation | Get Surah | The MP3 file of a surah, with the time of each ayah |
| Recitation | Get Many | All recitations, with their reciter and riwayah |
| Radio | Get Many | Quran radio stations and their streams |

- **Tafsir:** the default is Al-Mukhtasar in Arabic, a short tafsir that explains each ayah on its own. There are more than 100 others. In an expression, a language code such as `en` gives the default tafsir of that language.
- **Simplify:** on by default. Each ayah has flat fields: `{{ $json.text }}`, `{{ $json.tafsir }}`, `{{ $json.translation }}`, `{{ $json.audio_url }}`. Turn it off for the page, the juz, the authors and the sources.
- **Riwayah:** Hafs, Warsh, Qalun, Shubah, Al-Duri, Al-Susi and Al-Bazzi. Select it in **Options**. Ayah numbers follow this mushaf. Images are in Hafs only.
- **AI agents:** you can connect the node to an AI Agent as a tool.

## Example: an ayah every day on Telegram

[`examples/daily-ayah-telegram.json`](examples/daily-ayah-telegram.json) sends an image, the tafsir and the recitation each morning. Copy the file, paste it in the n8n editor, then set your Telegram credential and channel.

```
Schedule > choose the ayah > get the post > verify the quote
  exact:     get the image and the audio > send
  not exact: stop with an error
```

If you cannot install the node, use [`examples/daily-ayah-standard-nodes.json`](examples/daily-ayah-standard-nodes.json): it does the same with HTTP Request nodes and needs no installation.

Other uses: a page or a juz each day for a khatmah, a bot that answers with search and tafsir, a word of the Quran each day, or subtitles from the times of each ayah.

## Publish Quran content safely

1. **Do not let a language model write an ayah.** Let it write the introduction, and insert `text` from this node.
2. **Verify last.** Give the final post to **Verify Quote**, after every step that can change the text, and publish only when `verified` is `true`.
3. **Choose the ayahs yourself.** A random ayah can need the ayahs before it. A list that a person reviewed is safer.
4. **Name the source.** Use `tafsir_name` and `translation_name`. **Get Post** adds them for you.
5. **Prefer the image where the font is unknown.** Some apps draw the marks of the mushaf incorrectly.

`Verify Quote` compares each character. It ignores only spaces, line breaks and the signs ۞ and ۩. `match` is `exact`, `letters_only` (the marks are different) or `none`. Ordinary Arabic spelling is not that of the mushaf, so it gives `letters_only` or `none`. The node checks only the ayahs that you name: it does not find other quotes in the text, and it does not check the tafsir.

## Sources

| Content | From |
| --- | --- |
| Text, tafsir, translations, search, audio of each ayah | [Quranpedia API](https://quranpedia.net/api-docs) |
| Surah audio, clips, radio | [MP3Quran](https://mp3quran.net) |
| Images | [quran-png](https://github.com/quran-ws/quran-png) |

The text and the mushaf artwork are those of the King Fahd Glorious Quran Printing Complex. The node sends each service only the values of your request. The Quranpedia API permits 300 requests a minute for each IP address.

## Which package do I need?

This node is for n8n. To write an app, use one of the others.

| You want to | Package |
| --- | --- |
| use the Quran in an n8n workflow | [`@quran-ws/n8n-nodes-quran`](https://www.npmjs.com/package/@quran-ws/n8n-nodes-quran) |
| read translations, tafsir and other content from an API | [`@quranpedia/api`](https://www.npmjs.com/package/@quranpedia/api) |
| get the Quran text, or a JSON file of it, in seven riwayahs | [`@quran.ws/text`](https://www.npmjs.com/package/@quran.ws/text) |
| play recitations, with the time of each ayah and word | [`@mp3quran/sdk`](https://www.npmjs.com/package/@mp3quran/sdk) |
| show mushaf pages in a web app | [`@quran.ws/engine`](https://www.npmjs.com/package/@quran.ws/engine) |

## Compatibility

n8n 2.x. It has no dependencies.

## Develop

```bash
npm install
npm run dev   # n8n with the node, on localhost:5678
npm test
npm run lint
```

Report a mistake in the content or the node in [Issues](https://github.com/quran-ws/n8n-nodes-quran/issues).

## License

[MIT](LICENSE), for the code. The content belongs to its publishers. **Words** and **Grammar** have a `credit` field: show it when you publish them.
