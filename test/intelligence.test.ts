import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { analyze } from '../src/pipeline/analyze.ts';
import { enrich, evaluateOutput } from '../src/intelligence/investigate.ts';
import { HistoryStore } from '../src/intelligence/history.ts';
import { gate, loadReviewBundle, reviewTarget, parseReview } from '../src/intelligence/review.ts';
import { benchmark } from '../src/intelligence/benchmark.ts';
import { HttpProvider } from '../src/intelligence/provider.ts';
import type { CandidateProvider } from '../src/intelligence/contracts.ts';
import { writeBundle } from '../src/reporting/bundle.ts';
import { hash } from '../src/util/hash.ts';
import { config, fixture, runWith } from './helpers.ts';

const c = config();
const sample = () => analyze(runWith('HTTP 503 unavailable upstream service', { tags: ['@claims'] }), c);
const valid = { category:'network',statement:'Upstream service may be unavailable',citations:['current'],checks:['Inspect service health'] };
const confirm = { decision:'confirm',reviewer:'qa-reviewer',rationale:'Verified synthetic service logs',category:'network',rootCause:'Upstream unavailable',revision:0 } as const;

test('reviewed history persists, excludes own analysis and segregates scope; reject invalidates prior confirmation', async ()=>{
  const dir=await mkdtemp(join(tmpdir(),'qie-history-')), db=join(dir,'history.db');
  let store=new HistoryStore(db);
  try {
    const r=await enrich(sample(),c,store), digest=hash(r), id=r.findings[0]!.id, target=reviewTarget(r,digest,id);
    assert.equal(gate(r,digest,store).passed,false);
    store.append(target,confirm);
    assert.equal(gate(r,digest,store).passed,true);
    assert.equal(gate(r,'other-digest',store).passed,false);
    assert.throws(()=>store.append(target,confirm)); // stale revision
    store.close(); store=new HistoryStore(db);
    const current=analyze({...runWith('HTTP 503 unavailable upstream service',{tags:['@claims']}),runId:'next'},c);
    assert.equal(store.retrieve(current.findings[0]!,'qa',current.analysisId)[0]?.match,'exact');
    const similar=analyze({...runWith('HTTP 503 unavailable upstream service temporarily',{tags:['@claims']}),runId:'next'},c);
    assert.equal(store.retrieve(similar.findings[0]!,'qa',similar.analysisId)[0]?.match,'lexical');
    assert.equal(store.retrieve(current.findings[0]!,'prod',current.analysisId).length,0);
    assert.equal(store.retrieve(r.findings[0]!,'qa',r.analysisId).length,0);
    store.append(target,{...confirm,decision:'reject',revision:1});
    assert.equal(gate(r,digest,store).passed,false);
    assert.equal(store.retrieve(current.findings[0]!,'qa',current.analysisId).length,0);
  } finally {store.close(); await rm(dir,{recursive:true,force:true});}
});
test('AI cannot fabricate citations or bypass critical review; malformed and failing providers fall back', async ()=>{
  const store=new HistoryStore(':memory:');
  try {
    assert.deepEqual(evaluateOutput({...valid,citations:['history:fake']},[]).reasons,['missing-current-evidence','invalid-citations']);
    assert.equal(evaluateOutput({...valid,confidence:1},[]).hypothesis,undefined);
    const ai:CandidateProvider={id:'mock',model:'mock-v1',async investigate(request){
      assert.equal(request.evidence.id,'current'); assert.equal(request.history.length,0);
      return {...valid,statement:'<script>alice@example.test</script> DEMO-CUSTOMER'};
    }};
    const r=await enrich(sample(),c,store,ai), i=r.intelligence.investigations[0]!;
    assert.equal(i.source,'ai'); assert.equal(i.reviewRequired,true); assert.ok(i.confidence.score<1);
    assert.equal(JSON.stringify(r).includes('alice@example.test'),false);
    const invalid=await enrich(sample(),c,store,{...ai,async investigate(){return {...valid,citations:['current','fake']};}});
    assert.equal(invalid.intelligence.investigations[0]?.source,'fallback');
    assert.equal(invalid.intelligence.investigations[0]?.evaluation.status,'invalid');
    assert.equal(invalid.intelligence.investigations[0]?.confidence.band,'low');
    const unavailable=await enrich(sample(),c,store,{...ai,async investigate(){throw Error('secret failure');}});
    assert.equal(unavailable.intelligence.investigations[0]?.evaluation.status,'unavailable');
    assert.equal(JSON.stringify(unavailable).includes('secret failure'),false);
    const dir=await mkdtemp(join(tmpdir(),'qie-intelligence-'));
    try {
      const out=join(dir,'report'); await writeBundle(r,out);
      const html=await readFile(join(out,'index.html'),'utf8');
      assert.match(html,/Root-cause hypothesis/); assert.ok(!html.includes('<script>'));
      const loaded=await loadReviewBundle(join(out,'report.json'));
      assert.equal(loaded.report.analysisId,r.analysisId);
      await writeFile(join(out,'report.json'),'{}'); await assert.rejects(loadReviewBundle(join(out,'report.json')));
    } finally {await rm(dir,{recursive:true,force:true});}
  } finally {store.close();}
});
test('review data is masked and rejects invalid revisions', ()=>{
  assert.equal(parseReview({...confirm,rationale:'DEMO-CUSTOMER'},c).rationale,'[REDACTED]');
  assert.throws(()=>parseReview({...confirm,revision:-1},c));
});
test('RAG context contains only confirmed prior cases and improves evidence support when cited',async()=>{
  const store=new HistoryStore(':memory:');
  try{
    const r=await enrich(sample(),c,store), id=r.findings[0]!.id;
    store.append(reviewTarget(r,hash(r),id),confirm);
    const current=analyze({...runWith('HTTP 503 unavailable upstream service',{tags:['@claims']}),runId:'new-run'},c);
    const augmented=await enrich(current,c,store,{id:'mock',model:'mock',async investigate(req){
      assert.equal(req.history.length,1);
      return {...valid,citations:['current',req.history[0]!.id]};
    }});
    const i=augmented.intelligence.investigations[0]!;
    assert.equal(i.evaluation.status,'valid'); assert.equal(i.confidence.factors.retrievedSupport,0.25);
  }finally{store.close();}
});
test('near-duplicate cluster suggestions do not merge exact clusters',async()=>{
  const run=runWith('HTTP 503 unavailable upstream service',{tags:['@claims']});
  run.attempts.push({...run.attempts[0]!,sourceTestId:'case-2',error:{message:'HTTP 503 unavailable upstream service temporarily',stack:''}});
  const store=new HistoryStore(':memory:');
  try {
    const r=await enrich(analyze(run,c),c,store);
    assert.equal(r.clusters.length,2); assert.equal(r.intelligence.relatedClusters.length,1);
  }finally{store.close();}
});
test('benchmark separates baseline from AI accuracy, rejects empty dataset and does not count fallback as model success',async()=>{
  const corpus=fixture('evaluation/golden-seed.json');
  const r=await benchmark(corpus,c,{id:'bad',model:'bad',async investigate(){return {};}});
  assert.equal(r.baseline.endToEndCategoryAccuracy,1); assert.equal(r.baseline.validCoverage,1);
  assert.equal(r.candidate?.endToEndCategoryAccuracy,0); assert.equal(r.candidate?.validCoverage,0);
  assert.equal(r.candidate?.accuracyOnValid,null);
  await assert.rejects(benchmark({schemaVersion:'1.0',datasetId:'x',purpose:'x',cases:[]},c));
});
test('HTTP adapter bounds requests, rejects nonlocal cleartext, handles compatible response and timeout',async()=>{
  assert.throws(()=>new HttpProvider('http://example.test/chat','model'));
  const server=createServer(async(req,res)=>{
    const chunks:Buffer[]=[]; for await(const chunk of req) chunks.push(Buffer.from(chunk));
    const body=JSON.parse(Buffer.concat(chunks).toString());
    assert.equal(body.model,'local-model'); assert.equal(body.messages[0].role,'system');
    if(req.url==='/slow') {setTimeout(()=>res.end('{}'),100); return;}
    res.setHeader('content-type','application/json');
    res.end(JSON.stringify({choices:[{message:{content:JSON.stringify(valid)}}]}));
  });
  server.listen(0,'127.0.0.1'); await once(server,'listening');
  try {
    const address=server.address(); assert.ok(address && typeof address!=='string');
    const url='http://127.0.0.1:'+address.port, store=new HistoryStore(':memory:');
    try {
      const r=await enrich(sample(),c,store,new HttpProvider(url+'/chat','local-model'));
      assert.equal(r.intelligence.investigations[0]?.source,'ai');
      const slow=await enrich(sample(),c,store,new HttpProvider(url+'/slow','local-model',undefined,10));
      assert.equal(slow.intelligence.investigations[0]?.source,'fallback');
    }finally{store.close();}
  }finally{server.closeAllConnections();server.close();}
});
