import { useCallback, useEffect, useMemo, useState } from "react";
import { BarChart3, CheckCircle2, Clock, GitCompare, Users } from "lucide-react";
import { api } from "@api";
import type { Comparativo, Cortesia } from "../lib/types";
import { dataBR, mensagemErro } from "../lib/format";
import { useEventos } from "../lib/useEventos";
import { Empty, ErrorBox, Field } from "../components/ui";

export default function Relatorio() {
  const { eventos } = useEventos();
  const [evento, setEvento] = useState("");
  const [setor, setSetor] = useState("");
  const [autorizado, setAutorizado] = useState("");
  const [todas, setTodas] = useState<Cortesia[] | null>(null);
  const [erro, setErro] = useState("");

  const carregar = useCallback(async () => {
    setErro("");
    try { setTodas(await api.todasCortesias({ evento_id: evento, setor_id: setor })); }
    catch (e) { setErro(mensagemErro(e)); }
  }, [evento, setor]);
  useEffect(() => { carregar(); }, [carregar]);

  const autorizadores = useMemo(() => [...new Set((todas ?? []).map((c) => c.autorizado_por).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, "pt-BR")), [todas]);
  const lista = useMemo(() => (todas ?? []).filter((c) => !autorizado || c.autorizado_por === autorizado), [todas, autorizado]);
  const total = lista.length;
  const conf = lista.filter((c) => c.conferido).length;
  const pct = total ? Math.round((conf / total) * 100) : 0;

  const porSetor = useMemo(() => {
    const m = new Map<string, { evento: string; setor: string; total: number; conf: number }>();
    lista.forEach((c) => {
      const k = `${c.evento_id}|${c.setor_id}`;
      const g = m.get(k) ?? { evento: c.evento, setor: c.setor, total: 0, conf: 0 };
      g.total++; if (c.conferido) g.conf++;
      m.set(k, g);
    });
    return [...m.values()].sort((a, b) => a.evento.localeCompare(b.evento) || a.setor.localeCompare(b.setor));
  }, [lista]);

  const setores = evento ? eventos.find((e) => e.id === evento)?.setores ?? [] : eventos.flatMap((e) => e.setores);
  const v = (n: number) => (todas ? n : "–");

  return (
    <>
      <div className="page-head"><div><h1 style={{ display: "flex", gap: 10, alignItems: "center" }}><BarChart3 size={26} /> Relatório</h1><p>Totais de cadastros e conferências por evento.</p></div></div>

      <section className="card card-pad" aria-label="Filtros">
        <h2 style={{ marginBottom: 14 }}>Filtros</h2>
        <div className="grid grid-3">
          <Field label="Evento" htmlFor="r-ev"><select id="r-ev" className="select" value={evento} onChange={(e) => { setEvento(e.target.value); setSetor(""); }}>
            <option value="">Todos</option>{eventos.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}</select></Field>
          <Field label="Setor" htmlFor="r-se"><select id="r-se" className="select" value={setor} onChange={(e) => setSetor(e.target.value)}>
            <option value="">Todos</option>{setores.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}</select></Field>
          <Field label="Autorizado por" htmlFor="r-au"><select id="r-au" className="select" value={autorizado} onChange={(e) => setAutorizado(e.target.value)}>
            <option value="">Todos</option>{autorizadores.map((a) => <option key={a}>{a}</option>)}</select></Field>
        </div>
      </section>

      {erro ? <div style={{ marginTop: 20 }}><ErrorBox msg={erro} onRetry={carregar} /></div> : <>
        <div className="kpis" style={{ marginTop: 20 }}>
          <div className="card kpi"><div className="label"><Users size={18} /> Total cadastrados</div><div className="value">{v(total)}</div></div>
          <div className="card kpi ok"><div className="label"><CheckCircle2 size={18} color="var(--verde)" /> Conferidos</div><div className="value">{v(conf)}</div>
            <div className="progress" aria-hidden><span style={{ width: `${pct}%` }} /></div><div className="sub">{pct}% do total</div></div>
          <div className="card kpi"><div className="label"><Clock size={18} color="var(--laranja)" /> Faltam conferir</div><div className="value">{v(total - conf)}</div></div>
        </div>

        <section className="card card-pad" aria-labelledby="ps-t">
          <h2 id="ps-t" style={{ marginBottom: 8 }}>Por setor</h2>
          {todas && porSetor.length === 0 ? <Empty title="Sem cortesias nestes filtros" text="Quando houver cadastros, os totais por setor aparecem aqui." /> : (
            <div className="table-wrap"><table className="data stack">
              <thead><tr><th>Evento</th><th>Setor</th><th className="num">Total</th><th className="num">Conferidos</th><th className="num">Faltam</th></tr></thead>
              <tbody>{porSetor.map((g) => (
                <tr key={g.evento + g.setor}>
                  <td className="primary">{g.evento}</td><td data-label="Setor" className="strong">{g.setor}</td>
                  <td data-label="Total" className="num">{g.total}</td>
                  <td data-label="Conferidos" className="num" style={{ color: "var(--verde)", fontWeight: 600 }}>{g.conf}</td>
                  <td data-label="Faltam" className="num">{g.total - g.conf}</td>
                </tr>))}</tbody>
            </table></div>
          )}
        </section>
      </>}
      <CompararEventos />
    </>
  );
}

