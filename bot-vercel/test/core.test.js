import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseIssue,addChannel} from '../core.js';
const issue={title:'[Kanał]: Example',body:`### Nazwa kanału

Example TV

### Identyfikator TVG

Example.pl@SD

### Grupa

Public

### Legalny adres strumienia

https://example.com/live.m3u8

### Adres logo

https://example.com/logo.png

### Uprawnienia

- [x] Potwierdzam, że podane adresy są legalnie dostępne do publicznego użycia i nie zawierają sekretów.`};
test('parse submission and generate playlist change',()=>{let c=parseIssue(issue);let a=addChannel('#EXTM3U\n',c);assert.match(a.playlist,/Example\.pl@SD/);assert.deepEqual(Object.keys(a),['playlist']);});
test('ignore unrelated issue',()=>assert.equal(parseIssue({title:'Bug',body:'abc'}),null));
test('reject duplicate',()=>{let c=parseIssue(issue),a=addChannel('#EXTM3U\n',c);assert.throws(()=>addChannel(a.playlist,c));});
test('reject private URLs',()=>assert.throws(()=>parseIssue({...issue,body:issue.body.replace('https://example.com/live.m3u8','https://127.0.0.1/live.m3u8')})));
test('reject URLs with tokens',()=>assert.throws(()=>parseIssue({...issue,body:issue.body.replace('live.m3u8','live.m3u8?token=abc')})));
test('reject malformed name',()=>assert.throws(()=>parseIssue({...issue,body:issue.body.replace('Example TV','Example "TV"')})));
test('require authorization',()=>assert.throws(()=>parseIssue({...issue,body:issue.body.replace('[x]','[ ]')})));
test('generate TVG when omitted',()=>assert.equal(parseIssue({...issue,body:issue.body.replace('### Identyfikator TVG\n\nExample.pl@SD\n\n','')}).id,'ExampleTV.pl@SD'));
test('reject TVP channels',()=>{let c=parseIssue(issue);assert.throws(()=>addChannel('#EXTM3U\n', {...c,group:'TVP'}));});
test('reject duplicate by name with different IDs',()=>{let c=parseIssue(issue),a=addChannel('#EXTM3U\n',c);assert.throws(()=>addChannel(a.playlist,{...c,id:'Other.pl@SD',stream:'https://example.com/other.m3u8'}));});

test('logo can be omitted',()=>{
 const body=issue.body.replace('https://example.com/logo.png','_No response_');
 const c=parseIssue({...issue,body});assert.equal(c.logo,null);
 const a=addChannel('#EXTM3U\n',c);assert.match(a.playlist,/tvg-logo=""/);assert.deepEqual(Object.keys(a),['playlist']);
});


test('community trust requires exact HTTPS origin, prefix and optional trusted logo',async()=>{
  const {isTrustedSubmission}=await import('../core.js');
  const config={streams:[{origin:'https://example.com',path_prefix:'/public/'}],logo_origins:['https://images.example.com']};
  const base={stream:'https://example.com/public/channel.m3u8',logo:null};
  assert.equal(isTrustedSubmission(base,config),true);
  assert.equal(isTrustedSubmission({...base,stream:'https://example.com/publicity/channel.m3u8'},config),false);
  assert.equal(isTrustedSubmission({...base,stream:'https://elsewhere.com/public/channel.m3u8'},config),false);
  assert.equal(isTrustedSubmission({...base,stream:'https://example.com/public/%2e%2e%2fother/channel.m3u8'},config),false);
  assert.equal(isTrustedSubmission({...base,logo:'https://untrusted.example.net/logo.png'},config),false);
  assert.equal(isTrustedSubmission({...base,logo:'https://images.example.com/logo.png'},config),true);
});


test('single approved exact path and channel aliases do not trust entire CDN',async()=>{
  const {isTrustedSubmission}=await import('../core.js');
  const config={streams:[{origin:'https://example.com',exact_path:'/hls/channel.m3u8',channel_names:['Example TV','Example']}],logo_origins:[]};
  const base={name:'example tv',stream:'https://example.com/hls/channel.m3u8',logo:null};
  assert.equal(isTrustedSubmission(base,config),true);
  assert.equal(isTrustedSubmission({...base,name:'Other TV'},config),false);
  assert.equal(isTrustedSubmission({...base,stream:'https://example.com/hls/other.m3u8'},config),false);
  assert.equal(isTrustedSubmission({...base,stream:'https://example.com/hls/channel.m3u8?secret=1'},config),false);
});
