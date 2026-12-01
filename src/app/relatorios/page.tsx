'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { supabase } from '@/lib/supabase';
import { firstRelation, getErrorMessage, SituacaoRolo } from '@/lib/domain';

interface RoloRelatorio {
  id: string;
  codigo_rolo: number;
  peso_inicial_g: number;
  peso_atual_g: number;
  valor_unitario: number | null;
  fornecedor: string | null;
  localizacao: string | null;
  situacao: SituacaoRolo;
  data_compra: string | null;
  ativo: boolean;
  filamentos: {
    cor: string;
    nome_comercial: string;
    materiais: { nome: string } | null;
    marcas: { nome: string } | null;
  } | null;
}

interface EmprestimoRelatorio {
  id: string;
  rolo_id: string;
  responsavel: string;
  data_saida: string;
  data_devolucao: string | null;
  rolos: { codigo_rolo: number } | null;
}

interface CompraRelatorio {
  id: string;
  numero_nf: string | null;
  data_aquisicao: string;
  fornecedor: string | null;
  valor_total: number | null;
}

type AbaRelatorio = 'estoque' | 'materiais' | 'emprestados' | 'inativos' | 'compras';

export default function RelatoriosPage() {
  const [rolos, setRolos] = useState<RoloRelatorio[]>([]);
  const [emprestimos, setEmprestimos] = useState<EmprestimoRelatorio[]>([]);
  const [compras, setCompras] = useState<CompraRelatorio[]>([]);
  const [aba, setAba] = useState<AbaRelatorio>('estoque');
  const [materialFiltro, setMaterialFiltro] = useState('Todos');
  const [marcaFiltro, setMarcaFiltro] = useState('Todos');
  const [situacaoFiltro, setSituacaoFiltro] = useState<'Todos' | SituacaoRolo>('Todos');
  const [limiteAlerta, setLimiteAlerta] = useState(200);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState('');

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [resultadoRolos, resultadoEmprestimos, resultadoCompras] = await Promise.all([
          supabase.from('rolos').select(`
            id, codigo_rolo, peso_inicial_g, peso_atual_g, valor_unitario,
            fornecedor, localizacao, situacao, data_compra, ativo,
            filamentos ( cor, nome_comercial, materiais(nome), marcas(nome) )
          `).order('codigo_rolo'),
          supabase.from('emprestimos').select('id, rolo_id, responsavel, data_saida, data_devolucao, rolos(codigo_rolo)')
            .is('data_devolucao', null).order('data_saida', { ascending: false }),
          supabase.from('compras').select('id, numero_nf, data_aquisicao, fornecedor, valor_total')
            .order('data_aquisicao', { ascending: false }),
        ]);
        if (!active) return;
        const queryError = resultadoRolos.error || resultadoEmprestimos.error || resultadoCompras.error;
        if (queryError) throw queryError;

        setRolos((resultadoRolos.data ?? []).map((row) => {
          const filamento = firstRelation(row.filamentos);
          return {
            ...row,
            ativo: row.ativo !== false,
            filamentos: filamento ? {
              ...filamento,
              materiais: firstRelation(filamento.materiais),
              marcas: firstRelation(filamento.marcas),
            } : null,
          };
        }));
        setEmprestimos((resultadoEmprestimos.data ?? []).map((item) => ({
          ...item,
          rolos: firstRelation(item.rolos),
        })));
        setCompras(resultadoCompras.data ?? []);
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

  const rolosFiltrados = rolos.filter((rolo) => {
    const matchMaterial = materialFiltro === 'Todos' ||
      rolo.filamentos?.materiais?.nome === materialFiltro;
    const matchMarca = marcaFiltro === 'Todos' ||
      rolo.filamentos?.marcas?.nome === marcaFiltro;
    const matchSituacao = situacaoFiltro === 'Todos' || rolo.situacao === situacaoFiltro;
    return matchMaterial && matchMarca && matchSituacao;
  });

  const ativos = rolosFiltrados.filter((rolo) =>
    rolo.ativo && ['Disponível', 'Em uso', 'Emprestado'].includes(rolo.situacao)
  );
  const pesoTotalAtivo = ativos.reduce((total, rolo) => total + Number(rolo.peso_atual_g || 0), 0);
  const emprestados = rolosFiltrados.filter((rolo) => rolo.situacao === 'Emprestado');
  const vazios = rolosFiltrados.filter((rolo) => rolo.situacao === 'Vazio');
  const descartados = rolosFiltrados.filter((rolo) => rolo.situacao === 'Descartado');
  const estoqueBaixo = rolosFiltrados.filter((rolo) =>
    rolo.ativo && ['Disponível', 'Em uso'].includes(rolo.situacao) &&
    Number(rolo.peso_atual_g) <= limiteAlerta
  );
  const valorAquisicaoTotal = rolosFiltrados.reduce(
    (total, rolo) => total + Number(rolo.valor_unitario || 0), 0
  );
  const valorResidualTotal = ativos.reduce((total, rolo) => {
    if (!rolo.valor_unitario || !rolo.peso_inicial_g) return total;
    return total + (Number(rolo.peso_atual_g) / Number(rolo.peso_inicial_g)) * Number(rolo.valor_unitario);
  }, 0);

  const materiais = [...new Set(rolos.map((rolo) => rolo.filamentos?.materiais?.nome).filter(Boolean))]
    .sort() as string[];
  const marcas = [...new Set(rolos.map((rolo) => rolo.filamentos?.marcas?.nome).filter(Boolean))]
    .sort() as string[];

  function resumoPor(campo: 'material' | 'marcaCor') {
    const mapa = new Map<string, { quantidade: number; peso: number; residual: number }>();
    rolosFiltrados.filter((rolo) => rolo.ativo).forEach((rolo) => {
      const chave = campo === 'material'
        ? rolo.filamentos?.materiais?.nome || 'Sem material'
        : `${rolo.filamentos?.marcas?.nome || 'Sem marca'} / ${rolo.filamentos?.cor || 'Sem cor'}`;
      const atual = mapa.get(chave) ?? { quantidade: 0, peso: 0, residual: 0 };
      atual.quantidade += 1;
      atual.peso += Number(rolo.peso_atual_g || 0);
      if (rolo.valor_unitario && rolo.peso_inicial_g) {
        atual.residual += (Number(rolo.peso_atual_g) / Number(rolo.peso_inicial_g)) *
          Number(rolo.valor_unitario);
      }
      mapa.set(chave, atual);
    });
    return [...mapa.entries()].map(([nome, valores]) => ({ nome, ...valores }));
  }

  function montarLinhasExportacao() {
    return rolosFiltrados.map((rolo) => {
      const percentual = rolo.peso_inicial_g > 0
        ? ((Number(rolo.peso_atual_g) / Number(rolo.peso_inicial_g)) * 100).toFixed(1) + '%'
        : '0%';
      const residual = rolo.valor_unitario && rolo.peso_inicial_g
        ? ((Number(rolo.peso_atual_g) / Number(rolo.peso_inicial_g)) * Number(rolo.valor_unitario)).toFixed(2)
        : '0.00';
      return {
        Código: `#${rolo.codigo_rolo}`,
        Material: rolo.filamentos?.materiais?.nome || '',
        Marca: rolo.filamentos?.marcas?.nome || '',
        Cor: rolo.filamentos?.cor || '',
        Situação: rolo.situacao,
        'Peso Inicial (g)': rolo.peso_inicial_g,
        'Peso Atual (g)': rolo.peso_atual_g,
        'Restante (%)': percentual,
        'Valor Pago (R$)': rolo.valor_unitario !== null ? Number(rolo.valor_unitario).toFixed(2) : '',
        'Valor Residual (R$)': residual,
        Localização: rolo.localizacao || '',
      };
    });
  }

  function exportarExcel() {
    const dados = montarLinhasExportacao();
    const planilha = XLSX.utils.json_to_sheet(dados);
    const pasta = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(pasta, planilha, 'Estoque filtrado');
    XLSX.writeFile(pasta, `estoque-filamentos-${new Date().toISOString().slice(0, 10)}.xlsx`);
  }

  function exportarPDF() {
    const dados = montarLinhasExportacao();
    const doc = new jsPDF({ orientation: 'landscape' });
    doc.setFontSize(14);
    doc.text('Relatório de Estoque - Filamentos 3D', 14, 15);
    doc.setFontSize(10);
    doc.text(
      `Rolos: ${dados.length} | Peso ativo: ${(pesoTotalAtivo / 1000).toFixed(2)} kg | Residual: R$ ${valorResidualTotal.toFixed(2)}`,
      14,
      22
    );
    autoTable(doc, {
      head: [Object.keys(dados[0] ?? {})],
      body: dados.map((linha) => Object.values(linha)),
      startY: 28,
      styles: { fontSize: 8 },
    });
    doc.save(`estoque-filamentos-${new Date().toISOString().slice(0, 10)}.pdf`);
  }

  if (loading) return <p className="p-6 text-slate-600">Calculando indicadores...</p>;

  return (
    <main className="report-page">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <div>
          <Link href="/" className="text-sm text-slate-500 hover:text-slate-900">← Voltar ao catálogo</Link>
          <h1 className="text-2xl font-bold text-slate-900">Painel e Relatórios</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/notas" className="px-3 py-2 rounded-lg border bg-white text-sm text-slate-700">Notas fiscais</Link>
          <button onClick={exportarExcel} className="bg-emerald-700 text-white px-4 py-2 rounded-lg text-sm font-medium">Exportar Excel</button>
          <button onClick={exportarPDF} className="bg-slate-900 text-white px-4 py-2 rounded-lg text-sm font-medium">Exportar PDF</button>
        </div>
      </div>

      {erro && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{erro}</p>}

      <section className="bg-white p-4 rounded-2xl border shadow-sm">
        <div className="report-filters">
        <select value={materialFiltro} onChange={(event) => setMaterialFiltro(event.target.value)}
          className="border rounded-lg p-2 text-sm">
          <option value="Todos">Todos materiais</option>
          {materiais.map((material) => <option key={material} value={material}>{material}</option>)}
        </select>
        <select value={marcaFiltro} onChange={(event) => setMarcaFiltro(event.target.value)}
          className="border rounded-lg p-2 text-sm">
          <option value="Todos">Todas marcas</option>
          {marcas.map((marca) => <option key={marca} value={marca}>{marca}</option>)}
        </select>
        <select value={situacaoFiltro} onChange={(event) => setSituacaoFiltro(event.target.value as 'Todos' | SituacaoRolo)}
          className="border rounded-lg p-2 text-sm">
          <option value="Todos">Todas situações</option>
          {(['Disponível', 'Em uso', 'Emprestado', 'Vazio', 'Descartado'] as SituacaoRolo[])
            .map((situacao) => <option key={situacao} value={situacao}>{situacao}</option>)}
        </select>
        </div>
      </section>

      <nav className="flex flex-wrap gap-2" aria-label="Seções do relatório">
        {([
          ['estoque', 'Estoque'],
          ['materiais', 'Materiais e marcas'],
          ['emprestados', 'Rolos emprestados'],
          ['inativos', 'Vazios e descartados'],
          ['compras', 'Histórico de compras'],
        ] as [AbaRelatorio, string][]).map(([valor, rotulo]) => (
          <button key={valor} type="button" onClick={() => setAba(valor)}
            className={`px-3 py-2 rounded-lg text-sm border ${aba === valor ? 'bg-slate-900 text-white' : 'bg-white'}`}>
            {rotulo}
          </button>
        ))}
      </nav>

      <section className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-2xl border shadow-sm">
          <span className="text-xs text-slate-500">Rolos ativos / total</span>
          <strong className="text-2xl block">{ativos.length} / {rolosFiltrados.length}</strong>
        </div>
        <div className="bg-white p-4 rounded-2xl border shadow-sm">
          <span className="text-xs text-slate-500">Peso ativo</span>
          <strong className="text-2xl block">{(pesoTotalAtivo / 1000).toFixed(2)} kg</strong>
        </div>
        <div className="bg-white p-4 rounded-2xl border shadow-sm">
          <span className="text-xs text-slate-500">Valor residual</span>
          <strong className="text-2xl block">R$ {valorResidualTotal.toFixed(2)}</strong>
        </div>
        <div className="bg-white p-4 rounded-2xl border shadow-sm">
          <span className="text-xs text-slate-500">Emprestados / vazios</span>
          <strong className="text-2xl block">{emprestados.length} / {vazios.length}</strong>
        </div>
      </section>

      {aba === 'estoque' && (
        <section className="bg-white p-5 rounded-2xl border shadow-sm space-y-3">
          <div className="flex justify-between items-center">
            <h2 className="font-bold">Estoque baixo (≤ {limiteAlerta}g)</h2>
            <input type="number" value={limiteAlerta} onChange={(event) => setLimiteAlerta(Number(event.target.value))}
              className="w-24 border rounded-lg p-1.5 text-sm text-right" />
          </div>
          {estoqueBaixo.map((rolo) => (
            <div key={rolo.id} className="py-2 border-b text-sm flex justify-between">
              <Link href={`/rolo/${rolo.id}`}><strong>#{rolo.codigo_rolo}</strong> — {rolo.filamentos?.cor}</Link>
              <span className="font-bold text-red-600">{rolo.peso_atual_g}g</span>
            </div>
          ))}
          {estoqueBaixo.length === 0 && <p className="text-sm text-slate-500">Nenhum rolo abaixo do limite.</p>}
        </section>
      )}

      {aba === 'materiais' && (
        <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="bg-white p-5 rounded-2xl border shadow-sm">
            <h2 className="font-bold mb-3">Resumo por material</h2>
            {resumoPor('material').map((item) => (
              <div key={item.nome} className="border-b py-2 text-sm">
                <strong>{item.nome}</strong>: {item.quantidade} rolos • {item.peso}g • R$ {item.residual.toFixed(2)}
              </div>
            ))}
          </div>
          <div className="bg-white p-5 rounded-2xl border shadow-sm">
            <h2 className="font-bold mb-3">Resumo por marca / cor</h2>
            {resumoPor('marcaCor').map((item) => (
              <div key={item.nome} className="border-b py-2 text-sm">
                <strong>{item.nome}</strong>: {item.quantidade} rolos • {item.peso}g • R$ {item.residual.toFixed(2)}
              </div>
            ))}
          </div>
        </section>
      )}

      {aba === 'emprestados' && (
        <section className="bg-white p-5 rounded-2xl border shadow-sm space-y-2">
          <h2 className="font-bold">Rolos emprestados</h2>
          {emprestimos.filter((item) => {
            const rolo = rolos.find((r) => r.id === item.rolo_id);
            return !rolosFiltrados.length || rolosFiltrados.some((r) => r.id === item.rolo_id);
          }).map((item) => (
            <div key={item.id} className="border-b py-2 text-sm flex justify-between items-center">
              <span>Rolo #{item.rolos?.codigo_rolo ?? '—'} — <strong>{item.responsavel}</strong> desde {item.data_saida}</span>
              <Link href={`/rolo/${item.rolo_id}`} className="text-blue-700 underline">Abrir ficha</Link>
            </div>
          ))}
          {emprestimos.length === 0 && <p className="text-sm text-slate-500">Nenhum empréstimo ativo.</p>}
        </section>
      )}

      {aba === 'inativos' && (
        <section className="bg-white p-5 rounded-2xl border shadow-sm space-y-2">
          <h2 className="font-bold">Rolos vazios e descartados</h2>
          {[...vazios, ...descartados].map((rolo) => (
            <div key={rolo.id} className="border-b py-2 text-sm flex justify-between">
              <Link href={`/rolo/${rolo.id}`}><strong>#{rolo.codigo_rolo}</strong> — {rolo.filamentos?.cor}</Link>
              <span>{rolo.situacao}</span>
            </div>
          ))}
          {[...vazios, ...descartados].length === 0 &&
            <p className="text-sm text-slate-500">Nenhum rolo vazio ou descartado.</p>}
        </section>
      )}

      {aba === 'compras' && (
        <section className="bg-white p-5 rounded-2xl border shadow-sm space-y-2">
          <h2 className="font-bold">Histórico de compras</h2>
          {compras.map((compra) => (
            <div key={compra.id} className="border-b py-2 text-sm flex justify-between gap-3">
              <span>
                <strong>{compra.numero_nf || 'Sem nota fiscal'}</strong> • {compra.data_aquisicao}
                {' '}• {compra.fornecedor || 'Fornecedor não informado'}
              </span>
              <span className="font-medium">R$ {Number(compra.valor_total || 0).toFixed(2)}</span>
            </div>
          ))}
          {compras.length === 0 && <p className="text-sm text-slate-500">Nenhuma compra registrada.</p>}
        </section>
      )}
    </main>
  );
}
