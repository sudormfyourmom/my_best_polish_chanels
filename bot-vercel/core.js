import { isIP } from 'node:net';
const labels = ['Channel name','Playlist TVG ID','Group','Authorized stream URL','Logo URL','EPG source ID','Teleman station','Authorization'];
const forbidden = /[\x00-\x1f\x7f"<>,`]/u;
function plain(v,max) {
  if (typeof v!=='string' || !v || v.length>max || forbidden.test(v) || v.includes('\n')) throw Error('Invalid text field.');
  return v;
}
function identifier(v) {
  if (typeof v!=='string' || !/^[A-Za-z0-9][A-Za-z0-9._@-]{0,100}$/.test(v)) throw Error('Invalid channel identifier.');
  return v;
}
function url(v,stream=false) {
  if (typeof v!=='string' || !v || v.length>1000 || forbidden.test(v) || /\s/.test(v)) throw Error('Invalid URL.');
  const u=new URL(v);
  if(u.protocol!=='https:' || u.username || u.password || u.port || u.hash || !u.hostname.includes('.') || isIP(u.hostname) || /(^|\.)(localhost|local|internal|test|invalid)$/.test(u.hostname)) throw Error('Use a public HTTPS URL.');
  // Never query submitted URLs. Do not publish session tokens or signed URLs.
  if(u.search || (stream && !/\.m3u8$/i.test(u.pathname))) throw Error('Use a stable URL, without query parameters; streams must end in .m3u8.');
  return u.href;
}
export function parseIssue(issue) {
  if(!issue?.title?.startsWith('[Channel]:') || typeof issue.body!=='string' || issue.body.length>12000) return null;
  let fields={};
  let field=null;
  for(const line of issue.body.replace(/\r\n/g,'\n').split('\n')) {
    if(line.startsWith('### ')){
      field=line.slice(4).trim();
      if(!labels.includes(field) || Object.hasOwn(fields,field)) throw Error('Invalid issue form.');
      fields[field]='';
    } else if(field) fields[field]+=line+'\n';
  }
  for(const k of Object.keys(fields)) fields[k]=fields[k].trim();
  if(fields.Authorization!=='- [x] I confirm the proposed URLs are authorized for public use and contain no secrets.') throw Error('Authorization statement required.');
  let teleman=fields['Teleman station'];
  if(!teleman || teleman==='_No response_') teleman=null;
  else if(!/^[A-Za-z0-9][A-Za-z0-9-]{0,70}$/.test(teleman)) throw Error('Invalid Teleman station.');
  return {name:plain(fields['Channel name'],80), id:identifier(fields['Playlist TVG ID']), group:plain(fields.Group,50), stream:url(fields['Authorized stream URL'],true), logo:url(fields['Logo URL']), epg:identifier(fields['EPG source ID']), teleman};
}
export function addChannel(playlist,mappings,c) {
  if(!playlist.startsWith('#EXTM3U')) throw Error('Invalid existing playlist.');
  if(Object.keys(mappings).some(k=>k.toLowerCase()===c.epg.toLowerCase()) || Object.values(mappings).some(x=>x.tvg_id.toLowerCase()===c.id.toLowerCase())) throw Error('EPG ID or playlist ID already exists.');
  const ids=[...playlist.matchAll(/tvg-id="([^"]+)"/g)].map(x=>x[1]);
  const names=[...playlist.matchAll(/tvg-name="([^"]+)"/g)].map(x=>x[1].toLowerCase().replace(/\s+/g,' '));
  if(ids.some(id=>id.toLowerCase()===c.id.toLowerCase()) || names.includes(c.name.toLowerCase().replace(/\s+/g,' ')) || ['tvp1','tvp2'].includes(c.name.toLowerCase()) || playlist.split(/\r?\n/).includes(c.stream)) throw Error('Duplicate channel or URL.');
  const line='#EXTINF:-1 tvg-id="'+c.id+'" tvg-name="'+c.name+'" tvg-logo="'+c.logo+'" group-title="'+c.group+'",'+c.name;
  return {playlist:playlist.trimEnd()+'\n'+line+'\n'+c.stream+'\n',mappings:{...mappings,[c.epg]:{tvg_id:c.id,teleman:c.teleman}}};
}
