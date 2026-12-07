'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Plus } from 'lucide-react';
import { firstRelation, getErrorMessage } from '@/lib/domain';
import { supabase } from '@/lib/supabase';

interface Compra {
  id: string;
  numero_nf: string | null;
  data_aquisicao: string;
  fornecedor: string | null;
  frete: number | null;
  valor_total: number | null;
  anexo_url: string | null;
}

interface ItemCompra {
  id: string;
  compra_id: string;
  filamento_id: string;
  quantidade: number;
  peso_inicial_g: number;
  valor_unitario: number | null;
  filamentos: {
    id: string;
    cor: string;
    nome_comercial: string;
    materiais: { nome: string } | null;
    marcas: { nome: string } | null;
  } | null;
}

interface RoloCompra {
  id: string;
  compra_id: string;
  filamento_id: string;
  codigo_rolo: number;
  peso_inicial_g: number;
  peso_atual_g: number;
  situacao: string;
  filamentos: {
    cor: string;
    nome_comercial: string;
    materiais: { nome: string } | null;
    marcas: { nome: string } | null;
  } | null;
}

function formatarData(data: string) {
  return new Date(`${data}T00:00:00`).toLocaleDateString('pt-BR');
}

export default function NotasPage() {
  const [compras, setCompras] = useState<Compra[]>([]);
  const [itens, setItens] = useState<ItemCompra[]>([]);
  const [rolos, setRolos] = useState<RoloCompra[]>([]);
  const [loading, setLoading] = useState(true);
  const [excluindoId, setExcluindoId] = useState<string | null>(null);
  const [erro, setErro] = useState('');

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [comprasResult, itensResult, rolosResult] = await Promise.all([
          supabase.from('compras')
            .select('id, numero_nf, data_aquisicao, fornecedor, frete, valor_total, anexo_url')
            .order('data_aquisicao', { ascending: false }),
          supabase.from('itens_compra')
            .select('id, compra_id, filamento_id, quantidade, peso_inicial_g, valor_unitario, filamentos(id, cor, nome_comercial, materiais(nome), marcas(nome))'),
          supabase.from('rolos')
            .select('id, compra_id, filamento_id, codigo_rolo, peso_inicial_g, peso_atual_g, situacao, filamentos(cor, nome_comercial, materiais(nome), marcas(nome))')
            .not('compra_id', 'is', null)
            .order('codigo_rolo'),
        ]);
        if (!active) return;
        const queryError = comprasResult.error || itensResult.error || rolosResult.error;
        if (queryError) throw queryError;

        setCompras(comprasResult.data ?? []);
        setItens((itensResult.data ?? []).map((item) => {
          const filamento = firstRelation(item.filamentos);
          return {
            ...item,
            filamentos: filamento ? {
              ...filamento,
              materiais: firstRelation(filamento.materiais),
              marcas: firstRelation(filamento.marcas),
            } : null,
          };
        }));
        setRolos((rolosResult.data ?? []).map((rolo) => {
          const filamento = firstRelation(rolo.filamentos);
          return {
            ...rolo,
            filamentos: filamento ? {
              ...filamento,
              materiais: firstRelation(filamento.materiais),
              marcas: firstRelation(filamento.marcas),
            } : null,
          };
        }));
      } catch (error: unknown) {
        if (active) setErro(getErrorMessage(error));
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  async function excluirNota(compra: Compra) {
    const identificacao = compra.numero_nf || 'Sem número';
    if (!window.confirm(
      `Excluir a nota fiscal ${identificacao}? Os filamentos serão mantidos no estoque e apenas desvinculados.`
    )) return;

    setExcluindoId(compra.id);
    setErro('');
    try {
      const { error } = await supabase.rpc('excluir_compra_com_desvinculo', {
        p_compra_id: compra.id,
      });
      if (error) throw error;
      setCompras((atuais) => atuais.filter((atual) => atual.id !== compra.id));
      setItens((atuais) => atuais.filter((item) => item.compra_id !== compra.id));
      setRolos((atuais) => atuais.filter((rolo) => rolo.compra_id !== compra.id));
    } catch (error: unknown) {
      setErro(`Não foi possível excluir a nota: ${getErrorMessage(error)}`);
    } finally {
      setExcluindoId(null);
    }
  }

  if (loading) return <main className="form-page"><p>Carregando notas fiscais...</p></main>;

  return (
    <main className="form-page space-y-4">
      <header className="mb-6 flex flex-col gap-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="flex min-w-0 items-center gap-3">
          <Link href="/relatorios" aria-label="Voltar aos relatórios" title="Voltar aos relatórios"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 hover:text-slate-900">
            <ArrowLeft size={18} aria-hidden="true" />
          </Link>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Notas fiscais</h1>
        </div>
        <Link href="/novo"
          className="header-action-button inline-flex h-10 items-center justify-center gap-2 self-start whitespace-nowrap rounded-xl bg-teal-700 px-4 text-sm font-medium text-white transition hover:bg-teal-800 sm:self-auto">
          <Plus size={16} aria-hidden="true" />Cadastrar compra
        </Link>
      </header>

      {erro && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{erro}</p>}

      {compras.map((compra) => {
        const rolosDaCompra = rolos.filter((rolo) => rolo.compra_id === compra.id);
        const itensDaCompra = itens.filter((item) => item.compra_id === compra.id);
        const pesoInicial = rolosDaCompra.reduce((total, rolo) => total + Number(rolo.peso_inicial_g || 0), 0);
        const pesoAtual = rolosDaCompra.reduce((total, rolo) => total + Number(rolo.peso_atual_g || 0), 0);
        const totalCalculado = itensDaCompra.length > 0 &&
          itensDaCompra.every((item) => item.valor_unitario !== null)
          ? itensDaCompra.reduce(
            (total, item) => total + Number(item.valor_unitario) * item.quantidade,
            0
          )
          : null;
        const valorTotal = compra.valor_total ?? totalCalculado;

        return (
          <article key={compra.id} className="overflow-hidden rounded-2xl border bg-white shadow-sm">
            <details>
              <summary className="cursor-pointer list-none p-4 sm:p-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 text-sm">
                  <span><small className="block text-slate-500">Nota fiscal</small><strong>{compra.numero_nf || 'Sem número'}</strong></span>
                  <span><small className="block text-slate-500">Data</small><strong>{formatarData(compra.data_aquisicao)}</strong></span>
                  <span><small className="block text-slate-500">Fornecedor</small><strong>{compra.fornecedor || '—'}</strong></span>
                  <span><small className="block text-slate-500">Filamentos vinculados</small><strong>{rolosDaCompra.length}</strong></span>
                  <span><small className="block text-slate-500">Peso inicial / atual</small><strong>{pesoInicial.toFixed(1)}g / {pesoAtual.toFixed(1)}g</strong></span>
                  <span><small className="block text-slate-500">Valor total</small><strong>{valorTotal === null ? '—' : `R$ ${Number(valorTotal).toFixed(2)}`}</strong></span>
                  {compra.frete !== null && <span><small className="block text-slate-500">Frete</small><strong>R$ {Number(compra.frete).toFixed(2)}</strong></span>}
                  <span className="self-end text-slate-500">Expandir itens e filamentos ▾</span>
                </div>
              </summary>
              <div className="space-y-4 border-t p-4 sm:p-5">
                {compra.anexo_url && (
                  <a href={compra.anexo_url} target="_blank" rel="noreferrer"
                    className="inline-flex text-sm text-blue-700 underline">
                    Ver / baixar anexo da NF
                  </a>
                )}
                <section className="space-y-3">
                  <h2 className="font-semibold text-slate-800">Itens comprados</h2>
                  {itensDaCompra.map((item) => (
                    <div key={item.id} className="rounded-xl border p-3">
                      <div className="flex flex-wrap justify-between gap-2 text-sm">
                        <strong>
                          {item.filamentos?.materiais?.nome || 'Material'} · {item.filamentos?.marcas?.nome || 'Marca'} · {item.filamentos?.nome_comercial} · {item.filamentos?.cor}
                        </strong>
                        <span>{item.quantidade} filamento(s) · {item.peso_inicial_g}g cada</span>
                      </div>
                      {item.valor_unitario !== null && (
                        <p className="mt-1 text-xs text-slate-500">
                          Valor unitário: R$ {Number(item.valor_unitario).toFixed(2)} ·
                          {' '}Total do item: R$ {(Number(item.valor_unitario) * item.quantidade).toFixed(2)}
                        </p>
                      )}
                    </div>
                  ))}
                  {itensDaCompra.length === 0 &&
                    <p className="text-sm text-slate-500">Nenhum item comprado registrado.</p>}
                </section>

                <section className="space-y-3">
                  <h2 className="font-semibold text-slate-800">Filamentos vinculados à nota</h2>
                  {rolosDaCompra.map((rolo) => (
                    <div key={rolo.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3 text-sm">
                      <div className="min-w-0">
                        <strong>#{String(rolo.codigo_rolo).padStart(3, '0')}</strong>
                        <span className="ml-2">
                          {rolo.filamentos?.materiais?.nome || 'Material'} · {rolo.filamentos?.cor || rolo.filamentos?.nome_comercial || 'Cor não informada'}
                          {rolo.filamentos?.marcas?.nome ? ` · ${rolo.filamentos.marcas.nome}` : ''}
                        </span>
                        <p className="mt-1 text-xs text-slate-500">
                          Peso atual: {Number(rolo.peso_atual_g).toFixed(1)}g · Inicial: {Number(rolo.peso_inicial_g).toFixed(1)}g
                        </p>
                      </div>
                      <Link href={`/rolo/${rolo.id}`} className="shrink-0 text-blue-700 underline">
                        Abrir ficha
                      </Link>
                    </div>
                  ))}
                  {rolosDaCompra.length === 0 &&
                    <p className="text-sm text-slate-500">Nenhum filamento vinculado a esta nota.</p>}
                </section>
              </div>
            </details>
            <div className="flex justify-end border-t px-4 py-3 sm:px-5">
              <button type="button" onClick={() => void excluirNota(compra)}
                disabled={excluindoId === compra.id}
                className="min-h-[44px] w-full rounded-lg border border-red-200 px-3 py-2 text-sm font-medium text-red-700 disabled:opacity-50 sm:w-auto">
                {excluindoId === compra.id ? 'Excluindo...' : 'Excluir nota'}
              </button>
            </div>
          </article>
        );
      })}

      {compras.length === 0 && !erro && (
        <p className="rounded-xl border bg-white p-5 text-sm text-slate-500">Nenhuma nota fiscal cadastrada ainda.</p>
      )}
    </main>
  );
}
