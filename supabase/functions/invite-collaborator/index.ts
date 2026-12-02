import { createClient } from "npm:@supabase/supabase-js@2.93.3";

const url = Deno.env.get("SUPABASE_URL")!;
const secret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const redirectTo = Deno.env.get("RECONNECT_INVITE_URL");
const admin = createClient(url, secret, { auth: { persistSession: false } });
const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};
const reply = (status: number, body: object) => Response.json(body, { status, headers });

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method !== "POST") return reply(405, { error: "Método inválido." });
  const token = request.headers.get("Authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return reply(401, { error: "Entre na sua conta." });
  const { data: auth, error: authError } = await admin.auth.getUser(token);
  if (authError || !auth.user) return reply(401, { error: "Sessão inválida." });
  const { data: caller, error: callerError } = await admin.from("profiles")
    .select("role").eq("id", auth.user.id).maybeSingle();
  if (callerError) return reply(503, { error: "Falha ao verificar permissões." });
  if (caller?.role !== "admin") return reply(403, { error: "Somente administradores podem convidar." });
  if (!redirectTo) return reply(503, { error: "Configure a URL de aceite do convite." });

  const body = await request.json().catch(() => null);
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const pointId = typeof body?.pointId === "string" ? body.pointId : "";
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(pointId)) {
    return reply(400, { error: "Informe um e-mail e um ponto de coleta válidos." });
  }
  const { data: point, error: pointError } = await admin.from("collection_points")
    .select("id").eq("id", pointId).maybeSingle();
  if (pointError) return reply(503, { error: "Falha ao verificar o ponto." });
  if (!point) return reply(400, { error: "Ponto de coleta inexistente." });

  const { data: invitation, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, { redirectTo });
  if (inviteError || !invitation.user) {
    return reply(409, { error: "Não foi possível enviar o convite. Se a conta já existe, vincule-a na seção Equipe." });
  }
  const { error: membershipError } = await admin.from("point_memberships")
    .upsert({ user_id: invitation.user.id, point_id: pointId });
  if (membershipError) {
    return reply(502, { error: "Convite enviado. O vínculo ficou pendente e pode ser adicionado na seção Equipe." });
  }
  return reply(200, { message: "Convite enviado e ponto vinculado." });
});
