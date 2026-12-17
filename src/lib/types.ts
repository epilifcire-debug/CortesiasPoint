export type Papel = "admin" | "usuario";

export interface Me {
  id: string;
  nome: string;
  email: string;
  papel: Papel;
  master: boolean;
  evento_id: string | null;
  setor_id: string | null;
  pode_cadastrar: boolean;
  pode_editar: boolean;
  pode_excluir: boolean;
  foto_url: string | null;
}

export interface Setor { id: string; evento_id: string; nome: string }

export interface Evento {
  id: string;
  nome: string;
  data_evento: string; // yyyy-mm-dd
  ativo: boolean;
  aberto: boolean;     // ativo e data não passou
  arquivado?: boolean; // some das listas, filtros e relatório
  limpo_em?: string | null; // dados das pessoas apagados
  setores: Setor[];
}

export interface Cortesia {
  id: string;
  nome: string;
  cpf: string;
  cpf_impressao: string | null;
  telefone: string | null;
  evento_id: string;
  evento: string;
  data_evento: string;
  setor_id: string;
  setor: string;
  autorizado_por: string | null;
  solicitado_por: string | null;
  conferido: boolean;
  status: string;
  conferido_em: string | null;
  data_cadastro: string;
  usuario_responsavel: string | null;
  ativa: boolean;
  excluida_em: string | null;
  excluida_por_nome: string | null;
}

export interface Filtros {
  evento_id?: string;
  setor_id?: string;
  nome?: string;
  cpf?: string;
  autorizado_por?: string;
  solicitado_por?: string;
  conferido?: "" | "sim" | "nao";
  situacao?: "" | "excluidas" | "todas"; // "" = só ativas
}

export type Ordem = "nome" | "evento" | "setor" | "autorizado_por" | "conferido" | "data_cadastro";

export interface CortesiaInput {
  nome: string;
  cpf: string;
  telefone: string;
  evento_id: string;
  setor_id: string;
  autorizado_por: string;
  solicitado_por: string;
}

export interface UsuarioRow {
  id: string;
  nome: string;
  email: string;
  ativo: boolean;
  papel: Papel;
  master?: boolean;
  evento_id: string | null;
  setor_id: string | null;
  evento: string | null;
  setor: string | null;
  pode_cadastrar: boolean;
  pode_editar: boolean;
  pode_excluir: boolean;
}

export interface UsuarioInput {
  nome: string;
  login?: string;
  senha?: string;
  papel: Papel;
  ativo: boolean;
  evento_id: string | null;
  setor_id: string | null;
  pode_cadastrar: boolean;
  pode_editar: boolean;
  pode_excluir: boolean;
}

export interface AuditoriaRow {
  id: number;
  quando: string;
  acao: "INSERT" | "UPDATE" | "DELETE";
  pessoa_nome: string | null;
  alteracao: string;
  alterado_por_nome: string | null;
  restauravel: boolean;
}

export interface Comparativo {
  id: string;
  nome: string;
  data_evento: string;
  arquivado: boolean;
  limpo_em: string | null;
  total: number;
  conferidos: number;
  setores: { setor: string; total: number; conferidos: number }[];
}

export interface Api {
  modoDemo: boolean;
  entrar(login: string, senha: string, lembrar: boolean): Promise<void>;
  sair(): Promise<void>;
  sessaoAtiva(): Promise<boolean>;
  aoMudarSessao(cb: (logado: boolean) => void): () => void;
  me(): Promise<Me>;

  eventos(): Promise<Evento[]>;
  criarEvento(nome: string, data: string, setores: string[]): Promise<void>;
  editarEvento(id: string, patch: { nome?: string; data_evento?: string; ativo?: boolean }): Promise<void>;
  removerEvento(id: string): Promise<void>;
  arquivarEvento(id: string, arquivar: boolean): Promise<void>;
  limparEvento(id: string): Promise<number>;
  comparativo(): Promise<Comparativo[]>;
  adicionarSetor(evento_id: string, nome: string): Promise<void>;
  removerSetor(id: string): Promise<void>;

  cortesias(f: Filtros, ordem: Ordem, asc: boolean, pagina: number, porPagina: number): Promise<{ rows: Cortesia[]; total: number }>;
  todasCortesias(f: Filtros, ordem?: Ordem, asc?: boolean): Promise<Cortesia[]>;
  cadastrar(c: CortesiaInput): Promise<void>;
  editar(id: string, c: CortesiaInput): Promise<void>;
  conferir(id: string, valor: boolean): Promise<void>;
  estadoConferencia(id: string): Promise<{ conferido: boolean; conferido_em: string | null } | null>;
  excluir(id: string): Promise<void>;
  reativar(id: string): Promise<void>;
  restaurar(auditoriaId: number): Promise<void>;

  usuarios(): Promise<UsuarioRow[]>;
  salvarUsuario(id: string | null, u: UsuarioInput): Promise<void>;
  trocarSenhaUsuario(id: string, senha: string): Promise<void>;
  excluirUsuario(id: string): Promise<void>;

  auditoria(pagina: number, porPagina: number): Promise<{ rows: AuditoriaRow[]; total: number }>;

  salvarPerfil(nome: string): Promise<void>;
  trocarMinhaSenha(senha: string): Promise<void>;
  enviarFoto(file: File): Promise<void>;
}
