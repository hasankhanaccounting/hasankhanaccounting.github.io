(function(){
const $=id=>document.getElementById(id), sb=window.supabase&&window.supabase.createClient(window.PORTAL_SUPABASE_URL,window.PORTAL_SUPABASE_PUBLISHABLE_KEY,{auth:{flowType:"implicit",detectSessionInUrl:false,persistSession:true,autoRefreshToken:true}});
let user=null,profile=null,clientRows=[];
let idleTimer=null,countdownTimer=null,idleDialog=null,idleDeadline=0;
const IDLE_LIMIT=10*60*1000, PROMPT_LIMIT=30;
function clearIdleTimers(){clearTimeout(idleTimer);clearInterval(countdownTimer);idleTimer=null;countdownTimer=null}
function removeIdleDialog(){if(idleDialog){idleDialog.remove();idleDialog=null}}
function endPortalSession(){clearIdleTimers();removeIdleDialog();sessionStorage.removeItem("portal-active-tab");user=null;profile=null;sb.auth.signOut({scope:"local"}).finally(()=>location.reload())}
function scheduleIdlePrompt(){
clearIdleTimers();removeIdleDialog();if(!user)return;
idleTimer=setTimeout(showIdlePrompt,IDLE_LIMIT);
}
function showIdlePrompt(){
if(!user)return;
clearIdleTimers();
const shade=document.createElement("div");shade.id="portal-idle-overlay";
shade.innerHTML='<section role="alertdialog" aria-modal="true" aria-labelledby="idle-title"><h2 id="idle-title">Are you still here?</h2><p>You have been inactive for 10 minutes. For your security, you will be signed out in <strong id="idle-countdown">30</strong> seconds.</p><div><button type="button" id="idle-yes">Yes, keep me signed in</button><button type="button" id="idle-no">Sign out</button></div></section>';
const style=document.createElement("style");style.id="portal-idle-style";style.textContent='#portal-idle-overlay{position:fixed;inset:0;z-index:99999;background:rgba(5,12,25,.78);display:grid;place-items:center;padding:20px}#portal-idle-overlay section{width:min(440px,100%);background:#fff;color:#172033;border-radius:14px;padding:28px;box-shadow:0 20px 70px #0008;font-family:inherit}#portal-idle-overlay h2{margin:0 0 12px}#portal-idle-overlay p{line-height:1.5}#portal-idle-overlay section div{display:flex;gap:10px;flex-wrap:wrap;margin-top:22px}#portal-idle-overlay button{padding:12px 16px;border:0;border-radius:8px;cursor:pointer;font:inherit;background:#142b4a;color:#fff}#portal-idle-overlay #idle-no{background:#a83232}';
document.head.appendChild(style);document.body.appendChild(shade);idleDialog=shade;
let remaining=PROMPT_LIMIT;const count=shade.querySelector("#idle-countdown");
shade.querySelector("#idle-yes").onclick=()=>{clearIdleTimers();removeIdleDialog();document.getElementById("portal-idle-style")?.remove();scheduleIdlePrompt()};
shade.querySelector("#idle-no").onclick=endPortalSession;
countdownTimer=setInterval(()=>{remaining--;count.textContent=String(Math.max(0,remaining));if(remaining<=0)endPortalSession()},1000);
}
function registerPortalActivity(){
const activity=()=>{if(!user||idleDialog)return;scheduleIdlePrompt()};
["pointermove","pointerdown","keydown","scroll","touchstart","click"].forEach(type=>document.addEventListener(type,activity,{passive:true}));
}
registerPortalActivity();
const esc=s=>String(s||"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const nice=s=>String(s||"").replaceAll("_"," ").replace(/\b\w/g,c=>c.toUpperCase());
const day=s=>s?new Date(s).toLocaleDateString():"—";
function toast(s){$("toast").textContent=s;$("toast").classList.remove("hidden");setTimeout(()=>$("toast").classList.add("hidden"),5000)}
function authmsg(s){$("auth-message").textContent=s;$("auth-message").classList.remove("hidden")}
function tab(signup){$("login").classList.toggle("hidden",signup);$("signup").classList.toggle("hidden",!signup);$("recovery").classList.add("hidden");$("tab-login").classList.toggle("active",!signup);$("tab-signup").classList.toggle("active",signup);$("auth-message").classList.add("hidden")}
async function start(u){
sessionStorage.setItem("portal-active-tab","1");user=u;scheduleIdlePrompt();const q=await sb.from("profiles").select("*").eq("id",u.id).single();if(q.error||!q.data){console.error("Portal profile lookup failed:",q.error);toast("Profile lookup failed: "+(q.error?.message||"No profile row returned")+" (code: "+(q.error?.code||"none")+")");return}profile=q.data;
$("auth").classList.add("hidden");$("workspace").classList.remove("hidden");$("signout").classList.remove("hidden");
$("welcome").textContent="Welcome"+(profile.full_name?", "+profile.full_name.split(" ")[0]:"");const admin=profile.role==="admin";
$("role").textContent=admin?"ADMINISTRATOR WORKSPACE":"CLIENT PORTAL";$("subtitle").textContent=admin?"Manage client records, documents, and return progress.":"Your documents and updates, together.";
$("admin-view").classList.toggle("hidden",!admin);$("client-view").classList.toggle("hidden",admin);if(admin)await loadAdmin();else await loadClient();
}
async function loadClient(){
const d=await sb.from("client_documents").select("*").eq("client_id",user.id).order("uploaded_at",{ascending:false});
if(d.error)toast(d.error.message);$("doc-count").textContent=(d.data||[]).length;$("client-docs").innerHTML=(d.data||[]).map(x=>'<div class="item client-document"><strong>'+esc(x.file_name)+'</strong><small>'+esc(x.document_category)+' · '+day(x.uploaded_at)+' · '+nice(x.review_status)+'</small><div class="document-actions"><button type="button" class="link" data-client-view="'+x.id+'">View / Download</button><button type="button" class="link danger" data-client-delete="'+x.id+'">Delete</button></div></div>').join("")||'<p>No documents uploaded yet.</p>';

}
async function loadAdmin(){
const [c,d,r,a]=await Promise.all([sb.from("profiles").select("*").eq("role","client").order("created_at",{ascending:false}),sb.from("client_documents").select("*").order("uploaded_at",{ascending:false}),sb.from("tax_returns").select("*").order("updated_at",{ascending:false}),sb.from("portal_activity_logs").select("*").order("created_at",{ascending:false}).limit(100)]);
for(const x of [c,d,r,a])if(x.error)toast(x.error.message);clientRows=c.data||[];const counts={};(d.data||[]).forEach(x=>counts[x.client_id]=(counts[x.client_id]||0)+1);
$("client-count").textContent=clientRows.length;$("admin-doc-count").textContent=(d.data||[]).length;$("review-count").textContent=(d.data||[]).filter(x=>["new","in_review"].includes(x.review_status)).length;renderClients(counts);
const names=Object.fromEntries(clientRows.map(x=>[x.id,x.full_name||x.email||"Client"]));
$("documents").innerHTML=(d.data||[]).map(x=>'<tr><td>'+esc(x.file_name)+'</td><td>'+esc(names[x.client_id]||"Client")+'</td><td>'+esc(x.document_category)+'</td><td>'+day(x.uploaded_at)+'</td><td><select data-doc="'+x.id+'">'+["new","in_review","needs_information","complete"].map(s=>'<option value="'+s+'" '+(x.review_status===s?"selected":"")+'>'+nice(s)+'</option>').join("")+'</select></td><td><button class="link" data-file="'+x.id+'">Download</button></td></tr>').join("")||'<tr><td colspan="6">No documents yet.</td></tr>';
$("returns").innerHTML=(r.data||[]).map(x=>'<tr><td>'+esc(names[x.client_id]||"Client")+'</td><td>'+x.tax_year+'</td><td>'+esc(x.return_type)+'</td><td>'+nice(x.status)+'</td><td><select data-return="'+x.id+'">'+["not_started","in_progress","waiting_on_client","ready_for_review","completed"].map(s=>'<option value="'+s+'" '+(x.status===s?"selected":"")+'>'+nice(s)+'</option>').join("")+'</select></td></tr>').join("")||'<tr><td colspan="5">No return records yet.</td></tr>';
$("activity-log").innerHTML=(a.data||[]).map(x=>'<tr><td>'+esc(nice(x.action))+(x.actor_id===x.client_id?' <small>(Client)</small>':' <small>(Admin)</small>')+'</td><td>'+esc(names[x.client_id]||"Client")+(x.client_email?'<br><small>'+esc(x.client_email)+'</small>':'')+'</td><td>'+esc(x.file_name||"—")+(x.details?'<br><small>'+esc(x.details)+'</small>':'')+'</td><td>'+day(x.created_at)+'</td></tr>').join("")||'<tr><td colspan="4">No activity recorded yet.</td></tr>';
}
function renderClients(counts={}){const q=$("search").value.toLowerCase();const rows=clientRows.filter(x=>(x.full_name+" "+(x.email||"")).toLowerCase().includes(q));$("clients").innerHTML=rows.map(x=>'<tr><td>'+esc(x.full_name)+'</td><td>'+esc(x.email)+'</td><td>'+day(x.created_at)+'</td><td>'+(counts[x.id]||0)+'</td></tr>').join("")||'<tr><td colspan="4">No matching clients.</td></tr>'}
$("tab-login").onclick=()=>tab(false);$("tab-signup").onclick=()=>tab(true);
$("login").onsubmit=async e=>{e.preventDefault();sessionStorage.setItem("portal-active-tab","1");const x=await sb.auth.signInWithPassword({email:$("login-email").value.trim(),password:$("login-password").value});if(x.error){sessionStorage.removeItem("portal-active-tab");authmsg(x.error.message)}else await start(x.data.user)};
$("signup").onsubmit=async e=>{e.preventDefault();const x=await sb.auth.signUp({email:$("signup-email").value.trim(),password:$("signup-password").value,options:{data:{full_name:$("signup-name").value.trim()},emailRedirectTo:location.origin+location.pathname}});authmsg(x.error?x.error.message:"Account created. Check your inbox and verify your email before signing in.")};
$("forgot").onclick=async()=>{const email=$("login-email").value.trim();if(!email)return authmsg("Enter your email address first.");const x=await sb.auth.resetPasswordForEmail(email,{redirectTo:location.origin+location.pathname});authmsg(x.error?x.error.message:"If the account exists, a password-reset email has been sent. Open it to choose a new password.")};
$("recovery").onsubmit=async e=>{e.preventDefault();const a=$("new-password").value,b=$("confirm-password").value;if(a.length<10)return authmsg("Use at least 10 characters.");if(a!==b)return authmsg("The passwords do not match.");const x=await sb.auth.updateUser({password:a});if(x.error)return authmsg(x.error.message);await sb.auth.signOut();$("recovery").classList.add("hidden");$("login").classList.remove("hidden");$("tab-login").classList.add("active");$("auth-message").textContent="Password updated. Sign in with your new password.";$("auth-message").classList.remove("hidden")};
$("signout").onclick=async()=>{clearIdleTimers();removeIdleDialog();document.getElementById("portal-idle-style")?.remove();sessionStorage.removeItem("portal-active-tab");await sb.auth.signOut({scope:"local"});location.reload()};
$("upload").onsubmit=async e=>{e.preventDefault();const f=$("file").files[0];if(!f)return;if(f.size>25*1024*1024)return toast("File exceeds 25 MB.");const path=user.id+"/"+crypto.randomUUID()+"-"+f.name.replace(/[^a-zA-Z0-9._-]/g,"_");const up=await sb.storage.from("client-documents").upload(path,f,{contentType:f.type||"application/octet-stream"});if(up.error)return toast(up.error.message);const ins=await sb.from("client_documents").insert({client_id:user.id,file_name:f.name,storage_path:path,document_category:$("category").value,notes:$("file-note").value.trim()}).select("id").single();if(ins.error){await sb.storage.from("client-documents").remove([path]);return toast(ins.error.message)}e.target.reset();toast("Document uploaded. Sending your accountant a notification…");const notice=await sb.functions.invoke("notify-document-upload",{body:{document_id:ins.data.id}});if(notice.error){console.error("Upload notification failed:",notice.error);toast("Upload succeeded, but the email notification could not be sent. Your document is safely stored.")}else{toast("Document uploaded. Your accountant has been notified.")}await loadClient()};

$("client-docs").onclick=async e=>{
const viewId=e.target.dataset.clientView,deleteId=e.target.dataset.clientDelete;
if(viewId){const x=await sb.from("client_documents").select("storage_path,file_name").eq("id",viewId).eq("client_id",user.id).single();if(x.error)return toast("Could not find that document: "+x.error.message);const s=await sb.storage.from("client-documents").createSignedUrl(x.data.storage_path,300,{download:false});if(s.error)return toast("Could not open document: "+s.error.message);window.open(s.data.signedUrl,"_blank","noopener");return}
if(deleteId){const row=await sb.from("client_documents").select("storage_path,file_name").eq("id",deleteId).eq("client_id",user.id).single();if(row.error)return toast("Could not find that document: "+row.error.message);if(!confirm('Delete "'+row.data.file_name+'" permanently? This cannot be undone.'))return;const removed=await sb.storage.from("client-documents").remove([row.data.storage_path]);if(removed.error)return toast("Could not delete the file: "+removed.error.message);const deleted=await sb.from("client_documents").delete().eq("id",deleteId).eq("client_id",user.id);if(deleted.error)return toast("The file was removed, but its record could not be deleted. Contact your accountant.");toast("Document deleted.");await loadClient()}
};
$("search").oninput=()=>renderClients();
$("documents").onchange=async e=>{const id=e.target.dataset.doc;if(!id)return;const x=await sb.from("client_documents").update({review_status:e.target.value}).eq("id",id);toast(x.error?x.error.message:"Review status updated.")};
$("documents").onclick=async e=>{const id=e.target.dataset.file;if(!id)return;const x=await sb.from("client_documents").select("storage_path,file_name").eq("id",id).single();if(x.error)return toast(x.error.message);const s=await sb.storage.from("client-documents").createSignedUrl(x.data.storage_path,60);if(s.error)return toast(s.error.message);const a=document.createElement("a");a.href=s.data.signedUrl;a.download=x.data.file_name;a.target="_blank";a.rel="noopener";a.click()};
$("returns").onchange=async e=>{const id=e.target.dataset.return;if(!id)return;const x=await sb.from("tax_returns").update({status:e.target.value,updated_at:new Date().toISOString()}).eq("id",id);toast(x.error?x.error.message:"Return status updated.")};
if(!sb){$("auth").innerHTML="<p>Portal configuration is missing. Contact the site administrator.</p>";return}
function showRecovery(){ $("auth").classList.remove("hidden");$("workspace").classList.add("hidden");$("login").classList.add("hidden");$("signup").classList.add("hidden");$("recovery").classList.remove("hidden");$("tab-login").classList.remove("active");$("tab-signup").classList.remove("active");$("auth-message").classList.add("hidden");}
const activeTabKey="portal-active-tab";
let recoveryScreenShown=false;
function displayRecovery(){if(recoveryScreenShown)return;recoveryScreenShown=true;showRecovery();}
// Resolve recovery credentials before displaying the password form. A visible form alone
// is not proof that Supabase has authenticated the recovery request.
async function initializeRecovery(){
 const url=new URL(location.href), hash=new URLSearchParams(url.hash.replace(/^#/,""));
 const tokenHash=url.searchParams.get("token_hash"), code=url.searchParams.get("code");
 const recoveryRequested=!!(tokenHash||code||hash.get("type")==="recovery"||(hash.get("access_token")&&hash.get("type")==="recovery"));
 if(!recoveryRequested)return false;
 let session=(await sb.auth.getSession()).data.session;
 let authError=null;
 if(!session&&tokenHash){
  const verified=await sb.auth.verifyOtp({token_hash:tokenHash,type:"recovery"});
  session=verified.data?.session||null;authError=verified.error;
 }else if(!session&&code){
  const exchanged=await sb.auth.exchangeCodeForSession(code);
  session=exchanged.data?.session||null;authError=exchanged.error;
 }else if(!session&&hash.get("access_token")&&hash.get("refresh_token")){
  const restored=await sb.auth.setSession({access_token:hash.get("access_token"),refresh_token:hash.get("refresh_token")});
  session=restored.data?.session||null;authError=restored.error;
 }
 if(!session)session=(await sb.auth.getSession()).data.session;
 if(session){
  displayRecovery();
  history.replaceState({},document.title,url.pathname+url.search.replace(/([?&])(code|token_hash)=[^&]*/g,"$1").replace(/[?&]$/,""));
  return true;
 }
 const detail=authError?.message||"No valid recovery session was returned.";
 authmsg("This password-reset link could not be verified in this browser. Request a new reset email and open the newest link in the same browser where you requested it. ("+detail+")");
 return true;
}
sb.auth.onAuthStateChange((event,session)=>{
 if(event==="PASSWORD_RECOVERY"&&session?.user){displayRecovery();return}
 if(session?.user&&!user&&sessionStorage.getItem(activeTabKey)==="1")start(session.user);
});
(async()=>{
 const isRecovery=await initializeRecovery();
 if(isRecovery)return;
 const x=await sb.auth.getSession();
 if(x.data.session?.user){
  if(sessionStorage.getItem(activeTabKey)==="1"){if(!user)start(x.data.session.user)}
  else{await sb.auth.signOut({scope:"local"});user=null;profile=null}
 }
})();
})();