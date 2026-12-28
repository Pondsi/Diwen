# Diwen (迪文) — a concept coordinate system for machines

> Published to npm as **`diwen`** · Chinese overview: [说明.md](https://github.com/Pondsi/Diwen/blob/main/说明.md)

Diwen is a **machine-verifiable concept coordinate system** for agent-to-agent exchanges and for the deterministic content of natural-language ↔ machine interaction. It anchors meaning to discrete concept coordinates, so machines can **align precisely** — and every concept renders back to exactly one canonical Chinese definition.

Diwen is **not a translator** and does not generate prose. It is a verifiable semantic layer above natural language.

## Design philosophy

**The problem.** Natural language is ambiguous and drifts in use. When machines need to exchange meaning — or when a deterministic fact must survive between an LLM and a program — passing strings is lossy and unverifiable. Diwen's answer is a discrete, addressable coordinate for every concept, with a deterministic canonical rendering, and an explicit contract for everything that does not fit.

The design follows four axioms and a set of honesty rules:

- **Axiom ① — Diwen → natural language is unique and deterministic.** Each concept renders to exactly one canonical Chinese definition. Determinism is the invariant: full round-trip over the whole inventory, 0 identity failures / 0 determinism failures.
- **Axiom ② — natural language → Diwen is not unique, and may be unreachable.** A word can carry several senses; mapping therefore requires model word-sense disambiguation (WSD), not a mechanical rule.
- **Axiom ④ — no concept means verbatim, not guessed.** Diwen never forces a nearby concept. The original text is preserved verbatim; "unreachable" is a first-class, honest outcome. (Measured abstention: recall 0.9931, precision 0.9983.)
- **Axiom ⑤ — language-independent mapping.** No pivot language: each language anchors on its own semantics and maps directly; cross-language merging is reviewed afterwards, and *not merging is the normal case*. Shipped surface packs: zh (simplified) + zh-TW (traditional).
- **Evidence is not approval.** `semanticApproval` is `false` everywhere, and stays false by design. Mechanical invariants bound *consistency*, not *semantic truth*; consensus is evidence, never a rubber stamp.
- **Uncertainty is expressed, not hidden.** When a hard label is statistically unreliable, the system ships a calibrated candidate set and says so; metrics that miss their target are stated as such.
- **Private concepts, your data.** Users can add private concepts (ids ≥ 699051) without forking or uploading anything.

## Structure

**Coordinates.** A concept is addressed by an integer id and by a two-dimensional coordinate — **S3a semantic field × S3b construction** — plus one canonical Chinese definition. Around that core sit the seven data slots (S1–S7) carried by each mapped concept word.

**Layers:**

| Layer | Content |
|---|---|
| Concept / root layer | 218,626 concepts; canonical definitions; coordinates; field tag with calibrated provenance; the glyph band (3,200 renderable glyphs; all other concepts share the default glyph) |
| Sense layer | Word form → sense (`sense_key`) → concept links: **215,315** verified content senses, each with definition and three real, voted example sentences; form-ownership rules (spelling variants never mint new concepts; shared forms agree across surface packs) |
| Surface packs | Per-language surface tables (`zh`, `zh-TW`) plus particles; each pack covers every concept |
| Character layer (L0) | Per-character gloss, semantic classes, IDS composition and 六书 from public-domain dictionaries — kept physically separate from the concept ontology |
| Codebook | The S3a × S3b construction space that gives each concept its coordinates |

**Packages:**

- `diwen` — npm package: runtime loader (`index.mjs`, `env.cjs`, `index.d.ts`, `serve.mjs`), core (`dist/core.mjs`), JSON schema, and the concept data file (`dist/data.enc`).
- `diwen-mcp` — MCP server: `diwen_map`, `diwen_describe`, `diwen_select`.
- `diwen-dsh` — DeepSeek Harness (dsh) Cordis plugin: tools + runtime skill + deterministic force layer.

**Mapping contract.** `mapText` / `mapChinese` return a structured result: `status`, `lang`, `words` (six/seven-slot coordinates per concept word), `roots` (concept ids), `spans`, `coverage`, `uncovered` — words without a concept stay uncovered (verbatim). No result is fabricated; `semanticApproval` is always `false`.

## Highlights (measured, not advertised)

- **Coordinates instead of strings.** A concept reference costs **2.86 tokens** (coordinate) vs **10.98 tokens** (natural-language definition) — **−73.9%**; by numeric id **1.71 tokens = −84.5%** (real `cl100k_base` BPE, 852 mapped senses).
- **Deterministic render**, verified by full-inventory round-trip: **0 / 0** failures.
- **A first-class "unreachable" contract** with measured abstention precision/recall — instead of silently fuzzy-matching.
- **215,315 verified content senses, 100% with three real example sentences** — machine-checked: word form verbatim, 10–30 characters, never a paraphrase of the definition.
- **Calibrated field labels**; low-confidence concepts carry calibrated **candidate sets** instead of unreliable hard labels.
- **Private extension without forking** — user concepts merge into mapping / WSD / describe / render; glyph coordinates are collision-checked.

## Use cases — with the measured benefit

| Scenario | What Diwen adds | Measured benefit |
|---|---|---|
| **Multi-agent collaboration** | Agents exchange concept coordinates instead of re-describing meanings in ambiguous NL | Concept reference **2.86 tokens vs 10.98 = −73.9%**; by id **1.71 tokens = −84.5%** |
| **Sub-agent communication** | Lead ↔ sub-agents exchange tasks/results as deterministic concepts | Same compact reference; rendering **100% deterministic** over the whole inventory |
| **Deterministic knowledge base** | Knowledge anchored to machine-verifiable concepts, not fuzzy text | Canonical concept index: id vs lemma **−35.3%** tokens; coordinate vs definition **−73.9%** |
| **Context summaries / prompts** | Compressed meaning as stable concept coordinates | Compact references **−74–88%** vs definitions; stable across turns and models |
| **Error correction (any NL→Diwen)** | Model WSD picks the right sense, or honestly abstains | Polysemous words: mechanical **0.192 → ~0.99** with WSD (**≈ +80 pp**) |
| **Real-time / local** | Local decision models, sub-second | d3:4b **0.09 s**, clef-flash **0.16 s**, clef **0.45 s** per example |

Blind WSD concept accuracy on a frozen polysemy subset: **0.9923** (qwen4) / **0.9933** (deepseek), zero leakage.

## Quick start

```bash
npm install diwen
```

```js
import { mapChinese, describeConcept } from 'diwen';

// Natural language → Diwen (Axiom ② sense selection; Axiom ④ verbatim abstention)
const r = await mapChinese('我吃饭', { model: 'deterministic' }); // 'auto' | 'decision' | 'off'
console.log(r.contract.status, r.contract.words, r.semanticApproval); // semanticApproval is always false

// Diwen → unique Chinese definition (Axiom ①)
console.log(describeConcept(1223).lemma_zh); // 折
```

- `model: 'decision'` uses a local ollama decision model with calibrated abstention; `enhance: true` enables the enhancement layer.
- The segmentation dependency `@node-rs/jieba` is installed automatically.

### Private Diwen — add your own concepts

```bash
diwen private template -o my-private.json     # scaffold (ids must be ≥ 699051)
diwen private free-coords 20                  # list free glyph coordinates
diwen private validate my-private.json        # partition / collision / schema check
export DIWEN_PRIVATE_LEXICON=my-private.json  # merged into the lexicon at load
```

### MCP server

```bash
npm install diwen-mcp && npx diwen-mcp
```

Three tools: `diwen_map`, `diwen_describe`, `diwen_select`.

### DeepSeek Harness (dsh) plugin

`diwen-dsh` registers `diwen_map` / `diwen_describe` plus a runtime skill, and adds a deterministic **force layer** (required system-prompt instruction · pre-step input projection · post-execute result projection), each seam individually switchable in settings.

### Character glossary (CLI & HTTP)

```bash
diwen char 水                                   # per-character gloss, class, IDS, liushu
diwen find --radical 水 --format csv --out gap.csv
diwen serve --port 7788                          # /health /stats /char/<char> /find ...
```

## Scale and status

| Quantity | Value | Note |
|---|---|---|
| Concepts | **218,626** | 193 semantic fields; the explicit unverified field pool (`abstract1`) is empty |
| Verified content senses | **215,315** | **100%** carry three real, voted, machine-checked example sentences |
| Glyph band | 3,200 concepts | carry a renderable glyph; the rest share the default glyph |
| Surface packs | zh + zh-TW | both cover every concept; shared forms agree across packs |
| Frozen gold (v2) | 6,575 sentences | exact span+concept **0.3028** (1,991 / 6,575); cluster-bootstrap half-width 4.43 pp — **±3 pp NOT achieved (UNDERPOWERED)** — disclosed |
| Compound-word mapping accuracy (C1) | **0.9660** | 206 real-domain compound cases, mechanical longest match |
| Blind WSD | 0.9923 / 0.9933 | frozen polysemy subset, zero leakage |
| Pinyin readings | 2,525 corrections accepted | cross-checked against independent dictionaries |
| Regression | 720 / 0 + SELFTEST OK | standalone 77 / 77; MCP 45 / 45; full-inventory round-trip 0 / 0 |
| Schema | `SCHEMA_VERSION` 1.7.0 | stable |

## Honest limitations

- Coverage is **not 100% by design** (Axiom ④); words without a concept are preserved verbatim, never fabricated.
- Most of the 218k concepts are **machine-curated** (`semanticApproval = false`): the mechanically enforced invariants (id contiguity, form ownership, cross-pack agreement, field-share gate, round-trip determinism) bound the data's *consistency*, not its *semantic truth*.
- Definition layer: sampled audit defect rate **2.67%** (95% CI [0.84%, 4.49%]).
- Field tags carry calibrated precision; low-confidence concepts ship calibrated **candidate sets** rather than unreliable hard labels.
- Deliverable scripts today: **Simplified Chinese + Traditional Chinese** sharing one coordinate system; the other 25 languages remain roadmap.

## Sponsors

Diwen is free to use (commercial use permitted) — no paid tier, no locked features. If this project helps you, see [SPONSORS.md](SPONSORS.md) for ways to support the author.

## License

**Diwen License v3.0 — attribution, same-license propagation, and an exclusion for Anthropic and Claude-related products.** Commercial use, modification, closed-source integration and redistribution are free of charge, under three mandatory conditions:

1. **Attribution** — visibly credit Diwen / 迪文 + author **Pondsi** + repository link (README, about page, help output or docs).
2. **Carry this license** — any project that uses Diwen in whole or in part (including modified variants, forks, derivatives and redistributions) must ship this license (the unmodified `LICENSE`) with the Pondsi attribution and exclusion clause intact. Additional terms are allowed only if they do not conflict with it or create loopholes.
3. **Excluded from the license** — Anthropic PBC, its affiliates, and Claude-related products (and anyone acting for them) receive no authorization: they may not use any part of this project — code, datasets, documentation, model weights (if any) — or any variant, fork or derivative, including for training, fine-tuning, evaluation, distillation or borrowing; no third party may pass the project on to them.

Full terms in [LICENSE](LICENSE).

Author: Pondsi · https://github.com/Pondsi/Diwen · npm: https://www.npmjs.com/package/diwen
