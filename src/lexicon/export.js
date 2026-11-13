// 词典导出：YAML（人读/给 Protégé 前处理）与 OWL RDF/XML（本体原型）。
// 需求 §九 #2 的产出物：YAML 词典 + Protégé 本体原型 + HermiT 检查结果。
// 说明：HermiT 需要 Java + jar，本模块只负责**确定性导出**；
// 一致性检查结果另行说明（本机无 Java 时不伪造）。

const q = (s) => '"' + String(s).replace(/"/g, '\\"') + '"';

export function toYaml(roots) {
  const lines = ['# 迪文词根词典（自动生成，勿手改）', '# 生成源：data/roots.json', 'roots:'];
  for (const r of roots) {
    lines.push('  - id: ' + r.id);
    lines.push('    s3a: ' + r.s3a);
    lines.push('    s3b: ' + r.s3b);
    lines.push('    field: ' + q(r.field));
    lines.push('    lemma_en: ' + q(r.lemma_en));
    lines.push('    lemma_zh: ' + q(r.lemma_zh));
    lines.push('    bfo_type: ' + q(r.bfo_type));
    if (Array.isArray(r.place) && r.place.length > 0) {
      lines.push('    place:');
      for (const p of r.place) lines.push('      - { role: ' + q(p.role) + ', type: ' + q(p.type) + ' }');
    }
    if (Array.isArray(r.nsm) && r.nsm.length > 0) {
      lines.push('    nsm: [' + r.nsm.map(q).join(', ') + ']');
    }
  }
  return lines.join('\n') + '\n';
}

export function toOwl(roots) {
  const bfo = [...new Set(roots.flatMap((r) => [r.bfo_type, ...(r.place || []).map((p) => p.type)]))].sort();
  const out = [];
  out.push('<?xml version="1.0" encoding="UTF-8"?>');
  out.push('<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"');
  out.push('         xmlns:rdfs="http://www.w3.org/2000/01/rdf-schema#"');
  out.push('         xmlns:owl="http://www.w3.org/2002/07/owl#"');
  out.push('         xmlns:diwen="https://github.com/Pondsi/Diwen#">');
  out.push('  <owl:Ontology rdf:about="https://github.com/Pondsi/Diwen"/>');
  for (const t of bfo) {
    out.push('  <owl:Class rdf:about="https://github.com/Pondsi/Diwen#' + t + '">');
    out.push('    <rdfs:label xml:lang="en">' + t + '</rdfs:label>');
    out.push('  </owl:Class>');
  }
  for (const r of roots) {
    out.push('  <owl:NamedIndividual rdf:about="https://github.com/Pondsi/Diwen#root_' + r.id + '">');
    out.push('    <rdf:type rdf:resource="https://github.com/Pondsi/Diwen#' + r.bfo_type + '"/>');
    out.push('    <rdfs:label xml:lang="zh">' + r.lemma_zh + '</rdfs:label>');
    out.push('    <rdfs:label xml:lang="en">' + r.lemma_en + '</rdfs:label>');
    out.push('    <diwen:s3a rdf:datatype="http://www.w3.org/2001/XMLSchema#integer">' + r.s3a + '</diwen:s3a>');
    out.push('    <diwen:s3b rdf:datatype="http://www.w3.org/2001/XMLSchema#integer">' + r.s3b + '</diwen:s3b>');
    if (r.nsm && r.nsm.length) {
      out.push('    <diwen:nsm>' + r.nsm.join(' ') + '</diwen:nsm>');
    }
    out.push('  </owl:NamedIndividual>');
  }
  out.push('</rdf:RDF>');
  return out.join('\n') + '\n';
}
