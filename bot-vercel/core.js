import { isIP } from 'node:net';
const labels = ['Nazwa kanału','Identyfikator TVG','Grupa','Legalny adres strumienia','Adres logo','Uprawnienia'];
const forbidden = /[\x00-\x1f\x7f"<>,`]/u;
function plain(v,max) {
  if (typeof v!=='string' || !v || v.length>max || forbidden.test(v) || v.includes('\n')) throw Error('Nieprawidłowe pole tekstowe.');
  return v;
}
function identifier(v) {
  if (typeof v!=='string' || !/^[A-Za-z0-9][A-Za-z0-9._@-]{0,100}$/.test(v)) throw Error('Nieprawidłowy identyfikator kanału.');
  return v;
}
function url(v,stream=false) {
  if (typeof v!=='string' || !v || v.length>1000 || forbidden.test(v) || /\s/.test(v)) throw Error('Nieprawidłowy adres URL.');
  const u=new URL(v);
  if(u.protocol!=='https:' || u.username || u.password || u.port || u.hash || !u.hostname.includes('.') || isIP(u.hostname) || /(^|\.)(localhost|local|internal|test|invalid)$/.test(u.hostname)) throw Error('Podaj publiczny adres HTTPS.');
  // Never query submitted URLs. Do not publish session tokens or signed URLs.
  if(u.search || (stream && !/\.m3u8$/i.test(u.pathname))) throw Error('Podaj stały adres bez parametrów; strumień musi mieć końcówkę .m3u8.');
  return u.href;
}
function optional(v){return typeof v==='string' && v.trim() && !/^_(No response|Brak odpowiedzi)_$/i.test(v.trim())?v.trim():null;}
function autoId(name){const slug=name.normalize('NFKD').replace(/\p{Mark}/gu,'').replace(/[łŁ]/g,'l').replace(/[^A-Za-z0-9]/g,'');if(!slug)throw Error('Podaj identyfikator TVG.');return identifier(slug+'.pl@SD');}
export function parseIssue(issue) {
  if(!issue?.title?.startsWith('[Kanał]:') || typeof issue.body!=='string' || issue.body.length>12000) return null;
  let fields={};
  let field=null;
  for(const line of issue.body.replace(/\r\n/g,'\n').split('\n')) {
    if(line.startsWith('### ')){
      field=line.slice(4).trim();
      if(!labels.includes(field) || Object.hasOwn(fields,field)) throw Error('Nieprawidłowy formularz zgłoszenia.');
      fields[field]='';
    } else if(field) fields[field]+=line+'\n';
  }
  for(const k of Object.keys(fields)) fields[k]=fields[k].trim();
  if(fields['Uprawnienia']!=='- [x] Potwierdzam, że podane adresy są legalnie dostępne do publicznego użycia i nie zawierają sekretów.') throw Error('Wymagane potwierdzenie uprawnień.');
  const name=plain(fields['Nazwa kanału'],80), tvg=optional(fields['Identyfikator TVG']), logo=optional(fields['Adres logo']);
  return {name,id:tvg?identifier(tvg):autoId(name),group:plain(fields['Grupa'],50),stream:url(fields['Legalny adres strumienia'],true),logo:logo?url(logo):null};
}
function duplicate(message){const e=new Error(message);e.code='duplicate';throw e;}
export function addChannel(playlist,c) {
  if (/^tvp(?:[ ._-]|[0-9]|$)/i.test(c.name)||/^tvp/i.test(c.id)||/^tvp$/i.test(c.group)) throw Error('Kanały TVP są wyłączone w tym projekcie.');
  if(!playlist.startsWith('#EXTM3U')) throw Error('Nieprawidłowa istniejąca playlista.');
  const ids=[...playlist.matchAll(/tvg-id="([^"]+)"/g)].map(x=>x[1]);
  const names=[...playlist.matchAll(/tvg-name="([^"]+)"/g)].map(x=>x[1].toLowerCase().replace(/\s+/g,' '));
  if(ids.some(id=>id.toLowerCase()===c.id.toLowerCase()) || names.includes(c.name.toLowerCase().replace(/\s+/g,' ')) || playlist.split(/\r?\n/).includes(c.stream)) duplicate('Kanał lub adres już istnieje.');
  const line='#EXTINF:-1 tvg-id="'+c.id+'" tvg-name="'+c.name+'" tvg-logo="'+(c.logo??'')+'" group-title="'+c.group+'",'+c.name;
  return {playlist:playlist.trimEnd()+'\n'+line+'\n'+c.stream+'\n'};
}


// Reports never fetch the submitted stream. Match one exact playlist entry.
export function parseBrokenReport(issue) {
  if(!issue?.title?.startsWith('[Strumień]:')||typeof issue.body!=='string'||issue.body.length>12000)return null;
  const fields={},allowed=['Nazwa kanału lub identyfikator TVG','Nazwa kanału, identyfikator TVG lub adres strumienia','Problem','Szczegóły','Legalny adres zastępczy (opcjonalnie)'];
  let field=null;
  for(const line of issue.body.replace(/\r\n/g,'\n').split('\n')){
    if(line.startsWith('### ')){
      field=line.slice(4).trim();
      if(!allowed.includes(field)||Object.hasOwn(fields,field))return null;
      fields[field]='';
    }else if(field)fields[field]+=line+'\n';
  }
  for(const k of Object.keys(fields))fields[k]=fields[k].trim();
  if(fields.Problem!=='Strumień nie uruchamia się'||!optional(fields.Szczegóły))return null;
  const oldField=fields['Nazwa kanału lub identyfikator TVG'],newField=fields['Nazwa kanału, identyfikator TVG lub adres strumienia'];
  if(oldField!==undefined&&newField!==undefined)return null;
  const query=newField??oldField;
  try{
    if(/^https?:\/\//i.test(query)){
      if(/\s/.test(query))return null;
      return {channel:plain(query,1000)};
    }
    return {channel:plain(query,110)};
  }catch{return null;}
}
const normalized=s=>s.normalize('NFKC').toLowerCase().trim().replace(/\s+/g,' ');
export function removeChannel(playlist,query) {
  if(typeof query!=='string'||!query.trim()||!playlist.startsWith('#EXTM3U'))return null;
  const newline=playlist.includes('\r\n')?'\r\n':'\n',lines=playlist.split(/\r?\n/),entries=[];
  for(let i=0;i<lines.length;i++){
    if(!lines[i].startsWith('#EXTINF:'))continue;
    const id=lines[i].match(/\btvg-id="([^"]+)"/)?.[1],name=lines[i].match(/\btvg-name="([^"]+)"/)?.[1];
    if(!id||!name)continue;
    let end=i+1;
    while(end<lines.length&&(!lines[end].trim()||lines[end].startsWith('#'))&&!lines[end].startsWith('#EXTINF:'))end++;
    if(end>=lines.length||!lines[end].trim()||lines[end].startsWith('#'))continue;
    entries.push({i,end,id,name,stream:lines[end]});
  }
  // Stream addresses match byte-for-byte, with no network calls or partial matching.
  const isAddress=/^https?:\/\//i.test(query.trim());
  const exact=entries.filter(x=>normalized(x.id)===normalized(query));
  const matches=isAddress?entries.filter(x=>x.stream.trim()===query.trim()):exact.length?exact:entries.filter(x=>normalized(x.name)===normalized(query));
  if(matches.length!==1)return null;
  const {i,end,id,name,stream}=matches[0];
  const next=lines.slice();next.splice(i,end-i+1);
  return {playlist:next.join(newline),id,name,stream};
}


// Community submissions may automatically publish only pre-approved source
// origins and path scopes, not arbitrary domains/redirect destinations.
export function isTrustedSubmission(candidate,sources) {
  if(!candidate||!Array.isArray(sources?.streams)||!Array.isArray(sources?.logo_origins))return false;
  try {
    const stream=new URL(url(candidate.stream,true));
    const path=stream.pathname;
    if(/%(?:2f|5c|2e)/i.test(path))return false;
    const valid=sources.streams.some(rule=>{
      if(typeof rule?.origin!=='string'||rule.origin!==stream.origin)return false;
      if(rule.channel_names!==undefined&&(!Array.isArray(rule.channel_names)||typeof candidate.name!=='string'||!rule.channel_names.some(name=>typeof name==='string'&&normalized(name)===normalized(candidate.name))))return false;
      if(typeof rule.exact_path==='string')return rule.exact_path===path;
      if(typeof rule.path_prefix!=='string'||!/^\/(?:[A-Za-z0-9._~@-]+\/)*$/.test(rule.path_prefix)||rule.path_prefix.split('/').includes('..'))return false;
      return path.startsWith(rule.path_prefix);
    });
    if(!valid)return false;
    if(!candidate.logo)return true;
    const logo=new URL(url(candidate.logo));
    return sources.logo_origins.includes(logo.origin);
  }catch{return false;}
}
