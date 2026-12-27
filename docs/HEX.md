# Hex tuning

Helps [Hex](https://github.com/anomalyco/hex), the local dictation app, understand you better. Hex gets some of your words wrong, always
the same way: a project name, a tool, an English term in a Spanish sentence. Hex has a vocabulary for that, and this module fills
it for you, carefully. It does nothing (and says nothing) if Hex is not installed.

## Turn it on or off

Off by default. Two things turn it on, both in your **global** config (these keys are never read from a repository):

- `modules.hexTuning: true`
- `hexTuning.transcriber`: the model that listens to your clips again. With no model chosen the module does nothing and sends nothing.

Then reload apex (`opencode reload`). With `modules.ui` on, the keys are also on the settings page, group **Voice and calls** ([SETTINGS.md](SETTINGS.md)). To turn it off, remove
`modules.hexTuning` or set it to `false`. `/apex-hex stop` pauses the work until `/apex-hex run`.

In Hex, turn on **Keep recordings**: apex works from the dictations and audio Hex keeps.

## Example

```jsonc
{
  "modules": { "hexTuning": true },
  "hexTuning": {
    "mode": "supervised",
    "transcriber": "groq/whisper-large-v3"
  }
}
```

Use a transcription model that OpenCode lists; OpenCode holds its key, apex holds none. Then, in an OpenCode session:

```text
/apex-hex status
/apex-hex proposals
/apex-hex approve 1
```

## Options

| Key | Default | Meaning |
| --- | --- | --- |
| `hexTuning.mode` | `"supervised"` | `supervised`: each proposal waits for you. `unsupervised`: applies what passes every check. The general [`autonomy`](AUTONOMY.md) never sets it |
| `hexTuning.transcriber` | empty | model that transcribes the clips again; empty: does nothing |
| `hexTuning.filter` | `"doubtful"` | `doubtful`: only dictations that look wrong are sent (see [What is sent](#what-is-sent)). `all`: every short dictation is sent, as before 2.4.42 |
| `hexTuning.filterModel` | `true` | the agent reads the **text** of doubtful phrases before any audio goes. `false`: it gets no phrase |
| `hexTuning.samplePercent` | `5` | percent of the dictations that look right sent anyway, at random. `0`: none |
| `hexTuning.model` | `"tier:fast"` | model of the hidden `apex-hex` agent (a model, `tier:fast`, or a list) |
| `hexTuning.minFailures` | `3` | different recordings a term must fail in before it is learned (2 to 50) |
| `hexTuning.maxAudioMinutesPerHour` | `20` | audio sent to the transcriber per hour |
| `hexTuning.maxAudioMinutesPerDay` | `120` | audio sent to the transcriber per day |
| `hexTuning.onBattery` | `false` | work on battery (apex can tell only on Linux) |
| `hexTuning.extraSamples` | empty | folder with more recordings: `*.jsonl` lines `{t, file, dur_s, text}` next to their WAV files (voice-call recordings) |

All settings: [CONFIG.md](CONFIG.md#all-settings).

## `/apex-hex`

| Command | What it does |
| --- | --- |
| `status` | dictations looked at, doubtful and sent, minutes of audio saved, what the random sample found, words compared, estimated error rate by week, most repeated failures, what was learned and what it improved, queue and quota |
| `run` | runs a pass now (also starts it again after `stop`) |
| `proposals` | lists the proposals waiting (also in the workbench **Proposals** tab, kind "Hex vocabulary", with `workbench.enabled` on: [WORKBENCH.md](WORKBENCH.md)) |
| `approve <n>` / `reject <n>` | decides one |
| `undo` | undoes the last change |
| `stop` | stops the work until `run` |

## How it learns

1. Hex keeps your last dictations with their audio.
2. apex looks for the ones that seem wrong ([What is sent](#what-is-sent)) and sends those clips (1.2 to 30 seconds), once, to the
   transcriber you chose. It compares both texts.
3. Where Hex wrote something else for a name apex already knows, it counts one failure.
4. When the same mistake happened in at least `minFailures` different recordings, the hidden agent `apex-hex` looks at the figures
   and proposes a vocabulary entry.
5. Code, not the agent, checks the proposal, tries it on your own saved recordings and applies it (or asks you first) only if it
   fixes something and makes no other recording worse.

A term is **known** if it is the name of one of your project folders, the repository name in a git remote, the name of a
dependency, or a term already in Hex's list. A term nobody knows is never learned. It also never learns negations ("no", "not") or
ordinary words, and never a spelling you really say elsewhere (if "center" is a word you use, "center → Synter" is refused).

The second model is **not a judge**: it cuts words at accented letters, loops, invents sentences and fails on the same names Hex
does. So apex drops a transcription that looks broken, sends no prompt, and never takes two systems agreeing as proof.

## What is sent

With `hexTuning.filter` on `doubtful`, a dictation goes through this:

1. **A filter on your computer** reads its text. It is code: no model, no network. It looks for words that exist in neither Spanish nor
   English, words that sound like a known term ("comité" for "commit"), split words, repetitions, broken or cut sentences, and odd
   mixes of languages. The word list comes in the package (458 KB; [sources and licences](../core/hex-lexicon.LICENSE.md)).
2. **The agent `apex-hex` reads the text of the doubtful ones**, up to 10 in a question, and says which make sense. With
   `hexTuning.filterModel: false` this step is gone and the filter decides alone. When the agent does not answer in three passes, the
   filter decides alone for those.
3. **What is still doubtful goes to the transcriber.** In a recording longer than 13 seconds apex sends only the doubtful stretch
   with some margin, if it can cut it at real pauses and at least 3 seconds are saved. Hex keeps no word times, so the
   place is an estimate: when the answer does not fit the words around it, the whole recording is sent, and both count in the budget.
4. **A random 5 %** of what looks right goes too, whole. It finds mistakes that make sense and shows what the filter misses.

A dictation is read once, and again when your terms, Hex's list or Hex's speech model change. The agent is asked again only if the
doubt is a different one. A dictation is never sent twice, except after a cut that did not fit. Dictations with a term apex learned by
itself in the last 14 days are always sent: they show whether the change did harm.

The dictations that were not sent still protect you: a spelling found in one of them is never replaced, and they are used in trials.
The weekly error rate counts them with the errors of the random sample, so it is a rough estimate.

### How good the filter is

Measured on invented sentences (Spanish with English terms) that nobody used to tune it, once, with the filter finished. The goal was
to catch at least 80 % of the mistakes that make no sense while sending at most 25 % of the correct sentences. **It does not reach it.**

| 207 sentences kept apart | Filter alone | Filter and agent (default) | Goal |
| --- | --- | --- | --- |
| Mistakes that make no sense, caught | 62.9 % (44 of 70) | 60.0 % (42 of 70) | 80 % or more |
| Correct sentences sent for nothing | 29.4 % (30 of 102) | 2.0 % (2 of 102) | 25 % or less |
| Mistakes that make sense, caught | 14.3 % (5 of 35) | 0 % (0 of 35) | |
| Audio not sent, against `all` | 60.4 % | 79.9 % | |

"Agent" here is one run of a small general model, outside OpenCode; yours may differ. On the sentences used for tuning the filter alone
caught 80 to 86 %, so it is worse on phrases it has not seen: mostly real words in the wrong place. The random sample is not counted
in the table. **If you want Hex to learn as fast as possible, use `"filter": "all"`**; if you want to send less audio, keep the default.
A mistake the filter does not see is probably missed every time, and then only the random sample can find it.

To measure again: `bun scripts/hex-filter-eval.ts dev` in the repository.

### Trying a change safely

Hex cannot take a trial vocabulary: its vocabulary is one list for the whole app. So:

1. A cheap check first: apex applies the spelling to the texts it already has. If that breaks any recording, it stops and Hex is
   not touched.
2. The real trial runs only when Hex is idle (nobody dictating, no meeting). apex writes the exact list to disk, changes it, has
   Hex transcribe up to 40 of your saved recordings again, and puts the list back exactly. If apex crashes in the middle, the next
   pass restores it from the file.
3. The change counts only if some recording got better and none got worse.

A copy of the whole vocabulary is kept before every change. Every change can be undone (`/apex-hex undo`, or Roll back in
Proposals), and an undone change is never learned again. In `unsupervised` mode, for 14 days apex compares the share of wrong
words before and after each change and undoes it by itself if it got clearly worse.

### Hex uses only 128 terms

Hex applies the first 128 terms of its list. If yours is full, a new term replaces the least used of those 128. A term you added
yourself is never replaced without your yes: the proposal says which one, and approving it is the yes. In `unsupervised` mode apex
only replaces terms it added itself; anything else stays a proposal.

## Privacy: what leaves your computer

Two models can get something of yours, and only with the module on and a transcriber chosen:

- **`hexTuning.transcriber` gets audio**: the doubtful recordings (or a stretch of them) and the random sample; with `filter: "all"`, every
  short one.
- **`hexTuning.model`, the agent `apex-hex`, gets the text of doubtful phrases.** Since 2.4.42 it reads what you dictated when the filter
  doubts it: the words around the doubt (up to 14 on each side) or, if something had to be hidden, the whole text. Before, it only got
  word pairs. Known secrets are hidden first with the same rules as [REDACT.md](REDACT.md), but a password said in plain words, a name or
  anything private in the phrase is not. It never gets audio.
- **To stop that: `"hexTuning": { "filterModel": false }`.** The agent then gets only word pairs ("Hex wrote *acmee* for *Acme*, 4
  recordings") and counts, and more audio goes to the transcriber. `filter: "all"` sends it no phrase either. A model that runs on your
  computer in `hexTuning.model` also keeps the phrases at home.
- The filter itself sends nothing.
- apex's notes live in `<state>/apex/hex-tuning/`, readable only by you (0600). Texts older than 30 days are deleted; only
  numbers and the names of the signals ("unknown word") stay. Nothing from a dictation is written to a log.
- Hex's own files are only read. The vocabulary changes only through the `hex vocabulary add` and `remove` commands, so the `hex`
  command must be installed.

## Limits

- It costs model use: transcription of clips (capped per hour and per day above), a small agent call per proposal and up to three per pass
  to read doubtful phrases.
- A pass runs 90 seconds after OpenCode starts and every 30 minutes. The queue is on disk, and one pass
  runs at a time across OpenCode processes. At least 10 seconds count per request. On a 429 or a quota error only that model
  rests until the time the provider gave. Nothing runs on battery unless `onBattery` is on.
- The filter knows Spanish and English only. In another language nearly everything looks doubtful: use `filter: "all"`.
- A long list of dependencies makes more words sound like a term, so more phrases are doubted.
- It learns spellings of known terms only. It cannot invent a name nobody has told it.
- A new Hex speech model can change what is right: when apex sees the model changed it forgets what it had dropped, but it does
  not re-check what it learned.
- Hex keeps its files in `~/.local/share/hex` (or `$XDG_DATA_HOME/hex`) on Linux, `~/Library/Application Support/hex` on macOS,
  `%APPDATA%\hex` on Windows, or `$HEX_APPLICATION_SUPPORT_DIR`: `history.json` and `history-audio/<id>.wav`.
