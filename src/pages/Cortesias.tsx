import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, Check, CloudOff, Download, FileSpreadsheet, Filter, Pencil, Plus, Printer, RotateCcw, Search, Trash2, WifiOff } from "lucide-react";
import { api } from "@api";
import type { Cortesia, Filtros, Ordem } from "../lib/types";
import { dataHoraBR, mascaraCpf, mensagemErro } from "../lib/format";
import { useMe } from "../lib/session";
import { useDebounced, useEventos } from "../lib/useEventos";
import { exportarExcel } from "../lib/excel";
import { Btn, Confirm, Empty, ErrorBox, Field, IconBtn, SkeletonRows, useDelayed, useToast } from "../components/ui";
import { CortesiaForm } from "./CortesiaForm";
import { PrintView } from "./PrintView";
import { conferirOffline, eRede, enviarFila, espelhar, useOnline, useReserva } from "../lib/offline";
import { ListaOffline, PainelOffline, prepararOffline } from "./Offline";

const VAZIO: Filtros = { evento_id: "", setor_id: "", nome: "", cpf: "", autorizado_por: "", solicitado_por: "", conferido: "", situacao: "" };
const ORDENS: { v: Ordem; l: string }[] = [
  { v: "nome", l: "Nome" }, { v: "evento", l: "Evento" }, { v: "setor", l: "Setor" },
  { v: "autorizado_por", l: "Autorizado por" }, { v: "conferido", l: "Status" }, { v: "data_cadastro", l: "Data do cadastro" },
];

