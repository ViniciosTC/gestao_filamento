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
import {
  Emprestimo,
  firstRelation,
  Fotografia,
  getErrorMessage,
  Movimentacao,
  PerfilImpressao,
  RoloDetalhe,
  SituacaoRolo,
} from '@/lib/domain';

function isSituacaoRolo(value: string): value is SituacaoRolo {
  return value === 'Disponível' ||
    value === 'Em uso' ||
    value === 'Emprestado' ||
    value === 'Vazio' ||
    value === 'Descartado';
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

  useEffect(() => {
    let active = true;

    void (async () => {
      const { data: r, error } = await supabase
      .from('rolos')
      .select(`
        *,
        compras ( numero_nf, data_aquisicao, fornecedor, valor_total ),
        filamentos (
          id, cor, nome_comercial, acabamento, diametro, peso_nominal_g, material_id, foto_principal_url,
          materiais ( nome ),
          marcas ( nome )
        )
      `)
      .eq('id', id)
      .single();

      if (!active) return;
      if (error || !r) {
        setErro(error?.message || 'Rolo não encontrado.');
        router.replace('/');
        return;
      }

      const filamento = firstRelation(r.filamentos);
      if (!filamento) {
        setErro('O rolo não possui um filamento associado.');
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
        { data: emp, error: emprestimoError }, { data: p, error: perfisError }] = await Promise.all([
        supabase
          .from('fotografias')
          .select('*')
          .or(`rolo_id.eq.${id},filamento_id.eq.${filamento.id}`)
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
      ]);

      if (!active) return;
      const queryError = fotosError || historicoError || emprestimoError || perfisError;
      if (queryError) throw queryError;

      setRolo(roloCarregado);
      setFotos(f ?? []);
      setHistorico(h ?? []);
      setEmprestimoAtivo(emp);
      setPerfisCompativeis((p ?? []).map((perfil) => ({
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
    const entrada = prompt('Novo peso em gramas:', String(rolo.peso_atual_g));
    if (entrada === null) return;
    const novoPeso = Number(entrada.trim());
    if (!entrada.trim() || !Number.isFinite(novoPeso) || novoPeso < 0) {
      setErro('Peso inválido.');
      return;
    }

    setErro('');
    try {
      await registrarPesagem({ roloId: rolo.id, novoPesoG: novoPeso });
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
          await registrarPesagem({ roloId: rolo.id, novoPesoG: novoPeso, ajusteJustificado: true });
          setReloadKey((key) => key + 1);
          setErro('');
        } catch (adjustmentError: unknown) {
          setErro(`Não foi possível registrar o ajuste: ${getErrorMessage(adjustmentError)}`);
        }
      }
    }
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

  // Alterar situação manualmente (Disponível, Em uso, Descartado)
  async function handleMudarSituacao(novaSituacao: SituacaoRolo) {
    if (!rolo) return;
    if (novaSituacao === rolo.situacao) return;
    if (novaSituacao === 'Vazio' && rolo.peso_atual_g > 0) {
      if (!confirm('O peso atual ainda é maior que 0g. Deseja marcar como Vazio mesmo assim?')) return;
    }

    setErro('');
    try {
      const { error: roloError } = await supabase.from('rolos')
        .update({ situacao: novaSituacao })
        .eq('id', rolo.id);
      if (roloError) throw roloError;

      const { error: historyError } = await supabase.from('movimentacoes').insert({
        rolo_id: rolo.id,
        tipo: 'Situacao',
        situacao_anterior: rolo.situacao,
        situacao_nova: novaSituacao,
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
      <main className="p-6 space-y-3">
        <p role="alert" className="text-sm text-red-700">{erro || 'Rolo não encontrado.'}</p>
        <button onClick={() => router.push('/')} className="text-sm underline">Voltar ao estoque</button>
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

  return (
    <main className="max-w-4xl mx-auto p-4 space-y-6 pb-16">
      {erro && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{erro}</p>}
      <button onClick={() => router.push('/')} className="text-sm text-slate-600 hover:text-slate-900">
        ← Voltar ao catálogo
      </button>

      {/* Cabeçalho da Ficha */}
      <section className="bg-white p-5 rounded-2xl border shadow-sm space-y-4">
        <div className="flex flex-wrap justify-between items-start gap-4">
          <div>
            <span className="text-xs font-mono bg-slate-100 px-2 py-1 rounded text-slate-700">
              Rolo #{rolo.codigo_rolo}
            </span>
            <h1 className="text-2xl font-bold text-slate-900 mt-1">{rolo.filamentos.cor}</h1>
            <p className="text-slate-600">
              {rolo.filamentos.materiais.nome} • {rolo.filamentos.marcas.nome} ({rolo.filamentos.nome_comercial})
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <select
              value={rolo.situacao}
              onChange={(e) => {
                if (isSituacaoRolo(e.target.value)) void handleMudarSituacao(e.target.value);
              }}
              disabled={rolo.situacao === 'Emprestado'}
              className="border rounded-lg px-3 py-2 text-sm font-medium bg-slate-50"
            >
              <option value="Disponível">Disponível</option>
              <option value="Em uso">Em uso</option>
              <option value="Vazio">Vazio</option>
              <option value="Descartado">Descartado</option>
              {rolo.situacao === 'Emprestado' && <option value="Emprestado">Emprestado</option>}
            </select>

            <button
              onClick={handleAtualizarPeso}
              className="bg-slate-900 text-white px-4 py-2 rounded-lg text-sm font-medium"
            >
              Pesar Rolo
            </button>
          </div>
        </div>

        {/* Indicadores do Rolo */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t">
          <div className="p-3 bg-slate-50 rounded-xl">
            <span className="text-xs text-slate-500 block">Peso Atual</span>
            <strong className="text-lg text-slate-900">{rolo.peso_atual_g}g</strong>
            <span className="text-xs text-slate-500 block">de {rolo.peso_inicial_g}g ({percentualRestante}%)</span>
          </div>
          <div className="p-3 bg-slate-50 rounded-xl">
            <span className="text-xs text-slate-500 block">Consumo Acumulado</span>
            <strong className="text-lg text-slate-900">{consumoAcumulado}g</strong>
          </div>
          <div className="p-3 bg-slate-50 rounded-xl">
            <span className="text-xs text-slate-500 block">Valor Aquisição</span>
            <strong className="text-lg text-slate-900">
              {rolo.valor_unitario ? `R$ ${Number(rolo.valor_unitario).toFixed(2)}` : '—'}
            </strong>
          </div>
          <div className="p-3 bg-slate-50 rounded-xl">
            <span className="text-xs text-slate-500 block">Valor Residual Est.</span>
            <strong className="text-lg text-emerald-700">
              {valorResidual ? `R$ ${valorResidual}` : '—'}
            </strong>
          </div>
        </div>

        {/* Controle de Empréstimo */}
        <div className="pt-2 border-t flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm text-slate-600">
            <strong>Localização:</strong> {rolo.localizacao || 'Não informada'} •{' '}
            <strong>Fornecedor:</strong> {rolo.fornecedor || '—'}
            {rolo.compras?.numero_nf && ` • NF: ${rolo.compras.numero_nf}`}
            {rolo.compras && ` • Compra: ${new Date(`${rolo.compras.data_aquisicao}T00:00:00`).toLocaleDateString('pt-BR')}`}
          </div>

          {emprestimoAtivo ? (
            <div className="flex items-center gap-3 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-lg">
              <span className="text-xs text-amber-900">
                Emprestado para <strong>{emprestimoAtivo.responsavel}</strong> desde {emprestimoAtivo.data_saida}
              </span>
              <button onClick={handleDevolver} className="text-xs bg-amber-600 text-white px-2.5 py-1 rounded">
                Registrar Devolução
              </button>
            </div>
          ) : (
            <button onClick={handleEmprestar} className="text-xs border px-3 py-1.5 rounded-lg hover:bg-slate-50">
              Emprestar Rolo
            </button>
          )}
        </div>
      </section>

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
                  Bico: {p.temp_bico}°C • Mesa: {p.temp_mesa}°C • Velocidade: {p.velocidade_mms} mm/s
                </p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Galeria e Upload de Fotos do Rolo */}
      <section className="bg-white p-5 rounded-2xl border shadow-sm space-y-4">
        <h2 className="font-bold text-slate-900">Fotografias do Rolo e Produto</h2>
        <UploadFotoForm
          roloId={rolo.id}
          filamentoId={rolo.filamentos.id}
          onSucesso={() => setReloadKey((key) => key + 1)}
        />

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {fotos.map((foto) => (
            <a key={foto.id} href={foto.url} target="_blank" rel="noreferrer" className="group block border rounded-xl overflow-hidden">
              <Image
                src={foto.url}
                alt={foto.descricao || foto.categoria}
                width={320}
                height={128}
                unoptimized
                className="w-full h-32 object-cover"
              />
              <div className="p-2 bg-slate-50">
                <span className="text-[11px] font-semibold text-slate-700 block">{foto.categoria}</span>
                {foto.descricao && <span className="text-[11px] text-slate-500 truncate block">{foto.descricao}</span>}
              </div>
            </a>
          ))}
        </div>
      </section>

      {/* Histórico Imutável de Movimentações (RF-20 / RF-26) */}
      <section className="bg-white p-5 rounded-2xl border shadow-sm space-y-3">
        <h2 className="font-bold text-slate-900">Histórico de Pesagens e Movimentações</h2>
        <div className="divide-y text-sm">
          {historico.map((item) => (
            <div key={item.id} className="py-2.5 flex justify-between items-start gap-2">
              <div>
                <span className="font-medium text-slate-800">{item.tipo}</span>
                {item.peso_novo_g !== null && (
                  <span className="text-slate-600">
                    {' '}• {item.peso_anterior_g}g → <strong>{item.peso_novo_g}g</strong>
                  </span>
                )}
                {item.situacao_anterior !== item.situacao_nova && (
                  <span className="text-slate-600">
                    {' '}• {item.situacao_anterior} → <strong>{item.situacao_nova}</strong>
                  </span>
                )}
                {item.observacao && <p className="text-xs text-slate-500">{item.observacao}</p>}
              </div>
              <span className="text-xs text-slate-400 whitespace-nowrap">
                {new Date(item.criado_em).toLocaleString('pt-BR')}
              </span>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}