import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseIssue,addChannel} from '../core.js';
const issue={title:'[Channel]: Example',body:`### Channel name

Example TV

### Playlist TVG ID

Example.pl@SD

### Group

Public

### Authorized stream URL

https://example.com/live.m3u8

### Logo URL

https://example.com/logo.png

### EPG source ID

Example.TV.pl

### Teleman station

_No response_

### Authorization

- [x] I confirm the proposed URLs are authorized for public use and contain no secrets.`};
test('parse submission and generate two changes',()=>{let c=parseIssue(issue);let a=addChannel('#EXTM3U\n',{},c);assert.match(a.playlist,/Example\.pl@SD/);assert.equal(a.mappings['Example.TV.pl'].tvg_id,'Example.pl@SD');});
test('ignore unrelated issue',()=>assert.equal(parseIssue({title:'Bug',body:'abc'}),null));
test('reject duplicate',()=>{let c=parseIssue(issue),a=addChannel('#EXTM3U\n',{},c);assert.throws(()=>addChannel(a.playlist,a.mappings,c));});
test('reject private URLs',()=>assert.throws(()=>parseIssue({...issue,body:issue.body.replace('https://example.com/live.m3u8','https://127.0.0.1/live.m3u8')})));
test('reject URLs with tokens',()=>assert.throws(()=>parseIssue({...issue,body:issue.body.replace('live.m3u8','live.m3u8?token=abc')})));
test('reject malformed name',()=>assert.throws(()=>parseIssue({...issue,body:issue.body.replace('Example TV','Example "TV"')})));
test('require authorization',()=>assert.throws(()=>parseIssue({...issue,body:issue.body.replace('[x]','[ ]')})));
test('reject missing required identifier',()=>assert.throws(()=>parseIssue({...issue,body:issue.body.replace('### Playlist TVG ID\n\nExample.pl@SD\n\n','')})));