export function Cortesias() {
  const { me } = useMe();
  const toast = useToast();
  const admin = me.papel === "admin";
  const { eventos } = useEventos();

  const [f, setF] = useState<Filtros>(() => {
    try { return { ...VAZIO, ...JSON.parse(sessionStorage.getItem("cortesias.filtros") ?? "{}") }; } catch { return VAZIO; }
  });
  const fd = useDebounced(f, 300);
  const [ordem, setOrdem] = useState<Ordem>("nome");
  const [asc, setAsc] = useState(true);
  const [pagina, setPagina] = useState(1);
  const [porPagina, setPorPagina] = useState(25);

  const [rows, setRows] = useState<Cortesia[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState("");
  const mostrarSkeleton = useDelayed(loading && rows.length === 0, 150);

  const [form, setForm] = useState<{ aberto: boolean; editando: Cortesia | null }>({ aberto: false, editando: null });
  const [excluindo, setExcluindo] = useState<Cortesia | null>(null);
  const [imprimir, setImprimir] = useState<Cortesia[] | null>(null);
  const [ocupado, setOcupado] = useState<"" | "excel" | "print">("");
  const [conferindo, setConferindo] = useState<Set<string>>(new Set());
  const [reativando, setReativando] = useState<string | null>(null);
  const online = useOnline();
  const { reserva, fila } = useReserva();
  const [falhaRede, setFalhaRede] = useState(false);
  const [painelOffline, setPainelOffline] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const modoOffline = !!reserva && (!online || falhaRede);
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);

  const carregar = useCallback(async () => {
    setLoading(true); setErro("");
    try {
      const r = await api.cortesias(fd, ordem, asc, pagina, porPagina);
      setRows(r.rows); setTotal(r.total); setFalhaRede(false);
    } catch (e) {
      if (eRede(e)) setFalhaRede(true);
      setErro(mensagemErro(e));
    } finally { setLoading(false); }
  }, [fd, ordem, asc, pagina, porPagina]);
  useEffect(() => { carregar(); }, [carregar]);
  useEffect(() => { setPagina(1); try { sessionStorage.setItem("cortesias.filtros", JSON.stringify(fd)); } catch { /* */ } }, [fd]);

  // sinal voltou: envia as conferências feitas offline e recarrega
  useEffect(() => {
    if (!online || fila.length === 0 || enviando) return;
    let vivo = true;
    (async () => {
      setEnviando(true);
      try {
        const r = await enviarFila(api);
        if (!vivo) return;
        if (r.enviados) toast(`${r.enviados} conferência(s) feitas offline enviadas.`);
        if (r.ignorados) toast(`${r.ignorados} conferência(s) offline não aplicadas (outra pessoa já conferiu ou a cortesia foi excluída).`, "error");
        setFalhaRede(false); carregar();
      } finally { if (vivo) setEnviando(false); }
    })();
    return () => { vivo = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online, fila.length]);

  // com internet, mantém a reserva em dia a cada 2 min (marcações de outros aparelhos)
  useEffect(() => {
    if (!online || !reserva || fila.length) return;
    const ev = eventos.find((e) => e.id === reserva.evento.id);
    if (!ev) return;
    const t = setInterval(() => { if (document.visibilityState === "visible") prepararOffline(ev).catch(() => {}); }, 120_000);
    return () => clearInterval(t);
  }, [online, reserva?.evento.id, fila.length, eventos]);

  // impressão: monta a lista e chama o diálogo do navegador
  useEffect(() => {
    if (!imprimir) return;
    const fim = () => setImprimir(null);
    window.addEventListener("afterprint", fim, { once: true });
    const t = setTimeout(() => window.print(), 50);
    return () => { clearTimeout(t); window.removeEventListener("afterprint", fim); };
  }, [imprimir]);

  const setoresFiltro = useMemo(() => (f.evento_id ? eventos.find((e) => e.id === f.evento_id)?.setores ?? [] : eventos.flatMap((e) => e.setores)), [eventos, f.evento_id]);
  const ativos = Object.entries(f).filter(([, v]) => v).length;
  const set = (k: keyof Filtros, v: string) => setF((o) => ({ ...o, [k]: v, ...(k === "evento_id" ? { setor_id: "" } : {}) }));
  const ordenar = (o: Ordem) => { if (o === ordem) setAsc(!asc); else { setOrdem(o); setAsc(true); } };
  const podeCadastrar = admin || me.pode_cadastrar;
  const podeEditar = admin || me.pode_editar;
  const podeExcluir = admin || me.pode_excluir;
  const paginas = Math.max(1, Math.ceil(total / porPagina));

  async function alternarConferido(c: Cortesia) {
    setConferindo((s) => new Set(s).add(c.id));
    setRows((rs) => rs.map((r) => (r.id === c.id ? { ...r, conferido: !c.conferido } : r))); // otimista
    try { await api.conferir(c.id, !c.conferido); espelhar(c.id, !c.conferido); }
    catch (e) {
      if (eRede(e) && reserva?.itens.some((i) => i.id === c.id)) {
        conferirOffline(c.id, !c.conferido); setFalhaRede(true);
        toast("Sem internet: conferência guardada no aparelho e será enviada depois.");
        return;
      }
      setRows((rs) => rs.map((r) => (r.id === c.id ? { ...r, conferido: c.conferido } : r)));
      toast(mensagemErro(e), "error");
    } finally { setConferindo((s) => { const n = new Set(s); n.delete(c.id); return n; }); }
  }

  async function reativar(c: Cortesia) {
    setReativando(c.id);
    try { await api.reativar(c.id); toast(`Cortesia de ${c.nome} reativada.`); carregar(); }
    catch (e) { toast(mensagemErro(e), "error"); } finally { setReativando(null); }
  }

  async function lista(acao: "excel" | "print") {
    setOcupado(acao);
    try {
      const todas = await api.todasCortesias(fd, "nome", true);
      if (!todas.length) { toast("Nenhuma cortesia nos filtros atuais.", "error"); return; }
      if (acao === "excel") { await exportarExcel(todas); toast(`Planilha gerada com ${todas.length} cortesias.`); }
      else setImprimir(todas);
    } catch (e) { toast(mensagemErro(e), "error"); } finally { setOcupado(""); }
  }

  const SortTh = ({ o, children }: { o: Ordem; children: string }) => (
    <th aria-sort={ordem === o ? (asc ? "ascending" : "descending") : "none"}>
      <button onClick={() => ordenar(o)}>{children}
        {ordem === o ? (asc ? <ArrowUp size={14} /> : <ArrowDown size={14} />) : <ArrowUpDown size={13} opacity={.5} />}
      </button>
    </th>
  );

  return (
    <>
      <div className="page-head">
        <div><h1>Cortesias</h1><p>Gerencie os convites emitidos.</p></div>
        <div className="page-actions">
          <button className="btn" onClick={() => setPainelOffline(true)} aria-label="Modo offline">
            {reserva ? <><CloudOff size={18} /> Offline pronto</> : <><Download size={18} /> Preparar offline</>}
          </button>
          {!modoOffline && <>
          <Btn className="btn" loading={ocupado === "print"} onClick={() => lista("print")}><Printer size={18} /> Imprimir</Btn>
          <Btn className="btn" loading={ocupado === "excel"} onClick={() => lista("excel")}><FileSpreadsheet size={18} /> Exportar Excel</Btn>
          {podeCadastrar && <button className="btn btn-primary" onClick={() => setForm({ aberto: true, editando: null })}><Plus size={18} /> Nova cortesia</button>}
          </>}
        </div>
      </div>

      {modoOffline && reserva && (
        <div className="offline-banner" role="status">
          <WifiOff size={18} />
          <span><b>Sem internet</b> — usando a reserva do aparelho (atualizada em {new Date(reserva.gerado_em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}).
            {fila.length > 0 && <> {fila.length} conferência(s) aguardando envio.</>}</span>
          {online && <button className="btn" style={{ minHeight: 36 }} onClick={() => { setFalhaRede(false); carregar(); }}>Tentar online</button>}
        </div>
      )}
      {!modoOffline && fila.length > 0 && (
        <div className="offline-banner" role="status"><CloudOff size={18} /> Enviando {fila.length} conferência(s) feitas sem internet…</div>
      )}
      {!online && !reserva && (
        <div className="offline-banner" role="status"><WifiOff size={18} /> Sem internet e sem reserva neste aparelho. Da próxima vez, toque em “Preparar offline” antes do evento.</div>
      )}

      {modoOffline && reserva ? <ListaOffline reserva={reserva} pendentes={new Set(fila.map((p) => p.id))} /> : <>

      <section className="card card-pad" aria-labelledby="filtros-t">
        <div className="card-head">
          <h2 id="filtros-t"><Filter size={18} /> Filtros {ativos > 0 && <span className="filters-active">({ativos} ativo{ativos > 1 ? "s" : ""})</span>}</h2>
          <div style={{ display: "flex", gap: 8 }}>
            {ativos > 0 && <button className="btn btn-ghost" onClick={() => setF(VAZIO)}>Limpar filtros</button>}
            <button className="btn filters-toggle" aria-expanded={filtrosAbertos} aria-controls="filtros-body" onClick={() => setFiltrosAbertos(!filtrosAbertos)}>
              {filtrosAbertos ? "Ocultar" : "Mostrar"}
            </button>
          </div>
        </div>
        <div id="filtros-body" className={`grid grid-4 filters-body ${filtrosAbertos ? "" : "closed"}`}>
          {(admin || eventos.length > 1) && (
            <Field label="Evento" htmlFor="fl-ev">
              <select id="fl-ev" className="select" value={f.evento_id} onChange={(e) => set("evento_id", e.target.value)}>
                <option value="">Todos</option>
                {eventos.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
              </select>
            </Field>
          )}
          {(admin || !me.setor_id) && (
            <Field label="Setor" htmlFor="fl-se">
              <select id="fl-se" className="select" value={f.setor_id} onChange={(e) => set("setor_id", e.target.value)}>
                <option value="">Todos</option>
                {setoresFiltro.map((s) => <option key={s.id} value={s.id}>{s.nome}{!f.evento_id && eventos.length > 1 ? ` — ${eventos.find((e) => e.id === s.evento_id)?.nome}` : ""}</option>)}
              </select>
            </Field>
          )}
          <Field label="Nome" htmlFor="fl-no">
            <div className="input-icon"><Search size={16} />
              <input id="fl-no" className="input" type="search" placeholder="Buscar…" value={f.nome} onChange={(e) => set("nome", e.target.value)} /></div>
          </Field>
          <Field label="CPF" htmlFor="fl-cpf">
            <input id="fl-cpf" className="input mono" inputMode="numeric" placeholder="000.000.000-00" value={f.cpf} onChange={(e) => set("cpf", mascaraCpf(e.target.value))} />
          </Field>
          <Field label="Autorizado por" htmlFor="fl-au">
            <input id="fl-au" className="input" type="search" value={f.autorizado_por} onChange={(e) => set("autorizado_por", e.target.value)} />
          </Field>
          <Field label="Solicitado por" htmlFor="fl-so">
            <input id="fl-so" className="input" type="search" value={f.solicitado_por} onChange={(e) => set("solicitado_por", e.target.value)} />
          </Field>
          <Field label="Status" htmlFor="fl-st">
            <select id="fl-st" className="select" value={f.conferido} onChange={(e) => set("conferido", e.target.value)}>
              <option value="">Todos</option><option value="sim">Conferido</option><option value="nao">Não conferido</option>
            </select>
          </Field>
          <Field label="Situação" htmlFor="fl-si">
            <select id="fl-si" className="select" value={f.situacao} onChange={(e) => set("situacao", e.target.value)}>
              <option value="">Ativas</option><option value="excluidas">Excluídas</option><option value="todas">Todas</option>
            </select>
          </Field>
        </div>
      </section>

      <section className="card card-pad" aria-labelledby="lista-t">
        <div className="list-toolbar">
          <h2 id="lista-t">{loading && !rows.length ? "Carregando…" : `${total} cortesia${total === 1 ? "" : "s"}`}</h2>
          <div className="ctrls">
            <label htmlFor="ord">Ordenar</label>
            <select id="ord" className="select" value={ordem} onChange={(e) => { setOrdem(e.target.value as Ordem); setAsc(true); }}>
              {ORDENS.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
            </select>
            <IconBtn label={asc ? "Ordem crescente" : "Ordem decrescente"} onClick={() => setAsc(!asc)}>{asc ? <ArrowUp size={18} /> : <ArrowDown size={18} />}</IconBtn>
            <label htmlFor="pp">Por página</label>
            <select id="pp" className="select" value={porPagina} onChange={(e) => { setPorPagina(Number(e.target.value)); setPagina(1); }}>
              {[25, 50, 100].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>
        </div>

        {erro ? <ErrorBox msg={erro} onRetry={carregar} /> : (
          <div className="table-wrap">
            <table className="data stack">
              <thead>
                <tr>
                  <SortTh o="nome">Nome</SortTh><th>CPF</th><SortTh o="evento">Evento</SortTh><SortTh o="setor">Setor</SortTh>
                  <SortTh o="autorizado_por">Autorizado por</SortTh><th>Solicitado por</th><SortTh o="conferido">Status</SortTh>
                  <th className="num">Ações</th>
                </tr>
              </thead>
              {mostrarSkeleton ? <SkeletonRows cols={8} /> : (
                <tbody style={{ opacity: loading ? .6 : 1, transition: "opacity .15s" }}>
                  {rows.map((c) => (
                    <tr key={c.id} style={c.ativa ? undefined : { opacity: .75 }}>
                      <td className="primary strong">{c.nome}</td>
                      <td data-label="CPF" className="mono">{mascaraCpf(c.cpf)}</td>
                      <td data-label="Evento">{c.evento}</td>
                      <td data-label="Setor">{c.setor}</td>
                      <td data-label="Autorizado por">{c.autorizado_por ?? "—"}</td>
                      <td data-label="Solicitado por">{c.solicitado_por ?? "—"}</td>
                      <td data-label="Status">
                        {!c.ativa ? (
                          <span className="badge badge-off" title={c.excluida_em ? `Excluída em ${dataHoraBR(c.excluida_em)}${c.excluida_por_nome ? ` por ${c.excluida_por_nome}` : ""}` : undefined}>Excluída</span>
                        ) : <button className="conf-toggle" aria-pressed={c.conferido} disabled={conferindo.has(c.id)}
                          aria-label={c.conferido ? `Desmarcar conferência de ${c.nome}` : `Marcar ${c.nome} como conferido`}
                          onClick={() => alternarConferido(c)}>
                          <span className="conf-dot">{c.conferido && <Check size={13} strokeWidth={3} />}</span>
                          <span className={`badge ${c.conferido ? "badge-ok" : "badge-pend"}`}>{c.conferido ? "Conferido" : "Não conferido"}</span>
                        </button>}
                      </td>
                      <td className="acts">
                        <div className="row-actions">
                          {c.ativa ? <>
                            <IconBtn label={`Imprimir ${c.nome}`} onClick={() => setImprimir([c])}><Printer size={18} /></IconBtn>
                            {podeEditar && <IconBtn label={`Editar ${c.nome}`} onClick={() => setForm({ aberto: true, editando: c })}><Pencil size={18} /></IconBtn>}
                            {podeExcluir && <IconBtn danger label={`Excluir ${c.nome}`} onClick={() => setExcluindo(c)}><Trash2 size={18} /></IconBtn>}
                          </> : podeExcluir && (
                            <Btn className="btn" style={{ minHeight: 36, padding: "0 12px" }} loading={reativando === c.id} onClick={() => reativar(c)} aria-label={`Reativar cortesia de ${c.nome}`}><RotateCcw size={16} /> Reativar</Btn>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              )}
            </table>
            {!loading && rows.length === 0 && (f.situacao === "excluidas"
              ? <Empty title="Nenhuma cortesia excluída" text="Cortesias excluídas aparecem aqui e podem ser reativadas." action={<button className="btn" onClick={() => setF(VAZIO)}>Voltar para as ativas</button>} />
              : ativos > 0
              ? <Empty title="Nenhuma cortesia com esses filtros" text="Ajuste a busca ou limpe os filtros para ver todas." action={<button className="btn" onClick={() => setF(VAZIO)}>Limpar filtros</button>} />
              : <Empty title="Nenhuma cortesia cadastrada" text="Cadastre o primeiro convidado para começar a lista de conferência."
                  action={podeCadastrar ? <button className="btn btn-primary" onClick={() => setForm({ aberto: true, editando: null })}><Plus size={18} /> Nova cortesia</button> : undefined} />)}
          </div>
        )}

        {total > porPagina && (
          <div className="pager">
            <span>Página {pagina} de {paginas} · {(pagina - 1) * porPagina + 1}–{Math.min(pagina * porPagina, total)} de {total}</span>
            <div className="btns">
              <button className="btn" disabled={pagina <= 1} onClick={() => setPagina(pagina - 1)}>Anterior</button>
              <button className="btn" disabled={pagina >= paginas} onClick={() => setPagina(pagina + 1)}>Próxima</button>
            </div>
          </div>
        )}
      </section>

      </>}

      {painelOffline && <PainelOffline eventos={eventos} eventoAtual={f.evento_id ?? ""} online={online && !falhaRede} onClose={() => setPainelOffline(false)} />}
      {form.aberto && <CortesiaForm eventos={eventos} editando={form.editando} onClose={() => setForm({ aberto: false, editando: null })} onSaved={carregar} />}
      {excluindo && <Confirm title={`Excluir a cortesia de ${excluindo.nome}?`} text="Ela sai da lista, da impressão e do relatório. Para desfazer, filtre Situação → Excluídas e clique em Reativar."
        action="Excluir cortesia" onClose={() => setExcluindo(null)}
        onConfirm={async () => {
          try { await api.excluir(excluindo.id); toast("Cortesia excluída. Dá para reativar em Situação → Excluídas."); carregar(); }
          catch (e) { toast(mensagemErro(e), "error"); }
        }} />}
      {imprimir && <PrintView rows={imprimir} titulo={imprimir.length === 1 ? "Cortesia" : "Lista de cortesias"} />}
    </>
  );
}
