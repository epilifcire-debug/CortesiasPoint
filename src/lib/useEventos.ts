import { useCallback, useEffect, useState } from "react";
import { api } from "@api";
import type { Evento } from "./types";
import { mensagemErro } from "./format";

export function useEventos(incluirArquivados = false) {
  const [eventos, setEventos] = useState<Evento[]>([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState("");
  const carregar = useCallback(async () => {
    setLoading(true); setErro("");
    try { const evs = await api.eventos(); setEventos(incluirArquivados ? evs : evs.filter((e) => !e.arquivado)); } catch (e) { setErro(mensagemErro(e)); } finally { setLoading(false); }
  }, [incluirArquivados]);
  useEffect(() => { carregar(); }, [carregar]);
  return { eventos, loading, erro, carregar };
}

export function useDebounced<T>(v: T, ms = 300) {
  const [d, setD] = useState(v);
  useEffect(() => { const t = setTimeout(() => setD(v), ms); return () => clearTimeout(t); }, [v, ms]);
  return d;
}
