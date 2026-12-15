// Segura a troca login → painel até a transição de tela cobrir tudo (regra EFCsys "Login com transição").
export const entrada: { segurando: boolean; carregar: (() => Promise<void>) | null } = { segurando: false, carregar: null };
