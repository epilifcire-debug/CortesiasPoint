import { useEffect, useState } from "react";
import { useRegisterSW } from "virtual:pwa-register/react";

// Página de atualização (regra EFCsys): mostra vAtual → vNova e só recarrega quando a pessoa escolher.
export function UpdatePrompt() {
  const { needRefresh: [precisa, setPrecisa], updateServiceWorker } = useRegisterSW({
    // app aberto o dia todo no evento: procura versão nova a cada 30 min e ao voltar para a aba
    onRegisteredSW(_url, reg) {
      if (!reg) return;
      const checar = () => { if (navigator.onLine) reg.update().catch(() => {}); };
      setInterval(checar, 30 * 60 * 1000);
      document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") checar(); });
    },
  });
  const [nova, setNova] = useState("");
  const [atualizando, setAtualizando] = useState(false);

  useEffect(() => {
    if (!precisa) return;
    fetch(`${import.meta.env.BASE_URL}version.json?t=${Date.now()}`, { cache: "no-store" })
      .then((r) => r.json()).then((j: { versao?: string }) => setNova(j.versao ?? "")).catch(() => {});
  }, [precisa]);

  if (!precisa) return null;
  return (
    <div className="update-card" role="dialog" aria-labelledby="upd-t">
      <img src={`${import.meta.env.BASE_URL}logo.png`} alt="" width={48} height={48} />
      <div className="update-body">
        <h2 id="upd-t">Nova versão do Cortesias</h2>
        <p className="mono">v{__APP_VERSION__}{nova && nova !== __APP_VERSION__ ? ` → v${nova}` : ""}</p>
        <p className="field-hint">As cortesias e a reserva offline continuam como estão.</p>
        <div className="update-acts">
          <button className="btn btn-primary" disabled={atualizando} aria-busy={atualizando || undefined}
            onClick={() => { setAtualizando(true); updateServiceWorker(true); }}>
            {atualizando ? "Atualizando…" : "Atualizar agora"}
          </button>
          <button className="btn" disabled={atualizando} onClick={() => setPrecisa(false)}>Depois</button>
        </div>
      </div>
    </div>
  );
}
