import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,createHmac} from 'node:crypto';
import {Readable} from 'node:stream';
import handler from '../api/webhook.js';
test('webhook rejects unsigned, ignores other repository, creates only proposed data PR',async()=>{
  process.env.GITHUB_APP_ID='123';
  process.env.GITHUB_WEBHOOK_SECRET='test-secret';
  process.env.GITHUB_PRIVATE_KEY=generateKeyPairSync('rsa',{modulusLength:2048}).privateKey.export({format:'pem',type:'pkcs8'});
  const body=`### Nazwa kanału

Example TV

### Identyfikator TVG

Example.pl@SD

### Grupa

Public

### Legalny adres strumienia

https://example.com/live.m3u8

### Adres logo

https://example.com/logo.png

### Identyfikator EPG

Example.TV.pl

### Stacja Teleman

_No response_

### Uprawnienia

- [x] Potwierdzam, że podane adresy są legalnie dostępne do publicznego użycia i nie zawierają sekretów.`;
  const event={action:'opened',repository:{id:1510510625,full_name:'sudormfyourmom/pl-iptv'},issue:{number:88,title:'[Kanał]: Example',body},installation:{id:111},sender:{type:'User'}};
  const calls=[];
  global.fetch=async (url,options)=>{
    calls.push({url,method:options.method,body:options.body&&JSON.parse(options.body)});
    const path=new URL(url).pathname;
    let data;
    if(path.endsWith('/access_tokens'))data={token:'mock'};
    else if(path.endsWith('/issues/88/labels'))data=[{name:'oczekuje na PR'}];
    else if(path.endsWith('/issues/88'))data={title:'[Kanał]: Example',labels:[]};
    else if(path.endsWith('/pulls'))data=options.method==='GET'?[]:{number:99};
    else if(path.includes('/git/ref/heads/'))data={object:{sha:'a'.repeat(40)}};
    else if(path.endsWith('/contents/index.m3u'))data={content:Buffer.from('#EXTM3U\n').toString('base64')};
    else if(path.endsWith('/contents/epg_channels.json'))data={content:Buffer.from('{}').toString('base64')};
    else if(path.includes('/git/commits/')&&options.method==='GET')data={tree:{sha:'b'.repeat(40)}};
    else if(path.endsWith('/git/trees'))data={sha:'c'.repeat(40)};
    else if(path.endsWith('/git/commits'))data={sha:'d'.repeat(40)};
    else if(path.endsWith('/git/refs'))data={ref:'refs/heads/bot/channel-88'};
    else throw Error('Unexpected request '+path);
    return new Response(JSON.stringify(data),{status:200});
  };
  async function run(p,signed=true) {
    const raw=Buffer.from(JSON.stringify(p)),req=Readable.from([raw]);
    req.method='POST';req.headers={'x-github-event':'issues','x-hub-signature-256':signed?'sha256='+createHmac('sha256','test-secret').update(raw).digest('hex'):'bad'};
    const res={status(n){this.code=n;return this;},json(x){this.data=x;},end(){}};
    await handler(req,res);return res;
  }
  assert.equal((await run(event,false)).code,401);
  assert.equal((await run({...event,repository:{...event.repository,id:1}})).data.status,'ignored');
  assert.equal(calls.length,0);
  assert.equal((await run(event)).data.number,99);
  assert.deepEqual(calls.find(x=>x.url.endsWith('/git/trees')).body.tree.map(x=>x.path),['index.m3u','epg_channels.json']);
  assert.match(calls.find(x=>x.url.endsWith('/git/refs')).body.ref,/^refs\/heads\/bot\/channel-[a-f0-9]{20}$/);
  assert.equal(calls.find(x=>x.url.endsWith('/pulls')&&x.method==='POST').body.base,'main');
  assert.deepEqual(calls.find(x=>x.url.endsWith('/issues/88/labels')).body.labels,['oczekuje na PR']);
  assert.ok(calls.every(x=>x.url.startsWith('https://api.github.com/')));
});
test('link only genuine bot PR to issue',async()=>{
  const {linkedIssue}=await import('../api/webhook.js');
  const pr={user:{login:'pl-iptv-channel-bot[bot]'},base:{ref:'main',repo:{id:1510510625}},head:{ref:'bot/channel-'+'a'.repeat(20),repo:{id:1510510625}},title:'Propozycja kanału ze zgłoszenia #88'};
  assert.equal(linkedIssue(pr),88);
  assert.equal(linkedIssue({...pr,user:{login:'other'}}),null);
  assert.equal(linkedIssue({...pr,head:{...pr.head,repo:{id:1}}}),null);
});
test('replace bot status label without changing unrelated labels',async()=>{
  const {labelIssue}=await import('../api/webhook.js');const calls=[];
  global.fetch=async (url,options)=>{
    calls.push({url,method:options.method,body:options.body&&JSON.parse(options.body)});
    if(options.method==='GET')return new Response(JSON.stringify({labels:[{name:'oczekuje na PR'},{name:'manual'}]}));
    if(options.method==='POST')return new Response('[]');
    return new Response(null,{status:204});
  };
  await labelIssue(88,'dodane','mock');
  assert.deepEqual(calls[1].body,{labels:['dodane']});
  assert.equal(decodeURIComponent(calls[2].url.split('/').pop()),'oczekuje na PR');
  assert.equal(calls.length,3);
});
