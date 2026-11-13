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

grammar = xgr.Grammar.from_structured_schema(schema)
matcher = grammar.matcher()


def accepts(text):
    matcher.reset()
    return matcher.accept_string(text) and matcher.is_terminated()


checks = [
    ("合法文档应被接受", valid, True),
    ("未知字段应被拒绝", invalid_extra, False),
    ("非法枚举应被拒绝", invalid_enum, False),
]

failed = 0
for name, doc, expected in checks:
    got = accepts(json.dumps(doc, ensure_ascii=False))
    ok = got == expected
    print(("PASS " if ok else "FAIL ") + name + " (accepted=" + str(got) + ")")
    failed += 0 if ok else 1

print("xgrammar", getattr(xgr, "__version__", "unknown"), "failed=", failed)
sys.exit(1 if failed else 0)
