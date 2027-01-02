import { createHmac, createHash, timingSafeEqual, sign } from 'node:crypto';
import { request as httpsRequest } from 'node:https';
import { parseIssue, addChannel } from '../core.js';
const REPO='sudormfyourmom/pl-iptv', REPO_ID=1510510625, BASE='main';
const ROOT='/repos/'+REPO;
const BOT='pl-iptv-channel-bot[bot]';
const LABELS=['duplikat','do sprawdzenia','oczekuje na PR','dodane'];
export const config={api:{bodyParser:false}};
function signature(raw,header,secret) {
  const expected='sha256='+createHmac('sha256',secret).update(raw).digest('hex');
  return typeof header==='string' && /^sha256=[0-9a-f]{64}$/.test(header) && header.length===expected.length && timingSafeEqual(Buffer.from(header),Buffer.from(expected));
}
function appJwt() {
  const now=Math.floor(Date.now()/1000), enc=v=>Buffer.from(JSON.stringify(v)).toString('base64url');
  const data=enc({alg:'RS256',typ:'JWT'})+'.'+enc({iat:now-60,exp:now+540,iss:process.env.GITHUB_APP_ID});
  return data+'.'+sign('RSA-SHA256',Buffer.from(data),process.env.GITHUB_PRIVATE_KEY.replace(/\\n/g,'\n')).toString('base64url');
}
function headers(token) {
  return {Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'pl-iptv-bot','Content-Type':'application/json'};
}
function githubHttps(path,token,method,body) {
  return new Promise((resolve,reject)=>{
    const data=body===undefined?null:Buffer.from(JSON.stringify(body));
    const request=httpsRequest('https://api.github.com'+path,{method,headers:{...headers(token),...(data?{'Content-Length':data.length}:{})},timeout:10000},response=>{
      const chunks=[];let size=0;
      response.on('data',chunk=>{size+=chunk.length;if(size>2000000){request.destroy(new Error('GitHub response too large'));return;}chunks.push(chunk);});
      response.on('end',()=>{try{resolve(new Response(response.statusCode===204?null:Buffer.concat(chunks).toString('utf8'),{status:response.statusCode}));}catch(e){reject(e);}});
      response.on('error',reject);
    });
    request.on('timeout',()=>request.destroy(new Error('GitHub timeout')));
    request.on('error',reject);request.end(data??undefined);
  });
}
async function gh(path,token,method='GET',body) {
  let r=await fetch('https://api.github.com'+path,{method,headers:headers(token),body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
  // A 401 is a rejected operation, not a successful mutation. Retry once using
  // the standard native HTTPS client for the transport discrepancy.
  if(r.status===401) r=await githubHttps(path,token,method,body);
  if(!r.ok) {
    const err=new Error('GitHub API '+r.status);err.status=r.status;
    err.stage=path.includes('/access_tokens')?'installation-token':path.split('?')[0];throw err;
  }
  return r.status===204?null:r.json();
}
async function installationToken(p) {
  return (await gh('/app/installations/'+p.installation.id+'/access_tokens',appJwt(),'POST',{repository_ids:[REPO_ID],permissions:{contents:'write',pull_requests:'write',issues:'write'}})).token;
}
export async function labelIssue(number,label,token) {
  if(!Number.isSafeInteger(number)||number<1||!LABELS.includes(label)) throw Error('Nieprawidłowa etykieta.');
  const current=await gh(ROOT+'/issues/'+number,token);
  const names=(current.labels??[]).map(x=>typeof x==='string'?x:x.name);
  if(!names.includes(label)) await gh(ROOT+'/issues/'+number+'/labels',token,'POST',{labels:[label]});
  for(const old of LABELS.filter(x=>x!==label&&names.includes(x))) {
    try{await gh(ROOT+'/issues/'+number+'/labels/'+encodeURIComponent(old),token,'DELETE');}
    catch(e){if(e.status!==404)throw e;}
  }
}
export async function makePr(p,c,token) {
  const issueNo=p.issue.number;
  const branch='bot/channel-'+createHash('sha256').update((c.epg??c.id).toLowerCase()).digest('hex').slice(0,20);
  const title='Propozycja kanału ze zgłoszenia #'+issueNo;
  const existing=await gh(ROOT+'/pulls?state=all&head='+encodeURIComponent('sudormfyourmom:'+branch),token);
  if(existing.length) return {status:existing.some(x=>x.title===title&&x.state==='open')?'already-proposed':'duplicate'};
  const ref=await gh(ROOT+'/git/ref/heads/'+BASE,token), base=ref.object.sha;
  const [a,b,commit]=await Promise.all([
    gh(ROOT+'/contents/index.m3u?ref='+base,token),
    gh(ROOT+'/contents/epg_channels.json?ref='+base,token),
    gh(ROOT+'/git/commits/'+base,token)
  ]);
  const decode=f=>Buffer.from(f.content,'base64').toString('utf8');
  const updated=addChannel(decode(a),JSON.parse(decode(b)),c);
  const pending=(await gh(ROOT+'/pulls?state=open&per_page=100',token)).filter(x=>x.head?.repo?.id===REPO_ID&&x.head?.ref?.startsWith('bot/channel-'));
  if(pending.length>20) return {status:'too-many-pending-proposals'};
  await Promise.all(pending.map(async pr=>{
    const ref=pr.head.sha;
    const [pa,pb]=await Promise.all([gh(ROOT+'/contents/index.m3u?ref='+ref,token),gh(ROOT+'/contents/epg_channels.json?ref='+ref,token)]);
    addChannel(decode(pa),JSON.parse(decode(pb)),c);
  }));
  const tree=await gh(ROOT+'/git/trees',token,'POST',{base_tree:commit.tree.sha,tree:[
    {path:'index.m3u',mode:'100644',type:'blob',content:updated.playlist},
    {path:'epg_channels.json',mode:'100644',type:'blob',content:JSON.stringify(updated.mappings,null,2)+'\n'}
  ]});
  const newCommit=await gh(ROOT+'/git/commits',token,'POST',{message:title,tree:tree.sha,parents:[base]});
  try {await gh(ROOT+'/git/refs',token,'POST',{ref:'refs/heads/'+branch,sha:newCommit.sha});}
  catch(e) {if(e.status===422)return {status:'branch-exists-review-required'};throw e;}
  const pr=await gh(ROOT+'/pulls',token,'POST',{title,head:branch,base:BASE,body:'Propozycja aktualizacji danych ze zgłoszenia #'+issueNo+'. Przed scaleniem sprawdź uprawnienia i adres strumienia oraz opcjonalne logo i EPG. Bot nie pobiera ani nie weryfikuje praw do zgłoszonych linków. Nie scala PR automatycznie.',draft:false});
  return {status:'proposed',number:pr.number,komunikat:'Utworzono propozycję do zatwierdzenia.'};
}
export function linkedIssue(pr) {
  if(pr?.user?.login!==BOT||pr?.base?.ref!==BASE||pr?.base?.repo?.id!==REPO_ID||pr?.head?.repo?.id!==REPO_ID||!/^bot\/channel-[a-f0-9]{20}$/.test(pr?.head?.ref??''))return null;
  const m=/^Propozycja kanału ze zgłoszenia #(\d+)$/.exec(pr.title??'');
  const n=Number(m?.[1]);return Number.isSafeInteger(n)&&n>0?n:null;
}
export default async function handler(req,res) {
  if(req.method==='GET')return res.status(200).json({service:'pl-iptv-bot',configured:!!(process.env.GITHUB_APP_ID&&process.env.GITHUB_PRIVATE_KEY&&process.env.GITHUB_WEBHOOK_SECRET)});
  if(req.method!=='POST')return res.status(405).end();
  if(!process.env.GITHUB_APP_ID||!process.env.GITHUB_PRIVATE_KEY||!process.env.GITHUB_WEBHOOK_SECRET)return res.status(503).json({error:'Bot nie jest skonfigurowany.'});
  const chunks=[];let size=0;
  for await(const chunk of req){const b=Buffer.from(chunk);size+=b.length;if(size>256000)return res.status(413).end();chunks.push(b);}
  const raw=Buffer.concat(chunks);
  if(!signature(raw,req.headers['x-hub-signature-256'],process.env.GITHUB_WEBHOOK_SECRET))return res.status(401).end();
  let payload;try{payload=JSON.parse(raw);}catch{return res.status(400).end();}
  if(payload?.repository?.id!==REPO_ID||payload?.repository?.full_name!==REPO||!Number.isSafeInteger(payload?.installation?.id))return res.status(200).json({status:'ignored'});
  const event=req.headers['x-github-event'];
  if(event==='pull_request'&&payload.action==='closed') {
    const n=linkedIssue(payload.pull_request);
    if(!n)return res.status(200).json({status:'ignored'});
    try {
      const t=await installationToken(payload);
      const issue=await gh(ROOT+'/issues/'+n,t);
      if(!issue?.title?.startsWith('[Kanał]:'))return res.status(200).json({status:'ignored'});
      await labelIssue(n,payload.pull_request.merged?'dodane':'do sprawdzenia',t);
      return res.status(200).json({status:payload.pull_request.merged?'added':'needs-review'});
    }catch(e){console.error('Błąd etykiety po PR:',e.status??'local',e.stage??'');return res.status(502).json({status:'github-error'});}
  }
  if(event!=='issues'||!['opened','reopened','edited'].includes(payload.action)||!Number.isSafeInteger(payload.issue?.number)||payload.issue.number<1||payload.sender?.type==='Bot')return res.status(200).json({status:'ignored'});
  const issue=payload.issue;
  if(!/^\[(Kanał|Strumień|EPG)\]:/.test(issue.title??''))return res.status(200).json({status:'ignored'});
  let t;try{t=await installationToken(payload);}catch(e){console.error('Błąd autoryzacji:',e.status??'local',e.stage??'');return res.status(502).json({status:'github-error'});}
  if(!issue.title.startsWith('[Kanał]:')) {
    try{await labelIssue(issue.number,'do sprawdzenia',t);return res.status(200).json({status:'needs-review'});}
    catch(e){return res.status(502).json({status:'github-error'});}
  }
  try{
    const c=parseIssue(issue);
    if(!c)throw Error('Nieprawidłowe zgłoszenie.');
    const result=await makePr(payload,c,t);
    const label=result.status==='duplicate'?'duplikat':['proposed','already-proposed'].includes(result.status)?'oczekuje na PR':'do sprawdzenia';
    await labelIssue(issue.number,label,t);
    return res.status(200).json(result);
  }catch(e){
    if(e.status){console.error('Błąd tworzenia PR:',e.status,e.stage??'');return res.status(502).json({status:'github-error'});}
    try{await labelIssue(issue.number,e.code==='duplicate'?'duplikat':'do sprawdzenia',t);}
    catch(labelError){console.error('Błąd etykiety:',labelError.status??'local');return res.status(502).json({status:'github-error'});}
    return res.status(200).json({status:e.code==='duplicate'?'duplicate':'invalid-proposal',komunikat:e.code==='duplicate'?'Kanał już istnieje.':'Zgłoszenie wymaga sprawdzenia.'});
  }
}
