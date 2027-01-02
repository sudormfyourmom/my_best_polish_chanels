import { createHmac, timingSafeEqual, sign } from 'node:crypto';
import { request as httpsRequest } from 'node:https';
import { parseIssue, addChannel, parseBrokenReport, removeChannel, isTrustedSubmission } from '../core.js';
import trustedSources from '../trusted_sources.json' with {type:'json'};
const REPO='sudormfyourmom/pl-iptv', REPO_ID=1510510625, BASE='main';
const ROOT='/repos/'+REPO;
const OWNER_ID=281262350, OWNER_LOGIN='sudormfyourmom', INSTALLATION_ID=200512778;
const APPROVAL='zatwierdzone';
const LABELS=['duplikat','do sprawdzenia','zatwierdzone','dodane','oczekuje na PR','oczekuje na potwierdzenie','usunięte'];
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
  return (await gh('/app/installations/'+p.installation.id+'/access_tokens',appJwt(),'POST',{repository_ids:[REPO_ID],permissions:{contents:'write',issues:'write'}})).token;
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
function labelNames(issue){return (issue.labels??[]).map(x=>typeof x==='string'?x:x.name);}
function sameIssue(current,expected){return current?.state==='open' && current.title===expected.title && current.body===expected.body;}
function isOwner(sender){return sender?.type==='User'&&sender.id===OWNER_ID&&sender.login===OWNER_LOGIN;}
function approved(current,expected,automatic=false,sources=trustedSources){
  if(!sameIssue(current,expected))return false;
  if(automatic==='owner')return isOwner(current.user)&&isOwner(expected.user);
  if(automatic==='trusted')return !!reporterId(current)&&reporterId(current)===reporterId(expected)&&isTrustedSubmission(parseIssue(current),sources);
  return labelNames(current).includes(APPROVAL);
}
async function currentPlaylist(token) {
  const ref=await gh(ROOT+'/git/ref/heads/'+BASE,token), base=ref.object.sha;
  const file=await gh(ROOT+'/contents/index.m3u?ref='+base,token);
  return {base,playlist:Buffer.from(file.content,'base64').toString('utf8')};
}
async function closeDuplicate(number,token) {
  await labelIssue(number,'duplikat',token);
  await gh(ROOT+'/issues/'+number,token,'PATCH',{state:'closed',state_reason:'not_planned'});
}
function candidateIsDuplicate(playlist,c) {
  try{addChannel(playlist,c);return false;}catch(e){if(e.code==='duplicate')return true;throw e;}
}
async function earlierProposalIsDuplicate(number,c,token) {
  const pending=await gh(ROOT+'/issues?state=open&sort=created&direction=asc&per_page=100',token);
  for(const p of pending) {
    if(p.pull_request||p.number>=number||!p.title?.startsWith('[Kanał]:')||labelNames(p).includes('dodane'))continue;
    let other;
    try{other=parseIssue(p);if(!other)continue;const line=addChannel('#EXTM3U\n',other).playlist;
    if(candidateIsDuplicate(line,c))return true;}catch{/* Nieprawidłowe zgłoszenie nie blokuje kolejnego. */}
  }
  return false;
}
async function reviewIssue(issue,token) {
  const current=await gh(ROOT+'/issues/'+issue.number,token);
  if(!sameIssue(current,issue))return {status:'stale'};
  if(labelNames(current).includes('dodane'))return {status:'added'};
  if(!current.title.startsWith('[Kanał]:')) {
    await labelIssue(issue.number,'do sprawdzenia',token);return {status:'needs-review'};
  }
  const c=parseIssue(current);if(!c)throw Error('Nieprawidłowe zgłoszenie.');
  const {playlist}=await currentPlaylist(token);
  const duplicate=candidateIsDuplicate(playlist,c)||await earlierProposalIsDuplicate(issue.number,c,token);
  // Re-read before changing the status: do not close a concurrently edited issue.
  const fresh=await gh(ROOT+'/issues/'+issue.number,token);
  if(!sameIssue(fresh,current))return {status:'stale'};
  if(duplicate){await closeDuplicate(issue.number,token);return {status:'duplicate-closed'};}
  await labelIssue(issue.number,'do sprawdzenia',token);
  return {status:'needs-review'};
}
async function addApprovedChannel(issue,token,automatic=false,sources=trustedSources) {
  let current=await gh(ROOT+'/issues/'+issue.number,token);
  if(!approved(current,issue,automatic,sources))return {status:'stale-approval'};
  if(labelNames(current).includes('dodane')){
    await labelIssue(issue.number,'dodane',token);return {status:'added'};
  }
  const c=parseIssue(current);if(!c)throw Error('Nieprawidłowe zgłoszenie.');
  // A non-force ref update rejects concurrent commits. Retry from the latest
  // main, revalidate the candidate and recheck the exact approval.
  for(let attempt=0;attempt<3;attempt++){
    const {base,playlist}=await currentPlaylist(token);
    const fresh=await gh(ROOT+'/issues/'+issue.number,token);
    if(!approved(fresh,issue,automatic,sources))return {status:'stale-approval'};
    if(candidateIsDuplicate(playlist,c)){await closeDuplicate(issue.number,token);return {status:'duplicate-closed'};}
    const updated=addChannel(playlist,c);
    const commit=await gh(ROOT+'/git/commits/'+base,token);
    const tree=await gh(ROOT+'/git/trees',token,'POST',{base_tree:commit.tree.sha,tree:[{path:'index.m3u',mode:'100644',type:'blob',content:updated.playlist}]});
    const newCommit=await gh(ROOT+'/git/commits',token,'POST',{message:'Dodaj zatwierdzony kanał ze zgłoszenia #'+issue.number,tree:tree.sha,parents:[base]});
    current=await gh(ROOT+'/issues/'+issue.number,token);
    if(!approved(current,issue,automatic,sources))return {status:'stale-approval'};
    try{await gh(ROOT+'/git/refs/heads/'+BASE,token,'PATCH',{sha:newCommit.sha,force:false});}
    catch(e){if((e.status===409||e.status===422)&&attempt<2)continue;throw e;}
    await labelIssue(issue.number,'dodane',token);
    return {status:'added',commit:newCommit.sha};
  }
  return {status:'retry-required'};
}

