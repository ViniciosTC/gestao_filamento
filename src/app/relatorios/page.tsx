'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import Link from 'next/link';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { firstRelation, getErrorMessage, RelatorioRolo } from '@/lib/domain';

export default function RelatoriosPage() {
  const [rolos, setRolos] = useState<RelatorioRolo[]>([]);
  const [limiteAlerta, setLimiteAlerta] = useState(200);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState('');

  useEffect(() => {
    let active = true;
    void (async () => {
      const { data, error } = await supabase
      .from('rolos')
      .select(`
        codigo_rolo, peso_inicial_g, peso_atual_g, valor_unitario, fornecedor, localizacao, situacao, data_compra,
        filamentos ( cor, nome_comercial, materiais(nome), marcas(nome) )
      `)
      .order('codigo_rolo');
      if (!active) return;
      if (error) throw error;
      const normalizedRows = (data ?? []).map((row) => {
        const filamento = firstRelation(row.filamentos);
        return {
          ...row,
          filamentos: filamento
            ? {
                ...filamento,
                materiais: firstRelation(filamento.materiais),
                marcas: firstRelation(filamento.marcas),
              }
            : null,
        };
      });
      setRolos(normalizedRows);
      setErro('');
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
  }, []);

  // Cálculos dos indicadores (Módulo 3.7)
  const ativos = rolos.filter((r) => ['Disponível', 'Em uso', 'Emprestado'].includes(r.situacao));
  const disponiveisOuUso = rolos.filter((r) => ['Disponível', 'Em uso'].includes(r.situacao));
  const pesoTotalAtivo = ativos.reduce((acc, r) => acc + Number(r.peso_atual_g || 0), 0);
  const estoqueBaixo = disponiveisOuUso.filter((r) => Number(r.peso_atual_g) <= limiteAlerta);
  const vazios = rolos.filter((r) => r.situacao === 'Vazio');
  const emprestados = rolos.filter((r) => r.situacao === 'Emprestado');

  const valorAquisicaoTotal = rolos.reduce((acc, r) => acc + Number(r.valor_unitario || 0), 0);
  const valorResidualTotal = ativos.reduce((acc, r) => {
    if (!r.valor_unitario || !r.peso_inicial_g) return acc;
    return acc + (Number(r.peso_atual_g) / Number(r.peso_inicial_g)) * Number(r.valor_unitario);
  }, 0);

  // Preparar linhas padronizadas para exportação
  function montarLinhasExportacao() {
    return rolos.map((r) => {
      const perc = r.peso_inicial_g > 0
        ? ((r.peso_atual_g / r.peso_inicial_g) * 100).toFixed(1) + '%'
        : '0%';
      const residual = r.valor_unitario !== null && r.peso_inicial_g > 0
        ? ((r.peso_atual_g / r.peso_inicial_g) * r.valor_unitario).toFixed(2)
        : '0.00';

      return {
        Código: `#${r.codigo_rolo}`,
        Material: r.filamentos?.materiais?.nome || '',
        Marca: r.filamentos?.marcas?.nome || '',
        Cor: r.filamentos?.cor || '',
        Situação: r.situacao,
        'Peso Inicial (g)': r.peso_inicial_g,
        'Peso Atual (g)': r.peso_atual_g,
        'Restante (%)': perc,
        'Valor Pago (R$)': r.valor_unitario !== null ? Number(r.valor_unitario).toFixed(2) : '',
        'Valor Residual (R$)': residual,
        Localização: r.localizacao || '',
      };
    });
  }

  // Exportar Excel (RG-07)
  function exportarExcel() {
    const dados = montarLinhasExportacao();
    const ws = XLSX.utils.json_to_sheet(dados);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Estoque Filamentos');
    XLSX.writeFile(wb, `estoque-filamentos-3d-${new Date().toISOString().slice(0, 10)}.xlsx`);
  }

  // Exportar PDF (RG-08)
  function exportarPDF() {
    const doc = new jsPDF({ orientation: 'landscape' });
    doc.setFontSize(14);
    doc.text('Relatório de Estoque - Filamentos 3D', 14, 15);
    doc.setFontSize(10);
    doc.text(
      `Ativos: ${ativos.length} rolos | Peso Total: ${(pesoTotalAtivo / 1000).toFixed(2)} kg | Valor Residual: R$ ${valorResidualTotal.toFixed(2)}`,
      14,
      22
    );

    const dados = montarLinhasExportacao();
    const colunas = Object.keys(dados[0] || {});
    const linhas = dados.map((obj) => Object.values(obj));

    autoTable(doc, {
      head: [colunas],
      body: linhas,
      startY: 28,
      styles: { fontSize: 8 },
    });

    doc.save(`estoque-filamentos-3d-${new Date().toISOString().slice(0, 10)}.pdf`);
  }

  if (loading) return <p className="p-6 text-slate-600">Calculando indicadores...</p>;

  return (
    <main className="max-w-5xl mx-auto p-4 space-y-6 pb-16">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <div>
          <Link href="/" className="text-sm text-slate-500 hover:text-slate-900">← Voltar ao catálogo</Link>
          <h1 className="text-2xl font-bold text-slate-900">Painel e Relatórios</h1>
        </div>

        <div className="flex gap-2">
          <button onClick={exportarExcel} className="bg-emerald-700 text-white px-4 py-2 rounded-lg text-sm font-medium">
            Exportar Excel
          </button>
          <button onClick={exportarPDF} className="bg-slate-900 text-white px-4 py-2 rounded-lg text-sm font-medium">
            Exportar PDF
          </button>
        </div>
      </div>

      {erro && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{erro}</p>}

      {/* Cards de Indicadores */}
      <section className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-2xl border shadow-sm">
          <span className="text-xs text-slate-500">Rolos Ativos / Total</span>
          <strong className="text-2xl font-bold text-slate-900 block mt-1">{ativos.length} / {rolos.length}</strong>
          <span className="text-xs text-slate-500">{disponiveisOuUso.length} disponíveis/em uso</span>
        </div>

        <div className="bg-white p-4 rounded-2xl border shadow-sm">
          <span className="text-xs text-slate-500">Peso Total Ativo</span>
          <strong className="text-2xl font-bold text-slate-900 block mt-1">{(pesoTotalAtivo / 1000).toFixed(2)} kg</strong>
          <span className="text-xs text-slate-500">{pesoTotalAtivo.toFixed(0)} gramas</span>
        </div>

        <div className="bg-white p-4 rounded-2xl border shadow-sm">
          <span className="text-xs text-slate-500">Valor Aquisição Total</span>
          <strong className="text-2xl font-bold text-slate-900 block mt-1">R$ {valorAquisicaoTotal.toFixed(2)}</strong>
          <span className="text-xs text-emerald-700 font-medium">Residual: R$ {valorResidualTotal.toFixed(2)}</span>
        </div>

        <div className="bg-white p-4 rounded-2xl border shadow-sm">
          <span className="text-xs text-slate-500">Alertas e Status</span>
          <strong className="text-2xl font-bold text-amber-600 block mt-1">{estoqueBaixo.length} baixos</strong>
          <span className="text-xs text-slate-500">{emprestados.length} emprestados • {vazios.length} vazios</span>
        </div>
      </section>

      {/* Lista de Estoque Baixo */}
      <section className="bg-white p-5 rounded-2xl border shadow-sm space-y-3">
        <div className="flex justify-between items-center">
          <h2 className="font-bold text-slate-900">Alerta de Estoque Baixo (≤ {limiteAlerta}g)</h2>
          <input
            type="number"
            value={limiteAlerta}
            onChange={(e) => setLimiteAlerta(Number(e.target.value))}
            className="w-24 border rounded-lg p-1.5 text-sm text-right"
          />
        </div>

        {estoqueBaixo.length === 0 ? (
          <p className="text-sm text-slate-500">Nenhum rolo abaixo do limite configurado.</p>
        ) : (
          <div className="divide-y text-sm">
            {estoqueBaixo.map((r) => (
              <div key={r.codigo_rolo} className="py-2 flex justify-between">
                <span>
                  <strong>#{r.codigo_rolo}</strong> — {r.filamentos?.cor} ({r.filamentos?.materiais?.nome} • {r.filamentos?.marcas?.nome})
                </span>
                <span className="font-bold text-red-600">{r.peso_atual_g}g restantes</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}