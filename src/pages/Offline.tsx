import { useMemo, useRef, useState } from "react";
import { Check, Download, FileUp, Search, Trash2, WifiOff } from "lucide-react";
import { api } from "@api";
import type { Evento } from "../lib/types";
import { dataBR, mensagemErro } from "../lib/format";
import { apagarReserva, baixarArquivo, buscarLocal, conferirOffline, lerArquivo, montarReserva, salvarReserva, useReserva, type Reserva } from "../lib/offline";
import { Btn, Empty, Field, Panel, useToast } from "../components/ui";

const hora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

/** Baixa o evento direto para a reserva do aparelho (e opcionalmente gera o .json) */
export async function prepararOffline(ev: Evento): Promise<Reserva> {
  const rows = await api.todasCortesias({ evento_id: ev.id });
  const r = montarReserva(rows, { id: ev.id, nome: ev.nome, data: ev.data_evento });
  salvarReserva(r);
  return r;
}

export function PainelOffline({ eventos, eventoAtual, online, onClose }: {
  eventos: Evento[]; eventoAtual: string; online: boolean; onClose: () => void;
}) {
  const toast = useToast();
  const { reserva, fila } = useReserva();
  const abertos = eventos.filter((e) => e.aberto);
  const [ev, setEv] = useState(eventoAtual || reserva?.evento.id || abertos[0]?.id || eventos[0]?.id || "");
  const [load, setLoad] = useState<"" | "preparar" | "arquivo">("");
  const [erro, setErro] = useState("");
  const file = useRef<HTMLInputElement>(null);

  async function preparar(baixar: boolean) {
    const e = eventos.find((x) => x.id === ev);
    if (!e) { setErro("Escolha o evento."); return; }
    setLoad("preparar"); setErro("");
    try {
      const r = await prepararOffline(e);
      if (baixar) baixarArquivo(r);
      toast(`Reserva pronta: ${r.itens.length} cortesias de ${r.evento.nome} guardadas no aparelho.`);
    } catch (err) { setErro(mensagemErro(err)); } finally { setLoad(""); }
  }

  return (
    <Panel title="Modo offline" onClose={onClose} footer={<button className="btn" onClick={onClose}>Fechar</button>}>
      <div className="grid">
        <p className="field-hint" style={{ fontSize: 14, color: "var(--text)" }}>
          Antes do evento, guarde a lista no aparelho. Se a internet cair, o app usa essa reserva sozinho e envia as conferências quando o sinal voltar.
        </p>

        <section className="card card-pad" style={{ boxShadow: "none" }}>
          <h3 style={{ marginBottom: 8 }}>Reserva neste aparelho</h3>
          {reserva ? <>
            <p><b>{reserva.evento.nome}</b> · {dataBR(reserva.evento.data)}</p>
            <p className="field-hint">{reserva.itens.length} cortesias · {reserva.itens.filter((i) => i.conferido).length} conferidas · atualizada em {hora(reserva.gerado_em)}</p>
            {fila.length > 0 && <p style={{ color: "#8A4B00", marginTop: 6 }}>{fila.length} conferência(s) aguardando envio.</p>}
          </> : <p className="field-hint">Nenhuma reserva guardada ainda.</p>}
        </section>

        {online && <>
          <Field label="Evento" htmlFor="off-ev">
            <select id="off-ev" className="select" value={ev} onChange={(e) => setEv(e.target.value)}>
              {eventos.map((e) => <option key={e.id} value={e.id}>{e.nome} — {dataBR(e.data_evento)}</option>)}
            </select>
          </Field>
          {erro && <div className="form-alert" role="alert">{erro}</div>}
          <Btn className="btn btn-primary btn-block" loading={load === "preparar"} onClick={() => preparar(false)}>
            <Download size={18} /> {reserva?.evento.id === ev ? "Atualizar reserva" : "Preparar offline"}
          </Btn>
          <button className="btn btn-block" disabled={!!load} onClick={() => preparar(true)}>
            <Download size={18} /> Preparar e baixar arquivo .json
          </button>
        </>}

        <input ref={file} type="file" accept="application/json,.json" hidden onChange={async (e) => {
          const f = e.target.files?.[0]; e.target.value = ""; if (!f) return;
          setLoad("arquivo"); setErro("");
          try { const r = await lerArquivo(f); salvarReserva(r); toast(`Arquivo carregado: ${r.itens.length} cortesias de ${r.evento.nome}.`); }
          catch (err) { setErro(mensagemErro(err)); } finally { setLoad(""); }
        }} />
        <Btn className="btn btn-block" loading={load === "arquivo"} onClick={() => file.current?.click()}><FileUp size={18} /> Carregar arquivo .json</Btn>

        {reserva && fila.length === 0 && (
          <button className="btn btn-ghost btn-danger" onClick={() => { apagarReserva(); toast("Reserva apagada deste aparelho."); }}>
            <Trash2 size={16} /> Apagar reserva deste aparelho
          </button>
        )}
        <p className="field-hint">A reserva guarda o CPF parcial (*.456.789-) e é apagada ao sair do app. Busque pelo nome ou pelos 6 números do meio do CPF.</p>
      </div>
    </Panel>
  );
}

