import { supabase } from '@/lib/supabase';

interface AtualizarPesoParams {
  roloId: string;
  novoPesoG: number;
  ajusteJustificado?: boolean;
  observacao?: string;
  novaSituacao?: import('@/lib/domain').SituacaoRolo;
}

export class PesoAcimaInicialError extends Error {
  constructor() {
    super('O novo peso é maior que o peso inicial. Confirme como ajuste cadastral.');
    this.name = 'PesoAcimaInicialError';
  }
}

export class HistoricoPesagemError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'HistoricoPesagemError';
  }
}

export async function registrarPesagem({
  roloId,
  novoPesoG,
  ajusteJustificado = false,
  observacao = '',
  novaSituacao: situacaoInformada
}: AtualizarPesoParams) {
  // 1. Busca dados atuais do rolo
  const { data: rolo, error: fetchError } = await supabase
    .from('rolos')
    .select('peso_inicial_g, peso_atual_g, situacao')
    .eq('id', roloId)
    .single();

  if (fetchError) throw fetchError;
  if (!rolo) throw new Error('Filamento não encontrado.');
  if (!Number.isFinite(novoPesoG) || novoPesoG < 0) {
    throw new Error('O peso precisa ser um número válido e não negativo.');
  }
  if (!Number.isFinite(Number(rolo.peso_inicial_g)) || Number(rolo.peso_inicial_g) <= 0) {
    throw new Error('O filamento possui peso inicial inválido; corrija o cadastro antes de pesá-lo.');
  }

  const pesoFinal = situacaoInformada === 'Vazio' ? 0 : novoPesoG;

  // 2. Regra de negócio: peso atual não pode exceder inicial sem confirmação
  if (pesoFinal > rolo.peso_inicial_g && !ajusteJustificado) {
    throw new PesoAcimaInicialError();
  }

  // 3. Coerência entre peso e situação, preservando empréstimos e descartes.
  const situacaoProtegida = situacaoInformada === 'Emprestado' || situacaoInformada === 'Descartado'
    ? situacaoInformada
    : rolo.situacao === 'Emprestado' || rolo.situacao === 'Descartado'
      ? rolo.situacao
      : null;
  const novaSituacao = pesoFinal === 0
    ? 'Vazio'
    : situacaoProtegida ??
      (pesoFinal < Number(rolo.peso_inicial_g)
        ? 'Em uso'
        : situacaoInformada ?? (rolo.situacao === 'Vazio' ? 'Disponível' : rolo.situacao));

  // 4. Atualiza o rolo
  const { error: updateError } = await supabase
    .from('rolos')
    .update({
      peso_atual_g: pesoFinal,
      situacao: novaSituacao,
      ultima_pesagem: new Date().toISOString()
    })
    .eq('id', roloId);

  if (updateError) throw updateError;

  // 5. Grava o histórico imutável
  const { error: histError } = await supabase.from('movimentacoes').insert({
    rolo_id: roloId,
    tipo: ajusteJustificado ? 'Ajuste' : 'Pesagem',
    peso_anterior_g: rolo.peso_atual_g,
    peso_novo_g: pesoFinal,
    situacao_anterior: rolo.situacao,
    situacao_nova: novaSituacao,
    observacao
  });

  if (histError) {
    throw new HistoricoPesagemError(
      `O peso foi atualizado, mas o histórico não foi gravado. Atualize a tela e confira o registro antes de tentar novamente: ${histError.message}`
    );
  }

  return {
    percentualRestante: Number(((pesoFinal / rolo.peso_inicial_g) * 100).toFixed(1)),
    consumoAcumulado: Number((rolo.peso_inicial_g - pesoFinal).toFixed(1))
  };
}