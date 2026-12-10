import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://hasankhanaccounting.github.io",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[c] as string);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const authorization = req.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return json({ error: "Sign in is required." }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const resendKey = Deno.env.get("RESEND_API_KEY");
  const recipient = Deno.env.get("PORTAL_NOTIFY_EMAIL");
  const from = Deno.env.get("PORTAL_FROM_EMAIL") || "Hasan Khan Accounting <onboarding@resend.dev>";

  if (!supabaseUrl || !anonKey || !resendKey || !recipient) {
    console.error("Missing one or more notification function secrets.");
    return json({ error: "Email notifications are not configured yet." }, 503);
  }

  const token = authorization.slice("Bearer ".length);
  const supabase = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: authData, error: authError } = await supabase.auth.getUser(token);
  if (authError || !authData.user) return json({ error: "Your session could not be verified." }, 401);

  let documentId: string;
  try {
    const body = await req.json();
    documentId = String(body.document_id || "");
    if (!/^[0-9a-f-]{36}$/i.test(documentId)) return json({ error: "Invalid document reference." }, 400);
  } catch {
    return json({ error: "Invalid request body." }, 400);
  }

  // The user's JWT and table RLS ensure this lookup can only return their own document.
  const { data: document, error: documentError } = await supabase
    .from("client_documents")
    .select("id, client_id, file_name, document_category, uploaded_at")
    .eq("id", documentId)
    .single();

  if (documentError || !document || document.client_id !== authData.user.id) {
    return json({ error: "Document not found or access denied." }, 404);
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name")
    .eq("id", authData.user.id)
    .maybeSingle();

  const clientName = profile?.full_name || authData.user.email || "A portal client";
  const uploadedAt = new Date(document.uploaded_at).toLocaleString("en-US", {
    timeZone: "America/New_York",
    dateStyle: "medium",
    timeStyle: "short",
  });
  const safeName = escapeHtml(document.file_name);
  const safeClient = escapeHtml(clientName);
  const safeCategory = escapeHtml(document.document_category || "Other");
  const portalUrl = "https://hasankhanaccounting.github.io/portal.html";

  const emailResponse = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${resendKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [recipient],
      subject: `New client document uploaded — ${document.file_name}`,
      text: [
        "A client uploaded a document to Hasan Khan Accounting's secure portal.",
        "",
        `Client: ${clientName}`,
        `Email: ${authData.user.email || "Not available"}`,
        `Document: ${document.file_name}`,
        `Category: ${document.document_category || "Other"}`,
        `Uploaded: ${uploadedAt} (New York time)`,
        "",
        `Sign in to review it: ${portalUrl}`,
        "",
        "For security, the document is not attached to this email.",
      ].join("\n"),
      html: `<div style="font-family:Arial,sans-serif;color:#172630;line-height:1.6"><h2>New client document uploaded</h2><p>A document was added to your secure accounting portal.</p><table style="border-collapse:collapse"><tr><td style="padding:6px 16px 6px 0"><b>Client</b></td><td>${safeClient}</td></tr><tr><td style="padding:6px 16px 6px 0"><b>Email</b></td><td>${escapeHtml(authData.user.email || "Not available")}</td></tr><tr><td style="padding:6px 16px 6px 0"><b>Document</b></td><td>${safeName}</td></tr><tr><td style="padding:6px 16px 6px 0"><b>Category</b></td><td>${safeCategory}</td></tr><tr><td style="padding:6px 16px 6px 0"><b>Uploaded</b></td><td>${escapeHtml(uploadedAt)} (New York time)</td></tr></table><p><a href="${portalUrl}" style="display:inline-block;background:#d4bd87;color:#101a22;padding:12px 18px;border-radius:24px;text-decoration:none;font-weight:bold">Open secure portal</a></p><p style="color:#68767b;font-size:12px">The document is not attached to this email. Sign in to access it securely.</p></div>`,
    }),
  });

  const result = await emailResponse.json().catch(() => ({}));
  if (!emailResponse.ok) {
    console.error("Resend API returned an error:", emailResponse.status, result);
    return json({ error: "The document uploaded, but the notification email could not be sent." }, 502);
  }

  return json({ ok: true, email_id: result.id });
});
