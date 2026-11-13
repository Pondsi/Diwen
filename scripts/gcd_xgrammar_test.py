"""真实 token 级 GCD 验证（需 Python + xgrammar）。

用途：把迪文 Schema 编译成 XGrammar 语法，逐字符喂入合法/非法 JSON，
确认合法串被接受、非法串在越界处被拒绝。

运行：
    pip install xgrammar
    python scripts/gcd_xgrammar_test.py

说明：这是附加验证，不参与 Node 自检；本机无 Python 时请忽略。
"""

import json
import pathlib
import sys

try:
    import xgrammar as xgr
except ImportError:
    print("SKIP: xgrammar 未安装（pip install xgrammar）")
    sys.exit(0)

ROOT = pathlib.Path(__file__).resolve().parent.parent
schema = json.loads((ROOT / "src" / "schema" / "diwen.schema.json").read_text(encoding="utf-8"))

word = {"s1": "S_A", "s2": "A", "s3a": 0, "s3b": 3, "s4": "OBS", "s5": "LG", "s6": "PRED", "s7": "N"}
valid = {"reasoning": "r", "words": [word]}
invalid_extra = {"reasoning": "r", "words": [dict(word, foo=1)]}
invalid_enum = {"reasoning": "r", "words": [dict(word, s4="MAYBE")]}
invalid_range = {"reasoning": "r", "words": [dict(word, s3a=60)]}
invalid_missing = {"reasoning": "r", "words": [{k: v for k, v in word.items() if k != "s6"}]}
invalid_time = {"reasoning": "r", "words": [dict(word, time="")]}
invalid_ref = {"reasoning": "r", "words": [dict(word, ref={"scheme": "kb", "id": "x", "type": "Magic"})]}
invalid_rel = {"reasoning": "r", "words": [dict(word, wid="a"), dict(word, wid="b")],
               "relations": [{"from": "a", "to": "b", "type": "FOO"}]}
valid_tree = {"reasoning": "r", "words": [dict(word, tense="PAST"), dict(word, s6="ARG", scope=0)]}
valid_rel = {"reasoning": "r", "words": [dict(word, wid="a"), dict(word, wid="b")],
             "relations": [{"from": "a", "to": "b", "type": "ARG"}]}

grammar = xgr.Grammar.from_json_schema(schema)

# 字节级词表（256 个单字节 token）：不依赖任何外部 tokenizer 就能做
# 字符级接受/拒绝测试，用于验证"越界即被掩码挡住"。
byte_vocab = [bytes([i]) for i in range(256)]
tokenizer_info = xgr.TokenizerInfo(byte_vocab)
compiler = xgr.GrammarCompiler(tokenizer_info)
compiled = compiler.compile_grammar(grammar)


def make_matcher():
    return xgr.GrammarMatcher(compiled)


def accepts(text):
    matcher = make_matcher()
    # is_completed 表示语法已到达可接受状态；is_terminated 还需 EOS token，
    # 字节词表没有 EOS，因此以 is_completed 为准。
    return matcher.accept_string(text) and matcher.is_completed()


checks = [
    ("合法文档应被接受", valid, True),
    ("未知字段应被拒绝", invalid_extra, False),
    ("非法枚举应被拒绝", invalid_enum, False),
    ("越界整数应被拒绝", invalid_range, False),
    ("缺必填字段应被拒绝", invalid_missing, False),
    ("空 time 应被拒绝", invalid_time, False),
    ("ref 非法 BFO 类型应被拒绝", invalid_ref, False),
    ("非法关系类型应被拒绝", invalid_rel, False),
    ("结构树 + 时体应被接受", valid_tree, True),
    ("wid + relations 应被接受", valid_rel, True),
]

failed = 0
for name, doc, expected in checks:
    got = accepts(json.dumps(doc, ensure_ascii=False))
    ok = got == expected
    print(("PASS " if ok else "FAIL ") + name + " (accepted=" + str(got) + ")")
    failed += 0 if ok else 1

report = ROOT / "gcd-xgrammar-report.md"
lines = [
    "# GCD 真实引擎验证（XGrammar）",
    "",
    "> 引擎：xgrammar（Python 扩展），字节级词表（256 个单字节 token），无外部 tokenizer 依赖。",
    "> 方法：Schema 编译为语法 → 逐字符 accept_string → is_completed 判定。",
    "",
    "| 用例 | 期望 | 实得 | 结果 |",
    "|---|---|---|---|",
]
for name, doc, expected in checks:
    got = accepts(json.dumps(doc, ensure_ascii=False))
    lines.append("| " + name + " | " + ("accept" if expected else "reject") + " | " + ("accept" if got else "reject") + " | " + ("PASS" if got == expected else "FAIL") + " |")
lines.append("")
lines.append("合计 " + str(len(checks) - failed) + "/" + str(len(checks)) + "。")
report.write_text("\n".join(lines) + "\n", encoding="utf-8")

print("xgrammar " + str(getattr(xgr, "__version__", "unknown")) + " failed=" + str(failed))
sys.exit(1 if failed else 0)
