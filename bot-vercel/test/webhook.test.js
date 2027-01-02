import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,createHmac} from 'node:crypto';
import {Readable} from 'node:stream';
import handler,{createHandler} from '../api/webhook.js';

const validBody='### Nazwa kanału\n\nExample TV\n\n### Identyfikator TVG\n\nExample.pl@SD\n\n### Grupa\n\nPubliczne\n\n### Legalny adres strumienia\n\nhttps://example.com/live.m3u8\n\n### Adres logo\n\n_No response_\n\n### Uprawnienia\n\n- [x] Potwierdzam, że podane adresy są legalnie dostępne do publicznego użycia i nie zawierają sekretów.';
const owner={id:281262350,login:'sudormfyourmom',type:'User'}, stranger={id:11,login:'other',type:'User'};
const event={action:'opened',repository:{id:1510510625,full_name:'sudormfyourmom/pl-iptv'},issue:{number:88,title:'[Kanał]: Example',body:validBody,state:'open'},installation:{id:200512778},sender:stranger};
process.env.GITHUB_APP_ID='123';
process.env.GITHUB_WEBHOOK_SECRET='test-secret';
process.env.GITHUB_PRIVATE_KEY=generateKeyPairSync('rsa',{modulusLength:2048}).privateKey.export({format:'pem',type:'pkcs8'});
async function run(p,{signed=true,eventName='issues',customHandler=handler}={}) {
  const raw=Buffer.from(JSON.stringify(p)),req=Readable.from([raw]);
  req.method='POST';req.headers={'x-github-event':eventName,'x-hub-signature-256':signed?'sha256='+createHmac('sha256','test-secret').update(raw).digest('hex'):'bad'};
  const res={status(n){this.code=n;return this;},json(x){this.data=x;},end(){}};
  await customHandler(req,res);return res;
}
function mock({labels=['do sprawdzenia','manual'],playlist='#EXTM3U\n',body=validBody,earlier=[],conflict=false,author=stranger}={}) {
  let current={...event.issue,body,user:author,labels:labels.map(name=>({name}))}, head='a'.repeat(40),nextPlaylist=playlist;
  const calls=[];
  global.fetch=async (url,options)=>{
    const payload=options.body&&JSON.parse(options.body),path=new URL(url).pathname,method=options.method;
    calls.push({url,path,method,payload});
    let data;
    if(path.endsWith('/access_tokens')){assert.deepEqual(payload.permissions,{contents:'write',issues:'write'});data={token:'mock'};}
    else if(path.endsWith('/issues/88/labels')&&method==='POST'){for(const name of payload.labels)if(!current.labels.some(x=>x.name===name))current.labels.push({name});data=current.labels;}
    else if(path.includes('/issues/88/labels/')&&method==='DELETE'){current.labels=current.labels.filter(x=>x.name!==decodeURIComponent(path.split('/').pop()));return new Response(null,{status:204});}
    else if(path.endsWith('/issues/88')&&method==='PATCH'){current.state=payload.state;data=current;}
    else if(path.endsWith('/issues/88'))data=current;
    else if(path.endsWith('/issues'))data=earlier;
    else if(path.endsWith('/git/ref/heads/main'))data={object:{sha:head}};
    else if(path.endsWith('/contents/index.m3u'))data={content:Buffer.from(playlist).toString('base64')};
    else if(path.includes('/git/commits/')&&method==='GET')data={tree:{sha:'b'.repeat(40)}};
    else if(path.endsWith('/git/trees')){assert.deepEqual(payload.tree.map(x=>x.path),['index.m3u']);nextPlaylist=payload.tree[0].content;data={sha:'c'.repeat(40)};}
    else if(path.endsWith('/git/commits')&&method==='POST'){assert.deepEqual(payload.parents,[head]);data={sha:'d'.repeat(40)};}
    else if(path.endsWith('/git/refs/heads/main')&&method==='PATCH'){
      assert.equal(payload.force,false);
      if(conflict){conflict=false;head='e'.repeat(40);return new Response('{}',{status:422});}
      head=payload.sha;playlist=nextPlaylist;data={object:{sha:head}};
    } else throw Error('Unexpected request '+method+' '+path);
    return new Response(JSON.stringify(data),{status:200});
  };
  return {calls,current:()=>current,playlist:()=>playlist};
}
const approval={...event,action:'labeled',sender:owner,label:{name:'zatwierdzone'}};
const duplicatePlaylist='#EXTM3U\n#EXTINF:-1 tvg-id="Example.pl@SD" tvg-name="Example TV" tvg-logo="" group-title="Publiczne",Example TV\nhttps://example.com/live.m3u8\n';
test('reject unsigned and ignore wrong repository, installation, PR, non-owner approval',async()=>{
  const m=mock();
  assert.equal((await run(event,{signed:false})).code,401);
  assert.equal((await run({...event,repository:{...event.repository,id:1}})).data.status,'ignored');
  assert.equal((await run({...event,installation:{id:1}})).data.status,'ignored');
  assert.equal((await run(event,{eventName:'pull_request'})).data.status,'ignored');
  assert.equal((await run({...approval,sender:stranger})).data.status,'ignored');
  assert.equal((await run({...approval,label:{name:'dodane'}})).data.status,'ignored');
  assert.equal(m.calls.length,0);
});
test('new valid issue remains waiting for owner; no playlist write',async()=>{
  const m=mock();
  assert.equal((await run(event)).data.status,'needs-review');
  assert.equal(m.calls.filter(c=>c.method!=='GET'&&!c.path.endsWith('/access_tokens')).length,0);
});
test('owner approval adds channel with only a non-force direct main commit',async()=>{
  const m=mock({labels:['do sprawdzenia','zatwierdzone','manual']});
  assert.equal((await run(approval)).data.status,'added');
  assert.match(m.playlist(),/Example\.pl@SD/);
  assert.deepEqual(m.current().labels.map(x=>x.name).sort(),['dodane','manual']);
  assert.ok(m.calls.some(x=>x.path.endsWith('/git/refs/heads/main')&&x.method==='PATCH'));
  assert.ok(m.calls.every(x=>!x.path.includes('/pulls')));
});
test('approval not present or stale edited body never commits',async()=>{
  for(const opts of [{labels:['do sprawdzenia']},{labels:['zatwierdzone'],body:validBody.replace('Example TV','Different TV')}]){
    const m=mock(opts);
    assert.equal((await run(approval)).data.status,'stale-approval');
    assert.ok(!m.calls.some(x=>x.path.includes('/git/')));
  }
});
test('duplicate existing playlist closes issue but leaves channel untouched',async()=>{
  const m=mock({playlist:duplicatePlaylist,labels:['do sprawdzenia','manual']});
  assert.equal((await run(event)).data.status,'duplicate-closed');
  assert.equal(m.current().state,'closed');assert.equal(m.playlist(),duplicatePlaylist);
  assert.deepEqual(m.current().labels.map(x=>x.name).sort(),['duplikat','manual']);
  assert.ok(!m.calls.some(x=>x.path.includes('/git/refs/')));
});
test('duplicate earlier open issue is closed without altering playlist',async()=>{
  const m=mock({earlier:[{...event.issue,number:77,labels:[{name:'do sprawdzenia'}]}]});
  assert.equal((await run(event)).data.status,'duplicate-closed');
  assert.equal(m.current().state,'closed');assert.equal(m.playlist(),'#EXTM3U\n');
});
test('duplicates at approval time are closed without changing main',async()=>{
 const m=mock({playlist:duplicatePlaylist,labels:['zatwierdzone']});
 assert.equal((await run(approval)).data.status,'duplicate-closed');
 assert.equal(m.current().state,'closed');assert.equal(m.playlist(),duplicatePlaylist);
});
test('retries from latest main when another update races',async()=>{
  const m=mock({labels:['zatwierdzone'],conflict:true});
  assert.equal((await run(approval)).data.status,'added');
  assert.equal(m.calls.filter(x=>x.path.endsWith('/git/refs/heads/main')&&x.method==='PATCH').length,2);
  assert.match(m.playlist(),/Example\.pl@SD/);
});
test('editing removes previous approval, requires fresh confirmation',async()=>{
 const m=mock({labels:['zatwierdzone','manual']});
 assert.equal((await run({...event,action:'edited'})).data.status,'needs-review');
 assert.deepEqual(m.current().labels.map(x=>x.name).sort(),['do sprawdzenia','manual']);
 assert.ok(!m.calls.some(x=>x.path.includes('/git/refs/')));
});
test('already added issue not closed or re-added when webhook retried',async()=>{
 const m=mock({labels:['dodane'],playlist:duplicatePlaylist});
 assert.equal((await run(event)).data.status,'added');
 assert.equal(m.current().state,'open');assert.ok(!m.calls.some(x=>x.path.includes('/git/')));
});


