// Edge Function: gerenciar-usuarios  (Point do Ingresso · Cortesias)
// Criar, editar, trocar senha e excluir usuários. Só administrador ativo.
// Publicar com "Verify JWT" DESLIGADO: a função valida o token sozinha.
// Não precisa de nenhum secret: SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY já vêm do Supabase.
import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const DOMINIO = "pointdoingresso.local";

// CORS: devolve a própria origem de quem chamou (a segurança vem do token de admin)
function cors(req: Request) {
  return {
    "Access-Control-Allow-Origin": req.headers.get("Origin") ?? "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  };
}

Deno.serve(async (req) => {
  const h = cors(req);
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...h, "Content-Type": "application/json" } });

  if (req.method === "OPTIONS") return new Response("ok", { headers: h });
  if (req.method !== "POST") return json({ erro: "Método não permitido." }, 405);

  try {
    const admin = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false, autoRefreshToken: false } });

    // 1. Quem chamou?
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!token) return json({ erro: "Sessão inválida. Entre novamente." }, 401);
    const { data: u, error: ue } = await admin.auth.getUser(token);
    if (ue || !u?.user) return json({ erro: "Sessão inválida. Entre novamente." }, 401);
    const me = u.user.id;

    // 2. É administrador ativo?
    const [{ data: papel }, { data: perfil }] = await Promise.all([
      admin.from("usuario_papeis").select("papel").eq("usuario_id", me).eq("papel", "admin").maybeSingle(),
      admin.from("usuarios").select("ativo").eq("id", me).maybeSingle(),
    ]);
    if (!papel || !perfil?.ativo) return json({ erro: "Acesso restrito a administradores." }, 403);

    const b = await req.json().catch(() => ({})) as Record<string, unknown>;
    const alvo = typeof b.usuario_id === "string" ? b.usuario_id : "";
    const senhaOk = (s: unknown) => typeof s === "string" && s.length >= 8;

    switch (b.acao) {
      case "criar": {
        const nome = String(b.nome ?? "").trim();
        const login = String(b.login ?? "").trim().toLowerCase();
        if (nome.length < 2 || !login) return json({ erro: "Informe nome e usuário (ou e-mail)." }, 400);
        if (!senhaOk(b.senha)) return json({ erro: "A senha precisa ter pelo menos 8 caracteres." }, 400);
        const email = login.includes("@") ? login : `${login.replace(/\s+/g, ".")}@${DOMINIO}`;
        const { data, error } = await admin.auth.admin.createUser({
          email, password: b.senha as string, email_confirm: true, user_metadata: { nome },
        });
        if (error) {
          const m = error.message ?? "";
          if (/already|registered|exists/i.test(m)) return json({ erro: "Já existe um usuário com este login." }, 400);
          if (/password/i.test(m)) return json({ erro: "Senha recusada: use pelo menos 8 caracteres, com letras e números." }, 400);
          if (/email/i.test(m)) return json({ erro: "Login inválido. Use letras, números, ponto ou hífen, ou um e-mail completo." }, 400);
          return json({ erro: `Não foi possível criar o usuário: ${m}` }, 400);
        }
        await aplicar(admin, data.user.id, b);
        return json({ ok: true, usuario_id: data.user.id });
      }
      case "editar": {
        if (!alvo) return json({ erro: "Usuário não informado." }, 400);
        if (alvo === me && (b.papel === "usuario" || b.ativo === false)) {
          return json({ erro: "Você não pode tirar o próprio acesso de administrador." }, 400);
        }
        await aplicar(admin, alvo, b);
        return json({ ok: true });
      }
      case "senha": {
        if (!alvo) return json({ erro: "Usuário não informado." }, 400);
        if (!senhaOk(b.senha)) return json({ erro: "A senha precisa ter pelo menos 8 caracteres." }, 400);
        const { error } = await admin.auth.admin.updateUserById(alvo, { password: b.senha as string });
        if (error) return json({ erro: `Não foi possível alterar a senha: ${error.message}` }, 400);
        return json({ ok: true });
      }
      case "excluir": {
        if (!alvo) return json({ erro: "Usuário não informado." }, 400);
        if (alvo === me) return json({ erro: "Você não pode excluir a si mesmo." }, 400);
        const { error } = await admin.auth.admin.deleteUser(alvo);
        if (error) return json({ erro: `Não foi possível excluir: ${error.message}` }, 400);
        return json({ ok: true });
      }
      default:
        return json({ erro: "Ação desconhecida." }, 400);
    }
  } catch (e) {
    console.error("gerenciar-usuarios", e);
    return json({ erro: `Erro na função: ${(e as Error)?.message ?? e}` }, 500);
  }
});

// deno-lint-ignore no-explicit-any
async function aplicar(admin: any, id: string, b: Record<string, unknown>) {
  const campos: Record<string, unknown> = {};
  for (const k of ["nome", "ativo", "evento_id", "setor_id", "pode_cadastrar", "pode_editar", "pode_excluir"]) {
    if (k in b) campos[k] = b[k] === "" ? null : b[k];
  }
  if (Object.keys(campos).length) {
    const { error } = await admin.from("usuarios").update(campos).eq("id", id);
    if (error) throw new Error(error.message);
  }
  if (b.papel === "admin" || b.papel === "usuario") {
    await admin.from("usuario_papeis").delete().eq("usuario_id", id);
    const { error } = await admin.from("usuario_papeis").insert({ usuario_id: id, papel: b.papel });
    if (error) throw new Error(error.message);
  }
}
