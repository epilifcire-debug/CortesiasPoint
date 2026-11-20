// Edge Function: admin-usuarios
// Única porta para criar, editar, trocar senha e excluir usuários.
// A service_role fica só aqui (secret do Supabase), nunca no frontend.
import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const DOMINIO_USUARIO = Deno.env.get("DOMINIO_USUARIO") ?? "pointdoingresso.local";
const ORIGENS = (Deno.env.get("ALLOWED_ORIGINS") ?? "").split(",").map((s) => s.trim()).filter(Boolean);

const cors = (origin: string | null) => ({
  "Access-Control-Allow-Origin": origin && ORIGENS.includes(origin) ? origin : ORIGENS[0] ?? "",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
});

const json = (body: unknown, status: number, origin: string | null) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors(origin), "Content-Type": "application/json" },
  });

// "joao" -> "joao@pointdoingresso.local"; e-mail completo fica como está
const paraEmail = (login: string) => {
  const l = login.trim().toLowerCase();
  return l.includes("@") ? l : `${l}@${DOMINIO_USUARIO}`;
};

const senhaOk = (s: unknown) => typeof s === "string" && s.length >= 8;

Deno.serve(async (req) => {
  const origin = req.headers.get("Origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(origin) });
  if (req.method !== "POST") return json({ erro: "Método não permitido." }, 405, origin);

  // 1. Quem está chamando?
  const authHeader = req.headers.get("Authorization") ?? "";
  const userClient = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: { user }, error: authErr } = await userClient.auth.getUser();
  if (authErr || !user) return json({ erro: "Sessão inválida. Faça login novamente." }, 401, origin);

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });

  // 2. É admin ativo? (verificado no banco, nunca pelo que o cliente envia)
  const { data: papel } = await admin
    .from("usuario_papeis").select("papel")
    .eq("usuario_id", user.id).eq("papel", "admin").maybeSingle();
  const { data: perfil } = await admin
    .from("usuarios").select("ativo").eq("id", user.id).maybeSingle();
  if (!papel || !perfil?.ativo) return json({ erro: "Acesso restrito a administradores." }, 403, origin);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ erro: "Requisição inválida." }, 400, origin); }

  const acao = body.acao as string;
  const alvo = body.usuario_id as string | undefined;

  try {
    switch (acao) {
      case "criar": {
        const nome = String(body.nome ?? "").trim();
        const login = String(body.login ?? "").trim();
        if (nome.length < 2 || !login) return json({ erro: "Informe nome e login/e-mail." }, 400, origin);
        if (!senhaOk(body.senha)) return json({ erro: "A senha precisa ter pelo menos 8 caracteres." }, 400, origin);

        const { data, error } = await admin.auth.admin.createUser({
          email: paraEmail(login),
          password: body.senha as string,
          email_confirm: true,
          user_metadata: { nome },
        });
        if (error) {
          const msg = /already|registered|exists/i.test(error.message)
            ? "Já existe um usuário com este login/e-mail." : "Não foi possível criar o usuário.";
          return json({ erro: msg }, 400, origin);
        }
        // trigger handle_new_user já criou perfil + papel "usuario"; aplica o resto
        await aplicarPerfil(admin, data.user.id, body);
        return json({ ok: true, usuario_id: data.user.id }, 200, origin);
      }

      case "editar": {
        if (!alvo) return json({ erro: "Usuário não informado." }, 400, origin);
        if (alvo === user.id && (body.papel === "usuario" || body.ativo === false)) {
          return json({ erro: "Você não pode remover o próprio acesso de administrador." }, 400, origin);
        }
        await aplicarPerfil(admin, alvo, body);
        return json({ ok: true }, 200, origin);
      }

      case "senha": {
        if (!alvo) return json({ erro: "Usuário não informado." }, 400, origin);
        if (!senhaOk(body.senha)) return json({ erro: "A senha precisa ter pelo menos 8 caracteres." }, 400, origin);
        const { error } = await admin.auth.admin.updateUserById(alvo, { password: body.senha as string });
        if (error) return json({ erro: "Não foi possível alterar a senha." }, 400, origin);
        return json({ ok: true }, 200, origin);
      }

      case "excluir": {
        if (!alvo) return json({ erro: "Usuário não informado." }, 400, origin);
        if (alvo === user.id) return json({ erro: "Você não pode excluir a si mesmo." }, 400, origin);
        const { error } = await admin.auth.admin.deleteUser(alvo); // cascata apaga perfil e papéis
        if (error) return json({ erro: "Não foi possível excluir o usuário." }, 400, origin);
        return json({ ok: true }, 200, origin);
      }

      default:
        return json({ erro: "Ação desconhecida." }, 400, origin);
    }
  } catch (_e) {
    return json({ erro: "Erro interno. Tente novamente." }, 500, origin);
  }
});

// deno-lint-ignore no-explicit-any
async function aplicarPerfil(admin: any, id: string, b: Record<string, unknown>) {
  const campos: Record<string, unknown> = {};
  for (const k of ["nome", "ativo", "evento_id", "setor_id", "pode_cadastrar", "pode_editar", "pode_excluir"]) {
    if (k in b) campos[k] = b[k] === "" ? null : b[k];
  }
  if (Object.keys(campos).length) {
    const { error } = await admin.from("usuarios").update(campos).eq("id", id);
    if (error) throw error;
  }
  if (b.papel === "admin" || b.papel === "usuario") {
    await admin.from("usuario_papeis").delete().eq("usuario_id", id);
    const { error } = await admin.from("usuario_papeis").insert({ usuario_id: id, papel: b.papel });
    if (error) throw error;
  }
}
