// Modo offline: reserva do evento no aparelho + fila de conferências.
// Fica no localStorage (um evento de ~500 cortesias ocupa ~100 KB).
// CPF guardado só parcial (*.456.789-), igual à impressão.
import { useEffect, useState } from "react";
import type { Api, Cortesia } from "./types";
import { cpfImpressao, soDigitos } from "./format";

const K_RESERVA = "cortesias.offline.reserva";
const K_FILA = "cortesias.offline.fila";
const EVT = "cortesias-offline";

export interface ItemOffline {
  id: string;
  nome: string;
  cpf: string;          // parcial: *.456.789-
  setor_id: string;
  setor: string;
  autorizado_por: string | null;
  solicitado_por: string | null;
  conferido: boolean;
}

export interface Reserva {
  app: "cortesias-point";
  formato: 1;
  evento: { id: string; nome: string; data: string };
  gerado_em: string;     // quando a reserva foi atualizada pela última vez
  itens: ItemOffline[];
}

export interface Pendente { id: string; conferido: boolean; quando: string }

const avisar = () => window.dispatchEvent(new Event(EVT));
const ler = <T,>(k: string): T | null => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) as T : null; } catch { return null; } };
const gravar = (k: string, v: unknown) => {
  try { localStorage.setItem(k, JSON.stringify(v)); } catch { throw new Error("Sem espaço no aparelho para guardar a reserva."); }
  avisar();
};

export const lerReserva = () => ler<Reserva>(K_RESERVA);
export const lerFila = () => ler<Pendente[]>(K_FILA) ?? [];

export function montarReserva(rows: Cortesia[], evento: { id: string; nome: string; data: string }): Reserva {
  return {
    app: "cortesias-point", formato: 1, evento, gerado_em: new Date().toISOString(),
    itens: rows.filter((r) => r.evento_id === evento.id && r.ativa !== false).map((r) => ({
      id: r.id, nome: r.nome, cpf: cpfImpressao(r.cpf), setor_id: r.setor_id, setor: r.setor,
      autorizado_por: r.autorizado_por, solicitado_por: r.solicitado_por, conferido: r.conferido,
    })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
  };
}

/** Guarda a reserva, reaplicando por cima as marcações que ainda não foram enviadas */
export function salvarReserva(r: Reserva) {
  const fila = lerFila();
  for (const p of fila) {
    const it = r.itens.find((i) => i.id === p.id);
    if (it) it.conferido = p.conferido;
  }
  gravar(K_RESERVA, r);
}

export function apagarReserva() {
  try { localStorage.removeItem(K_RESERVA); localStorage.removeItem(K_FILA); } catch { /* */ }
  avisar();
}

/** Espelha na reserva uma conferência feita online */
export function espelhar(id: string, conferido: boolean) {
  const r = lerReserva(); if (!r) return;
  const it = r.itens.find((i) => i.id === id); if (!it || it.conferido === conferido) return;
  it.conferido = conferido; gravar(K_RESERVA, r);
}

/** Conferência feita sem internet: muda a reserva e entra na fila */
export function conferirOffline(id: string, conferido: boolean) {
  const r = lerReserva(); if (!r) return;
  const it = r.itens.find((i) => i.id === id); if (!it) return;
  it.conferido = conferido;
  const fila = lerFila().filter((p) => p.id !== id);   // vale a última ação do aparelho
  fila.push({ id, conferido, quando: new Date().toISOString() });
  gravar(K_RESERVA, r); gravar(K_FILA, fila);
}

/**
 * Envia a fila. Regra "conferido vence": marcar sempre vale; desmarcar feito
 * offline só vale se ninguém conferiu essa pessoa depois.
 */
export async function enviarFila(api: Api): Promise<{ enviados: number; ignorados: number }> {
  const fila = lerFila();
  let enviados = 0, ignorados = 0;
  const resta: Pendente[] = [];
  for (const p of fila) {
    try {
      if (!p.conferido) {
        const atual = await api.estadoConferencia(p.id);
        if (atual?.conferido && atual.conferido_em && atual.conferido_em > p.quando) { ignorados++; continue; }
      }
      await api.conferir(p.id, p.conferido);
      enviados++;
    } catch (e) {
      if (eRede(e)) { resta.push(p); continue; }
      ignorados++;                        // cortesia excluída/sem permissão: não trava a fila
    }
  }
  gravar(K_FILA, resta);
  return { enviados, ignorados };
}

export function eRede(e: unknown) {
  const m = (e as { message?: string })?.message ?? String(e);
  return !navigator.onLine || /Failed to fetch|NetworkError|Load failed|Network request failed|fetch/i.test(m);
}

/* ---------- Arquivo .json ---------- */
export function baixarArquivo(r: Reserva) {
  const blob = new Blob([JSON.stringify(r)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const nome = r.evento.nome.normalize("NFD").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").toLowerCase();
  a.href = url; a.download = `cortesias-offline-${nome}-${r.evento.data}.json`; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export async function lerArquivo(file: File): Promise<Reserva> {
  if (file.size > 10 * 1024 * 1024) throw new Error("Arquivo grande demais para uma reserva de cortesias.");
  let j: Reserva;
  try { j = JSON.parse(await file.text()); } catch { throw new Error("Este arquivo não é um .json válido."); }
  if (j?.app !== "cortesias-point" || j.formato !== 1 || !j.evento?.id || !Array.isArray(j.itens)) {
    throw new Error("Este arquivo não é uma reserva do Cortesias. Use o arquivo baixado em “Preparar offline”.");
  }
  j.itens = j.itens.filter((i) => i && typeof i.id === "string" && typeof i.nome === "string").map((i) => ({
    id: i.id, nome: String(i.nome), cpf: String(i.cpf ?? ""), setor_id: String(i.setor_id ?? ""), setor: String(i.setor ?? ""),
    autorizado_por: i.autorizado_por ?? null, solicitado_por: i.solicitado_por ?? null, conferido: !!i.conferido,
  }));
  return j;
}

/* ---------- Busca local ---------- */
const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
export function buscarLocal(itens: ItemOffline[], q: string, setor: string, status: "" | "sim" | "nao") {
  const t = semAcento(q.trim());
  const dig = soDigitos(q);
  // CPF digitado inteiro: compara os 6 dígitos do meio (é o que a reserva guarda)
  const meio = dig.length === 11 ? dig.slice(3, 9) : dig;
  return itens.filter((i) =>
    (!setor || i.setor_id === setor) &&
    (!status || (status === "sim") === i.conferido) &&
    (!t || semAcento(i.nome).includes(t) || (meio.length >= 3 && soDigitos(i.cpf).includes(meio))),
  );
}

/* ---------- Hooks ---------- */
export function useOnline() {
  const [on, setOn] = useState(() => navigator.onLine);
  useEffect(() => {
    const a = () => setOn(true), b = () => setOn(false);
    window.addEventListener("online", a); window.addEventListener("offline", b);
    return () => { window.removeEventListener("online", a); window.removeEventListener("offline", b); };
  }, []);
  return on;
}

export function useReserva() {
  const [st, setSt] = useState(() => ({ reserva: lerReserva(), fila: lerFila() }));
  useEffect(() => {
    const f = () => setSt({ reserva: lerReserva(), fila: lerFila() });
    window.addEventListener(EVT, f); window.addEventListener("storage", f);
    return () => { window.removeEventListener(EVT, f); window.removeEventListener("storage", f); };
  }, []);
  return st;
}
