import { useRegisterSW } from "virtual:pwa-register/react";

// Nova versão: avisa e só recarrega quando a pessoa escolher (sem loop, sem perder formulário)
export function UpdatePrompt() {
  const { needRefresh: [precisa, setPrecisa], updateServiceWorker } = useRegisterSW();
  if (!precisa) return null;
  return (
    <div className="toasts" style={{ zIndex: 90 }}>
      <div className="toast" role="status">
        Nova versão disponível.
        <button className="btn" style={{ minHeight: 36 }} onClick={() => updateServiceWorker(true)}>Atualizar agora</button>
        <button className="btn btn-ghost" style={{ minHeight: 36, color: "#fff" }} onClick={() => setPrecisa(false)}>Depois</button>
      </div>
    </div>
  );
}
