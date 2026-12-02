import { useState, type ReactNode } from "react";
import { api } from "@api";
import { apagarReserva, lerFila } from "../lib/offline";
import { Confirm } from "./ui";

/** Sair apaga a reserva offline (tem dados pessoais). Se houver marcações sem enviar, avisa antes. */
export function SairBotao({ className, children, label }: { className: string; children: ReactNode; label?: string }) {
  const [confirmar, setConfirmar] = useState(false);
  const sair = async () => {
    apagarReserva();
    try { localStorage.removeItem("cortesias.me"); } catch { /* */ }
    await api.sair();
  };
  return (
    <>
      <button type="button" className={className} aria-label={label} data-tip={label}
        onClick={() => (lerFila().length ? setConfirmar(true) : sair())}>{children}</button>
      {confirmar && <Confirm title="Sair com marcações não enviadas?"
        text={`Há ${lerFila().length} conferência(s) feitas sem internet que ainda não foram enviadas. Ao sair, elas se perdem. Conecte à internet e espere o envio antes de sair.`}
        action="Sair mesmo assim" onClose={() => setConfirmar(false)} onConfirm={sair} />}
    </>
  );
}