/** Lista usada quando não há internet */
export function ListaOffline({ reserva, pendentes }: { reserva: Reserva; pendentes: Set<string> }) {
  const [q, setQ] = useState("");
  const [setor, setSetor] = useState("");
  const [status, setStatus] = useState<"" | "sim" | "nao">("");
  const setores = useMemo(() => [...new Map(reserva.itens.map((i) => [i.setor_id, i.setor])).entries()], [reserva]);
  const lista = useMemo(() => buscarLocal(reserva.itens, q, setor, status), [reserva, q, setor, status]);
  const conf = reserva.itens.filter((i) => i.conferido).length;

  return (
    <section className="card card-pad" aria-labelledby="off-t">
      <div className="list-toolbar">
        <h2 id="off-t" style={{ display: "flex", gap: 8, alignItems: "center" }}><WifiOff size={18} /> {reserva.evento.nome}</h2>
        <span className="field-hint">{conf} de {reserva.itens.length} conferidas</span>
      </div>
      <div className="grid grid-3" style={{ margin: "8px 0 12px" }}>
        <Field label="Nome ou CPF" htmlFor="off-q">
          <div className="input-icon"><Search size={16} />
            <input id="off-q" className="input" type="search" inputMode="search" placeholder="Buscar…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        </Field>
        {setores.length > 1 && <Field label="Setor" htmlFor="off-se">
          <select id="off-se" className="select" value={setor} onChange={(e) => setSetor(e.target.value)}>
            <option value="">Todos</option>{setores.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select></Field>}
        <Field label="Status" htmlFor="off-st">
          <select id="off-st" className="select" value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
            <option value="">Todos</option><option value="sim">Conferido</option><option value="nao">Não conferido</option></select></Field>
      </div>
      <div className="table-wrap">
        <table className="data stack">
          <thead><tr><th>Nome</th><th>CPF</th><th>Setor</th><th>Autorizado por</th><th>Status</th></tr></thead>
          <tbody>
            {lista.slice(0, 200).map((i) => (
              <tr key={i.id}>
                <td className="primary strong">{i.nome}</td>
                <td data-label="CPF" className="mono">{i.cpf}</td>
                <td data-label="Setor">{i.setor}</td>
                <td data-label="Autorizado por">{i.autorizado_por ?? "—"}</td>
                <td data-label="Status">
                  <button className="conf-toggle" aria-pressed={i.conferido}
                    aria-label={i.conferido ? `Desmarcar conferência de ${i.nome}` : `Marcar ${i.nome} como conferido`}
                    onClick={() => conferirOffline(i.id, !i.conferido)}>
                    <span className="conf-dot">{i.conferido && <Check size={13} strokeWidth={3} />}</span>
                    <span className={`badge ${i.conferido ? "badge-ok" : "badge-pend"}`}>{i.conferido ? "Conferido" : "Não conferido"}</span>
                    {pendentes.has(i.id) && <span className="field-hint" title="Aguardando envio">· a enviar</span>}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {lista.length === 0 && <Empty title="Ninguém encontrado" text="Confira o nome ou digite os números do CPF." />}
        {lista.length > 200 && <p className="field-hint" style={{ padding: 12 }}>Mostrando 200 de {lista.length}. Digite para filtrar.</p>}
      </div>
    </section>
  );
}

