import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { BrowserRouter, HashRouter, Navigate, Route, Routes } from "react-router-dom";
import { api } from "@api";
import type { Me } from "./lib/types";
import { MeCtx } from "./lib/session";
import { mensagemErro } from "./lib/format";
import { eRede } from "./lib/offline";
import { ToastProvider } from "./components/ui";
import { ErrorBoundary, ErrorScreen } from "./components/ErrorScreen";
import { entrada } from "./lib/entrada";
import { Layout } from "./components/Layout";
import { Login } from "./pages/Login";
import { Cortesias } from "./pages/Cortesias";
import { UpdatePrompt } from "./components/UpdatePrompt";

const Relatorio = lazy(() => import("./pages/Relatorio"));
const Eventos = lazy(() => import("./pages/Eventos"));
const Usuarios = lazy(() => import("./pages/Usuarios"));
const Auditoria = lazy(() => import("./pages/Auditoria"));
const Perfil = lazy(() => import("./pages/Perfil"));

const Router = api.modoDemo ? HashRouter : BrowserRouter;

export function App() {
  const [estado, setEstado] = useState<"carregando" | "fora" | "dentro" | "erro">("carregando");
  const [me, setMe] = useState<Me | null>(null);
  const [erro, setErro] = useState("");

  const carregar = useCallback(async () => {
    try {
      if (!(await api.sessaoAtiva())) { setMe(null); setEstado("fora"); return; }
      const m = await api.me();
      try { localStorage.setItem("cortesias.me", JSON.stringify(m)); } catch { /* */ }
      setMe(m); setEstado("dentro");
    } catch (e) {
      // sem internet: entra com o último perfil conhecido para usar a reserva offline
      const salvo = (() => { try { return JSON.parse(localStorage.getItem("cortesias.me") ?? "null") as Me | null; } catch { return null; } })();
      if (salvo && eRede(e)) { setMe(salvo); setEstado("dentro"); return; }
      const msg = mensagemErro(e);
      if (/sessão|desativado/i.test(msg)) { setErro(msg); setMe(null); setEstado("fora"); }
      else { setErro(eRede(e) ? "offline" : msg); setEstado("erro"); }
    }
  }, []);

  useEffect(() => {
    entrada.carregar = carregar;
    carregar();
    return api.aoMudarSessao((logado) => {
      if (!logado) { setMe(null); setEstado("fora"); }
      else if (!entrada.segurando) carregar();   // no login, quem carrega é a transição
    });
  }, [carregar]);

  const admin = me?.papel === "admin";

  return (
    <ToastProvider>
      {!api.modoDemo && <UpdatePrompt />}
      {estado === "carregando" && null}
      {estado === "erro" && (erro === "offline"
        ? <ErrorScreen kind="offline" onRetry={carregar} />
        : <ErrorScreen kind="erro" detalhe={erro} onRetry={carregar} />)}
      {estado === "fora" && <Login aviso={erro} />}
      {estado === "dentro" && me && (
        <MeCtx.Provider value={{ me, recarregar: carregar }}>
          <ErrorBoundary><Router>
            <Suspense fallback={null}>
              <Routes>
                <Route element={<Layout />}>
                  <Route path="/cortesias" element={<Cortesias />} />
                  <Route path="/relatorio" element={<Relatorio />} />
                  <Route path="/eventos" element={admin ? <Eventos /> : <ErrorScreen kind="sem-permissao" />} />
                  <Route path="/usuarios" element={admin ? <Usuarios /> : <ErrorScreen kind="sem-permissao" />} />
                  <Route path="/auditoria" element={admin ? <Auditoria /> : <ErrorScreen kind="sem-permissao" />} />
                  <Route path="/perfil" element={<Perfil />} />
                  <Route path="/" element={<Navigate to="/cortesias" replace />} />
                  <Route path="*" element={<ErrorScreen kind="404" />} />
                </Route>
              </Routes>
            </Suspense>
          </Router></ErrorBoundary>
        </MeCtx.Provider>
      )}
    </ToastProvider>
  );
}
