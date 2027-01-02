import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,createHmac} from 'node:crypto';
import {Readable} from 'node:stream';
import {parseBrokenReport,removeChannel} from '../core.js';
import handler from '../api/webhook.js';
const header='#EXTM3U\n';
const first='#EXTINF:-1 tvg-id="One.pl@SD" tvg-name="One TV" tvg-logo="" group-title="Publiczne",One TV\nhttps://example.com/one.m3u8\n';
const second='#EXTINF:-1 tvg-id="Two.pl@SD" tvg-name="Two TV" tvg-logo="" group-title="Publiczne",Two TV\nhttps://example.com/two.m3u8\n';
const original=header+first+second;
const owner={id:281262350,login:'sudormfyourmom',type:'User'};
const user=n=>({id:n,login:'user'+n,type:'User'});
function report(number,author,channel='One TV',problem='Strumień nie uruchamia się'){
  return {number,state:'open',title:'[Strumień]: Zgłoszenie testowe',body:'### Nazwa kanału lub identyfikator TVG\n\n'+channel+'\n\n### Problem\n\n'+problem+'\n\n### Szczegóły\n\nNie działa w odtwarzaczu.',user:author,labels:[{name:'do sprawdzenia'}]};
}
function event(p,sender=p.user){return {action:'opened',repository:{id:1510510625,full_name:'sudormfyourmom/pl-iptv'},issue:p,installation:{id:200512778},sender};}
process.env.GITHUB_APP_ID='123';process.env.GITHUB_WEBHOOK_SECRET='test-secret';
process.env.GITHUB_PRIVATE_KEY=generateKeyPairSync('rsa',{modulusLength:2048}).privateKey.export({format:'pem',type:'pkcs8'});
async function run(payload){
  const raw=Buffer.from(JSON.stringify(payload)), req=Readable.from([raw]);
  req.method='POST';req.headers={'x-github-event':'issues','x-hub-signature-256':'sha256='+createHmac('sha256','test-secret').update(raw).digest('hex')};
  const res={status(c){this.code=c;return this;},json(x){this.data=x;},end(){}};
  await handler(req,res);return res;
}
function mock(issues,{revokeOnCommit=false}={}){
  const records=new Map(issues.map(x=>[x.number,structuredClone(x)]));
  const calls=[];let playlist=original, next=original,head='a'.repeat(40);
  global.fetch=async (url,opt)=>{
    const p=new URL(url),path=p.pathname,method=opt.method,body=opt.body&&JSON.parse(opt.body);calls.push({path,method,body});
    let data;
    if(path.endsWith('/access_tokens'))data={token:'mock'};
    else if(path.endsWith('/git/ref/heads/main'))data={object:{sha:head}};
    else if(path.endsWith('/contents/index.m3u'))data={content:Buffer.from(playlist).toString('base64')};
    else if(path.endsWith('/issues'))data=[...records.values()].filter(x=>x.state==='open');
    else if(path.includes('/git/commits/')&&method==='GET')data={tree:{sha:'b'.repeat(40)}};
    else if(path.endsWith('/git/trees')){assert.deepEqual(body.tree.map(x=>x.path),['index.m3u']);next=body.tree[0].content;data={sha:'c'.repeat(40)};}
    else if(path.endsWith('/git/commits')&&method==='POST'){if(revokeOnCommit)records.get(1).state='closed';data={sha:'d'.repeat(40)};}
    else if(path.endsWith('/git/refs/heads/main')&&method==='PATCH'){assert.equal(body.force,false);playlist=next;head=body.sha;data={object:{sha:head}};}
    else{
      const match=/\/issues\/(\d+)(?:\/labels(?:\/(.+))?)?$/.exec(path);
      if(!match)throw Error('Unexpected '+method+' '+path);
      const issue=records.get(Number(match[1]));if(!issue)throw Error('unknown issue');
      if(path.includes('/labels')&&method==='POST'){for(const name of body.labels)if(!issue.labels.some(l=>l.name===name))issue.labels.push({name});data=issue.labels;}
      else if(path.includes('/labels/')&&method==='DELETE'){issue.labels=issue.labels.filter(l=>l.name!==decodeURIComponent(match[2]));return new Response(null,{status:204});}
      else if(method==='PATCH'){issue.state=body.state;data=issue;}
      else data=issue;
    }
    return new Response(JSON.stringify(data),{status:200});
  };
  return {calls,records,playlist:()=>playlist};
}
test('exact canonical matching removes only one entry and keeps remaining bytes',()=>{
  assert.equal(removeChannel(original,'ONE TV').playlist,header+second);
  assert.equal(removeChannel(original,'One.pl@SD').playlist,header+second);
  assert.equal(removeChannel(original,'One'),null);
  assert.equal(removeChannel(original,'Two TV').playlist,header+first);
  assert.equal(removeChannel(header+first+first,'One TV'),null);
  assert.equal(parseBrokenReport(report(1,user(1))).channel,'One TV');
});
test('owner report removes channel immediately and closes report',async()=>{
  const p=report(1,owner),m=mock([p]);
  const r=await run(event(p));assert.equal(r.data.status,'removed');assert.equal(r.data.ownerDecision,true);
  assert.equal(m.playlist(),header+second);assert.equal(m.records.get(1).state,'closed');
  assert.deepEqual(m.records.get(1).labels.map(x=>x.name),['usunięte']);
});
test('one and two distinct accounts wait; other channel and quality reports do not count',async()=>{
  const a=report(1,user(11)),b=report(2,user(12)),other=report(3,user(13),'Two TV'),quality=report(4,user(14),'One TV','Buforowanie lub niska jakość');
  for(const reports of [[a,other,quality],[a,b,other,quality]]){
    const p=reports.includes(b)?b:a,m=mock(reports);const r=await run(event(p));
    assert.equal(r.data.status,'waiting-reports');assert.equal(r.data.count,reports.includes(b)?2:1);
    assert.equal(m.playlist(),original);assert.equal(m.records.get(p.number).state,'open');
    assert.ok(!m.calls.some(x=>x.path.includes('/git/refs/')));
  }
});
test('second report from same account is a duplicate, not a second vote',async()=>{
  const a=report(1,user(11)),b=report(2,user(11)),c=report(3,user(12)),m=mock([a,b,c]);
  const r=await run(event(b));assert.equal(r.data.status,'duplicate-closed');
  assert.equal(m.records.get(2).state,'closed');assert.equal(m.records.get(1).state,'open');assert.equal(m.playlist(),original);
});
test('third distinct reporter removes exactly that channel and closes matching reports',async()=>{
  const a=report(1,user(11)),b=report(2,user(12),'One.pl@SD'),c=report(3,user(13)),d=report(4,user(14),'Two TV'),m=mock([a,b,c,d]);
  const r=await run(event(c));assert.equal(r.data.status,'removed');assert.equal(r.data.count,3);assert.equal(r.data.ownerDecision,false);
  assert.equal(m.playlist(),header+second);
  assert.deepEqual([1,2,3].map(n=>m.records.get(n).state),['closed','closed','closed']);assert.equal(m.records.get(4).state,'open');
});
test('recheck blocks removal if a vote closes before commit',async()=>{
  const a=report(1,user(11)),b=report(2,user(12)),c=report(3,user(13)),m=mock([a,b,c],{revokeOnCommit:true});
  assert.equal((await run(event(c))).data.status,'stale-reports');assert.equal(m.playlist(),original);
});
test('spoofing owner as sender of someone else’s report never removes channel',async()=>{
  const p=report(1,user(11)),m=mock([p]);assert.equal((await run(event(p,owner))).data.status,'ignored');assert.equal(m.playlist(),original);
});
test('unknown channel or buffering report from owner are not removal commands',async()=>{
  for(const [p,status] of [[report(1,owner,'unknown'),'unknown-channel'],[report(1,owner,'One TV','Buforowanie lub niska jakość'),'needs-review']]){
    const m=mock([p]);assert.equal((await run(event(p))).data.status,status);assert.equal(m.playlist(),original);
  }
});


