import { createHmac, createHash, createPublicKey, timingSafeEqual, sign } from 'node:crypto';
import { parseIssue, addChannel } from '../core.js';
import { request as httpsRequest } from 'node:https';
function githubHttps(path,token,method,body) {
  return new Promise((resolve,reject)=>{
    const data=body===undefined?null:Buffer.from(JSON.stringify(body));
    const request=httpsRequest('https://api.github.com'+path,{method,headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'pl-iptv-bot','Content-Type':'application/json',...(data?{'Content-Length':data.length}:{})},timeout:10000},response=>{
      const chunks=[];let size=0;response.on('data',chunk=>{size+=chunk.length;if(size>2000000){request.destroy(new Error('GitHub response too large'));return;}chunks.push(chunk);});
      response.on('end',()=>{try{resolve(new Response(Buffer.concat(chunks).toString('utf8'),{status:response.statusCode}));}catch(e){reject(e);}});response.on('error',reject);
    });
    request.on('timeout',()=>request.destroy(new Error('GitHub timeout')));request.on('error',reject);request.end(data??undefined);
  });
}
const REPO='sudormfyourmom/pl-iptv', REPO_ID=1510510625, BASE='main';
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
async function gh(path,token,method='GET',body) {
  let r=await fetch('https://api.github.com'+path,{method,headers:{Uprawnienia:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'pl-iptv-bot','Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
  if(r.status===401 && path.includes('/access_tokens')) {
    // Retry once with Node's native HTTPS client for a transport-level auth discrepancy.
    r=await githubHttps(path,token,method,body);
  }
  if(!r.ok) {const err=new Error('GitHub API '+r.status);err.status=r.status;err.stage=path.includes('/access_tokens')?'installation-token':path.split('?')[0];const msg=await r.json().catch(()=>({}));if(err.stage==='installation-token'){const fp=createHash('sha256').update(createPublicKey(process.env.GITHUB_PRIVATE_KEY.replace(/\\n/g,'\n')).export({type:'spki',format:'der'})).digest('hex').slice(0,16);console.error('Auth diagnostic:',String(msg.message??'').slice(0,180),'app',process.env.GITHUB_APP_ID,'key fingerprint',fp,'installation',path.split('/')[3],'time',new Date().toISOString());}throw err;}
  return r.json();
}
export async function makePr(p,c) {
  const token=(await gh('/app/installations/'+p.installation.id+'/access_tokens',appJwt(),'POST',{repository_ids:[REPO_ID],permissions:{contents:'write',pull_requests:'write'}})).token;
  const root='/repos/'+REPO;
  // Stable per-EPG branch: reject concurrent duplicate EPG submissions; never rewrite main.
  const branch='bot/channel-'+createHash('sha256').update(c.epg.toLowerCase()).digest('hex').slice(0,20);
  const existing=await gh(root+'/pulls?state=all&head='+encodeURIComponent('sudormfyourmom:'+branch),token);
  if(existing.length) return {status:'already-proposed',komunikat:'Taki kanał został już zaproponowany.'};
  const ref=await gh(root+'/git/ref/heads/'+BASE,token);
  const base=ref.object.sha;
  const [a,b,commit]=await Promise.all([
    gh(root+'/contents/index.m3u?ref='+base,token),
    gh(root+'/contents/epg_channels.json?ref='+base,token),
    gh(root+'/git/commits/'+base,token)
  ]);
  const decode=f=>Buffer.from(f.content,'base64').toString('utf8');
  const updated=addChannel(decode(a),JSON.parse(decode(b)),c);
  const pending=(await gh(root+'/pulls?state=open&per_page=100',token)).filter(x=>x.head?.repo?.id===REPO_ID&&x.head?.ref?.startsWith('bot/channel-'));
  if(pending.length>20) return {status:'too-many-pending-proposals',komunikat:'Za dużo oczekujących propozycji; potrzebna ręczna weryfikacja.'};
  await Promise.all(pending.map(async pr=>{
    const ref=pr.head.sha;
    const [pa,pb]=await Promise.all([gh(root+'/contents/index.m3u?ref='+ref,token),gh(root+'/contents/epg_channels.json?ref='+ref,token)]);
    addChannel(decode(pa),JSON.parse(decode(pb)),c);
  }));
  const tree=await gh(root+'/git/trees',token,'POST',{base_tree:commit.tree.sha,tree:[
    {path:'index.m3u',mode:'100644',type:'blob',content:updated.playlist},
    {path:'epg_channels.json',mode:'100644',type:'blob',content:JSON.stringify(updated.mappings,null,2)+'\n'}
  ]});
  const newCommit=await gh(root+'/git/commits',token,'POST',{message:'Propozycja kanału ze zgłoszenia #'+p.issue.number,tree:tree.sha,parents:[base]});
  try {await gh(root+'/git/refs',token,'POST',{ref:'refs/heads/'+branch,sha:newCommit.sha});}
  catch(e) {if(e.status===422)return {status:'branch-exists-review-required',komunikat:'Propozycja istnieje; potrzebna ręczna weryfikacja.'};throw e;}
  const pr=await gh(root+'/pulls',token,'POST',{title:'Propozycja kanału ze zgłoszenia #'+p.issue.number,head:branch,base:BASE,body:'Propozycja aktualizacji danych ze zgłoszenia #'+p.issue.number+'. Przed scaleniem sprawdź uprawnienia, adres strumienia, logo i źródło EPG. Bot nie pobiera ani nie weryfikuje praw do zgłoszonych linków. Nie scala PR automatycznie.',draft:false});
  return {status:'proposed',number:pr.number,komunikat:'Utworzono propozycję do zatwierdzenia.'};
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
  if(req.headers['x-github-event']!=='issues'||!['opened','reopened'].includes(payload?.action))return res.status(200).json({status:'ignored'});
  if(payload.repository?.id!==REPO_ID||payload.repository?.full_name!==REPO||!Number.isSafeInteger(payload.issue?.number)||payload.issue.number<1||!Number.isSafeInteger(payload.installation?.id)||payload.sender?.type==='Bot')return res.status(200).json({status:'ignored'});
  let c;try{c=parseIssue(payload.issue);}catch{return res.status(200).json({status:'invalid-proposal',komunikat:'Nieprawidłowe zgłoszenie.'});}
  if(!c)return res.status(200).json({status:'ignored'});
  try{return res.status(200).json(await makePr(payload,c));}
  catch(e){console.error('PR creation failed:',e.status??'validation',e.stage??'local-validation');return res.status(e.status?502:200).json({status:e.status?'github-error':'invalid-or-duplicate',komunikat:e.status?'Błąd połączenia z GitHubem.':'Nieprawidłowy lub zduplikowany kanał.'});}
}
