// 迪文（Diwen）v6.0 对外统一入口
// 设计原则：机器层（JSON + GCD）为生成侧唯一真相；GCF 只用于传输/存储；
// 视觉层（9 格图案 + 外环）为派生视图，不入机器层；S8 只做视觉校验。
export {
  DIWEN_VERSION, S1, NSM_COUNT, S3B_CONSTRUCTIONS, SYLLABLES,
  S3A_MAX, S3A_VISUAL_MAX, DEFAULT_GLYPH, S3B_MAX, GRID_LAYOUT, READING_ORDER, DATA_SLOTS, SLOT_TO_FIELD, MIN_HAMMING,
} from './core/constants.js';

export { S8_WEIGHTS, S8_MODULUS, S8_SIZE, S8_SLOT_VALUES, S8_ROW_SLOTS, slotPatternId, s8Code, s8Matrix, s8SlotSignature, s8SignatureValue, s8RowsOf, s8RowsFromMatrix, s8MatrixFromRows, computeS8, verifyS8, localizeS8, hamming, normalizeSlots } from './core/s8.js';

export { validateDocument, checkStructure } from './schema/index.js';
export { TENSES, RELATION_TYPES, BFO_REF_TYPES, SCALAR_PATCH_FIELDS, parentsOf } from './validate/structure.js';

export { loadLexicon, validateLexicon, buildIndex } from './lexicon/index.js';
export {
  PRIVATE_ID_MIN, PRIVATE_ID_MAX, privateLexiconPath, privateCandidatesPath,
  validatePrivateRoots, loadPrivateRoots, freeCoordinates, privateTemplate,
} from './lexicon/private.js';
export {
  PACKAGE_FORMAT, PRIVATE_CAPACITY, resolvePrivateDir, baseRootsHash, computeMergedPrivate,
  validatePrivatePackage, exportPrivatePackage, writePrivatePackage, readPrivatePackage,
  importPrivatePackage, uninstallPrivatePackage, listPrivatePackages, readInstalledPrivate,
  mergeCandidates, mergeEnhance, combineRoots,
} from './lexicon/private-package.js';
export { validateNamespacePack, mergeLexicon, BASE_ROOTS, MAX_CUSTOM_ROOTS, BASE_FRAMES } from './lexicon/namespace.js';

export { loadFrames, validateFrames, resolvedSlots, matchFrame, instantiate, frameStats } from './frames/index.js';

export { checkTypes, resolveFrame, L2_ERRORS, MAX_TYPE_DEPTH_DEFAULT } from './validate/l2.js';
export { default as checkSituational, checkSatisfiability, checkDrs, isCompatible, S4_BFO_COMPAT } from './validate/l3.js';
export { drs, atom, rel, not, imp, or, exists, validateDrs, drsTrue, isSatisfiable, wordsToDrs, TEMPORAL_RELATIONS } from './validate/drs.js';
export { MOVES, createProtocol, commitments, openObligations, isConsistent, applyMove, runDialogue, detectBreaches, breaches, transitionTable, exportTransitionTable } from './validate/l4.js';

export { unifySignature, composeRoot, composeRecursive, checkDepth, MAX_DEPTH } from './compose/engine.js';
export { loadAxioms, validateAxioms, axiomFor, checkInstance, parseAtom, AXIOMS_PATH } from './compose/axioms.js';
export { makeChainSpec, makeTreeSpec, countSpecNodes, measure, runBenchmark, formatBenchMarkdown } from './compose/bench.js';
export { listJsonFiles, runBatch, formatBatchTable, docDiff, snapshotDir, diffSnapshots, watchCycles, isEmptyChanges, summarizeChanges } from './cli-tools.js';

export { encode, decode, roundTrip, compareToJson, estimateTokens, GcfSession, MAGIC, VERSION } from './codec/gcf.js';
export { diffDocument, applyPatch, encodePatch, decodePatch, comparePatchSize, patchRoundTrip, validatePatch, deepEqual, PATCH_VERSION } from './codec/patch.js';

export { renderCells, renderDocument, wordCellsOf, isGlyphRenderable, decodeCells, describeS8, SLOT_POSITION, decodeDocument, flattenCells, flattenDocument, roundTripWord, roundTripDocument, toSVG, toAscii, slotsOf, CELL_SIZE, CELL_GAP, OUTER_PAD, CORNER_SIZE, WORD_GAP, MAX_COLUMNS, DOC_FORMAT } from './render/index.js';
export { toStructureSVG } from './render/structure.js';
export {
  encodeOuter, decodeOuter, renderOuterSpec, parseOuterSvg, outerRoundTrip,
  normalizeForce, fnv1a32, bitsOf32, bitsTo32, confidenceTicks, verifyGrounding,
  FORCE_LEVELS, OUTER_CONF_STEP, OUTER_CONF_TICKS, OUTER_GROUND_BITS,
  OUTER_GROUND_COLS, OUTER_GROUND_ROWS,
} from './render/outer.js';
export { SLOT_PATTERNS, SLOT_VALUES, patternFor, valueForPattern, nearestPattern, slotMinDistance } from './render/pattern.js';
export { parseSvgGeometry, inferFrameSize, segmentRects, segmentSvg, SEGMENT_TOL } from './render/segment.js';
export { decodeSVG, inferCellSize, matrixAt } from './render/decode-svg.js';

