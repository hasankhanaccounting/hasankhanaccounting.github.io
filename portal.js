(function(){
const $=id=>document.getElementById(id), sb=window.supabase&&window.supabase.createClient(window.PORTAL_SUPABASE_URL,window.PORTAL_SUPABASE_PUBLISHABLE_KEY);
let user=null,profile=null,clientRows=[];
const esc=s=>String(s||"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const nice=s=>String(s||"").replaceAll("_"," ").replace(/\b\w/g,c=>c.toUpperCase());
const day=s=>s?new Date(s).toLocaleDateString():"—";
function toast(s){$("toast").textContent=s;$("toast").classList.remove("hidden");setTimeout(()=>$("toast").classList.add("hidden"),5000)}
function authmsg(s){$("auth-message").textContent=s;$("auth-message").classList.remove("hidden")}
function tab(signup){$("login").classList.toggle("hidden",signup);$("signup").classList.toggle("hidden",!signup);$("tab-login").classList.toggle("active",!signup);$("tab-signup").classList.toggle("active",signup);$("auth-message").classList.add("hidden")}
async function start(u){
user=u;const q=await sb.from("profiles").select("*").eq("id",u.id).single();if(q.error||!q.data){console.error("Portal profile lookup failed:",q.error);toast("Profile lookup failed: "+(q.error?.message||"No profile row returned")+" (code: "+(q.error?.code||"none")+")");return}profile=q.data;
$("auth").classList.add("hidden");$("workspace").classList.remove("hidden");$("signout").classList.remove("hidden");
$("welcome").textContent="Welcome"+(profile.full_name?", "+profile.full_name.split(" ")[0]:"");const admin=profile.role==="admin";
$("role").textContent=admin?"ADMINISTRATOR WORKSPACE":"CLIENT PORTAL";$("subtitle").textContent=admin?"Manage client records, documents, and return progress.":"Your documents and updates, together.";
$("admin-view").classList.toggle("hidden",!admin);$("client-view").classList.toggle("hidden",admin);if(admin)await loadAdmin();else await loadClient();
}
async function loadClient(){
const [d,r,m,o]=await Promise.all([sb.from("client_documents").select("*").eq("client_id",user.id).order("uploaded_at",{ascending:false}),sb.from("tax_returns").select("*").eq("client_id",user.id).order("tax_year",{ascending:false}),sb.from("client_messages").select("*").eq("client_id",user.id).order("created_at",{ascending:false}),sb.from("tax_organizers").select("*").eq("client_id",user.id).order("tax_year",{ascending:false}).limit(1).maybeSingle()]);
if(d.error)toast(d.error.message);$("doc-count").textContent=(d.data||[]).length;$("client-docs").innerHTML=(d.data||[]).map(x=>'<div class="item"><strong>'+esc(x.file_name)+'</strong><small>'+esc(x.document_category)+' · '+day(x.uploaded_at)+' · '+nice(x.review_status)+'</small></div>').join("")||'<p>No documents uploaded yet.</p>';
$("return-status").textContent=r.data?.length?nice(r.data[0].status):"Not started";$("tax-year").textContent=r.data?.[0]?.tax_year||new Date().getFullYear();
$("client-returns").innerHTML=(r.data||[]).map(x=>'<div class="item"><strong>'+x.tax_year+' · '+esc(x.return_type)+'</strong><small>'+nice(x.status)+' — '+esc(x.status_note||"")+'</small></div>').join("")||'<p>No return status has been posted yet.</p>';
$("client-messages").innerHTML=(m.data||[]).map(x=>'<div class="item"><strong>'+(x.sender_id===user.id?"You":"Hasan")+' · '+day(x.created_at)+'</strong>'+esc(x.message)+'</div>').join("");
if(o.data){$("organizer-year").value=o.data.tax_year;$("organizer-notes").value=o.data.answers?.notes||""}
}
async function loadAdmin(){
const [c,d,r,m]=await Promise.all([sb.from("profiles").select("*").eq("role","client").order("created_at",{ascending:false}),sb.from("client_documents").select("*").order("uploaded_at",{ascending:false}),sb.from("tax_returns").select("*").order("updated_at",{ascending:false}),sb.from("client_messages").select("*").order("created_at",{ascending:false}).limit(30)]);
for(const x of [c,d,r,m])if(x.error)toast(x.error.message);clientRows=c.data||[];const counts={};(d.data||[]).forEach(x=>counts[x.client_id]=(counts[x.client_id]||0)+1);
$("client-count").textContent=clientRows.length;$("admin-doc-count").textContent=(d.data||[]).length;$("review-count").textContent=(d.data||[]).filter(x=>["new","in_review"].includes(x.review_status)).length;renderClients(counts);
const names=Object.fromEntries(clientRows.map(x=>[x.id,x.full_name||x.email||"Client"]));
$("documents").innerHTML=(d.data||[]).map(x=>'<tr><td>'+esc(x.file_name)+'</td><td>'+esc(names[x.client_id]||"Client")+'</td><td>'+esc(x.document_category)+'</td><td>'+day(x.uploaded_at)+'</td><td><select data-doc="'+x.id+'">'+["new","in_review","needs_information","complete"].map(s=>'<option value="'+s+'" '+(x.review_status===s?"selected":"")+'>'+nice(s)+'</option>').join("")+'</select></td><td><button class="link" data-file="'+x.id+'">Download</button></td></tr>').join("")||'<tr><td colspan="6">No documents yet.</td></tr>';
$("returns").innerHTML=(r.data||[]).map(x=>'<tr><td>'+esc(names[x.client_id]||"Client")+'</td><td>'+x.tax_year+'</td><td>'+esc(x.return_type)+'</td><td>'+nice(x.status)+'</td><td><select data-return="'+x.id+'">'+["not_started","in_progress","waiting_on_client","ready_for_review","completed"].map(s=>'<option value="'+s+'" '+(x.status===s?"selected":"")+'>'+nice(s)+'</option>').join("")+'</select></td></tr>').join("")||'<tr><td colspan="5">No return records yet.</td></tr>';
$("admin-messages").innerHTML=(m.data||[]).map(x=>'<div class="item"><strong>'+esc(names[x.client_id]||"Client")+' · '+day(x.created_at)+'</strong>'+esc(x.message)+'</div>').join("")||"<p>No messages yet.</p>";
}
function renderClients(counts={}){const q=$("search").value.toLowerCase();const rows=clientRows.filter(x=>(x.full_name+" "+(x.email||"")).toLowerCase().includes(q));$("clients").innerHTML=rows.map(x=>'<tr><td>'+esc(x.full_name)+'</td><td>'+esc(x.email)+'</td><td>'+day(x.created_at)+'</td><td>'+(counts[x.id]||0)+'</td></tr>').join("")||'<tr><td colspan="4">No matching clients.</td></tr>'}
$("tab-login").onclick=()=>tab(false);$("tab-signup").onclick=()=>tab(true);
$("login").onsubmit=async e=>{e.preventDefault();const x=await sb.auth.signInWithPassword({email:$("login-email").value.trim(),password:$("login-password").value});if(x.error)authmsg(x.error.message);else await start(x.data.user)};
$("signup").onsubmit=async e=>{e.preventDefault();const x=await sb.auth.signUp({email:$("signup-email").value.trim(),password:$("signup-password").value,options:{data:{full_name:$("signup-name").value.trim()},emailRedirectTo:location.origin+location.pathname}});authmsg(x.error?x.error.message:"Account created. Check your inbox and verify your email before signing in.")};
$("forgot").onclick=async()=>{const email=$("login-email").value.trim();if(!email)return authmsg("Enter your email address first.");const x=await sb.auth.resetPasswordForEmail(email,{redirectTo:location.origin+location.pathname});authmsg(x.error?x.error.message:"If the account exists, a password-reset email has been sent.")};
$("signout").onclick=async()=>{await sb.auth.signOut();location.reload()};
$("upload").onsubmit=async e=>{e.preventDefault();const f=$("file").files[0];if(!f)return;if(f.size>25*1024*1024)return toast("File exceeds 25 MB.");const path=user.id+"/"+crypto.randomUUID()+"-"+f.name.replace(/[^a-zA-Z0-9._-]/g,"_");const up=await sb.storage.from("client-documents").upload(path,f,{contentType:f.type||"application/octet-stream"});if(up.error)return toast(up.error.message);const ins=await sb.from("client_documents").insert({client_id:user.id,file_name:f.name,storage_path:path,document_category:$("category").value,notes:$("file-note").value.trim()});if(ins.error){await sb.storage.from("client-documents").remove([path]);return toast(ins.error.message)}e.target.reset();toast("Document uploaded. Email alerts will be configured in the next stage.");await loadClient()};
$("message-form").onsubmit=async e=>{e.preventDefault();const x=await sb.from("client_messages").insert({client_id:user.id,sender_id:user.id,message:$("message").value.trim()});if(x.error)return toast(x.error.message);$("message").value="";toast("Message sent.");await loadClient()};
$("organizer-form").onsubmit=async e=>{e.preventDefault();const x=await sb.from("tax_organizers").upsert({client_id:user.id,tax_year:Number($("organizer-year").value),answers:{notes:$("organizer-notes").value.trim()},updated_at:new Date().toISOString()},{onConflict:"client_id,tax_year"});toast(x.error?x.error.message:"Organizer notes saved.")};
$("search").oninput=()=>renderClients();
$("documents").onchange=async e=>{const id=e.target.dataset.doc;if(!id)return;const x=await sb.from("client_documents").update({review_status:e.target.value}).eq("id",id);toast(x.error?x.error.message:"Review status updated.")};
$("documents").onclick=async e=>{const id=e.target.dataset.file;if(!id)return;const x=await sb.from("client_documents").select("storage_path,file_name").eq("id",id).single();if(x.error)return toast(x.error.message);const s=await sb.storage.from("client-documents").createSignedUrl(x.data.storage_path,60);if(s.error)return toast(s.error.message);const a=document.createElement("a");a.href=s.data.signedUrl;a.download=x.data.file_name;a.target="_blank";a.rel="noopener";a.click()};
$("returns").onchange=async e=>{const id=e.target.dataset.return;if(!id)return;const x=await sb.from("tax_returns").update({status:e.target.value,updated_at:new Date().toISOString()}).eq("id",id);toast(x.error?x.error.message:"Return status updated.")};
if(!sb){$("auth").innerHTML="<p>Portal configuration is missing. Contact the site administrator.</p>";return}
sb.auth.onAuthStateChange((event,session)=>{if(session?.user&&!user)start(session.user)});
sb.auth.getSession().then(x=>{if(x.data.session?.user)start(x.data.session.user)});
})();