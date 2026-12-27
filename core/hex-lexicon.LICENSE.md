# Sources of `hex-lexicon.bin`

The word list of the Hex filter ([docs/HEX.md](../docs/HEX.md)), made by `scripts/build-hex-lexicon.ts`.

| Part | Source | Licence |
| --- | --- | --- |
| Spanish inflected forms | [lorenbrichter/Words](https://github.com/lorenbrichter/Words), `Words/es.txt` | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) (public domain) |
| How often a word is used in Spanish and in English | sentences of [Tatoeba](https://tatoeba.org), exports of December 2026 | [CC BY 2.0 FR](https://creativecommons.org/licenses/by/2.0/fr/) |

Changes made to the Tatoeba data: the sentences were split into words, counted, and only the words seen three times or more were kept,
each with the size of its count. No sentence is in the file. Attribution: Tatoeba and its contributors.

Both licences allow use, change and redistribution next to MIT code. The code of apex stays MIT.
