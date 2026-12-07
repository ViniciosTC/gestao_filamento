export type SituacaoRolo =
  | 'Disponível'
  | 'Em uso'
  | 'Emprestado'
  | 'Vazio'
  | 'Descartado';

export type FormatoFilamento = 'Carretel completo' | 'Refil';

export interface CatalogoRolo {
  id: string;
  codigo_rolo: number;
  peso_inicial_g: number;
  peso_atual_g: number;
  situacao: SituacaoRolo;
  foto_rolo_url?: string | null;
  filamentos: {
    material_id?: string;
    marca_id?: string;
    cor: string;
    nome_comercial: string;
    formato: FormatoFilamento;
    foto_principal_url: string | null;
    materiais: { nome: string };
    marcas: { nome: string };
  };
}

export interface Material {
  id: string;
  nome: string;
}

export interface Impressora {
  id: string;
  fabricante: string;
  modelo: string;
  versao: string | null;
}

export interface PerfilImpressao {
  id: string;
  nome_perfil: string;
  linha_comercial: string | null;
  anexo_url: string | null;
  material_id: string;
  marca_id: string | null;
  impressora_id: string | null;
  bico_mm: number;
  temp_bico: number | null;
  temp_mesa: number | null;
  velocidade_mms: number | null;
  ventilacao_percent: number | null;
  retracao_distancia_mm: number | null;
  retracao_velocidade_mms: number | null;
  secagem_info: string | null;
  classificacao: 'Padrão do fabricante' | 'Testado/aprovado' | 'Experimental';
  favorito: boolean;
  versao: number;
  observacoes: string | null;
  materiais?: { nome: string } | null;
  marcas?: { nome: string } | null;
  impressoras?: { fabricante: string; modelo: string } | null;
}

export interface RoloDetalhe extends CatalogoRolo {
  filamento_id: string;
  compra_id: string | null;
  item_compra_id: string | null;
  numero_nf: string | null;
  valor_unitario: number | null;
  fornecedor: string | null;
  localizacao: string | null;
  data_compra: string | null;
  observacoes: string | null;
  compras: {
    numero_nf: string | null;
    data_aquisicao: string;
    fornecedor: string | null;
    valor_total: number | null;
  } | null;
  filamentos: CatalogoRolo['filamentos'] & {
    id: string;
    formato: FormatoFilamento;
    acabamento: string | null;
    diametro: number;
    peso_nominal_g: number;
    material_id: string;
    marca_id: string;
  };
}

export interface Fotografia {
  id: string;
  categoria: string;
  url: string;
  descricao: string | null;
  filamento_id: string | null;
  rolo_id: string | null;
}

export interface Movimentacao {
  id: string;
  tipo: string;
  peso_anterior_g: number | null;
  peso_novo_g: number | null;
  situacao_anterior: SituacaoRolo | null;
  situacao_nova: SituacaoRolo | null;
  observacao: string | null;
  criado_em: string;
}

export interface Emprestimo {
  id: string;
  responsavel: string;
  data_saida: string;
}

export interface RelatorioRolo {
  codigo_rolo: number;
  peso_inicial_g: number;
  peso_atual_g: number;
  valor_unitario: number | null;
  fornecedor: string | null;
  localizacao: string | null;
  situacao: SituacaoRolo;
  data_compra: string | null;
  filamentos: {
    cor: string;
    nome_comercial: string;
    materiais: { nome: string } | null;
    marcas: { nome: string } | null;
  } | null;
}

export function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Ocorreu um erro inesperado.';
}

export function firstRelation<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}
