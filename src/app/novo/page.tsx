'use client';

import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import { useRouter } from 'next/navigation';
import { getErrorMessage } from '@/lib/domain';

export default function NovoFilamentoPage() {
  const router = useRouter();
  const [materiais, setMateriais] = useState<{ id: string; nome: string }[]>([]);
  const [loading, setLoading] = useState(false);
  const [erro, setErro] = useState('');
  const [erroMateriais, setErroMateriais] = useState('');

  // Dados do Produto (Filamento)
  const [materialId, setMaterialId] = useState('');
  const [marcaNome, setMarcaNome] = useState('');
  const [nomeComercial, setNomeComercial] = useState('');
  const [cor, setCor] = useState('');
  const [acabamento, setAcabamento] = useState('');
  const [diametro, setDiametro] = useState(1.75);
  const [pesoNominal, setPesoNominal] = useState(1000);

  // Dados dos Rolos (Unidades físicas)
  const [quantidadeRolos, setQuantidadeRolos] = useState(1);
  const [pesoInicial, setPesoInicial] = useState(1000);
  const [valorUnitario, setValorUnitario] = useState('');
  const [dataCompra, setDataCompra] = useState('');
  const [numeroNota, setNumeroNota] = useState('');
  const [valorTotalCompra, setValorTotalCompra] = useState('');
  const [fornecedor, setFornecedor] = useState('');
  const [localizacao, setLocalizacao] = useState('');

  useEffect(() => {
    let active = true;
    void Promise.resolve(supabase.from('materiais').select('id, nome').order('nome'))
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setErroMateriais(error.message);
          return;
        }
        const rows = data ?? [];
        setMateriais(rows);
        if (rows[0]) setMaterialId(rows[0].id);
      })
      .catch((error: unknown) => {
        if (active) setErroMateriais(getErrorMessage(error));
      });

    return () => {
      active = false;
    };
  }, []);

  async function handleSalvar(e: React.FormEvent) {
    e.preventDefault();
    setErro('');

    if (!materialId) {
      setErro('Cadastre ao menos um material no Supabase antes de incluir um filamento.');
      return;
    }

    const pesoInicialG = Number(pesoInicial);
    const pesoNominalG = Number(pesoNominal);
    const quantidade = Number(quantidadeRolos);
    const diametroMm = Number(diametro);
    const valor = valorUnitario.trim() ? Number(valorUnitario) : null;

    if (
      !Number.isInteger(quantidade) || quantidade < 1 ||
      !Number.isFinite(pesoInicialG) || pesoInicialG <= 0 ||
      !Number.isFinite(pesoNominalG) || pesoNominalG <= 0 ||
      !Number.isFinite(diametroMm) || diametroMm <= 0 ||
      (valor !== null && (!Number.isFinite(valor) || valor < 0))
    ) {
      setErro('Confira quantidade, pesos, diâmetro e valor antes de salvar.');
      return;
    }

    const totalCompra = valorTotalCompra.trim() ? Number(valorTotalCompra) : null;
    const temDadosCompra = Boolean(dataCompra || numeroNota.trim() || totalCompra !== null);
    if (
      temDadosCompra && !dataCompra ||
      (totalCompra !== null && (!Number.isFinite(totalCompra) || totalCompra < 0))
    ) {
      setErro('Informe uma data válida para a compra e um valor total não negativo.');
      return;
    }

    setLoading(true);
    let compraIdCriada: string | null = null;
    let filamentoIdCriado: string | null = null;

    try {
      if (temDadosCompra) {
        const { data: compra, error: erroCompra } = await supabase
          .from('compras')
          .insert({
            numero_nf: numeroNota.trim() || null,
            data_aquisicao: dataCompra,
            fornecedor: fornecedor.trim() || null,
            valor_total: totalCompra,
          })
          .select('id')
          .single();
        if (erroCompra) throw erroCompra;
        compraIdCriada = compra.id;
      }

      const { data: marcaExistente, error: erroBuscaMarca } = await supabase
        .from('marcas')
        .select('id')
        .ilike('nome', marcaNome.trim())
        .maybeSingle();

      if (erroBuscaMarca) throw erroBuscaMarca;

      let marcaId = marcaExistente?.id;
      if (!marcaId) {
        const { data: novaMarca, error: errMarca } = await supabase
          .from('marcas')
          .insert({ nome: marcaNome.trim() })
          .select('id')
          .single();
        if (errMarca) throw errMarca;
        marcaId = novaMarca.id;
      }

      const { data: filamento, error: errFil } = await supabase
        .from('filamentos')
        .insert({
          material_id: materialId,
          marca_id: marcaId,
          nome_comercial: nomeComercial.trim(),
          cor: cor.trim(),
          acabamento: acabamento.trim() || null,
          diametro: diametroMm,
          peso_nominal_g: pesoNominalG,
        })
        .select('id')
        .single();

      if (errFil) throw errFil;
      filamentoIdCriado = filamento.id;

      const rolosParaInserir = Array.from({ length: quantidade }).map(() => ({
        filamento_id: filamento.id,
        compra_id: compraIdCriada,
        peso_inicial_g: pesoInicialG,
        peso_atual_g: pesoInicialG,
        valor_unitario: valor,
        data_compra: dataCompra || null,
        fornecedor: fornecedor.trim() || null,
        localizacao: localizacao.trim() || null,
        situacao: 'Disponível',
      }));

      const { error: errRolos } = await supabase.from('rolos').insert(rolosParaInserir);
      if (errRolos) throw errRolos;

      router.push('/');
    } catch (error: unknown) {
      const cleanupErrors: string[] = [];
      if (filamentoIdCriado) {
        const { error: cleanupError } = await supabase
          .from('filamentos')
          .delete()
          .eq('id', filamentoIdCriado);
        if (cleanupError) cleanupErrors.push(cleanupError.message);
      }
      if (compraIdCriada) {
        const { error: cleanupError } = await supabase
          .from('compras')
          .delete()
          .eq('id', compraIdCriada);
        if (cleanupError) cleanupErrors.push(cleanupError.message);
      }

      const cleanupMessage = cleanupErrors.length
        ? ` Não foi possível limpar os registros parciais: ${cleanupErrors.join('; ')}. Confira o banco antes de tentar novamente.`
        : '';
      setErro(`Não foi possível concluir o cadastro: ${getErrorMessage(error)}.${cleanupMessage}`);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="max-w-xl mx-auto p-4 space-y-6">
      <h1 className="text-xl font-bold text-slate-900">Cadastrar Filamento e Rolos</h1>

      <form onSubmit={handleSalvar} className="space-y-4 bg-white p-5 rounded-2xl border shadow-sm">
        {erro && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{erro}</p>}
        {erroMateriais && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{erroMateriais}</p>}

        <h2 className="font-semibold text-slate-800 border-b pb-1">1. Dados do Produto</h2>
        
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600">Material *</label>
            <select
              value={materialId}
              onChange={(e) => setMaterialId(e.target.value)}
              required
              className="mt-1 w-full border rounded-lg p-2 text-sm"
            >
              {materiais.length === 0 && <option value="">Nenhum material cadastrado</option>}
              {materiais.map((m) => (
                <option key={m.id} value={m.id}>{m.nome}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600">Marca *</label>
            <input
              required
              placeholder="Ex: Voolt3D, Bambu, eSUN"
              value={marcaNome}
              onChange={(e) => setMarcaNome(e.target.value)}
              className="mt-1 w-full border rounded-lg p-2 text-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600">Linha / Nome Comercial *</label>
            <input
              required
              placeholder="Ex: Velvet, Basic, High Speed"
              value={nomeComercial}
              onChange={(e) => setNomeComercial(e.target.value)}
              className="mt-1 w-full border rounded-lg p-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600">Cor *</label>
            <input
              required
              placeholder="Ex: Preto Fosco, Azul Royal"
              value={cor}
              onChange={(e) => setCor(e.target.value)}
              className="mt-1 w-full border rounded-lg p-2 text-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600">Acabamento</label>
            <input
              value={acabamento}
              onChange={(e) => setAcabamento(e.target.value)}
              placeholder="Ex: Fosco, Silk, Brilhante"
              className="mt-1 w-full border rounded-lg p-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600">Diâmetro (mm) *</label>
            <input
              type="number"
              min="0.01"
              step="0.01"
              required
              value={diametro}
              onChange={(e) => setDiametro(Number(e.target.value))}
              className="mt-1 w-full border rounded-lg p-2 text-sm"
            />
          </div>
        </div>

        <h2 className="font-semibold text-slate-800 border-b pb-1 pt-2">2. Unidades Físicas (Rolos)</h2>

        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600">Qtd. Rolos *</label>
            <input
              type="number"
              min={1}
              step={1}
              required
              value={quantidadeRolos}
              onChange={(e) => setQuantidadeRolos(Number(e.target.value))}
              className="mt-1 w-full border rounded-lg p-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600">Peso Inicial (g) *</label>
            <input
              type="number"
              min="0.01"
              step="0.01"
              required
              value={pesoInicial}
              onChange={(e) => setPesoInicial(Number(e.target.value))}
              className="mt-1 w-full border rounded-lg p-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600">Peso Nominal do Produto (g) *</label>
            <input
              type="number"
              min="0.01"
              step="0.01"
              required
              value={pesoNominal}
              onChange={(e) => setPesoNominal(Number(e.target.value))}
              className="mt-1 w-full border rounded-lg p-2 text-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600">Valor Unit. (R$)</label>
            <input
              type="number"
              min="0"
              step="0.01"
              placeholder="0.00"
              value={valorUnitario}
              onChange={(e) => setValorUnitario(e.target.value)}
              className="mt-1 w-full border rounded-lg p-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600">Data da Compra</label>
            <input
              type="date"
              value={dataCompra}
              onChange={(e) => setDataCompra(e.target.value)}
              className="mt-1 w-full border rounded-lg p-2 text-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600">Nota Fiscal / Referência</label>
            <input
              value={numeroNota}
              onChange={(e) => setNumeroNota(e.target.value)}
              placeholder="Opcional"
              className="mt-1 w-full border rounded-lg p-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600">Valor Total da Compra (R$)</label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={valorTotalCompra}
              onChange={(e) => setValorTotalCompra(e.target.value)}
              placeholder="Opcional"
              className="mt-1 w-full border rounded-lg p-2 text-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600">Fornecedor</label>
            <input
              placeholder="Ex: Shopee, Loja Oficial"
              value={fornecedor}
              onChange={(e) => setFornecedor(e.target.value)}
              className="mt-1 w-full border rounded-lg p-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600">Localização</label>
            <input
              placeholder="Ex: Caixa Seca 1, Prateleira B"
              value={localizacao}
              onChange={(e) => setLocalizacao(e.target.value)}
              className="mt-1 w-full border rounded-lg p-2 text-sm"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={loading || materiais.length === 0 || Boolean(erroMateriais)}
          className="w-full bg-slate-900 text-white py-2.5 rounded-lg font-medium hover:bg-slate-800"
        >
          {loading ? 'Salvando...' : `Salvar ${quantidadeRolos} Rolo(s)`}
        </button>
      </form>
    </main>
  );
}