const WAITING_REPORT='oczekuje na potwierdzenie',REMOVED='usunięte';
const REPORT_THRESHOLD=3;
function reporterId(issue){
  const u=issue?.user;
  return u?.type==='User'&&Number.isSafeInteger(u.id)&&u.id>0?u.id:null;
}
function reportFor(issue,playlist,channel){
  if(issue?.state!=='open'||issue.pull_request||!reporterId(issue))return false;
  const report=parseBrokenReport(issue);
  if(!report)return false;
  const target=removeChannel(playlist,report.channel);
  return !!target&&target.id===channel.id&&target.stream===channel.stream;
}
async function matchingReports(current,playlist,channel,token){
  const found=new Map([[current.number,current]]);
  // Search open issues, not comments; one distinct GitHub account is one vote.
  for(let page=1;page<=10;page++){
    const batch=await gh(ROOT+'/issues?state=open&sort=created&direction=asc&per_page=100&page='+page,token);
    for(const p of batch)if(reportFor(p,playlist,channel))found.set(p.number,p);
    if(batch.length<100)break;
  }
  return [...found.values()].filter(p=>reportFor(p,playlist,channel)).sort((a,b)=>a.number-b.number);
}
function distinctReports(reports){
  const byAuthor=new Map();
  for(const p of reports)if(!byAuthor.has(reporterId(p)))byAuthor.set(reporterId(p),p);
  return [...byAuthor.values()];
}
async function reviewBrokenReport(issue,sender,token){
  let current=await gh(ROOT+'/issues/'+issue.number,token);
  if(!sameIssue(current,issue))return {status:'stale'};
  // Only process a new report sent by its actual GitHub author.
  if(!reporterId(current)||current.user.id!==sender?.id||sender?.type!=='User')return {status:'ignored'};
  const report=parseBrokenReport(current);
  if(!report){await labelIssue(issue.number,'do sprawdzenia',token);return {status:'needs-review'};}
  for(let attempt=0;attempt<3;attempt++){
    const {base,playlist}=await currentPlaylist(token);
    const channel=removeChannel(playlist,report.channel);
    if(!channel){await labelIssue(issue.number,'do sprawdzenia',token);return {status:'unknown-channel'};}
    const reports=await matchingReports(current,playlist,channel,token);
    const votes=distinctReports(reports);
    const ownerDecision=isOwner(current.user)&&isOwner(sender);
    if(!ownerDecision&&votes.length<REPORT_THRESHOLD){
      const latest=await gh(ROOT+'/issues/'+issue.number,token);
      if(!sameIssue(latest,current)||reporterId(latest)!==reporterId(current))return {status:'stale'};
      if(votes.some(p=>reporterId(p)===reporterId(current)&&p.number!==current.number)){
        await closeDuplicate(issue.number,token);return {status:'duplicate-closed'};
      }
      await labelIssue(issue.number,WAITING_REPORT,token);
      return {status:'waiting-reports',count:votes.length,required:REPORT_THRESHOLD};
    }
    const selected=ownerDecision?[current]:votes.slice(0,REPORT_THRESHOLD);
    const commit=await gh(ROOT+'/git/commits/'+base,token);
    const tree=await gh(ROOT+'/git/trees',token,'POST',{base_tree:commit.tree.sha,tree:[{path:'index.m3u',mode:'100644',type:'blob',content:channel.playlist}]});
    const newCommit=await gh(ROOT+'/git/commits',token,'POST',{message:'Usuń niedziałający kanał ze zgłoszenia #'+issue.number,tree:tree.sha,parents:[base]});
    // Verify every author and unchanged report immediately before committing.
    const rechecked=await Promise.all(selected.map(p=>gh(ROOT+'/issues/'+p.number,token)));
    if(rechecked.some((fresh,i)=>!sameIssue(fresh,selected[i])||reporterId(fresh)!==reporterId(selected[i])||!reportFor(fresh,playlist,channel)))return {status:'stale-reports'};
    if(ownerDecision&&!isOwner(rechecked[0].user))return {status:'ignored'};
    try{await gh(ROOT+'/git/refs/heads/'+BASE,token,'PATCH',{sha:newCommit.sha,force:false});}
    catch(e){if((e.status===409||e.status===422)&&attempt<2)continue;throw e;}
    // Only close reports that still describe the exact channel just removed.
    for(const p of reports){
      const fresh=await gh(ROOT+'/issues/'+p.number,token);
      if(!reportFor(fresh,playlist,channel)||!sameIssue(fresh,p))continue;
      await labelIssue(p.number,REMOVED,token);
      await gh(ROOT+'/issues/'+p.number,token,'PATCH',{state:'closed',state_reason:'completed'});
    }
    return {status:'removed',count:ownerDecision?1:votes.length,ownerDecision,commit:newCommit.sha};
  }
  return {status:'retry-required'};
}