export { KnowledgeBase, createKB, GUARD_STATES, KB_PATH, evaluateSpec, formatGuardReport } from './kb/index.js';
export { normalizeDoc, normalizeWord, normalizeRelations, canonicalJson, stableStringify, contentHash, equivalentDocs } from './normalize/index.js';
export { normalizeSemantic, semanticCanonicalJson, equivalentSemantics } from './normalize/semantic.js';
export { canonicalizeWordOrder } from './normalize/semantic.js';
export { loadRootAliases, validateAliases, aliasIndex, applyAliases, ALIASES_PATH } from './normalize/aliases.js';
export { decideDrs, isDecided, DECISION } from './validate/decision.js';
export { GCD_KEYWORDS, auditSchemaKeywords, runGcdAcceptance } from './gcd/index.js';
export { downsample, perturb, slotAccuracy, robustnessMatrix, ROBUST_SLOTS } from './glyph/robustness.js';
export { benchmarkDedup, formatDedupReport } from './codec/bench.js';
export { toYaml, toOwl } from './lexicon/export.js';
export { timeIt, runPerfSuite, formatPerfReport } from './bench/perf.js';
export { mapText, matchRoots, lemmaIndex, evaluateMapping, formatMappingReport } from './mapping/index.js';
export { loadLexiconAliases, validateLexiconAliases, LEXICON_ALIASES_PATH } from './mapping/index.js';
export { buildMappingPrompt, parseMappingResponse, evaluateModelResponse } from './mapping/protocol.js';
export { evaluateThresholds, formatCalibrationReport, DEFAULT_GRID } from './mapping/calibrate.js';
export { measureCoverage, formatCoverageReport } from './mapping/coverage.js';
export { evaluatePredicted, formatModelReport } from './mapping/model-eval.js';
export { mapChinese, describeConcept, fillContractToDoc, loadCandidates, CANDIDATES_PATH } from './mapping/pipeline.js';
export { mapChineseNoise, symbolicContradiction, correctHypothesis, misuseCheck } from './mapping/noise-gate.js';
export { renderConcept, renderDoc, dispatch, registerOf } from './mapping/render-expr.js';
export { loadEnhance, buildEnhanceAddon, buildDecisionPrompt, abstain, ABSTAIN_THRESHOLD, calibrateThreshold, loadThresholds, domainOfSense, resolveDomainThreshold } from './mapping/wsd-enhance.js';
export { decisionSelect, clearDecisionCache } from './mapping/decision-provider.js';
export { loadCaps, requiredChoices, checkModelCapacity, modelAllowed, classifyModelError, CAPS_PATH } from './mapping/model-capacity.js';
export { retrieveFewshot, escalationFlag, buildCritiquePrompt } from './mapping/cloud-enhance.js';
export { ensembleSelect, cascadeSelect } from './mapping/cloud-ensemble.js';
export { selectSenses, evaluateAdapter, deterministicSelect, PROVIDER_PRESETS, resolveProvider } from './mapping/model-adapter.js';
export { wrapAsFillContract, validateFillContract, validateCandidateChoice, rootIndex } from './mapping/fill-contract.js';
export { buildSenseSelectionPrompt, parseSenseSelectionResponse, senseSelectionPredictions, candidateIndex, evaluateSenseSelection, dualStrategyDivergence } from './mapping/sense-selection.js';
export { LANG_CODES, LANG_REGISTRY, BASE_ID_SPACE_OWNER, getLangConfig, listLanguages, morphologyOptions, assertRegistryInvariants } from './mapping/lang/lang-registry.js';
export { mapLanguage, evaluateLanguage, loadLangConcepts, loadLangCandidates, loadLangGold, isLangLocalId, makeLocalId, legacySurfaceForms, auditMappingInvariant, assertMappingInvariant, crossLanguageMergeGate, assertMergeAllowed, proposeCrossLanguageMerge, recordIndependentCompletion } from './mapping/lang/independent-mapping.js';
export { enableLanguage, disableLanguage, isLanguageActive, activeLanguages, checkEnableGate, gateReport, resolveModeWithLanguages } from './mapping/lang/enable-switch.js';
export { validateLangGold, validateLangCandidates, crossCheckGoldCandidates, definitionFieldFor, langConceptId, inLangIdSpace } from './mapping/lang/lang-data-schema.js';
export { auditLanguageIndependence } from './mapping/lang/no-pivot-harness.js';
export { canProposeMerge, proposeMergeCandidates } from './mapping/lang/post-merge-gate.js';

export { SYLLABLE_SLOTS, SLOT_WEIGHTS, syllableFor, isValidSyllable, parseSyllable, slotsToKey, syllableIndex, toneFor, TONE_CONTOURS } from './phon/syllables.js';
export { slotDomain, buildProbeGrid, buildLookupTables, slotsForSyllable, checkPhonS8Consistency } from './phon/consistency.js';
export { readingOfGlyph, readingOf, readingOfSequence, isValidReading, geometryOfReading, activeReadings, s3aGeometry, s3bGeometry, S3A_GEOMETRY, S3B_GEOMETRY, CONSONANT_BY_GEOMETRY, VOWEL_BY_GEOMETRY, S3A_SKELETON_COUNT, S3B_SKELETON_COUNT } from './phon/form-reading.js';

export { verifyConstraints, S3A_GLYPHS, S3B_MARKERS } from './glyph/primitives.js';
