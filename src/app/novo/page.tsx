'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useRouter } from 'next/navigation';
import { getErrorMessage } from '@/lib/domain';

interface ItemCompra {
  materialId: string;
  marcaNome: string;
  nomeComercial: string;
  cor: string;
  acabamento: string;
  diametro: number;
  pesoNominal: number;
  quantidadeRolos: number;
  pesoInicial: number;
  valorUnitario: string;
  observacoes: string;
  localizacao: string;
  fornecedor: string;
}

const itemInicial = (): ItemCompra => ({
  materialId: '',
  marcaNome: '',
  nomeComercial: '',
  cor: '',
  acabamento: '',
  diametro: 1.75,
  pesoNominal: 1000,
  quantidadeRolos: 1,
  pesoInicial: 1000,
  valorUnitario: '',
  observacoes: '',
  localizacao: '',
  fornecedor: '',
});

export default function NovoFilamentoPage() {
  const router = useRouter();
  const [modoCadastro, setModoCadastro] = useState<'compra' | 'avulso'>('compra');
  const [materiais, setMateriais] = useState<{ id: string; nome: string }[]>([]);
  const [itens, setItens] = useState<ItemCompra[]>([itemInicial()]);
  const [dataCompra, setDataCompra] = useState('');
  const [numeroNota, setNumeroNota] = useState('');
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
        const { data, error } = await supabase
          .from('materiais')
          .select('id, nome')
          .order('nome');
        if (!active) return;
        if (error) throw error;
        const rows = data ?? [];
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

  function atualizarItem(index: number, campo: keyof ItemCompra, valor: string | number) {
    setItens((atuais) => atuais.map((item, itemIndex) =>
      itemIndex === index ? { ...item, [campo]: valor } : item
    ));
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
        item.pesoNominal <= 0 || !Number.isFinite(item.diametro) || item.diametro <= 0) {
        setErro('Confira material, marca, linha, cor, quantidade, diâmetro e pesos de todos os itens.');
        return;
      }
    }

    const totalCompra = valorTotalCompra.trim() ? Number(valorTotalCompra) : null;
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
          .maybeSingle();
        if (filamentoBuscaError) throw filamentoBuscaError;

        let filamentoId = filamentoExistente?.id;
        if (!filamentoId) {
          const { data: filamentoCriado, error } = await supabase.from('filamentos').insert({
            material_id: item.materialId,
            marca_id: marcaId,
            nome_comercial: item.nomeComercial.trim(),
            cor: item.cor.trim(),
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

        const rolos = Array.from({ length: item.quantidadeRolos }).map(() => ({
          filamento_id: filamentoId,
          compra_id: compraId,
          peso_inicial_g: item.pesoInicial,
          peso_atual_g: item.pesoInicial,
          valor_unitario: valorUnitario,
          data_compra: temCompra ? dataCompra : null,
          fornecedor: item.fornecedor.trim() || fornecedorCompra.trim() || null,
          localizacao: item.localizacao.trim() || null,
          observacoes: item.observacoes.trim() || null,
          situacao: 'Disponível',
        }));
        const { error: rolosError } = await supabase.from('rolos').insert(rolos);
        if (rolosError) throw rolosError;

        if (compraId) {
          const { error: itemError } = await supabase.from('itens_compra').insert({
            compra_id: compraId,
            filamento_id: filamentoId,
            quantidade: item.quantidadeRolos,
            peso_inicial_g: item.pesoInicial,
            valor_unitario: valorUnitario,
          });
          if (itemError) throw itemError;
        }
      }
      router.push('/');
    } catch (error: unknown) {
      setErro(`Não foi possível concluir o cadastro: ${getErrorMessage(error)}`);
      if (filamentosCriados.length) {
        await supabase.from('filamentos').delete().in('id', filamentosCriados);
      }
      if (compraId) {
        await supabase.from('compras').delete().eq('id', compraId);
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="form-page">
      <h1 className="text-xl font-bold text-slate-900">Cadastro de estoque</h1>
      <form onSubmit={handleSalvar} className="space-y-4 bg-white p-5 rounded-2xl border shadow-sm">
        {erro && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{erro}</p>}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button type="button" onClick={() => setModoCadastro('compra')}
            aria-pressed={modoCadastro === 'compra'}
            className={`px-3 py-2.5 rounded-lg border text-sm font-semibold ${modoCadastro === 'compra' ? 'bg-slate-900 text-white' : 'bg-white text-slate-700'}`}>
            Cadastrar Nota Fiscal (com vários produtos)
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
            setItens((atuais) => atuais.slice(0, 1).map((item) => ({
              ...item,
              quantidadeRolos: 1,
            })));
          }}
            aria-pressed={modoCadastro === 'avulso'}
            className={`px-3 py-2.5 rounded-lg border text-sm font-semibold ${modoCadastro === 'avulso' ? 'bg-slate-900 text-white' : 'bg-white text-slate-700'}`}>
            Cadastrar Rolo Avulso
          </button>
        </div>

        {modoCadastro === 'compra' ? (
          <>
        <h2 className="font-semibold text-slate-800 border-b pb-2">Nota fiscal e compra</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
          <label className="text-xs font-medium text-slate-600">Comprovante / nota fiscal
            <input type="file" accept=".pdf,image/*" onChange={(e) => setComprovante(e.target.files?.[0] ?? null)} className="mt-1 w-full border rounded-lg p-2 text-sm" />
          </label>
        </div>
        <label className="block text-xs font-medium text-slate-600">Frete
          <input type="number" min="0" step="0.01" value={frete} onChange={(e) => setFrete(e.target.value)} className="mt-1 w-full border rounded-lg p-2 text-sm" />
        </label>
        <label className="block text-xs font-medium text-slate-600">Observações da compra
          <textarea value={observacoesCompra} onChange={(e) => setObservacoesCompra(e.target.value)} rows={2} className="mt-1 w-full border rounded-lg p-2 text-sm" />
        </label>
          </>
        ) : (
          <p className="text-sm text-slate-600">Cadastre uma unidade física sem vinculá-la a uma nota fiscal.</p>
        )}

        <h2 className="font-semibold text-slate-800 border-b pb-2">
          {modoCadastro === 'compra' ? 'Produtos da nota fiscal' : 'Dados do rolo avulso'}
        </h2>
        {itens.map((item, index) => (
          <fieldset key={index} className="border rounded-xl p-4 space-y-3">
            <legend className="px-2 text-sm font-semibold text-slate-700">
              {modoCadastro === 'compra' ? `Produto ${index + 1}` : 'Rolo avulso'}
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <label className="text-xs font-medium text-slate-600">Cor *
                <input required value={item.cor} onChange={(e) => atualizarItem(index, 'cor', e.target.value)} className="mt-1 w-full border rounded-lg p-2 text-sm" />
              </label>
              <label className="text-xs font-medium text-slate-600">Acabamento
                <input value={item.acabamento} onChange={(e) => atualizarItem(index, 'acabamento', e.target.value)} className="mt-1 w-full border rounded-lg p-2 text-sm" />
              </label>
              <label className="text-xs font-medium text-slate-600">Diâmetro mm
                <input type="number" min="0.01" step="0.01" value={item.diametro} onChange={(e) => atualizarItem(index, 'diametro', Number(e.target.value))} className="mt-1 w-full border rounded-lg p-2 text-sm" />
              </label>
              <label className="text-xs font-medium text-slate-600">Peso nominal g
                <input type="number" min="0.01" step="0.01" value={item.pesoNominal} onChange={(e) => atualizarItem(index, 'pesoNominal', Number(e.target.value))} className="mt-1 w-full border rounded-lg p-2 text-sm" />
              </label>
              <label className="text-xs font-medium text-slate-600">Quantidade
                <input type="number" min="1" step="1" value={modoCadastro === 'avulso' ? 1 : item.quantidadeRolos}
                  disabled={modoCadastro === 'avulso'}
                  onChange={(e) => atualizarItem(index, 'quantidadeRolos', Number(e.target.value))}
                  className="mt-1 w-full border rounded-lg p-2 text-sm" />
              </label>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <label className="text-xs font-medium text-slate-600">Peso inicial g
                <input type="number" min="0.01" step="0.01" value={item.pesoInicial} onChange={(e) => atualizarItem(index, 'pesoInicial', Number(e.target.value))} className="mt-1 w-full border rounded-lg p-2 text-sm" />
              </label>
              <label className="text-xs font-medium text-slate-600">Valor unitário
                <input type="number" min="0" step="0.01" value={item.valorUnitario} onChange={(e) => atualizarItem(index, 'valorUnitario', e.target.value)} className="mt-1 w-full border rounded-lg p-2 text-sm" />
              </label>
              <label className="text-xs font-medium text-slate-600">Localização
                <input value={item.localizacao} onChange={(e) => atualizarItem(index, 'localizacao', e.target.value)} className="mt-1 w-full border rounded-lg p-2 text-sm" />
              </label>
              <label className="text-xs font-medium text-slate-600">Fornecedor
                <input value={item.fornecedor} onChange={(e) => atualizarItem(index, 'fornecedor', e.target.value)} className="mt-1 w-full border rounded-lg p-2 text-sm" />
              </label>
            </div>
            <label className="block text-xs font-medium text-slate-600">Observações específicas
              <textarea value={item.observacoes} onChange={(e) => atualizarItem(index, 'observacoes', e.target.value)} rows={2} className="mt-1 w-full border rounded-lg p-2 text-sm" />
            </label>
            {modoCadastro === 'compra' && itens.length > 1 && (
              <button type="button" onClick={() => setItens((atuais) => atuais.filter((_, itemIndex) => itemIndex !== index))} className="text-xs text-red-700">
                Remover item
              </button>
            )}
          </fieldset>
        ))}
        {modoCadastro === 'compra' && (
          <button type="button" onClick={() => setItens((atuais) => [...atuais, { ...itemInicial(), materialId: materiais[0]?.id ?? '' }])} className="border px-3 py-2 rounded-lg text-sm">
            + Adicionar produto
          </button>
        )}
        <button type="submit" disabled={loading || materiais.length === 0} className="w-full bg-slate-900 text-white py-2.5 rounded-lg font-medium disabled:opacity-50">
          {loading ? 'Salvando...' : modoCadastro === 'compra' ? 'Salvar Nota Fiscal e gerar rolos' : 'Cadastrar rolo avulso'}
        </button>
      </form>
    </main>
  );
}
