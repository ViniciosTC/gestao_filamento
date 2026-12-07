'use client';

import { useEffect, useId, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useRouter } from 'next/navigation';
import { getErrorMessage, SituacaoRolo } from '@/lib/domain';
import type { FormatoFilamento } from '@/lib/domain';
import Link from 'next/link';
import { ArrowLeft, Paperclip } from 'lucide-react';

interface ItemCompra {
  materialId: string;
  marcaNome: string;
  nomeComercial: string;
  cor: string;
  formato: FormatoFilamento;
  situacao: SituacaoRolo;
  acabamento: string;
  diametro: number;
  pesoNominal: number;
  quantidadeRolos: number;
  pesoInicial: number;
  pesoAtual: number;
  valorUnitario: string;
  observacoes: string;
  localizacao: string;
  fornecedor: string;
}

interface NotaExistente {
  id: string;
  numero_nf: string;
  data_aquisicao: string;
  fornecedor: string | null;
}

const itemInicial = (): ItemCompra => ({
  materialId: '',
  marcaNome: '',
  nomeComercial: '',
  cor: '',
  formato: 'Carretel completo',
  situacao: 'Disponível',
  acabamento: '',
  diametro: 1.75,
  pesoNominal: 1000,
  quantidadeRolos: 1,
  pesoInicial: 1000,
  pesoAtual: 1000,
  valorUnitario: '',
  observacoes: '',
  localizacao: '',
  fornecedor: '',
});

