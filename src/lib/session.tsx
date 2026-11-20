import { createContext, useContext } from "react";
import type { Me } from "./types";

export const MeCtx = createContext<{ me: Me; recarregar: () => Promise<void> } | null>(null);
export const useMe = () => {
  const c = useContext(MeCtx);
  if (!c) throw new Error("MeCtx ausente");
  return c;
};
