import type { Category, Config } from '../domain/contracts.ts';
import { decode, InputError, type Schema } from '../domain/schema.ts';
import { Sanitizer } from '../security/sanitize.ts';
import { hash } from '../util/hash.ts';
import { analyze, digestConfig } from '../pipeline/analyze.ts';
import { enrich } from './investigate.ts';
import { categories, HistoryStore } from './history.ts';
import type { CandidateProvider, Investigation } from './contracts.ts';

interface Dataset { schemaVersion: '1.0'; datasetId: string; purpose: string;
  cases: { id: string; message: string; tags: string[]; category: Category; reviewRequired: boolean }[] }
const str = (maxLength: number): Schema => ({ type:'string', minLength: 1, maxLength });
const schema: Schema = { type:'object', additionalProperties:false, required:['schemaVersion','datasetId','purpose','cases'], properties:{
  schemaVersion:{ type:'string', const:'1.0' }, datasetId:str(100), purpose:str(500),
  cases:{type:'array', maxItems:200, items:{type:'object', additionalProperties:false, required:['id','message','tags','category'],
    properties:{id:str(100), message:str(8000), tags:{type:'array', items:str(100), maxItems:20}, category:{type:'string',enum:categories},
      // Booleans are validated independently because the original fixed decoder omits that type.
    }}}
  }} as Schema;
function parseDataset(raw: unknown): Dataset {
  if (!raw || typeof raw !== 'object' || !('cases' in raw) || !Array.isArray(raw.cases)) throw new InputError();
  const cases = raw.cases as unknown[];
  if (!cases.length || cases.length > 200) throw new InputError();
  const review = cases.map(c => {
    if (!c || typeof c !== 'object' || !('reviewRequired' in c) || typeof c.reviewRequired !== 'boolean') throw new InputError();
    const { reviewRequired, ...rest } = c; return { reviewRequired, rest };
  });
  const result = decode({ ...raw, cases: review.map(c=>c.rest) }, schema) as Omit<Dataset,'cases'> & {cases: Omit<Dataset['cases'][number],'reviewRequired'>[]};
  if (new Set(result.cases.map(c=>c.id)).size !== result.cases.length) throw new InputError();
  return { ...result, cases: result.cases.map((c,i)=>({...c, reviewRequired:review[i]!.reviewRequired})) };
}
const rate = (n: number,d: number) => d ? Number((n/d).toFixed(4)) : null;
interface Result { id: string; expected: Category; predicted: Category | null; valid: boolean; reviewExpected: boolean; reviewRequired: boolean; confidence: number; source: Investigation['source']; evaluationStatus: Investigation['evaluation']['status']; reasons: string[] }
function summarize(cases: Result[]) {
  const correct = cases.filter(c=>c.valid && c.expected===c.predicted).length, valid = cases.filter(c=>c.valid).length;
  return { cases: cases.length, correct, valid, endToEndCategoryAccuracy:rate(correct,cases.length),
    validCoverage:rate(valid,cases.length),
    outputStatusCounts:Object.fromEntries(['valid','invalid','unavailable','not-requested'].map(s=>[s,cases.filter(c=>c.evaluationStatus===s).length])), accuracyOnValid:rate(correct,valid),
    mandatoryReviewRecall:rate(cases.filter(c=>c.reviewExpected && c.reviewRequired).length,cases.filter(c=>c.reviewExpected).length),
    perCategory:categories.map(category=>{
      const tp=cases.filter(c=>c.valid && c.predicted===category && c.expected===category).length;
      const fp=cases.filter(c=>c.valid && c.predicted===category && c.expected!==category).length;
      const fn=cases.filter(c=>c.expected===category && !(c.valid && c.predicted===category)).length;
      return { category, support:tp+fn, precision:rate(tp,tp+fp), recall:rate(tp,tp+fn), f1:rate(2*tp,2*tp+fp+fn) };
    }),
    confidenceBands: ['low','medium','high'].map((band,i)=>{
      const selected=cases.filter(c=>c.valid && (c.confidence<0.5?0:c.confidence<0.75?1:2)===i);
      return { band, count:selected.length, categoryAccuracy:rate(selected.filter(c=>c.expected===c.predicted).length,selected.length) };
    }), results:cases };
}
/** Evaluation corpus never enters RAG; independent empty store per run. */
export async function benchmark(raw: unknown, config: Config, provider?: CandidateProvider) {
  const dataset=parseDataset(raw), masking=new Sanitizer(config.privacy), store=new HistoryStore(':memory:');
  const baseline: Result[] = [], candidate: Result[] = [];
  try {
    for (const c of dataset.cases) {
      const report=analyze({schemaVersion:'1.0',runId:'benchmark-'+c.id,framework:'generic',environment:'benchmark',
        attempts:[{sourceTestId:c.id,file:'benchmark',title:'benchmark case',status:'failed',tags:c.tags,error:{message:c.message}}]},config);
      const b=(await enrich(report,config,store)).intelligence.investigations[0]!;
      const result=(i: Investigation, valid: boolean): Result=>({id:masking.text(c.id),expected:c.category,predicted:valid?i.hypothesis.category:null,valid,
        reviewExpected:c.reviewRequired,reviewRequired:i.reviewRequired,confidence:i.confidence.score,source:i.source,evaluationStatus:i.evaluation.status,reasons:i.evaluation.reasons});
      baseline.push(result(b,true));
      if(provider) {
        const m=(await enrich(report,config,store,provider)).intelligence.investigations[0]!;
        candidate.push(result(m,m.source==='ai' && m.evaluation.status==='valid'));
      }
    }
    return { schemaVersion:'1.0', datasetId:masking.text(dataset.datasetId), purpose:masking.text(dataset.purpose), datasetDigest:hash(dataset), configDigest:digestConfig(config), promptVersion:'qie-rca-v1', generatedAt:new Date().toISOString(),
      warning:'Measures category-label agreement and review coverage, not verified root-cause correctness. Synthetic demo results are not production accuracy evidence. Confidence is not calibrated.',
      baseline:summarize(baseline), candidate:provider?{provider:masking.text(provider.id),model:masking.text(provider.model),...summarize(candidate)}:null };
  } finally { store.close(); }
}