test('full stream address resolves exactly, never by partial or case-folded URL',()=>{
  assert.equal(removeChannel(original,'https://example.com/one.m3u8 ').playlist,header+second);
  assert.equal(removeChannel(original,'https://example.com/ONE.m3u8'),null);
  assert.equal(removeChannel(original,'https://example.com/one'),null);
  assert.equal(removeChannel(header+first+second.replace('two.m3u8','one.m3u8'),'https://example.com/one.m3u8'),null);
});
test('old and new issue fields accept exact stream URL',async()=>{
  for(const heading of ['Nazwa kanału lub identyfikator TVG','Nazwa kanału, identyfikator TVG lub adres strumienia']){
    const p=report(1,owner,'https://example.com/one.m3u8 ');
    p.body=p.body.replace('Nazwa kanału lub identyfikator TVG',heading);
    const m=mock([p]);assert.equal((await run(event(p))).data.status,'removed');
    assert.equal(m.playlist(),header+second);
  }
});
test('different reports match same channel by URL, TVG and name',async()=>{
  const a=report(1,user(11),'https://example.com/one.m3u8'),b=report(2,user(12),'One.pl@SD'),c=report(3,user(13),'One TV'),m=mock([a,b,c]);
  assert.equal((await run(event(c))).data.status,'removed');assert.equal(m.playlist(),header+second);
});
