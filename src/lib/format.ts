export const soDigitos = (v: string) => (v ?? "").replace(/\D/g, "");

export function mascaraCpf(v: string) {
  const d = soDigitos(v).slice(0, 11);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
  if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}

/** 123.456.789-00 -> *.456.789- (só os 6 dígitos centrais) */
export function cpfImpressao(v: string) {
  const d = soDigitos(v);
  return d.length === 11 ? `*.${d.slice(3, 6)}.${d.slice(6, 9)}-` : "";
}

export function cpfValido(v: string) {
  const d = soDigitos(v);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const calc = (n: number) => {
    let s = 0;
    for (let i = 0; i < n; i++) s += Number(d[i]) * (n + 1 - i);
    const r = (s * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return calc(9) === Number(d[9]) && calc(10) === Number(d[10]);
}

export function mascaraTelefone(v: string) {
  const d = soDigitos(v).slice(0, 11);
  if (d.length <= 2) return d.length ? `(${d}` : "";
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

export const dataBR = (iso: string) => {
  if (!iso) return "";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
};

export const dataHoraBR = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "medium", timeZone: "America/Sao_Paulo" });

export const hojeISO = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

export const iniciais = (nome: string) =>
  nome.trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? "").join("");

/** Mensagem amigável a partir de erro do Supabase/Postgres */
export function mensagemErro(e: unknown): string {
  const err = e as { message?: string; code?: string; status?: number };
  const msg = err?.message ?? "";
  if (/Failed to fetch|NetworkError|Load failed/i.test(msg)) return "Sem conexão com o servidor. Verifique a internet e tente de novo.";
  if (/Invalid login credentials/i.test(msg)) return "Usuário ou senha incorretos.";
  if (/JWT expired|session/i.test(msg) && err.status === 401) return "Sua sessão expirou. Entre novamente.";
  if (err.code === "23505") return "Já existe um registro igual a este.";
  if (err.code === "23503") return "Não é possível remover: existem cortesias ligadas a este item.";
  if (err.code === "42501" && !/[áéíóúãõç]/i.test(msg)) return "Você não tem permissão para esta ação.";
  if (/Could not find the function/i.test(msg)) return "Função do banco não encontrada. Rode o SQL de usuários no Supabase.";
  if (msg && msg.length < 160) return msg;
  return "Algo deu errado. Tente de novo em instantes.";
}
