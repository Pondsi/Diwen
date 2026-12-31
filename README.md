# Diwen (迪文) — a concept coordinate system for machines

> npm package: **`diwen`** · 中文说明：[说明.md](https://github.com/Pondsi/Diwen/blob/main/说明.md)

Diwen is a **machine-verifiable concept coordinate system**: it gives each concept a discrete, addressable coordinate and renders every concept back to exactly one canonical Chinese definition.

Diwen is designed for **agent-to-agent semantic exchange** and for passing **deterministic meaning** between natural language and programs. It is **not a translator** and does not generate free prose; it is a verifiable semantic layer above natural language.

## Design philosophy

Natural language is ambiguous and drifts in context. When two programs exchange meaning — or a fact must pass unchanged between a language model and code — passing raw strings is hard to verify. Diwen anchors meaning to explicit concept ids and coordinates, and states clearly what happens when a word has no concept.

Four axioms and a set of honesty rules guide the design:

- **Axiom ① — Diwen → natural language is unique and deterministic.** Each concept renders to one canonical Chinese definition (`lemma_zh`); rendering the same concept again always gives the same text.
- **Axiom ② — natural language → Diwen is not unique, and may be unreachable.** Words are polysemous and context-dependent. Mapping therefore separates deterministic surface lookup from optional sense selection, and never pretends disambiguation is trivial.
- **Axiom ④ — no concept means verbatim, never guessed.** Unmatched text stays verbatim in `uncovered` (`mapText` top-level `status` is `FALLBACK_TEXT` when partial or `REJECT` when nothing matches; `mapChinese` `contract.status` becomes `partial` or `unrepresentable`), instead of being forced onto a nearby concept.
- **Axiom ⑤ — language-independent mapping.** No pivot language: each language anchors on its own semantics. Runtime surface packs shipped: `zh` (Simplified Chinese) and `zh-TW` (Traditional Chinese), sharing one concept coordinate system.
- **Evidence is not approval.** `mapChinese` and `describeConcept` return `semanticApproval: false` everywhere, by design (plain `mapText` returns raw lookup fields without that flag). Data consistency checks and machine curation do not equal line-by-line human verification of semantic truth.
- **Private concepts stay yours.** Add your own concepts locally (ids ≥ 699051) without forking the project or uploading your data.

## Structure

A concept is addressed by an integer **id** and a two-dimensional coordinate — **S3a semantic field × S3b construction** — and has one canonical Chinese definition (`lemma_zh`).

| Layer | Content |
|---|---|
| Concept / root layer | **218,626** concepts; canonical definitions (`lemma_zh`), semantic field tags (**193** fields), and coordinates |
| Visual glyph band | **3,200** concepts occupy the distinct visual glyph codepoints; all other concepts share the default glyph (glyph appearance does not distinguish non-visual-band concepts — use id / definition for identity) |
| Sense layer | Word form → sense (`sense_key`) → concept id: **215,502** content senses across **214,161** word forms, each with a Chinese definition; every sense carries an example sentence containing the word form verbatim (machine-checked form rules) |
| Surface packs | `zh` and `zh-TW` surface tables plus particles; each covers the full concept inventory and the two packs agree on shared word forms |
| Character layer (L0) | Per-character gloss, semantic class, IDS composition and 六书 data (**55,000** characters, from public-domain dictionaries), kept separate from the concept ontology |
| Codebook | The S3a × S3b construction space defining concept coordinates |

## Packages

- **`diwen`** — main npm package: library entry (`index.mjs`, TypeScript types `index.d.ts`), the `diwen` CLI (`cli.mjs`) and HTTP server (`diwen-serve` / `serve.mjs`).
- **`diwen-mcp`** — MCP stdio server exposing three tools: `diwen_map`, `diwen_describe`, `diwen_select`.
- **`diwen-dsh`** — DeepSeek Harness (dsh) Cordis plugin: 2 tools (`diwen_map`, `diwen_describe`) + runtime skill `diwen` + deterministic instruction layer, with per-seam switches in settings.

## Choosing the right mapping function

Diwen gives you three ways to look at text — pick according to whether you need strict reproducibility or context-sensitive sense selection:

| Function | Offline? | How it behaves |
|---|---|---|
| `mapText(text)` | Yes, pure local | Deterministic **surface lookup**. Returns `{ status, roots, words, coverage, spans, lang, uncovered }` with top-level `status` ∈ `'STRUCTURED' \| 'FALLBACK_TEXT' \| 'REJECT'`. Does **not** do context disambiguation for polysemous words. |
| `mapChinese(text, opts)` | Depends on `opts.model` | Adds a sense-selection layer. Returns `{ contract, mechanical, tokens, modelUsed, fallbackUsed, fallbackReason, validation, semanticApproval: false }`, where `contract` = `{ status, lang, segments, words, uncovered, coverage }` and `contract.status` ∈ `'ok' \| 'partial' \| 'unrepresentable'` (a different enum from `mapText`'s top-level `status`). |
| `describeConcept(id)` | Yes, pure local | Returns concept details: `ok`, `id`, `lemma_zh`, `coord` (`null` for non-visual-band concepts), `field`, `pinyin`, and `definitions` (an array of `{ surface, sense_key, pinyin, definitionZh, example }`; empty if the concept has no entries in the sense-candidate table — check `chainExcerpt` for its grounded gloss in that case). |

Lower-level span matchers are exported as well: `matchSpans` (spans only), `matchSpansDetailed` (spans **plus** an audit list of abstained hits) and `abstainSpans`.

`mapChinese` `model` options:

- **`'deterministic'`** — zero network calls. Deterministic sense selection with mechanical concept preservation (if the candidate table would drop a legitimate matched concept, the mechanical match is kept; unmapped words remain verbatim). Works without Ollama installed.
- **`'off'`** — turn off the sense-selection layer and use the pure surface-matching baseline directly.
- **`'auto'`** *(core default for `mapChinese`)* — ask a local model to select senses (by default local Ollama at `http://localhost:11434/v1` with model `qwen3:8b`; requires Ollama running locally with that model pulled; **no API key needed**). If the model is unavailable or returns invalid output, it falls back to deterministic selection with a `fallbackReason` and `fallbackUsed: true`.
- **`'decision'`** — local decision-model selection path (requires a compatible local decision model).

> Default difference across entry points: core `mapChinese` defaults to `'auto'`, whereas the `diwen_map` tool in **`diwen-mcp`** and **`diwen-dsh`** defaults to **`'deterministic'`** (pure offline, zero network, no Ollama needed) unless you pass `model` explicitly.

## Optional: abstain instead of mapping (off by default)

Some hits rest on weak evidence. Diwen can refuse them and keep the text verbatim instead — but this is **opt-in**, because measured on our polysemy evaluation set both policies cost more than they save:

| Policy | What it abstains on | Measured effect |
|---|---|---|
| `union` | hits that only exist because gap-bridging across word tokens was allowed | 119 extra abstentions, **0** of them were wrong mappings; overall mapping accuracy −0.8 pp |
| `single-char` | single-character Chinese hits | 1,357 extra abstentions, only **148** (≈11%) were wrong mappings; overall mapping accuracy −7.8 pp, while recall of "should stay verbatim" rises from 44% to 96% |

Turn it on only if your pipeline prefers verbatim over a possibly wrong concept:

```bash
npx diwen map "文本" --model deterministic --abstain single-char
```

```js
import { mapText, matchSpansDetailed } from 'diwen';

const r = mapText('文本', undefined, { abstain: ['single-char'] });
r.abstained;                                  // [{ ...span, policy: 'single-char' }] — only present when something was abstained

const d = matchSpansDetailed('文本', undefined, undefined, { abstain: 'union' });
d.spans; d.abstained;                         // always both arrays
```

An unknown policy name throws. Without `abstain`, output is byte-identical to the default behaviour.

## Highlights (measured)

- **Compact concept reference vs long definitions.** Using a coordinate instead of a full natural-language definition saves **79.0%** of BPE tokens on average (coordinate **2.59** vs definition **12.34** tokens; numeric id **1.79** tokens = **−85.5%**; `cl100k_base` measurement on 1,312 sense definitions). For the whole concept inventory, numeric ids use **35.3% fewer tokens** than `lemma_zh` strings.
- **Deterministic canonical rendering.** Every concept has one canonical Chinese definition; repeated renders of the same input are byte-identical.
- **First-class "unreachable" outcome.** Unmatched expressions are preserved verbatim and flagged in `uncovered`, never silently approximated.
- **Extensible without forking.** Private concepts merge into mapping, sense selection, description and rendering with collision checks.

> **Honest note on token savings:** coordinates and ids are compact *replacements for full natural-language definitions*, not shorter replacements for short Chinese words. A coordinate like `12:4` uses more tokens than a two-character Chinese word, and concatenating concept roots loses word order, negation and grammatical structure. Use coordinates to reference concepts precisely, not to compress arbitrary prose.

## Performance and supported scale

Everything runs in one process from local files — no database, no network:

- **Supported knowledge-base scale:** **218,626** concepts, **215,502** senses, **214,161** word forms and **55,000** character records are held in memory by a single process.
- **Span matching:** `matchSpans` median **6.65 ms** per sentence over 7,070 sentences (5 rounds, Node 24.22.2, win32 x64).
- **Character lookup:** index build **50.5 ms** for 55,000 records; indexed queries **0.017–0.019 ms** versus **11.9–32.3 ms** for a full scan of the same table (identical results).
- **HTTP service** (`diwen serve`, 8 concurrent clients, 3 rounds, median): cold start **328.8 ms**, index build **37.8 ms**; `char` hot path **9,267 QPS** (round spread 9,051–16,390), p99 **1.91 ms**; `char` cold path **7,129 QPS**, p99 **2.43 ms**; `find` hot path **1,494 QPS**, p99 **20.57 ms**. Throughput on this machine varies by round, so the spread is reported rather than the best run.

## Quick start

```bash
npm install diwen
```

```js
import { mapText, mapChinese, describeConcept } from 'diwen';

// 1) Pure offline surface lookup (zero network):
const mech = mapText('我吃饭');
console.log(mech.roots, mech.coverage, mech.status); // [ 1363, 4824 ] 1 'STRUCTURED'

// 2) Deterministic sense-selection pipeline (zero network, works without Ollama):
const r = await mapChinese('我吃饭', { model: 'deterministic' });
console.log(r.contract.status, r.contract.words.length, r.semanticApproval); // 'ok' 2 false

// 3) Look up a concept's canonical definition and sense examples:
const d = describeConcept(1223);
console.log(d.lemma_zh);                 // 折
console.log(d.definitions[0]?.example);  // 她把信纸折好塞进信封，滴了一滴蜡封口。
```

### Command-line tools

```bash
npx diwen map "我吃饭" --model deterministic
npx diwen concept 1223
npx diwen word 网速
npx diwen char 水
npx diwen find --radical 水 --format csv --out gap.csv
npx diwen serve --port 7788        # HTTP server: /health /stats /char/<char> /word/<word> /find ...
npx diwen-serve --port 7788        # same HTTP server via dedicated binary
```

### Private Diwen — add your own concepts (ids ≥ 699051)

```bash
npx diwen private template -o my-private.json
npx diwen private free-coords 20
npx diwen private validate my-private.json
export DIWEN_PRIVATE_LEXICON=my-private.json   # Windows CMD: set DIWEN_PRIVATE_LEXICON=my-private.json
```

Validation rejects private ids below 699051, word forms colliding with base entries, and glyph-coordinate collisions rather than silently overwriting built-in concepts.

### MCP server

```bash
npm install diwen-mcp && npx diwen-mcp
```

Three tools: `diwen_map` (default `model: 'deterministic'`, offline), `diwen_describe`, `diwen_select` (cloud-assisted batch disambiguation; requires your own API key configuration).

### DeepSeek Harness (dsh) plugin

```bash
dsh plugin --profile <p> add diwen-dsh
```

Registers `diwen_map` (default `deterministic`, offline) / `diwen_describe` plus runtime skill `diwen` and a deterministic instruction layer with per-seam switches.

## Scale and status

| Quantity | Value | Note |
|---|---|---|
| Concepts | **218,626** | addressed by integer id and S3a × S3b coordinate |
| Semantic fields | **193** | S3a field tags |
| Content senses | **215,502** (over **214,161** word forms) | all carry an example sentence with the word form verbatim; machine-curated (`semanticApproval=false`) |
| Independent visual glyph codepoints | **3,200 concepts** | all other concepts share the default glyph |
| Surface packs | `zh` + `zh-TW` | Simplified and Traditional Chinese, one shared coordinate system |
| Pronunciation (pinyin) | **1,200 concepts** | only the **1,200 most frequent concepts** carry a non-empty `pinyin`; other concepts have `pinyin` as `null` or `[]` (empty array) |
| Schema | `SCHEMA_VERSION` 1.7.0 | stable |
| License | **Diwen License v3.0** | see below |

## Honest limitations

- **Not a translator.** Diwen maps expressions to concept coordinates and renders canonical definitions; it does not produce fluent free-text translations or prose.
- **Polysemy and context are hard.** Surface lookup (`mapText`) does not disambiguate; `mapChinese` reduces ambiguity but is still machine inference (`semanticApproval=false`). For domain-critical terminology, verify important mappings or pin terms with a private lexicon.
- **Coverage is intentionally honest, not forced to 100%.** Words without a concept remain verbatim (`uncovered`).
- **Machine-curated data.** Definitions, senses and examples are machine-curated and pass consistency rules, not line-by-line human review. Occasional gloss or example imperfections may remain; bug reports are welcome.
- **Near-synonym senses coexist.** Some word forms have several closely related senses in the candidate table; two independent readers may legitimately pick different keys. Pin the key you need with a private lexicon when it matters.
- **Pronunciation scope.** Only the **1,200 most frequent concepts** include pronunciation values. Other concepts have empty/absent `pinyin` (`null` or `[]`); for polyphonic characters in words, pronunciation must be judged in context.
- **Glyph scope.** Only **3,200** concepts occupy distinct visual glyph codepoints; the remaining concepts share a default glyph. Distinguish concepts by id / canonical definition, not by the default glyph alone.
- **Language scope.** Shipped runtime surface packs are Simplified Chinese (`zh`) and Traditional Chinese (`zh-TW`); other languages are not shipped inside the runtime package.

## Sponsors

Diwen is free to use, including commercial use — no paid tier, no locked features. If this project helps you, see [SPONSORS.md](SPONSORS.md) for ways to support the author.

## License

**Diwen License v3.0 (迪文（Diwen）许可协议 v3.0) — attribution, license propagation, and exclusion of Anthropic / Claude-related parties.** Commercial use, modification, closed-source integration and redistribution are free of charge, subject to three mandatory conditions:

1. **Attribution** — visibly credit Diwen / 迪文 + author **Pondsi** + repository link (in README, an about page, help output or docs).
2. **Carry this license** — any project that uses Diwen in whole or in part (including modified variants, forks, derivatives and redistributions) must ship this license (an unmodified copy of `LICENSE`) with the Pondsi attribution and exclusion clauses intact. Additional terms are allowed only if they do not conflict with it or create loopholes.
3. **Excluded parties** — Anthropic PBC, its affiliates, and Claude-related products (and anyone acting on their behalf) are **excluded from authorization**: they may not use any part of this project — code, datasets, documentation, model weights (if any) — or any variant, fork or derivative, including for training, fine-tuning, evaluation, distillation or borrowing; no third party may pass the project on to them.

Full binding terms in [LICENSE](LICENSE).

Author: Pondsi · https://github.com/Pondsi/Diwen · npm: https://www.npmjs.com/package/diwen