/** Comparar eventos (inclui arquivados; eventos com dados limpos usam o resumo guardado). */
function CompararEventos() {
  const [dados, setDados] = useState<Comparativo[] | null>(null);
  const [erro, setErro] = useState("");
  const [sel, setSel] = useState<string[]>([]);
  const carregar = useCallback(async () => {
    setErro("");
    try {
      const d = await api.comparativo();
      setDados(d);
      setSel((s) => (s.length ? s : d.filter((e) => e.total > 0).slice(0, 4).map((e) => e.id)));
    } catch (e) { setErro(mensagemErro(e)); }
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  const escolhidos = (dados ?? []).filter((e) => sel.includes(e.id));
  const maior = Math.max(1, ...escolhidos.map((e) => e.total));
  const alternar = (id: string) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  return (
    <section className="card card-pad" aria-labelledby="cmp-t">
      <h2 id="cmp-t" style={{ marginBottom: 4, display: "flex", gap: 8, alignItems: "center" }}><GitCompare size={18} /> Comparar eventos</h2>
      <p className="field-hint" style={{ marginBottom: 12 }}>Escolha os eventos, inclusive os arquivados. Eventos com dados limpos mostram só os números guardados.</p>
      {erro ? <ErrorBox msg={erro} onRetry={carregar} /> : !dados ? <div className="skeleton" style={{ height: 120 }} /> : <>
        <div className="chips" role="group" aria-label="Eventos para comparar" style={{ marginBottom: 16 }}>
          {dados.map((e) => (
            <label key={e.id} className={`chip cmp-chip ${sel.includes(e.id) ? "on" : ""}`}>
              <input type="checkbox" className="sr-only" checked={sel.includes(e.id)} onChange={() => alternar(e.id)} />
              {e.nome} · {dataBR(e.data_evento)}{e.arquivado ? " · arquivado" : ""}
            </label>
          ))}
        </div>
        {escolhidos.length === 0 ? <Empty title="Nenhum evento escolhido" text="Toque nos eventos acima para comparar." /> : <>
          <div className="table-wrap"><table className="data stack">
            <thead><tr><th>Evento</th><th>Data</th><th className="num">Total</th><th className="num">Conferidos</th><th>Comparecimento</th><th className="num">Faltaram</th></tr></thead>
            <tbody>{escolhidos.map((e) => {
              const pct = e.total ? Math.round((e.conferidos / e.total) * 100) : 0;
              return (
                <tr key={e.id}>
                  <td className="primary strong">{e.nome} {e.limpo_em ? <span className="badge badge-off">dados limpos</span> : e.arquivado ? <span className="badge badge-off">arquivado</span> : null}</td>
                  <td data-label="Data">{dataBR(e.data_evento)}</td>
                  <td data-label="Total" className="num">
                    <span className="cmp-bar" aria-hidden><span style={{ width: `${(e.total / maior) * 100}%` }} /></span>{e.total}
                  </td>
                  <td data-label="Conferidos" className="num" style={{ color: "var(--verde)", fontWeight: 600 }}>{e.conferidos}</td>
                  <td data-label="Comparecimento"><div className="progress" style={{ marginTop: 0, minWidth: 90 }} aria-hidden><span style={{ width: `${pct}%` }} /></div><span className="field-hint">{pct}%</span></td>
                  <td data-label="Faltaram" className="num">{e.total - e.conferidos}</td>
                </tr>
              );
            })}</tbody>
          </table></div>
          {escolhidos.some((e) => (e.setores ?? []).length > 1) && <>
            <h3 style={{ margin: "20px 0 4px" }}>Por área</h3>
            <div className="table-wrap"><table className="data stack">
              <thead><tr><th>Evento</th><th>Área</th><th className="num">Total</th><th className="num">Conferidos</th><th className="num">%</th></tr></thead>
              <tbody>{escolhidos.filter((e) => (e.setores ?? []).length > 1).flatMap((e) => e.setores.map((s) => (
                <tr key={e.id + s.setor}>
                  <td className="primary">{e.nome}</td><td data-label="Área" className="strong">{s.setor}</td>
                  <td data-label="Total" className="num">{s.total}</td>
                  <td data-label="Conferidos" className="num">{s.conferidos}</td>
                  <td data-label="%" className="num">{s.total ? Math.round((s.conferidos / s.total) * 100) : 0}%</td>
                </tr>)))}</tbody>
            </table></div>
          </>}
        </>}
      </>}
    </section>
  );
}