test('owner opens valid issue and bot adds channel without manual approval label',async()=>{
  const m=mock({author:owner});
  const p={...event,issue:{...event.issue,user:owner},sender:owner};
  assert.equal((await run(p)).data.status,'added');
  assert.match(m.playlist(),/Example\.pl@SD/);
  assert.deepEqual(m.current().labels.map(x=>x.name).sort(),['dodane','manual']);
});
test('owner duplicate still gets closed automatically',async()=>{
  const m=mock({author:owner,playlist:duplicatePlaylist});
  const p={...event,issue:{...event.issue,user:owner},sender:owner};
  assert.equal((await run(p)).data.status,'duplicate-closed');
  assert.equal(m.current().state,'closed');assert.equal(m.playlist(),duplicatePlaylist);
});
test('owner editing another user issue does not auto publish it',async()=>{
  const m=mock({author:stranger});
  const p={...event,action:'edited',issue:{...event.issue,user:stranger},sender:owner};
  assert.equal((await run(p)).data.status,'needs-review');
  assert.equal(m.playlist(),'#EXTM3U\n');
});
test('owner auto submission still requires legal authorization checkbox',async()=>{
  const bad=validBody.replace('[x]','[ ]'),m=mock({author:owner,body:bad});
  const p={...event,issue:{...event.issue,user:owner,body:bad},sender:owner};
  assert.equal((await run(p)).data.status,'invalid-proposal');
  assert.equal(m.playlist(),'#EXTM3U\n');
});


test('community user with an approved origin and path scope is added without owner label',async()=>{
  const m=mock({author:stranger});
  const p={...event,issue:{...event.issue,user:stranger},sender:stranger};
  const customHandler=createHandler({streams:[{origin:'https://example.com',path_prefix:'/'}],logo_origins:[]});
  assert.equal((await run(p,{customHandler})).data.status,'added');
  assert.match(m.playlist(),/Example\.pl@SD/);
});
test('new or deceptive community domain remains for review',async()=>{
  const config={streams:[{origin:'https://example.com',path_prefix:'/public/'}],logo_origins:[]};
  const customHandler=createHandler(config);
  for(const body of [validBody,validBody.replace('https://example.com/live.m3u8','https://example.com.attacker.com/public/live.m3u8')]){
    const m=mock({author:stranger,body});
    const p={...event,issue:{...event.issue,user:stranger,body},sender:stranger};
    assert.equal((await run(p,{customHandler})).data.status,'needs-review');
    assert.equal(m.playlist(),'#EXTM3U\n');
  }
});