export default function NovoFilamentoPage() {
  const router = useRouter();
  const comprovanteInputId = useId();
  const [modoCadastro, setModoCadastro] = useState<'compra' | 'avulso'>('compra');
  const [materiais, setMateriais] = useState<{ id: string; nome: string }[]>([]);
  const [notasExistentes, setNotasExistentes] = useState<NotaExistente[]>([]);
  const [itens, setItens] = useState<ItemCompra[]>([itemInicial()]);
  const [dataCompra, setDataCompra] = useState('');
  const [numeroNota, setNumeroNota] = useState('');
  const [numeroNotaAvulsa, setNumeroNotaAvulsa] = useState('');
  const [valorTotalCompra, setValorTotalCompra] = useState('');
  const [frete, setFrete] = useState('');
  const [fornecedorCompra, setFornecedorCompra] = useState('');
  const [observacoesCompra, setObservacoesCompra] = useState('');
  const [comprovante, setComprovante] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [erro, setErro] = useState('');

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [materiaisResult, comprasResult] = await Promise.all([
          supabase.from('materiais').select('id, nome').order('nome'),
          supabase.from('compras')
            .select('id, numero_nf, data_aquisicao, fornecedor')
            .not('numero_nf', 'is', null)
            .order('data_aquisicao', { ascending: false }),
        ]);
        if (!active) return;
        if (materiaisResult.error) throw materiaisResult.error;
        if (comprasResult.error) throw comprasResult.error;
        const rows = materiaisResult.data ?? [];
        setNotasExistentes((comprasResult.data ?? []).filter(
          (compra): compra is NotaExistente => Boolean(compra.numero_nf)
        ));
        setMateriais(rows);
        setItens((atuais) => atuais.map((item, index) =>
          index === 0 && !item.materialId ? { ...item, materialId: rows[0]?.id ?? '' } : item
        ));
      } catch (error: unknown) {
        if (active) setErro(getErrorMessage(error));
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  function atualizarItem<K extends keyof ItemCompra>(index: number, campo: K, valor: ItemCompra[K]) {
    setItens((atuais) => atuais.map((item, itemIndex) => {
      if (itemIndex !== index) return item;
      const atualizado = { ...item, [campo]: valor };
      if (campo === 'pesoInicial' && item.pesoAtual === item.pesoInicial) {
        atualizado.pesoAtual = Number(valor);
      }
      if (campo === 'pesoAtual' || campo === 'pesoInicial') {
        atualizado.situacao = atualizado.pesoAtual === 0
          ? 'Vazio'
          : atualizado.pesoAtual < atualizado.pesoInicial
            ? 'Em uso'
            : item.situacao === 'Vazio' || item.situacao === 'Em uso'
              ? 'Disponível'
              : item.situacao;
      }
      if (campo === 'situacao') {
        atualizado.situacao = valor === 'Vazio' || item.pesoAtual === 0
          ? 'Vazio'
          : item.pesoAtual < item.pesoInicial
            ? 'Em uso'
            : valor as SituacaoRolo;
        if (atualizado.situacao === 'Vazio') atualizado.pesoAtual = 0;
      }
      return atualizado;
    }));
  }

  async function salvarCompraAnexo() {
    if (!comprovante) return null;
    const extensao = comprovante.name.split('.').pop()?.toLowerCase() || 'pdf';
    const caminho = `notas-fiscais/${Date.now()}-${Math.random().toString(36).slice(2)}.${extensao}`;
    const { error } = await supabase.storage.from('filamentos-fotos').upload(caminho, comprovante);
    if (error) throw error;
    return supabase.storage.from('filamentos-fotos').getPublicUrl(caminho).data.publicUrl;
  }

  async function handleSalvar(e: React.FormEvent) {
    e.preventDefault();
    setErro('');

    for (const item of itens) {
      if (!item.materialId || !item.marcaNome.trim() || !item.nomeComercial.trim() ||
        !item.cor.trim() || !Number.isInteger(item.quantidadeRolos) ||
        item.quantidadeRolos < 1 || !Number.isFinite(item.pesoInicial) ||
        item.pesoInicial <= 0 || !Number.isFinite(item.pesoNominal) ||
        item.pesoNominal <= 0 || !Number.isFinite(item.diametro) || item.diametro <= 0 ||
        !Number.isFinite(item.pesoAtual) || item.pesoAtual < 0 ||
        item.pesoAtual > item.pesoInicial) {
        setErro('Confira material, marca, linha, cor, quantidade, diâmetro e pesos dos filamentos.');
        return;
      }
    }

    const valoresUnitariosCompletos = itens.length > 0 &&
      itens.every((item) => item.valorUnitario.trim() !== '');
    const totalItens = valoresUnitariosCompletos
      ? itens.reduce(
        (total, item) => total + Number(item.valorUnitario) * item.quantidadeRolos,
        0
      )
      : null;
    const totalCompra = valorTotalCompra.trim()
      ? Number(valorTotalCompra)
      : totalItens;
    const valorFrete = frete.trim() ? Number(frete) : null;
    const temCompra = modoCadastro === 'compra';
    if (temCompra && (!dataCompra || !numeroNota.trim())) {
      setErro('Informe o número da nota fiscal e a data da compra.');
      return;
    }
    if (
      (totalCompra !== null && (!Number.isFinite(totalCompra) || totalCompra < 0)) ||
      (valorFrete !== null && (!Number.isFinite(valorFrete) || valorFrete < 0))
    ) {
      setErro('Frete e valor total da compra devem ser não negativos.');
      return;
    }

    setLoading(true);
    let compraId: string | null = null;
    const filamentosCriados: string[] = [];
    const rolosCriados: string[] = [];
    let itemAvulsoCriadoId: string | null = null;
    let itemAvulsoAtualizado: { id: string; quantidadeAnterior: number } | null = null;
    try {
      const anexoUrl = temCompra ? await salvarCompraAnexo() : null;
      if (temCompra) {
        const { data: compra, error } = await supabase.from('compras').insert({
          numero_nf: numeroNota.trim() || null,
          data_aquisicao: dataCompra,
          fornecedor: fornecedorCompra.trim() || null,
          frete: valorFrete,
          valor_total: totalCompra,
          observacoes: observacoesCompra.trim() || null,
          anexo_url: anexoUrl,
        }).select('id').single();
        if (error) throw error;
        compraId = compra.id;
      } else if (numeroNotaAvulsa.trim()) {
        const { data: comprasEncontradas, error } = await supabase
          .from('compras')
          .select('id, numero_nf')
          .eq('numero_nf', numeroNotaAvulsa.trim())
          .limit(2);
        if (error) throw error;
        if (comprasEncontradas?.length !== 1) {
          throw new Error(
            comprasEncontradas?.length
              ? 'Há mais de uma nota com esse número. Corrija os registros antes de vincular o filamento.'
              : 'Não foi encontrada uma nota fiscal com esse número.'
          );
        }
        compraId = comprasEncontradas[0].id;
      }

      for (const item of itens) {
        const { data: marcaExistente, error: marcaBuscaError } = await supabase
          .from('marcas').select('id').ilike('nome', item.marcaNome.trim()).maybeSingle();
        if (marcaBuscaError) throw marcaBuscaError;
        let marcaId = marcaExistente?.id;
        if (!marcaId) {
          const { data: marcaCriada, error } = await supabase
            .from('marcas').insert({ nome: item.marcaNome.trim() }).select('id').single();
          if (error) throw error;
          marcaId = marcaCriada.id;
        }

        const { data: filamentoExistente, error: filamentoBuscaError } = await supabase
          .from('filamentos')
          .select('id')
          .eq('material_id', item.materialId)
          .eq('marca_id', marcaId)
          .ilike('cor', item.cor.trim())
          .ilike('nome_comercial', item.nomeComercial.trim())
          .eq('formato', item.formato)
          .maybeSingle();
        if (filamentoBuscaError) throw filamentoBuscaError;

        let filamentoId = filamentoExistente?.id;
        if (!filamentoId) {
          const { data: filamentoCriado, error } = await supabase.from('filamentos').insert({
            material_id: item.materialId,
            marca_id: marcaId,
            nome_comercial: item.nomeComercial.trim(),
            cor: item.cor.trim(),
            formato: item.formato,
            acabamento: item.acabamento.trim() || null,
            diametro: item.diametro,
            peso_nominal_g: item.pesoNominal,
          }).select('id').single();
          if (error) throw error;
          filamentoId = filamentoCriado.id;
          filamentosCriados.push(filamentoId);
        }

        const valorUnitario = item.valorUnitario.trim() ? Number(item.valorUnitario) : null;
        if (valorUnitario !== null && (!Number.isFinite(valorUnitario) || valorUnitario < 0)) {
          throw new Error('Informe valores unitários não negativos.');
        }

        let itemCompraId: string | null = null;
        if (compraId) {
          if (temCompra) {
            const { data: itemCompra, error: itemError } = await supabase
              .from('itens_compra')
              .insert({
                compra_id: compraId,
                filamento_id: filamentoId,
                quantidade: item.quantidadeRolos,
                peso_inicial_g: item.pesoInicial,
                valor_unitario: valorUnitario,
              })
              .select('id')
              .single();
            if (itemError) throw itemError;
            itemCompraId = itemCompra.id;
          } else {
            const { data: itensExistentes, error: itensError } = await supabase
              .from('itens_compra')
              .select('id, quantidade, peso_inicial_g, valor_unitario')
              .eq('compra_id', compraId)
              .eq('filamento_id', filamentoId)
              .order('criado_em');
            if (itensError) throw itensError;

            const exatos = (itensExistentes ?? []).filter((existente) =>
              Number(existente.peso_inicial_g) === item.pesoInicial &&
              (existente.valor_unitario === null
                ? valorUnitario === null
                : Number(existente.valor_unitario) === valorUnitario)
            );
            const itemExistente = exatos[0] ??
              ((itensExistentes ?? []).length === 1 ? itensExistentes?.[0] : undefined);

            if (itemExistente) {
              const { error: atualizarItemError } = await supabase
                .from('itens_compra')
                .update({ quantidade: itemExistente.quantidade + 1 })
                .eq('id', itemExistente.id);
              if (atualizarItemError) throw atualizarItemError;
              itemAvulsoAtualizado = {
                id: itemExistente.id,
                quantidadeAnterior: itemExistente.quantidade,
              };
              itemCompraId = itemExistente.id;
            } else {
              const { data: itemCriado, error: criarItemError } = await supabase
                .from('itens_compra')
                .insert({
                  compra_id: compraId,
                  filamento_id: filamentoId,
                  quantidade: 1,
                  peso_inicial_g: item.pesoInicial,
                  valor_unitario: valorUnitario,
                })
                .select('id')
                .single();
              if (criarItemError) throw criarItemError;
              itemCompraId = itemCriado.id;
              itemAvulsoCriadoId = itemCriado.id;
            }
          }
        }

        const rolos = Array.from({ length: item.quantidadeRolos }).map(() => ({
          filamento_id: filamentoId,
          compra_id: compraId,
          item_compra_id: itemCompraId,
          numero_nf: compraId
            ? temCompra ? numeroNota.trim() : numeroNotaAvulsa.trim()
            : null,
          peso_inicial_g: item.pesoInicial,
          peso_atual_g: item.pesoAtual,
          valor_unitario: valorUnitario,
          data_compra: temCompra ? dataCompra : null,
          fornecedor: item.fornecedor.trim() || fornecedorCompra.trim() || null,
          localizacao: item.localizacao.trim() || null,
          observacoes: item.observacoes.trim() || null,
          situacao: item.pesoAtual === 0 ? 'Vazio' : item.situacao,
        }));
        const { data: rolosInseridos, error: rolosError } = await supabase
          .from('rolos').insert(rolos).select('id');
        if (rolosError) throw rolosError;
        rolosCriados.push(...(rolosInseridos ?? []).map((rolo) => rolo.id));
      }
      router.push('/');
    } catch (error: unknown) {
      const cleanupErrors: string[] = [];
      if (rolosCriados.length) {
        const { error: cleanupError } = await supabase.from('rolos').delete().in('id', rolosCriados);
        if (cleanupError) cleanupErrors.push(cleanupError.message);
      }
      if (temCompra && compraId) {
        const { error: cleanupItensError } = await supabase
          .from('itens_compra').delete().eq('compra_id', compraId);
        if (cleanupItensError) cleanupErrors.push(cleanupItensError.message);
        const { error: cleanupCompraError } = await supabase.from('compras').delete().eq('id', compraId);
        if (cleanupCompraError) cleanupErrors.push(cleanupCompraError.message);
      } else {
        if (itemAvulsoCriadoId) {
          const { error: cleanupError } = await supabase
            .from('itens_compra').delete().eq('id', itemAvulsoCriadoId);
          if (cleanupError) cleanupErrors.push(cleanupError.message);
        }
        if (itemAvulsoAtualizado) {
          const { error: cleanupError } = await supabase
            .from('itens_compra')
            .update({ quantidade: itemAvulsoAtualizado.quantidadeAnterior })
            .eq('id', itemAvulsoAtualizado.id);
          if (cleanupError) cleanupErrors.push(cleanupError.message);
        }
      }
      if (filamentosCriados.length) {
        const { error: cleanupError } = await supabase
          .from('filamentos').delete().in('id', filamentosCriados);
        if (cleanupError) cleanupErrors.push(cleanupError.message);
      }
      setErro(
        `Não foi possível concluir o cadastro: ${getErrorMessage(error)}` +
        (cleanupErrors.length ? ` Falha ao reverter dados: ${cleanupErrors.join('; ')}` : '')
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="form-page">
      <header className="mb-6 flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs sm:p-5">
        <Link href="/" aria-label="Voltar ao catálogo" title="Voltar ao catálogo"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 hover:text-slate-900">
          <ArrowLeft size={18} aria-hidden="true" />
        </Link>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Novo filamento</h1>
      </header>
      <form onSubmit={handleSalvar} className="space-y-4 bg-white p-5 rounded-2xl border shadow-sm">
        {erro && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{erro}</p>}

        <div className="segmented-control" role="group" aria-label="Modo de cadastro">
          <button type="button" onClick={() => setModoCadastro('compra')}
            aria-pressed={modoCadastro === 'compra'}
            className="w-full">
            Nota Fiscal
          </button>
          <button type="button" onClick={() => {
            setModoCadastro('avulso');
            setDataCompra('');
            setNumeroNota('');
            setFornecedorCompra('');
            setValorTotalCompra('');
            setFrete('');
            setObservacoesCompra('');
            setComprovante(null);
            setNumeroNotaAvulsa('');
            setItens((atuais) => atuais.slice(0, 1).map((item) => ({
              ...item,
              quantidadeRolos: 1,
            })));
          }}
            aria-pressed={modoCadastro === 'avulso'}
            className="w-full">
            Filamento Avulso
          </button>
        </div>

        {modoCadastro === 'compra' ? (
          <>
        <h2 className="font-semibold text-slate-800 border-b pb-2">Nota fiscal e compra</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="text-xs font-medium text-slate-600">Número da NF *
            <input required value={numeroNota} onChange={(e) => setNumeroNota(e.target.value)} className="mt-1 w-full border rounded-lg p-2 text-sm" />
          </label>
          <label className="text-xs font-medium text-slate-600">Data da compra *
            <input type="date" required value={dataCompra} onChange={(e) => setDataCompra(e.target.value)} className="mt-1 w-full border rounded-lg p-2 text-sm" />
          </label>
          <label className="text-xs font-medium text-slate-600">Valor total
            <input type="number" min="0" step="0.01" value={valorTotalCompra} onChange={(e) => setValorTotalCompra(e.target.value)} className="mt-1 w-full border rounded-lg p-2 text-sm" />
          </label>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="text-xs font-medium text-slate-600">Fornecedor da compra
            <input value={fornecedorCompra} onChange={(e) => setFornecedorCompra(e.target.value)} className="mt-1 w-full border rounded-lg p-2 text-sm" />
          </label>
          <div>
            <span className="block text-xs font-medium text-slate-600">Comprovante / nota fiscal</span>
            <input id={comprovanteInputId} type="file" accept=".pdf,image/*"
              onChange={(e) => setComprovante(e.target.files?.[0] ?? null)}
              className="file-upload__input" />
            <label htmlFor={comprovanteInputId} className="file-upload mt-1">
              <Paperclip size={17} aria-hidden="true" />
              <span className="file-upload__name">
                {comprovante?.name || 'Anexar PDF/imagem'}
              </span>
            </label>
          </div>
        </div>
        <label className="block text-xs font-medium text-slate-600">Frete
          <input type="number" min="0" step="0.01" value={frete} onChange={(e) => setFrete(e.target.value)} className="mt-1 w-full border rounded-lg p-2 text-sm" />
        </label>
        <label className="block text-xs font-medium text-slate-600">Observações da compra
          <textarea value={observacoesCompra} onChange={(e) => setObservacoesCompra(e.target.value)} rows={2} className="mt-1 w-full border rounded-lg p-2 text-sm" />
        </label>
          </>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <p className="text-sm text-slate-600 sm:col-span-2">
              Cadastre uma unidade física; o vínculo com uma nota fiscal existente é opcional.
            </p>
            <label className="text-xs font-medium text-slate-600">Número da Nota Fiscal
              <input
                list="notas-fiscais-existentes"
                value={numeroNotaAvulsa}
                onChange={(event) => setNumeroNotaAvulsa(event.target.value)}
                placeholder="Informe ou selecione uma NF"
                className="mt-1 w-full border rounded-lg p-2 text-sm"
              />
              <datalist id="notas-fiscais-existentes">
                {notasExistentes.map((nota) => (
                  <option key={nota.id} value={nota.numero_nf}>
                    {nota.data_aquisicao}{nota.fornecedor ? ` · ${nota.fornecedor}` : ''}
                  </option>
                ))}
              </datalist>
            </label>
          </div>
        )}

        <h2 className="font-semibold text-slate-800 border-b pb-2">
          {modoCadastro === 'compra' ? 'Produtos da nota fiscal' : 'Dados do filamento avulso'}
        </h2>
        {itens.map((item, index) => (
          <fieldset key={index} className="border rounded-xl p-4 space-y-3">
            <legend className="px-2 text-sm font-semibold text-slate-700">
              {modoCadastro === 'compra' ? `Produto ${index + 1}` : 'Filamento avulso'}
            </legend>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="block text-xs font-medium text-slate-600">Material *</label>
                <select value={item.materialId} onChange={(e) => atualizarItem(index, 'materialId', e.target.value)} required className="mt-1 w-full border rounded-lg p-2 text-sm">
                  {materiais.map((material) => <option key={material.id} value={material.id}>{material.nome}</option>)}
                </select>
                <button type="button" onClick={() => {
                  const nome = window.prompt('Nome do novo material:');
                  if (nome?.trim()) {
                    void supabase.from('materiais').insert({ nome: nome.trim() }).select('id, nome').single()
                      .then(({ data, error }) => {
                        if (error) { setErro(getErrorMessage(error)); return; }
                        setMateriais((atuais) => [...atuais, data].sort((a, b) => a.nome.localeCompare(b.nome)));
                        atualizarItem(index, 'materialId', data.id);
                      });
                  }
                }} className="mt-2 text-xs text-blue-700">+ Novo Material</button>
              </div>
              <label className="text-xs font-medium text-slate-600">Marca *
                <input required value={item.marcaNome} onChange={(e) => atualizarItem(index, 'marcaNome', e.target.value)} className="mt-1 w-full border rounded-lg p-2 text-sm" />
              </label>
              <label className="text-xs font-medium text-slate-600">Linha comercial *
                <input required value={item.nomeComercial} onChange={(e) => atualizarItem(index, 'nomeComercial', e.target.value)} className="mt-1 w-full border rounded-lg p-2 text-sm" />
              </label>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <label className="text-xs font-medium text-slate-600">Cor *
                <input required value={item.cor} onChange={(e) => atualizarItem(index, 'cor', e.target.value)} className="mt-1 w-full border rounded-lg p-2 text-sm" />
              </label>
              <label className="text-xs font-medium text-slate-600">Formato
                <select value={item.formato}
                  onChange={(event) => atualizarItem(index, 'formato', event.target.value as FormatoFilamento)}
                  className="mt-1 w-full border rounded-lg p-2 text-sm">
                  <option value="Carretel completo">Carretel completo</option>
                  <option value="Refil">Refil</option>
                </select>
              </label>
              <label className="text-xs font-medium text-slate-600">Quantidade de filamentos
                <input type="number" min="1" step="1" value={modoCadastro === 'avulso' ? 1 : item.quantidadeRolos}
                  disabled={modoCadastro === 'avulso'}
                  onChange={(e) => atualizarItem(index, 'quantidadeRolos', Number(e.target.value))}
                  className="mt-1 w-full border rounded-lg p-2 text-sm" />
              </label>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <label className="text-xs font-medium text-slate-600">Peso nominal g
                <input type="number" min="0.01" step="0.01" value={item.pesoNominal} onChange={(e) => atualizarItem(index, 'pesoNominal', Number(e.target.value))} className="mt-1 w-full border rounded-lg p-2 text-sm" />
              </label>
              <label className="text-xs font-medium text-slate-600">Peso inicial g
                <input type="number" min="0.01" step="0.01" value={item.pesoInicial} onChange={(e) => atualizarItem(index, 'pesoInicial', Number(e.target.value))} className="mt-1 w-full border rounded-lg p-2 text-sm" />
              </label>
              <label className="text-xs font-medium text-slate-600">Peso atual g
                <input type="number" min="0" max={item.pesoInicial} step="0.01" value={item.pesoAtual}
                  onChange={(e) => atualizarItem(index, 'pesoAtual', Number(e.target.value))}
                  className="mt-1 w-full border rounded-lg p-2 text-sm" />
              </label>
              <label className="text-xs font-medium text-slate-600">Situação
                <select value={item.situacao}
                  onChange={(event) => atualizarItem(index, 'situacao', event.target.value as SituacaoRolo)}
                  className="mt-1 w-full border rounded-lg p-2 text-sm">
                  <option value="Disponível">Disponível</option>
                  <option value="Em uso">Em uso</option>
                  <option value="Vazio">Vazio</option>
                </select>
              </label>
              <label className="text-xs font-medium text-slate-600">Valor unitário
                <input type="number" min="0" step="0.01" value={item.valorUnitario} onChange={(e) => atualizarItem(index, 'valorUnitario', e.target.value)} className="mt-1 w-full border rounded-lg p-2 text-sm" />
              </label>
              <label className="text-xs font-medium text-slate-600">Fornecedor
                <input value={item.fornecedor} onChange={(e) => atualizarItem(index, 'fornecedor', e.target.value)} className="mt-1 w-full border rounded-lg p-2 text-sm" />
              </label>
            </div>
            <details className="form-extra-details">
              <summary>Detalhes adicionais (opcional)</summary>
              <div className="form-extra-details__content grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <label className="text-xs font-medium text-slate-600">Acabamento
                  <input value={item.acabamento} onChange={(e) => atualizarItem(index, 'acabamento', e.target.value)} className="mt-1 w-full border rounded-lg p-2 text-sm" />
                </label>
                <label className="text-xs font-medium text-slate-600">Diâmetro (mm)
                  <input type="number" min="0.01" step="0.01" value={item.diametro} onChange={(e) => atualizarItem(index, 'diametro', Number(e.target.value))} className="mt-1 w-full border rounded-lg p-2 text-sm" />
                </label>
                <label className="text-xs font-medium text-slate-600">Localização
                  <input value={item.localizacao} onChange={(e) => atualizarItem(index, 'localizacao', e.target.value)} className="mt-1 w-full border rounded-lg p-2 text-sm" />
                </label>
                <label className="text-xs font-medium text-slate-600 sm:col-span-2 lg:col-span-3">Observações específicas
                  <textarea value={item.observacoes} onChange={(e) => atualizarItem(index, 'observacoes', e.target.value)} rows={2} className="mt-1 w-full border rounded-lg p-2 text-sm" />
                </label>
              </div>
            </details>
            {modoCadastro === 'compra' && itens.length > 1 && (
              <button type="button" onClick={() => setItens((atuais) => atuais.filter((_, itemIndex) => itemIndex !== index))} className="min-h-[44px] text-xs text-red-700">
                Remover item
              </button>
            )}
          </fieldset>
        ))}
        {modoCadastro === 'compra' && (
          <button type="button" onClick={() => setItens((atuais) => [...atuais, { ...itemInicial(), materialId: materiais[0]?.id ?? '' }])} className="min-h-[44px] w-full border px-3 py-2 rounded-lg text-sm sm:w-auto">
            + Adicionar produto
          </button>
        )}
        <button type="submit" disabled={loading || materiais.length === 0} className="min-h-[44px] w-full bg-slate-900 text-white py-2.5 rounded-lg font-medium disabled:opacity-50">
          {loading ? 'Salvando...' : modoCadastro === 'compra' ? 'Salvar Nota Fiscal e cadastrar filamentos' : 'Cadastrar filamento avulso'}
        </button>
      </form>
    </main>
  );
}
