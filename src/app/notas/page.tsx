'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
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
}

export default function NotasPage() {
  const [compras, setCompras] = useState<Compra[]>([]);
  const [itens, setItens] = useState<ItemCompra[]>([]);
  const [rolos, setRolos] = useState<RoloCompra[]>([]);
  const [loading, setLoading] = useState(true);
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
            .select('id, compra_id, filamento_id, codigo_rolo, peso_inicial_g, peso_atual_g, situacao')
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
        setRolos(rolosResult.data ?? []);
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

  if (loading) return <main className="form-page"><p>Carregando notas fiscais...</p></main>;

  return (
    <main className="form-page space-y-4">
      <header className="flex items-center justify-between gap-3">
        <div>
          <Link href="/relatorios" className="text-sm text-slate-500 hover:text-slate-900">← Relatórios</Link>
          <h1 className="text-xl font-bold text-slate-900">Notas fiscais</h1>
        </div>
        <Link href="/novo" className="text-sm text-blue-700 underline">Cadastrar compra</Link>
      </header>

      {erro && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{erro}</p>}

      {compras.map((compra) => {
        const rolosDaCompra = rolos.filter((rolo) => rolo.compra_id === compra.id);
        const itensDaCompra = itens.filter((item) => item.compra_id === compra.id);
        const pesoInicial = rolosDaCompra.reduce((total, rolo) => total + Number(rolo.peso_inicial_g || 0), 0);
        const pesoAtual = rolosDaCompra.reduce((total, rolo) => total + Number(rolo.peso_atual_g || 0), 0);

        return (
          <details key={compra.id} className="bg-white rounded-2xl border shadow-sm overflow-hidden">
            <summary className="cursor-pointer list-none p-4 sm:p-5">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
                <span><small className="block text-slate-500">Nota fiscal</small><strong>{compra.numero_nf || 'Sem número'}</strong></span>
                <span><small className="block text-slate-500">Data</small><strong>{new Date(`${compra.data_aquisicao}T00:00:00`).toLocaleDateString('pt-BR')}</strong></span>
                <span><small className="block text-slate-500">Fornecedor</small><strong>{compra.fornecedor || '—'}</strong></span>
                <span><small className="block text-slate-500">Rolos</small><strong>{rolosDaCompra.length}</strong></span>
                <span><small className="block text-slate-500">Peso inicial / restante</small><strong>{pesoInicial.toFixed(1)}g / {pesoAtual.toFixed(1)}g</strong></span>
                <span><small className="block text-slate-500">Valor total</small><strong>R$ {Number(compra.valor_total ?? 0).toFixed(2)}</strong></span>
                {compra.frete !== null && <span><small className="block text-slate-500">Frete</small><strong>R$ {Number(compra.frete).toFixed(2)}</strong></span>}
                <span className="text-slate-500">Expandir itens ▾</span>
              </div>
            </summary>
            <div className="border-t p-4 sm:p-5 space-y-3">
              {compra.anexo_url && (
                <a href={compra.anexo_url} target="_blank" rel="noreferrer"
                  className="inline-flex text-sm text-blue-700 underline">
                  Ver / baixar anexo da NF
                </a>
              )}
              {itensDaCompra.length === 0 && rolosDaCompra.length === 0 && (
                <p className="text-sm text-slate-500">Esta compra não possui itens ou rolos vinculados.</p>
              )}
              {itensDaCompra.map((item) => {
                const rolosDoItem = rolosDaCompra.filter((rolo) => rolo.filamento_id === item.filamento_id);
                return (
                  <article key={item.id} className="rounded-xl border p-3">
                    <div className="flex flex-wrap justify-between gap-2 text-sm">
                      <strong>
                        {item.filamentos?.materiais?.nome} · {item.filamentos?.marcas?.nome} · {item.filamentos?.nome_comercial} · {item.filamentos?.cor}
                      </strong>
                      <span>{item.quantidade} rolo(s) · {item.peso_inicial_g}g cada</span>
                    </div>
                    {item.valor_unitario !== null && (
                      <p className="mt-1 text-xs text-slate-500">Valor unitário: R$ {Number(item.valor_unitario).toFixed(2)}</p>
                    )}
                    <div className="mt-2 flex flex-wrap gap-2">
                      {rolosDoItem.map((rolo) => (
                        <Link key={rolo.id} href={`/rolo/${rolo.id}`}
                          className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-200">
                          #{String(rolo.codigo_rolo).padStart(3, '0')} · {rolo.peso_atual_g}g · {rolo.situacao}
                        </Link>
                      ))}
                    </div>
                  </article>
                );
              })}
            </div>
          </details>
        );
      })}

      {compras.length === 0 && !erro && (
        <p className="rounded-xl border bg-white p-5 text-sm text-slate-500">Nenhuma nota fiscal cadastrada ainda.</p>
      )}
    </main>
  );
}
