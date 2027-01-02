import { isIP } from 'node:net';
const labels = ['Nazwa kanału','Identyfikator TVG','Grupa','Legalny adres strumienia','Adres logo','Identyfikator EPG','Stacja Teleman','Uprawnienia'];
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
  const name=plain(fields['Nazwa kanału'],80), tvg=optional(fields['Identyfikator TVG']), logo=optional(fields['Adres logo']), epg=optional(fields['Identyfikator EPG']);
  let teleman=optional(fields['Stacja Teleman']);
  if(teleman && !/^[A-Za-z0-9][A-Za-z0-9-]{0,70}$/.test(teleman)) throw Error('Nieprawidłowa stacja Teleman.');
  return {name,id:tvg?identifier(tvg):autoId(name),group:plain(fields['Grupa'],50),stream:url(fields['Legalny adres strumienia'],true),logo:logo?url(logo):null,epg:epg?identifier(epg):null,teleman:epg?teleman:null};
}
function duplicate(message){const e=new Error(message);e.code='duplicate';throw e;}
export function addChannel(playlist,mappings,c) {
  if (/^tvp(?:[ ._-]|[0-9]|$)/i.test(c.name)||/^tvp/i.test(c.id)||/^tvp/i.test(c.epg)||/^tvp$/i.test(c.group)) throw Error('Kanały TVP są wyłączone w tym projekcie.');
  if(!playlist.startsWith('#EXTM3U')) throw Error('Nieprawidłowa istniejąca playlista.');
  if((c.epg && Object.keys(mappings).some(k=>k.toLowerCase()===c.epg.toLowerCase())) || Object.values(mappings).some(x=>x.tvg_id.toLowerCase()===c.id.toLowerCase())) duplicate('Identyfikator EPG lub TVG już istnieje.');
  const ids=[...playlist.matchAll(/tvg-id="([^"]+)"/g)].map(x=>x[1]);
  const names=[...playlist.matchAll(/tvg-name="([^"]+)"/g)].map(x=>x[1].toLowerCase().replace(/\s+/g,' '));
  if(ids.some(id=>id.toLowerCase()===c.id.toLowerCase()) || names.includes(c.name.toLowerCase().replace(/\s+/g,' ')) || playlist.split(/\r?\n/).includes(c.stream)) duplicate('Kanał lub adres już istnieje.');
  const line='#EXTINF:-1 tvg-id="'+c.id+'" tvg-name="'+c.name+'" tvg-logo="'+(c.logo??'')+'" group-title="'+c.group+'",'+c.name;
  return {playlist:playlist.trimEnd()+'\n'+line+'\n'+c.stream+'\n',mappings:c.epg?{...mappings,[c.epg]:{tvg_id:c.id,teleman:c.teleman}}:{...mappings}};
}
