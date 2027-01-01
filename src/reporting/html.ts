import { createHash } from 'node:crypto';
import type { Finding, Report } from '../domain/contracts.ts';
export const escapeHtml = (value: unknown): string => String(value).replace(/[&<>"']/g,
  c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const css = `:root{font-family:Segoe UI,Arial,sans-serif;color:#173049;background:#eef3f8}*{box-sizing:border-box}body{margin:0}main{max-width:1200px;margin:auto;padding:32px 24px}header{padding:30px;background:#112d46;color:white;border-radius:14px}h1{font-size:32px;margin:8px 0}h2{margin-top:30px}.eyebrow{font-size:12px;letter-spacing:2px;color:#86dccf}.muted{font-size:14px;color:#52677d}header .muted{color:#c7d9e9}.metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:12px;margin:20px 0}.metric,.card{background:white;border:1px solid #d9e3ed;border-radius:12px;padding:20px}.metric strong{display:block;font-size:30px;color:#176c67}.metric span{font-size:13px}.banner{background:#fff3cf;border-left:4px solid #ab7800;padding:14px}.card{margin:12px 0}.pill{display:inline-block;background:#e4edf7;padding:5px 10px;border-radius:16px;font-size:12px;margin:2px}.critical{background:#fce2e5;color:#882232}.high{background:#fff0d0;color:#7b5700}details{border-top:1px solid #e0e6ed;padding-top:12px;margin-top:12px}summary{cursor:pointer;font-weight:600}pre{white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px;background:#f2f5f8;padding:14px;border-radius:8px}table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:8px;border-bottom:1px solid #e1e7ee;vertical-align:top;font-size:14px}th{width:165px}code{overflow-wrap:anywhere}footer{font-size:12px;color:#52677d;margin-top:25px}`;
const pill = (text: string, style = '') => `<span class="pill ${escapeHtml(style)}">${escapeHtml(text)}</span>`;
function finding(f: Finding, investigation?: import('../intelligence/contracts.ts').Investigation): string {
  const intelligence = investigation ? `<h4>Root-cause hypothesis · ${escapeHtml(investigation.source)}</h4>
<p>${escapeHtml(investigation.hypothesis.statement)}</p><p>Category: ${escapeHtml(investigation.hypothesis.category)} · Evidence support: ${escapeHtml(investigation.confidence.score)} (${escapeHtml(investigation.confidence.band)}) · Output check: ${escapeHtml(investigation.evaluation.status)} ${escapeHtml(investigation.evaluation.reasons.join(', '))}</p>
<p>Provider: ${escapeHtml(investigation.provider)} · Model: ${escapeHtml(investigation.model)} · ${escapeHtml(investigation.promptVersion)}</p>
<p>Evidence references: ${escapeHtml(investigation.hypothesis.citations.join(', '))}</p>
<ul>${investigation.hypothesis.checks.map(c=>`<li>${escapeHtml(c)}</li>`).join('')}</ul>
<p>Review: ${investigation.reviewRequired?'Required · pending in external ledger':'Provisional'}</p>
<h4>Reviewed precedents · not causal proof</h4>${investigation.history.length?investigation.history.map(c=>`<p>${escapeHtml(c.id)} · ${escapeHtml(c.match)} (${escapeHtml(c.similarity)}) · ${escapeHtml(c.category)}: ${escapeHtml(c.rootCause)}</p>`).join(''):'<p>None retrieved.</p>'}` : '';
  return `<details><summary>${escapeHtml(f.title)} · attempt ${f.attempt}${f.recoveredOnRetry ? ' · passed on retry' : ''}</summary>
<table><tr><th>Finding</th><td><code>${escapeHtml(f.id)}</code></td></tr><tr><th>Location</th><td>${escapeHtml(f.file)} · ${escapeHtml(f.project)}</td></tr>
<tr><th>Suspected category</th><td>${escapeHtml(f.classification.category)} · rule strength ${f.classification.strength} (not probability)</td></tr>
<tr><th>Rule evidence</th><td>${escapeHtml(f.classification.matchedRuleIds.join(', ') || 'None')}<br>${escapeHtml(f.classification.explanation)}</td></tr>
<tr><th>Potential exposure</th><td>${escapeHtml(f.impact.journeys.join(', ') || 'Unmapped')}<br>${escapeHtml(f.impact.basis.join('; '))}</td></tr>
<tr><th>Human review</th><td>Pending${f.review.required ? ' · required: ' + escapeHtml(f.review.reasons.join(', ')) : ' · provisional finding'}</td></tr></table>
<pre>${escapeHtml(f.message)}</pre>${f.stack ? `<pre>${escapeHtml(f.stack)}</pre>` : ''}${f.logs.length ? `<pre>${escapeHtml(f.logs.join('\n'))}</pre>` : ''}${intelligence}</details>`;
}
export function renderHtml(report: Report): string {
  const digest = createHash('sha256').update(css).digest('base64'), byId = new Map(report.findings.map(f => [f.id, f]));
  const investigations = new Map(report.intelligence?.investigations.map(i=>[i.findingId,i]) ?? []);
  const metrics: [string, number][] = [['Logical tests', report.summary.logicalTests], ['Failure attempts', report.summary.failureAttempts],
    ['Signature clusters', report.summary.clusters], ['Recovered tests', report.summary.recoveredTests],
    ['Critical findings', report.summary.criticalFindings], ['Review required', report.summary.reviewRequiredFindings]];
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'sha256-${digest}'; base-uri 'none'; form-action 'none'">
<title>QIE · ${escapeHtml(report.run.runId)}</title><style>${css}</style></head><body><main>
<header><div class="eyebrow">QA INTELLIGENCE ENGINE / PHASE 1</div><h1>Failure intelligence</h1><div class="muted">${escapeHtml(report.run.runId)} · ${escapeHtml(report.run.environment)} · ${escapeHtml(report.run.framework)}<br>${escapeHtml(report.generatedAt)}</div></header>
<div class="metrics">${metrics.map(([label, value]) => `<div class="metric"><strong>${value}</strong><span>${label}</span></div>`).join('')}</div>
<div class="banner">Categories and clusters are investigation hypotheses. Critical findings require human review. Business exposure is derived from metadata.</div>
<h2>Investigation queue</h2><p class="muted">Expand a finding to inspect its evidence. Similar signatures do not prove a shared root cause.</p>
${report.clusters.length ? report.clusters.map(c => `<section class="card">${pill(c.severity, c.severity)}${pill(c.category)}${pill('Unvalidated')}<h3>${c.testKeys.length} tests · ${c.findingIds.length} failure attempts</h3><div class="muted">Owner: ${escapeHtml(c.owners.join(', ') || 'Unmapped')} · ${escapeHtml(c.id)}</div>${c.findingIds.map(id => finding(byId.get(id)!, investigations.get(id))).join('')}</section>`).join('') : '<section class="card">No unexpected attempts in supplied evidence.</section>'}
${report.intelligence ? `<h2>Related signatures</h2><section class="card"><p>Lexical suggestions within the same scope; not merged clusters.</p>${report.intelligence.relatedClusters.length ? report.intelligence.relatedClusters.map(p=>`<p>${escapeHtml(p.left)} · ${escapeHtml(p.right)} · ${escapeHtml(p.similarity)}</p>`).join('') : '<p>No related signature suggestions.</p>'}</section>` : ''}
<h2>Evidence handling</h2><section class="card">${report.privacy.redactions} text redactions · ${report.privacy.truncations} truncated fields · binaries excluded<ul>${report.warnings.map(w => `<li>${escapeHtml(w)}</li>`).join('')}</ul></section>
<footer>${escapeHtml(report.analysisId)} · engine ${report.engineVersion}<br>Final unexpected tests: ${report.summary.finalUnexpectedTests}. Expected failure attempts: ${report.summary.expectedFailureAttempts}. Skipped tests: ${report.summary.skippedTests}.</footer></main></body></html>`;
}
