'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, FileSpreadsheet, FileText, Files } from 'lucide-react';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { supabase } from '@/lib/supabase';
import { firstRelation, getErrorMessage, SituacaoRolo } from '@/lib/domain';

interface RoloRelatorio {
  id: string;
  filamento_id: string;
  compra_id: string | null;
  item_compra_id: string | null;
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

interface ItemCompraRelatorio {
  id: string;
  compra_id: string;
  filamento_id: string;
  quantidade: number;
  peso_inicial_g: number;
  valor_unitario: number | null;
  filamentos: {
    cor: string;
    nome_comercial: string;
    materiais: { nome: string } | null;
    marcas: { nome: string } | null;
  } | null;
}

interface LinhaResumoNota {
  quantidade: number;
  material: string;
  cor: string;
  marca: string;
  pesoInicial: number;
  pesoAtual: number;
  percentual: string;
  valorUnitario: number | null;
  valorTotal: number;
}

interface ResumoNota {
  numero: string;
  data: string;
  linhas: LinhaResumoNota[];
  valorTotal: number;
}

type AbaRelatorio = 'estoque' | 'materiais' | 'emprestados' | 'inativos' | 'compras';

function dataBrasileira(data: string) {
  return new Date(`${data}T00:00:00`).toLocaleDateString('pt-BR');
}

export default function RelatoriosPage() {
  const [rolos, setRolos] = useState<RoloRelatorio[]>([]);
  const [emprestimos, setEmprestimos] = useState<EmprestimoRelatorio[]>([]);
  const [compras, setCompras] = useState<CompraRelatorio[]>([]);
  const [itensCompra, setItensCompra] = useState<ItemCompraRelatorio[]>([]);
  const [aba, setAba] = useState<AbaRelatorio>('estoque');
  const [materialFiltro, setMaterialFiltro] = useState('Todos');
  const [marcaFiltro, setMarcaFiltro] = useState('Todos');
  const [situacaoFiltro, setSituacaoFiltro] = useState<'Todos' | SituacaoRolo>('Todos');
  const [ordemResumoMarcaCor, setOrdemResumoMarcaCor] = useState<'marca' | 'cor' | 'quantidade' | 'peso'>('marca');
  const [limiteAlerta, setLimiteAlerta] = useState(200);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState('');

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [resultadoRolos, resultadoEmprestimos, resultadoCompras, resultadoItens] = await Promise.all([
          supabase.from('rolos').select(`
            id, filamento_id, compra_id, item_compra_id, codigo_rolo, peso_inicial_g, peso_atual_g, valor_unitario,
            fornecedor, localizacao, situacao, data_compra, ativo,
            filamentos ( cor, nome_comercial, materiais(nome), marcas(nome) )
          `).order('codigo_rolo'),
          supabase.from('emprestimos').select('id, rolo_id, responsavel, data_saida, data_devolucao, rolos(codigo_rolo)')
            .is('data_devolucao', null).order('data_saida', { ascending: false }),
          supabase.from('compras').select('id, numero_nf, data_aquisicao, fornecedor, valor_total')
            .order('data_aquisicao', { ascending: false }),
          supabase.from('itens_compra')
            .select('id, compra_id, filamento_id, quantidade, peso_inicial_g, valor_unitario, filamentos(cor, nome_comercial, materiais(nome), marcas(nome))'),
        ]);
        if (!active) return;
        const queryError = resultadoRolos.error || resultadoEmprestimos.error ||
          resultadoCompras.error || resultadoItens.error;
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
        setItensCompra((resultadoItens.data ?? []).map((item) => {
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
    return [...mapa.entries()].map(([nome, valores]) => {
      const separador = nome.indexOf(' / ');
      return {
        nome,
        marca: campo === 'marcaCor' && separador >= 0 ? nome.slice(0, separador) : '',
        cor: campo === 'marcaCor' && separador >= 0 ? nome.slice(separador + 3) : '',
        ...valores,
      };
    });
  }

  const resumoMarcaCor = resumoPor('marcaCor').sort((a, b) => {
    if (ordemResumoMarcaCor === 'quantidade') {
      return b.quantidade - a.quantidade ||
        a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' });
    }
    if (ordemResumoMarcaCor === 'peso') {
      return b.peso - a.peso ||
        a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' });
    }
    const textoA = ordemResumoMarcaCor === 'cor' ? a.cor : a.marca;
    const textoB = ordemResumoMarcaCor === 'cor' ? b.cor : b.marca;
    return textoA.localeCompare(textoB, 'pt-BR', { sensitivity: 'base' }) ||
      a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' });
  });

  function montarLinhasExportacao() {
    return rolos.map((rolo) => {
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

  function montarResumoNotas(): ResumoNota[] {
    return compras.map((compra) => {
      const itensDaCompra = itensCompra.filter((item) => item.compra_id === compra.id);
      const rolosUsados = new Set<string>();
      const linhas: LinhaResumoNota[] = itensDaCompra.map((item) => {
        const rolosDoItem = rolos.filter((rolo) =>
          !rolosUsados.has(rolo.id) && (
            rolo.item_compra_id === item.id ||
            (!rolo.item_compra_id &&
              rolo.compra_id === compra.id &&
              rolo.filamento_id === item.filamento_id)
          )
        );
        rolosDoItem.forEach((rolo) => rolosUsados.add(rolo.id));
        const quantidade = Math.max(item.quantidade, rolosDoItem.length);
        const pesoInicialRolos = rolosDoItem.reduce(
          (total, rolo) => total + Number(rolo.peso_inicial_g || 0), 0
        );
        const pesoInicial = pesoInicialRolos +
          Math.max(0, item.quantidade - rolosDoItem.length) * Number(item.peso_inicial_g || 0);
        const pesoAtual = rolosDoItem.reduce(
          (total, rolo) => total + Number(rolo.peso_atual_g || 0), 0
        );
        const valorUnitario = item.valor_unitario === null ? null : Number(item.valor_unitario);
        return {
          quantidade,
          material: item.filamentos?.materiais?.nome || '',
          cor: item.filamentos?.cor || item.filamentos?.nome_comercial || '',
          marca: item.filamentos?.marcas?.nome || '',
          pesoInicial,
          pesoAtual,
          percentual: pesoInicial > 0 ? `${((pesoAtual / pesoInicial) * 100).toFixed(1)}%` : '0%',
          valorUnitario,
          valorTotal: (valorUnitario ?? 0) * item.quantidade,
        };
      });

      const rolosSemItem = rolos.filter((rolo) =>
        rolo.compra_id === compra.id && !rolosUsados.has(rolo.id)
      );
      const gruposSemItem = new Map<string, RoloRelatorio[]>();
      rolosSemItem.forEach((rolo) => {
        const grupo = gruposSemItem.get(rolo.filamento_id) ?? [];
        grupo.push(rolo);
        gruposSemItem.set(rolo.filamento_id, grupo);
      });
      gruposSemItem.forEach((grupo) => {
        const primeiro = grupo[0];
        const pesoInicial = grupo.reduce((total, rolo) => total + Number(rolo.peso_inicial_g || 0), 0);
        const pesoAtual = grupo.reduce((total, rolo) => total + Number(rolo.peso_atual_g || 0), 0);
        const valorUnitario = primeiro.valor_unitario === null ? null : Number(primeiro.valor_unitario);
        linhas.push({
          quantidade: grupo.length,
          material: primeiro.filamentos?.materiais?.nome || '',
          cor: primeiro.filamentos?.cor || primeiro.filamentos?.nome_comercial || '',
          marca: primeiro.filamentos?.marcas?.nome || '',
          pesoInicial,
          pesoAtual,
          percentual: pesoInicial > 0 ? `${((pesoAtual / pesoInicial) * 100).toFixed(1)}%` : '0%',
          valorUnitario,
          valorTotal: (valorUnitario ?? 0) * grupo.length,
        });
      });

      return {
        numero: compra.numero_nf || 'Sem número',
        data: dataBrasileira(compra.data_aquisicao),
        linhas,
        valorTotal: linhas.reduce((total, linha) => total + linha.valorTotal, 0),
      };
    });
  }

  function exportarExcel() {
    const colunasResumo = [
      'Qtd',
      'Tipo de Filamento',
      'Cor / Especificação',
      'Marca',
      'Peso Ini (g)',
      'Peso Atual (g)',
      '% Restante',
      'Valor Unit. (R$)',
      'Valor Total (R$)',
    ];
    const resumo = montarResumoNotas();
    const linhasResumo: (string | number | null)[][] = [];
    resumo.forEach((nota) => {
      linhasResumo.push([`NOTA FISCAL: ${nota.numero} | Data de Compra: ${nota.data}`]);
      linhasResumo.push(colunasResumo);
      nota.linhas.forEach((linha) => linhasResumo.push([
        linha.quantidade,
        linha.material,
        linha.cor,
        linha.marca,
        linha.pesoInicial,
        linha.pesoAtual,
        linha.percentual,
        linha.valorUnitario,
        linha.valorTotal,
      ]));
      linhasResumo.push([
        `TOTAL NOTA FISCAL ${nota.numero}`,
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        nota.valorTotal,
      ]);
      linhasResumo.push([]);
    });
    if (resumo.length === 0) {
      linhasResumo.push(['Resumo por Nota Fiscal']);
      linhasResumo.push(colunasResumo);
    }

    const planilhaResumo = XLSX.utils.aoa_to_sheet(linhasResumo);
    planilhaResumo['!cols'] = [
      { wch: 10 }, { wch: 22 }, { wch: 24 }, { wch: 18 }, { wch: 15 },
      { wch: 16 }, { wch: 14 }, { wch: 18 }, { wch: 18 },
    ];
    const dados = montarLinhasExportacao();
    const planilhaEstoque = XLSX.utils.json_to_sheet(dados);
    const pasta = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(pasta, planilhaResumo, 'Resumo por Nota Fiscal');
    XLSX.utils.book_append_sheet(pasta, planilhaEstoque, 'Estoque Detalhado');
    XLSX.writeFile(pasta, `estoque-filamentos-${new Date().toISOString().slice(0, 10)}.xlsx`);
  }

  function exportarPDF() {
    const dados = montarLinhasExportacao();
    const resumo = montarResumoNotas();
    const doc = new jsPDF({ orientation: 'landscape' });
    doc.setFontSize(14);
    doc.text('Relatório de Estoque - Filamentos 3D', 14, 15);
    doc.setFontSize(10);
    doc.text('Resumo por Nota Fiscal', 14, 22);
    let inicioDetalhado = 32;
    if (resumo.length > 0) {
      let finalResumo = 26;
      const linhasPdf = resumo.flatMap((nota) => [
        [{
          content: `NOTA FISCAL: ${nota.numero} | Data de Compra: ${nota.data}`,
          colSpan: 10,
          styles: { fontStyle: 'bold' as const, fillColor: [226, 232, 240] as [number, number, number] },
        }],
        ...nota.linhas.map((linha) => [
          '', linha.quantidade, linha.material, linha.cor, linha.marca,
          linha.pesoInicial, linha.pesoAtual, linha.percentual,
          linha.valorUnitario === null ? '' : linha.valorUnitario.toFixed(2),
          linha.valorTotal.toFixed(2),
        ]),
        [{
          content: `TOTAL NOTA FISCAL ${nota.numero}: R$ ${nota.valorTotal.toFixed(2)}`,
          colSpan: 10,
          styles: { fontStyle: 'bold' as const },
        }],
      ]);
      autoTable(doc, {
        head: [[
          'Nota / Data', 'Qtd', 'Tipo de Filamento', 'Cor / Especificação', 'Marca',
          'Peso Ini (g)', 'Peso Atual (g)', '% Restante', 'Valor Unit. (R$)', 'Valor Total (R$)',
        ]],
        body: linhasPdf,
        startY: 26,
        styles: { fontSize: 6.5, cellPadding: 1.5 },
        headStyles: { fillColor: [219, 228, 245] },
        didDrawPage: (dadosPagina) => {
          if (dadosPagina.cursor) finalResumo = dadosPagina.cursor.y;
        },
      });
      inicioDetalhado = finalResumo + 10;
    } else {
      doc.setFontSize(9);
      doc.text('Nenhuma nota fiscal cadastrada.', 14, 29);
      inicioDetalhado = 36;
    }
    doc.setFontSize(12);
    doc.text('Estoque Detalhado', 14, inicioDetalhado);
    autoTable(doc, {
      head: [Object.keys(dados[0] ?? {})],
      body: dados.map((linha) => Object.values(linha)),
      startY: inicioDetalhado + 4,
      styles: { fontSize: 8 },
    });
    doc.save(`estoque-filamentos-${new Date().toISOString().slice(0, 10)}.pdf`);
  }

  if (loading) return <p className="p-6 text-slate-600">Calculando indicadores...</p>;

  return (
    <main className="report-page space-y-4">
      <header className="mb-6 flex flex-col gap-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="flex min-w-0 items-center gap-3">
          <Link href="/" aria-label="Voltar ao catálogo" title="Voltar ao catálogo"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 hover:text-slate-900">
            <ArrowLeft size={18} aria-hidden="true" />
          </Link>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Painel e Relatórios</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 sm:justify-end">
          <Link href="/notas" className="inline-flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50">
            <Files size={16} aria-hidden="true" />Notas fiscais
          </Link>
          <button onClick={exportarExcel} className="inline-flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-emerald-600 px-4 text-sm font-medium text-white hover:bg-emerald-700">
            <FileSpreadsheet size={16} aria-hidden="true" />Exportar Excel
          </button>
          <button onClick={exportarPDF} className="inline-flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-800">
            <FileText size={16} aria-hidden="true" />Exportar PDF
          </button>
        </div>
      </header>

      {erro && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{erro}</p>}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-6">
        <select value={materialFiltro} onChange={(event) => setMaterialFiltro(event.target.value)}
          aria-label="Filtrar por material"
          className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-700 shadow-xs focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-500/20">
          <option value="Todos">Todos materiais</option>
          {materiais.map((material) => <option key={material} value={material}>{material}</option>)}
        </select>
        <select value={marcaFiltro} onChange={(event) => setMarcaFiltro(event.target.value)}
          aria-label="Filtrar por marca"
          className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-700 shadow-xs focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-500/20">
          <option value="Todos">Todas marcas</option>
          {marcas.map((marca) => <option key={marca} value={marca}>{marca}</option>)}
        </select>
        <select value={situacaoFiltro} onChange={(event) => setSituacaoFiltro(event.target.value as 'Todos' | SituacaoRolo)}
          aria-label="Filtrar por situação"
          className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-700 shadow-xs focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-500/20">
          <option value="Todos">Todas situações</option>
          {(['Disponível', 'Em uso', 'Emprestado', 'Vazio', 'Descartado'] as SituacaoRolo[])
            .map((situacao) => <option key={situacao} value={situacao}>{situacao}</option>)}
        </select>
      </div>

      <div role="navigation" aria-label="Seções do relatório"
        className="flex w-full items-center gap-6 overflow-x-auto border-b border-slate-200 mb-6">
        {([
          ['estoque', 'Estoque'],
          ['materiais', 'Materiais e marcas'],
          ['emprestados', 'Filamentos emprestados'],
          ['inativos', 'Vazios e descartados'],
          ['compras', 'Histórico de compras'],
        ] as [AbaRelatorio, string][]).map(([valor, rotulo]) => (
          <button key={valor} type="button" onClick={() => setAba(valor)}
            aria-pressed={aba === valor}
            className={`pb-3 text-sm font-medium whitespace-nowrap border-b-2 transition-colors ${
              aba === valor
                ? 'border-teal-600 text-teal-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}>
            {rotulo}
          </button>
        ))}
      </div>

      <section className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-2xl border shadow-sm">
          <span className="text-xs text-slate-500">Filamentos ativos / total</span>
          <strong className="text-2xl block tabular-nums">{ativos.length} / {rolosFiltrados.length}</strong>
        </div>
        <div className="bg-white p-4 rounded-2xl border shadow-sm">
          <span className="text-xs text-slate-500">Peso ativo</span>
          <strong className="text-2xl block tabular-nums">{(pesoTotalAtivo / 1000).toFixed(2)} kg</strong>
        </div>
        <div className="bg-white p-4 rounded-2xl border shadow-sm">
          <span className="text-xs text-slate-500">Valor residual</span>
          <strong className="text-2xl block tabular-nums">R$ {valorResidualTotal.toFixed(2)}</strong>
        </div>
        <div className="bg-white p-4 rounded-2xl border shadow-sm">
          <span className="text-xs text-slate-500">Emprestados / vazios</span>
          <strong className="text-2xl block tabular-nums">{emprestados.length} / {vazios.length}</strong>
        </div>
      </section>

      {aba === 'estoque' && (
        <section className="bg-white p-5 rounded-2xl border shadow-sm space-y-3">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <h2 className="font-bold">Estoque baixo (≤ {limiteAlerta}g)</h2>
            <input type="number" value={limiteAlerta} onChange={(event) => setLimiteAlerta(Number(event.target.value))}
              className="min-h-[44px] w-full border rounded-lg p-1.5 text-right sm:w-24" />
          </div>
          {estoqueBaixo.map((rolo) => (
            <div key={rolo.id} className="flex flex-wrap justify-between gap-2 border-b py-2 text-sm">
              <Link href={`/rolo/${rolo.id}`} className="min-w-0 break-words"><strong>#{rolo.codigo_rolo}</strong> — {rolo.filamentos?.cor}</Link>
              <span className="font-bold text-red-600 tabular-nums">{rolo.peso_atual_g}g</span>
            </div>
          ))}
          {estoqueBaixo.length === 0 && <p className="text-sm text-slate-500">Nenhum filamento abaixo do limite.</p>}
        </section>
      )}

      {aba === 'materiais' && (
        <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="bg-white p-5 rounded-2xl border shadow-sm">
            <h2 className="font-bold mb-3">Resumo por material</h2>
            <div className="report-summary-list divide-y divide-slate-100">
              {resumoPor('material').map((item) => (
                <div key={item.nome} className="report-summary-row">
                  <strong className="report-summary-row__title">{item.nome}</strong>
                  <div className="report-summary-row__metrics">
                    <span className="report-summary-row__count">{item.quantidade} filamentos</span>
                    <span>{item.peso}g</span>
                    <span>R$ {item.residual.toFixed(2)}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="bg-white p-5 rounded-2xl border shadow-sm">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-bold">Resumo por marca / cor</h2>
              <label className="text-xs text-slate-600">
                Ordenar por
                <select value={ordemResumoMarcaCor}
                  onChange={(event) => setOrdemResumoMarcaCor(
                    event.target.value as typeof ordemResumoMarcaCor
                  )}
                  className="ml-2 rounded-lg border bg-white p-2 text-sm">
                  <option value="marca">Marca A–Z</option>
                  <option value="cor">Cor A–Z</option>
                  <option value="quantidade">Quantidade</option>
                  <option value="peso">Peso</option>
                </select>
              </label>
            </div>
            <div className="report-summary-list divide-y divide-slate-100">
              {resumoMarcaCor.map((item) => (
                <div key={item.nome} className="report-summary-row">
                  <strong className="report-summary-row__title">{item.nome}</strong>
                  <div className="report-summary-row__metrics">
                    <span className="report-summary-row__count">{item.quantidade} filamentos</span>
                    <span>{item.peso}g</span>
                    <span>R$ {item.residual.toFixed(2)}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {aba === 'emprestados' && (
        <section className="bg-white p-5 rounded-2xl border shadow-sm space-y-2">
          <h2 className="font-bold">Filamentos emprestados</h2>
          {emprestimos.filter((item) => {
            const rolo = rolos.find((r) => r.id === item.rolo_id);
            return !rolosFiltrados.length || rolosFiltrados.some((r) => r.id === item.rolo_id);
          }).map((item) => (
            <div key={item.id} className="flex flex-col justify-between gap-2 border-b py-2 text-sm sm:flex-row sm:items-center">
              <span className="min-w-0 break-words">Filamento #{item.rolos?.codigo_rolo ?? '—'} — <strong>{item.responsavel}</strong> desde {item.data_saida}</span>
              <Link href={`/rolo/${item.rolo_id}`} className="text-blue-700 underline sm:shrink-0">Abrir ficha</Link>
            </div>
          ))}
          {emprestimos.length === 0 && <p className="text-sm text-slate-500">Nenhum empréstimo ativo.</p>}
        </section>
      )}

      {aba === 'inativos' && (
        <section className="bg-white p-5 rounded-2xl border shadow-sm space-y-2">
          <h2 className="font-bold">Filamentos vazios e descartados</h2>
          {[...vazios, ...descartados].map((rolo) => (
            <div key={rolo.id} className="flex flex-wrap justify-between gap-2 border-b py-2 text-sm">
              <Link href={`/rolo/${rolo.id}`} className="min-w-0 break-words"><strong>#{rolo.codigo_rolo}</strong> — {rolo.filamentos?.cor}</Link>
              <span>{rolo.situacao}</span>
            </div>
          ))}
          {[...vazios, ...descartados].length === 0 &&
            <p className="text-sm text-slate-500">Nenhum filamento vazio ou descartado.</p>}
        </section>
      )}

      {aba === 'compras' && (
        <section className="bg-white p-5 rounded-2xl border shadow-sm space-y-2">
          <h2 className="font-bold">Histórico de compras</h2>
          {compras.map((compra) => {
            const itensDaCompra = itensCompra.filter((item) => item.compra_id === compra.id);
            const totalCalculado = itensDaCompra.length > 0 &&
              itensDaCompra.every((item) => item.valor_unitario !== null)
              ? itensDaCompra.reduce(
                (total, item) => total + Number(item.valor_unitario) * item.quantidade,
                0
              )
              : null;
            const valorTotal = compra.valor_total ?? totalCalculado;
            return (
              <div key={compra.id} className="flex flex-col justify-between gap-2 border-b py-2 text-sm sm:flex-row sm:gap-3">
                <span className="min-w-0 break-words">
                  <strong>{compra.numero_nf || 'Sem nota fiscal'}</strong> • {compra.data_aquisicao}
                  {' '}• {compra.fornecedor || 'Fornecedor não informado'}
                </span>
                <span className="font-medium">
                  {valorTotal === null ? '—' : `R$ ${Number(valorTotal).toFixed(2)}`}
                </span>
              </div>
            );
          })}
          {compras.length === 0 && <p className="text-sm text-slate-500">Nenhuma compra registrada.</p>}
        </section>
      )}
    </main>
  );
}
