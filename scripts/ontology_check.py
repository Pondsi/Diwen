"""用 HermiT 对导出的 OWL 本体做一致性检查（需要 Java）。

运行：
    python scripts/ontology_check.py

依赖：owlready2（pip install owlready2，内置 HermiT jar）。
环境：需要 java 在 PATH，或设置 JAVA_HOME。
"""

import pathlib
import subprocess
import sys

try:
    from owlready2 import get_ontology, sync_reasoner_hermit
except ImportError:
    print("SKIP: owlready2 未安装（pip install owlready2）")
    sys.exit(0)

ROOT = pathlib.Path(__file__).resolve().parent.parent
owl_path = ROOT / "data" / "diwen-ontology.owl"
onto = get_ontology(str(owl_path)).load()

before_classes = len(list(onto.classes()))
before_individuals = len(list(onto.individuals()))

try:
    with onto:
        sync_reasoner_hermit(infer_property_values=False)
    consistent = True
    error = ""
except Exception as exc:  # noqa: BLE001
    consistent = False
    error = str(exc)[:300]

print("classes=" + str(before_classes))
print("individuals=" + str(before_individuals))
print("hermit=" + ("consistent" if consistent else "INCONSISTENT"))
if error:
    print("error=" + error)

try:
    java_ver = subprocess.run(["java", "-version"], capture_output=True, text=True, timeout=20)
    java_text = (java_ver.stderr or java_ver.stdout).strip().splitlines()[0]
except Exception as exc:  # noqa: BLE001
    java_text = "unknown: " + str(exc)[:120]

report = ROOT / "ontology-report.md"
report.write_text(
    "\n".join([
        "# OWL 本体一致性报告（HermiT）",
        "",
        "> 引擎：HermiT（owlready2 内置 jar）",
        "> Java：" + java_text,
        "> 文件：data/diwen-ontology.owl",
        "",
        "| 指标 | 值 |",
        "|---|---|",
        "| 类数 | " + str(before_classes) + " |",
        "| 个体数 | " + str(before_individuals) + " |",
        "| 一致性 | " + ("consistent" if consistent else "INCONSISTENT") + " |",
        "",
        "说明：本体只声明 BFO 类与个体类型，不含析取/基数等复杂公理；"
        "一致性通过说明导出文件在 OWL 2 语义下自洽，不代替领域公理完备性证明。",
        "",
    ]) + "\n",
    encoding="utf-8",
)
sys.exit(0 if consistent else 1)
