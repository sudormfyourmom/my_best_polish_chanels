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

### Identyfikator EPG

Example.TV.pl

### Stacja Teleman

_No response_

### Uprawnienia

- [x] Potwierdzam, że podane adresy są legalnie dostępne do publicznego użycia i nie zawierają sekretów.`};
test('parse submission and generate two changes',()=>{let c=parseIssue(issue);let a=addChannel('#EXTM3U\n',{},c);assert.match(a.playlist,/Example\.pl@SD/);assert.equal(a.mappings['Example.TV.pl'].tvg_id,'Example.pl@SD');});
test('ignore unrelated issue',()=>assert.equal(parseIssue({title:'Bug',body:'abc'}),null));
test('reject duplicate',()=>{let c=parseIssue(issue),a=addChannel('#EXTM3U\n',{},c);assert.throws(()=>addChannel(a.playlist,a.mappings,c));});
test('reject private URLs',()=>assert.throws(()=>parseIssue({...issue,body:issue.body.replace('https://example.com/live.m3u8','https://127.0.0.1/live.m3u8')})));
test('reject URLs with tokens',()=>assert.throws(()=>parseIssue({...issue,body:issue.body.replace('live.m3u8','live.m3u8?token=abc')})));
test('reject malformed name',()=>assert.throws(()=>parseIssue({...issue,body:issue.body.replace('Example TV','Example "TV"')})));
test('require authorization',()=>assert.throws(()=>parseIssue({...issue,body:issue.body.replace('[x]','[ ]')})));
test('generate TVG when omitted',()=>assert.equal(parseIssue({...issue,body:issue.body.replace('### Identyfikator TVG\n\nExample.pl@SD\n\n','')}).id,'ExampleTV.pl@SD'));
test('reject TVP channels',()=>{let c=parseIssue(issue);assert.throws(()=>addChannel('#EXTM3U\n',{}, {...c,group:'TVP'}));});
test('reject duplicate by name with different IDs',()=>{let c=parseIssue(issue),a=addChannel('#EXTM3U\n',{},c);assert.throws(()=>addChannel(a.playlist,a.mappings,{...c,id:'Other.pl@SD',epg:'Other.pl',stream:'https://example.com/other.m3u8'}));});

test('logo and EPG can be omitted',()=>{
 const body=issue.body.replace('https://example.com/logo.png','_No response_').replace('Example.TV.pl','_No response_');
 const c=parseIssue({...issue,body});assert.equal(c.logo,null);assert.equal(c.epg,null);
 const a=addChannel('#EXTM3U\n',{},c);assert.match(a.playlist,/tvg-logo=""/);assert.deepEqual(a.mappings,{});
});
