import { useCallback, useEffect, useMemo, useState } from "react";
import { BarChart3, CheckCircle2, Clock, Users } from "lucide-react";
import { api } from "@api";
import type { Cortesia } from "../lib/types";
import { mensagemErro } from "../lib/format";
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
    </>
  );
}