export function createHandler(sources=trustedSources){
return async function handler(req,res) {
  if(req.method==='GET')return res.status(200).json({service:'pl-iptv-bot',configured:!!(process.env.GITHUB_APP_ID&&process.env.GITHUB_PRIVATE_KEY&&process.env.GITHUB_WEBHOOK_SECRET)});
  if(req.method!=='POST')return res.status(405).end();
  if(!process.env.GITHUB_APP_ID||!process.env.GITHUB_PRIVATE_KEY||!process.env.GITHUB_WEBHOOK_SECRET)return res.status(503).json({error:'Bot nie jest skonfigurowany.'});
  const chunks=[];let size=0;
  for await(const chunk of req){const b=Buffer.from(chunk);size+=b.length;if(size>256000)return res.status(413).end();chunks.push(b);}
  const raw=Buffer.concat(chunks);
  if(!signature(raw,req.headers['x-hub-signature-256'],process.env.GITHUB_WEBHOOK_SECRET))return res.status(401).end();
  let payload;try{payload=JSON.parse(raw);}catch{return res.status(400).end();}
  if(payload?.repository?.id!==REPO_ID||payload?.repository?.full_name!==REPO||payload?.installation?.id!==INSTALLATION_ID)return res.status(200).json({status:'ignored'});
  if(req.headers['x-github-event']!=='issues'||!['opened','reopened','edited','labeled'].includes(payload.action)||!Number.isSafeInteger(payload.issue?.number)||payload.issue.number<1||payload.sender?.type==='Bot')return res.status(200).json({status:'ignored'});
  const issue=payload.issue;
  if(!/^\[(Kanał|Strumień|Logo)\]:/.test(issue.title??''))return res.status(200).json({status:'ignored'});
  const approving=payload.action==='labeled';
  if(approving&&(!isOwner(payload.sender)||payload.label?.name!==APPROVAL||!issue.title.startsWith('[Kanał]:')))return res.status(200).json({status:'ignored'});
  let t;try{t=await installationToken(payload);}catch(e){console.error('Błąd autoryzacji:',e.status??'local',e.stage??'');return res.status(502).json({status:'github-error'});}
  try{
    let automatic=false;
    const ownSubmission=!approving&&issue.title.startsWith('[Kanał]:')&&payload.sender?.type==='User'&&!!reporterId(issue)&&reporterId(issue)===payload.sender.id;
    if(ownSubmission){
      if(isOwner(issue.user)&&isOwner(payload.sender))automatic='owner';
      else if(isTrustedSubmission(parseIssue(issue),sources))automatic='trusted';
    }
    const result=approving||automatic?await addApprovedChannel(issue,t,automatic,sources):issue.title.startsWith('[Strumień]:')?await reviewBrokenReport(issue,payload.sender,t):await reviewIssue(issue,t);
    return res.status(200).json(result);
  }catch(e){
    if(e.status){console.error('Błąd obsługi zgłoszenia:',e.status,e.stage??'');return res.status(502).json({status:'github-error'});}
    try{await labelIssue(issue.number,'do sprawdzenia',t);}
    catch(labelError){console.error('Błąd etykiety:',labelError.status??'local');return res.status(502).json({status:'github-error'});}
    return res.status(200).json({status:'invalid-proposal',komunikat:'Zgłoszenie wymaga sprawdzenia.'});
  }
}

}
export default createHandler();
