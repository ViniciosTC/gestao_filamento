'use client';

import { Suspense, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import {
  HistoricoPesagemError,
  PesoAcimaInicialError,
  registrarPesagem,
} from '@/services/estoqueService';
import { UploadFotoForm } from '@/components/UploadFotoForm';
import Image from 'next/image';
import { Activity, ArrowLeft, ArrowRightLeft, Scale } from 'lucide-react';
import {
  Emprestimo,
  firstRelation,
  FormatoFilamento,
  Fotografia,
  getErrorMessage,
  Movimentacao,
  PerfilImpressao,
  RoloDetalhe,
  SituacaoRolo,
} from '@/lib/domain';
import { excluirFotografia } from '@/services/fotoService';
import { ModalPesagem } from '@/components/ModalPesagem';

function isSituacaoRolo(value: string): value is SituacaoRolo {
  return value === 'Disponível' ||
    value === 'Em uso' ||
    value === 'Emprestado' ||
    value === 'Vazio' ||
    value === 'Descartado';
}

interface NotaFiscalEdicao {
  id: string;
  numero_nf: string;
  data_aquisicao: string;
  fornecedor: string | null;
}

export default function FichaRoloPage() {
  return (
    <Suspense fallback={<p className="p-6 text-slate-600">Carregando ficha...</p>}>
      <FichaRoloContent />
    </Suspense>
  );
}

function FichaRoloContent() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();

  const [rolo, setRolo] = useState<RoloDetalhe | null>(null);
  const [fotos, setFotos] = useState<Fotografia[]>([]);
  const [historico, setHistorico] = useState<Movimentacao[]>([]);
  const [emprestimoAtivo, setEmprestimoAtivo] = useState<Emprestimo | null>(null);
  const [perfisCompativeis, setPerfisCompativeis] = useState<PerfilImpressao[]>([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [modalPesagem, setModalPesagem] = useState(false);
  const [modoEdicao, setModoEdicao] = useState(false);
  const [materiaisEdicao, setMateriaisEdicao] = useState<{ id: string; nome: string }[]>([]);
  const [marcasEdicao, setMarcasEdicao] = useState<{ id: string; nome: string }[]>([]);
  const [notasEdicao, setNotasEdicao] = useState<NotaFiscalEdicao[]>([]);
  const [editLocalizacao, setEditLocalizacao] = useState('');
  const [editFornecedor, setEditFornecedor] = useState('');
  const [editValor, setEditValor] = useState('');
  const [editObservacoes, setEditObservacoes] = useState('');
  const [editCor, setEditCor] = useState('');
  const [editNomeComercial, setEditNomeComercial] = useState('');
  const [editFormato, setEditFormato] = useState<FormatoFilamento>('Carretel completo');
  const [editAcabamento, setEditAcabamento] = useState('');
  const [editDiametro, setEditDiametro] = useState('');
  const [editPesoNominal, setEditPesoNominal] = useState('');
  const [editDescricao, setEditDescricao] = useState('');
  const [editMaterialId, setEditMaterialId] = useState('');
  const [editMarcaId, setEditMarcaId] = useState('');
  const [editNumeroNota, setEditNumeroNota] = useState('');

  useEffect(() => {
    let active = true;

    void (async () => {
      const { data: r, error } = await supabase
      .from('rolos')
      .select(`
        *,
        compras ( numero_nf, data_aquisicao, fornecedor, valor_total ),
        filamentos (
          id, cor, nome_comercial, formato, acabamento, diametro, peso_nominal_g, material_id, marca_id, foto_principal_url,
          materiais ( nome ),
          marcas ( nome )
        )
      `)
      .eq('id', id)
      .single();

      if (!active) return;
      if (error || !r) {
        setErro(error?.message || 'Filamento não encontrado.');
        router.replace('/');
        return;
      }

      const filamento = firstRelation(r.filamentos);
      if (!filamento) {
        setErro('Este filamento não possui um produto associado.');
        return;
      }
      const material = firstRelation(filamento.materiais);
      const marca = firstRelation(filamento.marcas);
      if (!material || !marca) {
        setErro('O filamento está sem material ou marca associados.');
        return;
      }
      const roloCarregado: RoloDetalhe = {
        ...r,
        compras: firstRelation(r.compras),
        filamentos: {
          ...filamento,
          materiais: material,
          marcas: marca,
        },
      };

      const [{ data: f, error: fotosError }, { data: h, error: historicoError },
        { data: emp, error: emprestimoError }, { data: p, error: perfisError },
        { data: mats, error: materiaisError }, { data: marcas, error: marcasError },
        { data: compras, error: comprasError }] = await Promise.all([
        supabase
          .from('fotografias')
          .select('*')
          .eq('rolo_id', id)
          .order('criado_em', { ascending: false }),
        supabase
          .from('movimentacoes')
          .select('*')
          .eq('rolo_id', id)
          .order('criado_em', { ascending: false }),
        supabase
          .from('emprestimos')
          .select('*')
          .eq('rolo_id', id)
          .is('data_devolucao', null)
          .maybeSingle(),
        supabase
          .from('perfis_impressao')
          .select('*, materiais(nome), marcas(nome), impressoras(fabricante, modelo)')
          .eq('material_id', filamento.material_id),
        supabase.from('materiais').select('id, nome').order('nome'),
        supabase.from('marcas').select('id, nome').order('nome'),
        supabase.from('compras').select('id, numero_nf, data_aquisicao, fornecedor')
          .not('numero_nf', 'is', null).order('data_aquisicao', { ascending: false }),
      ]);

      if (!active) return;
      const queryError = fotosError || historicoError || emprestimoError || perfisError ||
        materiaisError || marcasError || comprasError;
      if (queryError) throw queryError;

      setRolo(roloCarregado);
      setMateriaisEdicao(mats ?? []);
      setMarcasEdicao(marcas ?? []);
      setNotasEdicao((compras ?? []).filter(
        (compra): compra is NotaFiscalEdicao => Boolean(compra.numero_nf)
      ));
      setEditLocalizacao(roloCarregado.localizacao ?? '');
      setEditFornecedor(roloCarregado.fornecedor ?? '');
      setEditValor(roloCarregado.valor_unitario?.toString() ?? '');
      setEditObservacoes(roloCarregado.observacoes ?? '');
      setEditCor(filamento.cor);
      setEditNomeComercial(filamento.nome_comercial);
      setEditFormato(filamento.formato);
      setEditAcabamento(filamento.acabamento ?? '');
      setEditDiametro(String(filamento.diametro));
      setEditPesoNominal(String(filamento.peso_nominal_g));
      setEditDescricao((filamento as typeof filamento & { descricao?: string }).descricao ?? '');
      setEditMaterialId(filamento.material_id);
      setEditMarcaId(filamento.marca_id);
      setEditNumeroNota(roloCarregado.compras?.numero_nf ?? '');
      setFotos((f ?? []).filter((foto) =>
        foto.categoria === 'Principal - Rolo/Cor' || foto.categoria === 'Complementar'
      ));
      setHistorico(h ?? []);
      setEmprestimoAtivo(emp);
      setPerfisCompativeis((p ?? [])
        .filter((perfil) =>
          perfil.material_id === filamento.material_id &&
          (!perfil.marca_id || perfil.marca_id === filamento.marca_id)
        )
        .map((perfil) => ({
          ...perfil,
          materiais: firstRelation(perfil.materiais),
          marcas: firstRelation(perfil.marcas),
          impressoras: firstRelation(perfil.impressoras),
        })));
    })()
      .catch((error: unknown) => {
        if (active) setErro(getErrorMessage(error));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [id, reloadKey, router]);

  // Atualização de peso com histórico
  async function handleAtualizarPeso() {
    if (!rolo) return;
    setModalPesagem(true);
  }

  async function confirmarPesagemModal(dados: {
    novoPesoG: number;
    novaSituacao?: SituacaoRolo;
    observacao: string;
  }) {
    if (!rolo) return;
    const novoPeso = dados.novoPesoG;
    setErro('');
    try {
      await registrarPesagem({
        roloId: rolo.id,
        novoPesoG: novoPeso,
        novaSituacao: dados.novaSituacao,
        observacao: dados.observacao,
      });
      setModalPesagem(false);
      setReloadKey((key) => key + 1);
      setErro('');
    } catch (error: unknown) {
      if (error instanceof HistoricoPesagemError) {
        setReloadKey((key) => key + 1);
        setErro(error.message);
        return;
      }
      if (!(error instanceof PesoAcimaInicialError)) {
        setErro(getErrorMessage(error));
        return;
      }
      if (confirm(`${error.message}\n\nConfirmar como ajuste cadastral?`)) {
        try {
          await registrarPesagem({
            roloId: rolo.id,
            novoPesoG: novoPeso,
            ajusteJustificado: true,
            novaSituacao: dados.novaSituacao,
            observacao: dados.observacao,
          });
          setModalPesagem(false);
          setReloadKey((key) => key + 1);
          setErro('');
        } catch (adjustmentError: unknown) {
          setErro(`Não foi possível registrar o ajuste: ${getErrorMessage(adjustmentError)}`);
        }
      }
    }
  }

  async function salvarEdicao() {
      if (!rolo) return;
      const valor = editValor.trim() ? Number(editValor) : null;
      const diametro = Number(editDiametro);
      const pesoNominal = Number(editPesoNominal);
      if (valor !== null && (!Number.isFinite(valor) || valor < 0)) {
        setErro('O valor unitário deve ser não negativo.');
        return;
      }
      if (!Number.isFinite(diametro) || diametro <= 0 || !Number.isFinite(pesoNominal) || pesoNominal <= 0) {
        setErro('Diâmetro e peso nominal devem ser maiores que zero.');
        return;
      }
      setErro('');
      let novoItemCriadoId: string | null = null;
      let itemAtualizado: { id: string; quantidadeAnterior: number } | null = null;
      try {
        let compraId: string | null = null;
        let itemCompraId: string | null = null;
        if (editNumeroNota.trim()) {
          const { data: comprasEncontradas, error: buscaCompraError } = await supabase
            .from('compras')
            .select('id')
            .eq('numero_nf', editNumeroNota.trim())
            .limit(2);
          if (buscaCompraError) throw buscaCompraError;
          if (comprasEncontradas?.length !== 1) {
            throw new Error(
              comprasEncontradas?.length
                ? 'Há mais de uma nota com esse número. Corrija os registros antes de vincular o filamento.'
                : 'Não foi encontrada uma nota fiscal com esse número.'
            );
          }
          compraId = comprasEncontradas[0].id;

          const { data: itensExistentes, error: buscaItemError } = await supabase
            .from('itens_compra')
            .select('id, quantidade, peso_inicial_g, valor_unitario')
            .eq('compra_id', compraId)
            .eq('filamento_id', rolo.filamento_id)
            .order('criado_em');
          if (buscaItemError) throw buscaItemError;
          const exatos = (itensExistentes ?? []).filter((item) =>
            Number(item.peso_inicial_g) === Number(rolo.peso_inicial_g) &&
            (item.valor_unitario === null
              ? valor === null
              : Number(item.valor_unitario) === valor)
          );
          const itemExistente = exatos[0] ??
            ((itensExistentes ?? []).length === 1 ? itensExistentes?.[0] : undefined);

          if (itemExistente) {
            itemCompraId = itemExistente.id;
            if (itemCompraId !== rolo.item_compra_id && rolo.compra_id !== compraId) {
              const { error: atualizarItemError } = await supabase
                .from('itens_compra')
                .update({ quantidade: itemExistente.quantidade + 1 })
                .eq('id', itemExistente.id);
              if (atualizarItemError) throw atualizarItemError;
              itemAtualizado = {
                id: itemExistente.id,
                quantidadeAnterior: itemExistente.quantidade,
              };
            }
          } else {
            const { data: itemCriado, error: criarItemError } = await supabase
              .from('itens_compra')
              .insert({
                compra_id: compraId,
                filamento_id: rolo.filamento_id,
                quantidade: 1,
                peso_inicial_g: rolo.peso_inicial_g,
                valor_unitario: valor,
              })
              .select('id')
              .single();
            if (criarItemError) throw criarItemError;
            itemCompraId = itemCriado.id;
            novoItemCriadoId = itemCriado.id;
          }
        }

        const { error: produtoError } = await supabase.from('filamentos').update({
          material_id: editMaterialId,
          marca_id: editMarcaId,
          cor: editCor.trim(),
          nome_comercial: editNomeComercial.trim(),
          formato: editFormato,
          acabamento: editAcabamento.trim() || null,
          diametro,
          peso_nominal_g: pesoNominal,
          descricao: editDescricao.trim() || null,
        }).eq('id', rolo.filamento_id);
        if (produtoError) throw produtoError;

        const { error: roloError } = await supabase.from('rolos').update({
          localizacao: editLocalizacao.trim() || null,
          fornecedor: editFornecedor.trim() || null,
          valor_unitario: valor,
          observacoes: editObservacoes.trim() || null,
          compra_id: compraId,
          item_compra_id: itemCompraId,
          numero_nf: compraId ? editNumeroNota.trim() : null,
        }).eq('id', rolo.id);
        if (roloError) throw roloError;

        await supabase.from('movimentacoes').insert({
          rolo_id: rolo.id,
          tipo: 'Edicao',
          situacao_anterior: rolo.situacao,
          situacao_nova: rolo.situacao,
          observacao: 'Dados cadastrais do filamento ou produto atualizados.',
        });
        setModoEdicao(false);
        setReloadKey((key) => key + 1);
      } catch (error: unknown) {
        const cleanupErrors: string[] = [];
        if (novoItemCriadoId) {
          const { error: cleanupError } = await supabase
            .from('itens_compra').delete().eq('id', novoItemCriadoId);
          if (cleanupError) cleanupErrors.push(cleanupError.message);
        }
        if (itemAtualizado) {
          const { error: cleanupError } = await supabase
            .from('itens_compra')
            .update({ quantidade: itemAtualizado.quantidadeAnterior })
            .eq('id', itemAtualizado.id);
          if (cleanupError) cleanupErrors.push(cleanupError.message);
        }
        setErro(
          `Não foi possível salvar a edição: ${getErrorMessage(error)}` +
          (cleanupErrors.length ? ` Falha ao reverter item da nota: ${cleanupErrors.join('; ')}` : '')
        );
      }
    }

    async function inativarRolo() {
      if (!rolo) return;
      if (!confirm(`Inativar o filamento #${rolo.codigo_rolo}? Ele deixará de aparecer no catálogo ativo.`)) return;
      try {
        const { error: roloError } = await supabase
          .from('rolos')
          .update({ ativo: false, situacao: 'Descartado' })
          .eq('id', rolo.id);
        if (roloError) throw roloError;
        await supabase.from('movimentacoes').insert({
          rolo_id: rolo.id,
          tipo: 'Inativacao',
          situacao_anterior: rolo.situacao,
          situacao_nova: 'Descartado',
          observacao: 'Filamento inativado na ficha.',
        });
        router.push('/');
      } catch (error: unknown) {
        setErro(`Não foi possível inativar o filamento: ${getErrorMessage(error)}`);
      }
    }

    async function tentarExcluirProduto() {
      if (!rolo) return;
      const [{ count: rolosVinculados }, { count: movimentacoesVinculadas }] = await Promise.all([
        supabase.from('rolos').select('id', { count: 'exact', head: true }).eq('filamento_id', rolo.filamento_id),
        supabase.from('movimentacoes').select('id', { count: 'exact', head: true })
          .in('rolo_id',
            (await supabase.from('rolos').select('id').eq('filamento_id', rolo.filamento_id)).data?.map((item) => item.id) ?? []
          ),
      ]);
      if ((rolosVinculados ?? 0) > 0 || (movimentacoesVinculadas ?? 0) > 0) {
        alert('O produto não pode ser excluído porque possui filamentos ou movimentações vinculadas. Use a inativação do filamento.');
        return;
      }
      if (!confirm('Excluir este produto definitivamente?')) return;
      const { error } = await supabase.from('filamentos').delete().eq('id', rolo.filamento_id);
      if (error) setErro(getErrorMessage(error));
      else router.push('/');
    }

  // Registro de Empréstimo (RF-24)
  async function handleEmprestar() {
    if (!rolo) return;
    const responsavel = prompt('Nome do responsável pelo empréstimo:')?.trim();
    if (!responsavel) return;
    const obs = prompt('Observação (opcional):') || '';

    setErro('');
    try {
      const { error: emprestimoError } = await supabase.from('emprestimos').insert({
        rolo_id: rolo.id,
        responsavel,
        observacao: obs,
      });
      if (emprestimoError) throw emprestimoError;

      const { error: roloError } = await supabase.from('rolos')
        .update({ situacao: 'Emprestado' })
        .eq('id', rolo.id);
      if (roloError) throw roloError;

      const { error: historyError } = await supabase.from('movimentacoes').insert({
        rolo_id: rolo.id,
        tipo: 'Emprestimo',
        situacao_anterior: rolo.situacao,
        situacao_nova: 'Emprestado',
        observacao: `Emprestado para ${responsavel}. ${obs}`,
      });
      if (historyError) throw historyError;

      setReloadKey((key) => key + 1);
    } catch (error: unknown) {
      setReloadKey((key) => key + 1);
      setErro(`O empréstimo pode não ter sido concluído por completo. Verifique o histórico antes de repetir: ${getErrorMessage(error)}`);
    }
  }

  // Devolução de Empréstimo
  async function handleDevolver() {
    if (!rolo || !emprestimoAtivo) return;
    setErro('');
    try {
      const hoje = new Date();
      const dataDevolucao = [
        hoje.getFullYear(),
        String(hoje.getMonth() + 1).padStart(2, '0'),
        String(hoje.getDate()).padStart(2, '0'),
      ].join('-');
      const { error: emprestimoError } = await supabase
        .from('emprestimos')
        .update({ data_devolucao: dataDevolucao })
        .eq('id', emprestimoAtivo.id);
      if (emprestimoError) throw emprestimoError;

      const { error: roloError } = await supabase.from('rolos')
        .update({ situacao: 'Disponível' })
        .eq('id', rolo.id);
      if (roloError) throw roloError;

      const { error: historyError } = await supabase.from('movimentacoes').insert({
        rolo_id: rolo.id,
        tipo: 'Emprestimo',
        situacao_anterior: 'Emprestado',
        situacao_nova: 'Disponível',
        observacao: `Devolvido por ${emprestimoAtivo.responsavel}`,
      });
      if (historyError) throw historyError;

      setReloadKey((key) => key + 1);
    } catch (error: unknown) {
      setReloadKey((key) => key + 1);
      setErro(`A devolução pode não ter sido concluída por completo. Verifique os registros antes de repetir: ${getErrorMessage(error)}`);
    }
  }

  async function handleExcluirFoto(foto: Fotografia) {
    if (!confirm('Excluir esta fotografia definitivamente?')) return;
    setErro('');
    try {
      await excluirFotografia(foto);
      setReloadKey((key) => key + 1);
    } catch (error: unknown) {
      setErro(`Não foi possível excluir a fotografia: ${getErrorMessage(error)}`);
    }
  }

  // Alterar situação manualmente (Disponível, Em uso, Descartado)
  async function handleMudarSituacao(novaSituacao: SituacaoRolo) {
    if (!rolo) return;
    if (novaSituacao === rolo.situacao) return;
    setErro('');
    try {
      const novoPeso = novaSituacao === 'Vazio' ? 0 : rolo.peso_atual_g;
      const { error: roloError } = await supabase.from('rolos')
        .update({ situacao: novaSituacao, peso_atual_g: novoPeso })
        .eq('id', rolo.id);
      if (roloError) throw roloError;

      const { error: historyError } = await supabase.from('movimentacoes').insert({
        rolo_id: rolo.id,
        tipo: 'Situacao',
        situacao_anterior: rolo.situacao,
        situacao_nova: novaSituacao,
        peso_anterior_g: rolo.peso_atual_g,
        peso_novo_g: novoPeso,
        observacao: 'Alteração manual na ficha',
      });
      if (historyError) throw historyError;

      setReloadKey((key) => key + 1);
    } catch (error: unknown) {
      setReloadKey((key) => key + 1);
      setErro(`Não foi possível alterar a situação por completo. Verifique os registros antes de repetir: ${getErrorMessage(error)}`);
    }
  }

  if (loading) return <p className="p-6 text-slate-600">Carregando ficha...</p>;
  if (!rolo) {
    return (
      <main className="app-page">
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => router.push('/')}
            aria-label="Voltar ao catálogo" title="Voltar ao catálogo"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 hover:text-slate-900">
            <ArrowLeft size={18} aria-hidden="true" />
          </button>
          <h1 className="text-xl font-bold text-slate-900">Ficha do filamento</h1>
        </div>
        <p role="alert" className="text-sm text-red-700">{erro || 'Filamento não encontrado.'}</p>
      </main>
    );
  }

  // Fórmulas da Seção 3.4 e 3.7
  const percentualRestante = rolo.peso_inicial_g > 0
    ? ((rolo.peso_atual_g / rolo.peso_inicial_g) * 100).toFixed(1)
    : '0.0';
  const consumoAcumulado = (rolo.peso_inicial_g - rolo.peso_atual_g).toFixed(1);
  const valorResidual = rolo.valor_unitario !== null && rolo.peso_inicial_g > 0
    ? ((rolo.peso_atual_g / rolo.peso_inicial_g) * rolo.valor_unitario).toFixed(2)
    : null;
  const fotoPrincipalRolo = fotos.find((foto) => foto.categoria === 'Principal - Rolo/Cor');
  const fotosComplementares = fotos.filter((foto) => foto.categoria === 'Complementar');
  const percentualBarra = Math.max(0, Math.min(100, Number(percentualRestante)));
  const statusBadgeClass = {
    'Disponível': 'detail-status-badge--available',
    'Em uso': 'detail-status-badge--use',
    Emprestado: 'detail-status-badge--borrowed',
    Vazio: 'detail-status-badge--empty',
    Descartado: 'detail-status-badge--discarded',
  }[rolo.situacao];

  return (
    <main className="detail-page">
      {erro && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{erro}</p>}

      {/* Cabeçalho da Ficha */}
      <section className="bg-white p-5 rounded-2xl border shadow-sm space-y-4">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
          <div className="flex min-w-0 items-start gap-3">
            <button type="button" onClick={() => router.push('/')}
              aria-label="Voltar ao catálogo" title="Voltar ao catálogo"
              className="mt-1 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 hover:text-slate-900">
              <ArrowLeft size={18} aria-hidden="true" />
            </button>
            <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-mono bg-slate-100 px-2 py-1 rounded text-slate-700">
                Filamento #{rolo.codigo_rolo}
              </span>
              <span className={`detail-status-badge ${statusBadgeClass}`}>{rolo.situacao}</span>
            </div>
            <h1 className="mt-1 break-words text-2xl font-bold text-slate-900">{rolo.filamentos.cor}</h1>
            <p className="break-words text-slate-600">
              {rolo.filamentos.materiais.nome} • {rolo.filamentos.marcas.nome} ({rolo.filamentos.nome_comercial})
            </p>
            <p className="text-sm text-slate-500">Formato: {rolo.filamentos.formato}</p>
            </div>
          </div>

          <div className="grid w-full grid-cols-1 gap-2 sm:w-auto sm:grid-cols-2">
            <button type="button" onClick={() => setModoEdicao((value) => !value)}
              className="detail-button-secondary min-h-[44px] w-full sm:w-auto">
              {modoEdicao ? 'Cancelar edição' : 'Editar ficha'}
            </button>
            <select
              value={rolo.situacao}
              onChange={(e) => {
                if (isSituacaoRolo(e.target.value)) void handleMudarSituacao(e.target.value);
              }}
              disabled={rolo.situacao === 'Emprestado'}
              className="detail-button-secondary min-h-[44px] w-full sm:w-auto"
            >
              <option value="Disponível">Disponível</option>
              <option value="Em uso">Em uso</option>
              <option value="Vazio">Vazio</option>
              <option value="Descartado">Descartado</option>
              {rolo.situacao === 'Emprestado' && <option value="Emprestado">Emprestado</option>}
            </select>

            <button
              onClick={handleAtualizarPeso}
              className="detail-button-primary min-h-[44px] w-full sm:w-auto"
            >
              Pesar filamento
            </button>
          </div>
        </div>

        {/* Indicadores do filamento */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t">
          <div className="min-w-0 p-3 bg-slate-50 rounded-xl">
            <span className="text-xs text-slate-500 block">Peso Atual</span>
            <strong className="text-lg text-slate-900 tabular-nums">{rolo.peso_atual_g}g</strong>
            <span className="text-xs text-slate-500 block tabular-nums">de {rolo.peso_inicial_g}g ({percentualRestante}%)</span>
            <div className="detail-progress mt-2" role="progressbar" aria-label="Peso restante"
              aria-valuemin={0} aria-valuemax={100} aria-valuenow={percentualBarra}>
              <span style={{ width: `${percentualBarra}%` }} />
            </div>
          </div>
          <div className="min-w-0 p-3 bg-slate-50 rounded-xl">
            <span className="text-xs text-slate-500 block">Consumo Acumulado</span>
            <strong className="text-lg text-slate-900 tabular-nums">{consumoAcumulado}g</strong>
          </div>
          <div className="min-w-0 p-3 bg-slate-50 rounded-xl">
            <span className="text-xs text-slate-500 block">Valor Aquisição</span>
            <strong className="text-lg text-slate-900 tabular-nums">
              {rolo.valor_unitario ? `R$ ${Number(rolo.valor_unitario).toFixed(2)}` : '—'}
            </strong>
          </div>
          <div className="min-w-0 p-3 bg-slate-50 rounded-xl">
            <span className="text-xs text-slate-500 block">Valor Residual Est.</span>
            <strong className="text-lg text-emerald-700 tabular-nums">
              {valorResidual ? `R$ ${valorResidual}` : '—'}
            </strong>
          </div>
        </div>

        {/* Controle de Empréstimo */}
        <div className="pt-2 border-t flex flex-col items-stretch justify-between gap-3 sm:flex-row sm:items-center">
          <div className="min-w-0 break-words text-sm text-slate-600">
            <strong>Localização:</strong> {rolo.localizacao || 'Não informada'} •{' '}
            <strong>Fornecedor:</strong> {rolo.fornecedor || '—'}
            {rolo.compras?.numero_nf && ` • NF: ${rolo.compras.numero_nf}`}
            {rolo.compras && ` • Compra: ${new Date(`${rolo.compras.data_aquisicao}T00:00:00`).toLocaleDateString('pt-BR')}`}
          </div>

          {emprestimoAtivo ? (
            <div className="flex flex-col items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 sm:flex-row sm:items-center sm:gap-3">
              <span className="text-xs text-amber-900">
                Emprestado para <strong>{emprestimoAtivo.responsavel}</strong> desde {emprestimoAtivo.data_saida}
              </span>
              <button onClick={handleDevolver} className="detail-button-secondary min-h-[44px] w-full sm:w-auto">
                Registrar Devolução
              </button>
            </div>
          ) : (
            <button onClick={handleEmprestar} className="detail-button-secondary min-h-[44px] w-full sm:w-auto">
              Emprestar filamento
            </button>
          )}
        </div>
      </section>

      {modoEdicao && (
        <section className="bg-white p-5 rounded-2xl border shadow-sm space-y-4">
          <h2>Editar dados do filamento e produto</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="text-xs font-medium text-slate-600">Número da Nota Fiscal
              <input
                list="notas-fiscais-edicao"
                value={editNumeroNota}
                onChange={(event) => setEditNumeroNota(event.target.value)}
                placeholder="Sem vínculo com nota"
                className="mt-1 w-full border rounded-lg p-2 text-sm"
              />
              <datalist id="notas-fiscais-edicao">
                {notasEdicao.map((nota) => (
                  <option key={nota.id} value={nota.numero_nf}>
                    {nota.data_aquisicao}{nota.fornecedor ? ` · ${nota.fornecedor}` : ''}
                  </option>
                ))}
              </datalist>
            </label>
            <label className="text-xs font-medium text-slate-600">Localização
              <input value={editLocalizacao} onChange={(event) => setEditLocalizacao(event.target.value)}
                className="mt-1 w-full border rounded-lg p-2 text-sm" />
            </label>
            <label className="text-xs font-medium text-slate-600">Fornecedor
              <input value={editFornecedor} onChange={(event) => setEditFornecedor(event.target.value)}
                className="mt-1 w-full border rounded-lg p-2 text-sm" />
            </label>
            <label className="text-xs font-medium text-slate-600">Valor unitário
              <input type="number" min="0" step="0.01" value={editValor}
                onChange={(event) => setEditValor(event.target.value)}
                className="mt-1 w-full border rounded-lg p-2 text-sm" />
            </label>
            <label className="text-xs font-medium text-slate-600">Cor
              <input value={editCor} onChange={(event) => setEditCor(event.target.value)}
                className="mt-1 w-full border rounded-lg p-2 text-sm" />
            </label>
            <label className="text-xs font-medium text-slate-600">Nome comercial
              <input value={editNomeComercial} onChange={(event) => setEditNomeComercial(event.target.value)}
                className="mt-1 w-full border rounded-lg p-2 text-sm" />
            </label>
            <label className="text-xs font-medium text-slate-600">Formato
              <select value={editFormato} onChange={(event) =>
                setEditFormato(event.target.value as FormatoFilamento)}
                className="mt-1 w-full border rounded-lg p-2 text-sm">
                <option value="Carretel completo">Carretel completo</option>
                <option value="Refil">Refil</option>
              </select>
            </label>
            <label className="text-xs font-medium text-slate-600">Acabamento
              <input value={editAcabamento} onChange={(event) => setEditAcabamento(event.target.value)}
                className="mt-1 w-full border rounded-lg p-2 text-sm" />
            </label>
            <label className="text-xs font-medium text-slate-600">Material
              <select value={editMaterialId} onChange={(event) => setEditMaterialId(event.target.value)}
                className="mt-1 w-full border rounded-lg p-2 text-sm">
                {materiaisEdicao.map((material) =>
                  <option key={material.id} value={material.id}>{material.nome}</option>)}
              </select>
            </label>
            <label className="text-xs font-medium text-slate-600">Marca
              <select value={editMarcaId} onChange={(event) => setEditMarcaId(event.target.value)}
                className="mt-1 w-full border rounded-lg p-2 text-sm">
                {marcasEdicao.map((marca) =>
                  <option key={marca.id} value={marca.id}>{marca.nome}</option>)}
              </select>
            </label>
            <label className="text-xs font-medium text-slate-600">Diâmetro (mm)
              <input type="number" min="0.01" step="0.01" value={editDiametro}
                onChange={(event) => setEditDiametro(event.target.value)}
                className="mt-1 w-full border rounded-lg p-2 text-sm" />
            </label>
            <label className="text-xs font-medium text-slate-600">Peso nominal (g)
              <input type="number" min="0.01" step="0.01" value={editPesoNominal}
                onChange={(event) => setEditPesoNominal(event.target.value)}
                className="mt-1 w-full border rounded-lg p-2 text-sm" />
            </label>
          </div>
          <label className="block text-xs font-medium text-slate-600">Descrição do produto
            <textarea rows={2} value={editDescricao} onChange={(event) => setEditDescricao(event.target.value)}
              className="mt-1 w-full border rounded-lg p-2 text-sm" />
          </label>
          <label className="block text-xs font-medium text-slate-600">Observações do filamento
            <textarea rows={2} value={editObservacoes} onChange={(event) => setEditObservacoes(event.target.value)}
              className="mt-1 w-full border rounded-lg p-2 text-sm" />
          </label>
          <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap">
            <button type="button" onClick={() => void salvarEdicao()}
              className="min-h-[44px] w-full rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white sm:w-auto">Salvar alterações</button>
            <button type="button" onClick={() => void inativarRolo()}
              className="min-h-[44px] w-full rounded-lg border border-red-200 px-4 py-2 text-sm font-medium text-red-700 sm:w-auto">Inativar filamento</button>
            <button type="button" onClick={() => void tentarExcluirProduto()}
              className="min-h-[44px] w-full rounded-lg border px-4 py-2 text-sm font-medium sm:w-auto">Excluir produto</button>
          </div>
        </section>
      )}

      {/* Perfis de Impressão Compatíveis */}
      <section className="bg-white p-5 rounded-2xl border shadow-sm space-y-3">
        <h2 className="font-bold text-slate-900">Perfis de Impressão Compatíveis ({rolo.filamentos.materiais.nome})</h2>
        {perfisCompativeis.length === 0 ? (
          <p className="text-sm text-slate-500">Nenhum perfil cadastrado para este material ainda.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {perfisCompativeis.map((p) => (
              <div key={p.id} className="p-3 border rounded-xl bg-slate-50">
                <strong className="text-sm text-slate-900">{p.nome_perfil}</strong>
                <p className="text-xs text-slate-600 mt-0.5">
                  Bico: {p.bico_mm} mm
                  {p.temp_bico !== null && ` • Bico: ${p.temp_bico}°C`}
                  {p.temp_mesa !== null && ` • Mesa: ${p.temp_mesa}°C`}
                  {p.velocidade_mms !== null && ` • Velocidade: ${p.velocidade_mms} mm/s`}
                </p>
                <p className="text-xs text-slate-600">
                  {p.ventilacao_percent !== null && `Ventilação: ${p.ventilacao_percent}% • `}
                  {p.retracao_distancia_mm !== null && `Retração: ${p.retracao_distancia_mm} mm`}
                  {p.retracao_velocidade_mms !== null && ` / ${p.retracao_velocidade_mms} mm/s`}
                </p>
                {p.secagem_info && <p className="text-xs text-slate-600">Secagem: {p.secagem_info}</p>}
                {p.observacoes && <p className="text-xs text-slate-600">{p.observacoes}</p>}
                {p.linha_comercial && <p className="text-xs text-slate-600">Linha: {p.linha_comercial}</p>}
                {p.anexo_url && <a href={p.anexo_url} target="_blank" rel="noreferrer"
                  className="text-xs text-blue-700 underline">Abrir anexo de referência</a>}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Galeria e Upload de Fotos do Rolo */}
      <section className="bg-white p-5 rounded-2xl border shadow-sm space-y-4">
        <h2 className="font-bold text-slate-900">Fotografias do filamento</h2>
        <div className="space-y-4">
          <h3 className="text-sm font-semibold text-slate-800">Foto principal do filamento</h3>
          {fotoPrincipalRolo ? (
            <article className="max-w-xl border rounded-xl overflow-hidden">
              <a href={fotoPrincipalRolo.url} target="_blank" rel="noreferrer" className="block">
                <Image src={fotoPrincipalRolo.url}
                  alt={fotoPrincipalRolo.descricao || fotoPrincipalRolo.categoria}
                  width={640} height={260} unoptimized className="w-full h-52 object-cover" />
              </a>
              <div className="p-3 bg-slate-50 flex justify-between items-start gap-2">
                <div className="min-w-0 break-words">
                  <span className="text-xs font-semibold text-slate-700 block">{fotoPrincipalRolo.categoria}</span>
                  {fotoPrincipalRolo.descricao && <span className="text-xs text-slate-500">{fotoPrincipalRolo.descricao}</span>}
                </div>
                <button type="button" onClick={() => handleExcluirFoto(fotoPrincipalRolo)}
                  className="min-h-[44px] shrink-0 rounded border border-red-200 px-2 py-1 text-xs text-red-700">
                  Excluir
                </button>
              </div>
            </article>
          ) : (
            <div className="border border-dashed rounded-xl h-52 flex items-center justify-center text-sm text-slate-400">
              Foto principal do filamento ainda não enviada
            </div>
          )}

          <h3 className="text-sm font-semibold text-slate-800">Fotos complementares</h3>
          {fotosComplementares.length === 0 ? (
            <p className="text-sm text-slate-500">Nenhuma fotografia complementar.</p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {fotosComplementares.map((foto) => (
                <article key={foto.id} className="border rounded-xl overflow-hidden">
                  <a href={foto.url} target="_blank" rel="noreferrer" className="block">
                    <Image src={foto.url} alt={foto.descricao || foto.categoria} width={320} height={128}
                      unoptimized className="w-full h-32 object-cover" />
                  </a>
                  <div className="p-2 bg-slate-50">
                    {foto.descricao && <span className="text-[11px] text-slate-500 truncate block">{foto.descricao}</span>}
                    <button type="button" onClick={() => handleExcluirFoto(foto)}
                      className="mt-1 text-xs text-red-700">Excluir</button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
        <div className="border-t border-slate-100 pt-4">
          <h3 className="mb-3 text-sm font-semibold text-slate-800">Adicionar fotografia</h3>
          <UploadFotoForm
            roloId={rolo.id}
            onSucesso={() => setReloadKey((key) => key + 1)}
          />
        </div>
      </section>

      {/* Histórico Imutável de Movimentações (RF-20 / RF-26) */}
      <section className="bg-white p-5 rounded-2xl border shadow-sm space-y-3">
        <h2 className="font-bold text-slate-900">Histórico de Pesagens e Movimentações</h2>
        <div className="divide-y divide-slate-100 text-sm">
          {historico.map((item) => {
            const EventoIcone = item.tipo === 'Pesagem' || item.tipo === 'Ajuste'
              ? Scale
              : item.tipo === 'Situacao' ? ArrowRightLeft : Activity;
            const deltaPeso = item.peso_novo_g !== null && item.peso_anterior_g !== null
              ? item.peso_novo_g - item.peso_anterior_g
              : null;
            const deltaFormatado = deltaPeso === null
              ? null
              : `${deltaPeso > 0 ? '+' : ''}${Number(deltaPeso.toFixed(2)).toLocaleString('pt-BR')}g`;
            return (
              <div key={item.id} className="flex flex-col justify-between gap-3 py-3 sm:flex-row sm:items-center">
                <div className="flex min-w-0 items-start gap-3">
                  <span className="detail-history__icon"><EventoIcone size={16} aria-hidden="true" /></span>
                  <div className="min-w-0 break-words">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-800">{item.tipo}</span>
                      {deltaFormatado && <span className="detail-history__delta">{deltaFormatado}</span>}
                    </div>
                    {item.peso_novo_g !== null && (
                      <span className="text-slate-600 tabular-nums">
                        {item.peso_anterior_g ?? '—'}g → <strong>{item.peso_novo_g}g</strong>
                      </span>
                    )}
                    {item.situacao_anterior !== item.situacao_nova && (
                      <span className="block text-slate-600">
                        {item.situacao_anterior} → <strong>{item.situacao_nova}</strong>
                      </span>
                    )}
                    {item.observacao && <p className="mt-1 text-xs text-slate-500">{item.observacao}</p>}
                  </div>
                </div>
                <time dateTime={item.criado_em} className="text-xs text-slate-400 sm:shrink-0 sm:text-right">
                  {new Date(item.criado_em).toLocaleString('pt-BR')}
                </time>
              </div>
            );
          })}
        </div>
      </section>
      <ModalPesagem
        aberto={modalPesagem}
        pesoAtual={rolo.peso_atual_g}
        situacaoAtual={rolo.situacao}
        titulo={`Pesar filamento #${rolo.codigo_rolo}`}
        onFechar={() => setModalPesagem(false)}
        onConfirmar={(dados) => void confirmarPesagemModal(dados)}
      />
    </main>
  );
}