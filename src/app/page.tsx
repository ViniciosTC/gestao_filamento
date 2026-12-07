'use client';

import { useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import { ArrowUp, Boxes, CircleAlert, PackageCheck, Scale, Search, SlidersHorizontal } from 'lucide-react';
import { FilamentoCard } from '@/components/FilamentoCard';
import {
  HistoricoPesagemError,
  PesoAcimaInicialError,
  registrarPesagem,
} from '@/services/estoqueService';
import { CatalogoRolo, firstRelation, getErrorMessage } from '@/lib/domain';
import { ModalPesagem } from '@/components/ModalPesagem';
import type { SituacaoRolo } from '@/lib/domain';

type FiltroSituacao = 'Todos' | 'Atenção' | SituacaoRolo;
type CampoOrdenacao =
  | ''
  | 'marca'
  | 'cor'
  | 'material'
  | 'peso-desc'
  | 'peso-asc'
  | 'codigo';

const opcoesOrdenacao: { valor: CampoOrdenacao; rotulo: string }[] = [
  { valor: '', rotulo: 'Sem ordenação' },
  { valor: 'marca', rotulo: 'Marca' },
  { valor: 'cor', rotulo: 'Cor' },
  { valor: 'material', rotulo: 'Material' },
  { valor: 'peso-desc', rotulo: 'Peso (maior → menor)' },
  { valor: 'peso-asc', rotulo: 'Peso (menor → maior)' },
  { valor: 'codigo', rotulo: 'Código' },
];

function isFiltroSituacao(value: string): value is FiltroSituacao {
  return value === 'Todos' || value === 'Atenção' ||
    value === 'Disponível' || value === 'Em uso' ||
    value === 'Emprestado' || value === 'Vazio' || value === 'Descartado';
}

function isCampoOrdenacao(value: string): value is CampoOrdenacao {
  return opcoesOrdenacao.some((opcao) => opcao.valor === value);
}

function estaNoEstoque(situacao: SituacaoRolo) {
  return situacao === 'Disponível' || situacao === 'Em uso';
}

export default function HomePage() {
  const router = useRouter();
  const [rolos, setRolos] = useState<CatalogoRolo[]>([]);
  const [filtroTexto, setFiltroTexto] = useState('');
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [situacaoFiltro, setSituacaoFiltro] = useState<FiltroSituacao>('Todos');
  const [materialFiltro, setMaterialFiltro] = useState('Todos');
  const [marcaFiltro, setMarcaFiltro] = useState('Todos');
  const [pesoFiltro, setPesoFiltro] = useState('Todos');
  const [ordenacao, setOrdenacao] = useState<[CampoOrdenacao, CampoOrdenacao, CampoOrdenacao]>([
    'marca', 'cor', 'peso-desc',
  ]);
  const [ordenacaoAberta, setOrdenacaoAberta] = useState(false);
  const [roloPesagem, setRoloPesagem] = useState<CatalogoRolo | null>(null);
  const buscaRef = useRef<HTMLInputElement>(null);
  const listaRef = useRef<HTMLElement>(null);
  const [mostrarAtalhoBusca, setMostrarAtalhoBusca] = useState(false);

  useEffect(() => {
    let active = true;

    void supabase.auth.getSession()
      .then(({ data, error: sessionError }) => {
        if (!active) return;
        if (sessionError) throw sessionError;
        if (!data.session) {
          router.replace('/login');
          return;
        }

        return supabase
          .from('rolos')
          .select(`
            id, codigo_rolo, peso_inicial_g, peso_atual_g, situacao,
            filamentos (
              cor, nome_comercial, formato, foto_principal_url, material_id, marca_id,
              materiais ( nome ),
              marcas ( nome )
            ),
            fotografias ( url, categoria, principal )
          `)
          .eq('ativo', true)
          .order('codigo_rolo', { ascending: true })
          .then(({ data: rows, error }) => {
            if (!active) return;
            if (error) throw error;
            const normalizedRows = (rows ?? []).flatMap((row) => {
              const filamento = firstRelation(row.filamentos);
              const material = firstRelation(filamento?.materiais);
              const marca = firstRelation(filamento?.marcas);
              if (!filamento || !material || !marca) return [];
              return [{
                ...row,
                foto_rolo_url: row.fotografias?.find((foto) =>
                  foto.principal && foto.categoria === 'Principal - Rolo/Cor'
                )?.url ?? null,
                filamentos: {
                  ...filamento,
                  materiais: material,
                  marcas: marca,
                },
              }];
            });
            setRolos(normalizedRows);
            setErro('');
          });
      })
      .catch((error: unknown) => {
        if (active) setErro(getErrorMessage(error));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [reloadKey, router]);

  function voltarParaBusca() {
    buscaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    buscaRef.current?.focus({ preventScroll: true });
  }

  async function handlePesarRapido(rolo: CatalogoRolo) {
    setRoloPesagem(rolo);
  }

  async function confirmarPesagemRapidada(dados: {
    novoPesoG: number;
    novaSituacao?: SituacaoRolo;
    observacao: string;
  }) {
    if (!roloPesagem) return;
    const novoPeso = dados.novoPesoG;
    try {
      await registrarPesagem({
        roloId: roloPesagem.id,
        novoPesoG: novoPeso,
        novaSituacao: dados.novaSituacao,
        observacao: dados.observacao,
      });
      setRoloPesagem(null);
      setReloadKey((key) => key + 1);
    } catch (error: unknown) {
      if (error instanceof HistoricoPesagemError) {
        setRoloPesagem(null);
        setReloadKey((key) => key + 1);
        alert(error.message);
        return;
      }
      if (!(error instanceof PesoAcimaInicialError)) {
        alert(getErrorMessage(error));
        return;
      }
      if (confirm(`${error.message}\n\nDeseja forçar como ajuste cadastral?`)) {
        try {
          await registrarPesagem({
            roloId: roloPesagem.id,
            novoPesoG: novoPeso,
            ajusteJustificado: true,
            novaSituacao: dados.novaSituacao,
            observacao: dados.observacao,
          });
          setRoloPesagem(null);
          setReloadKey((key) => key + 1);
        } catch (adjustmentError: unknown) {
          alert(`Não foi possível registrar o ajuste: ${getErrorMessage(adjustmentError)}`);
        }
      }
    }
  }

  const rolosFiltrados = rolos.filter((r) => {
    const termo = filtroTexto.toLowerCase();
    const matchTexto = (
      String(r.codigo_rolo).includes(termo) ||
      r.filamentos.cor.toLowerCase().includes(termo) ||
      r.filamentos.materiais.nome.toLowerCase().includes(termo) ||
      r.filamentos.marcas.nome.toLowerCase().includes(termo) ||
      r.filamentos.nome_comercial.toLowerCase().includes(termo)
    );
    const matchSituacao = situacaoFiltro === 'Todos'
      || (situacaoFiltro === 'Atenção'
        ? Number(r.peso_atual_g) <= 200 && estaNoEstoque(r.situacao)
        : r.situacao === situacaoFiltro);
    const matchMaterial = materialFiltro === 'Todos' || r.filamentos.materiais.nome === materialFiltro;
    const matchMarca = marcaFiltro === 'Todos' || r.filamentos.marcas.nome === marcaFiltro;
    const peso = Number(r.peso_atual_g);
    const matchPeso = pesoFiltro === 'Todos'
      || (pesoFiltro === 'Cheio' && peso > 700)
      || (pesoFiltro === 'Médio' && peso >= 201 && peso <= 700)
      || (pesoFiltro === 'Baixo' && peso <= 200 && estaNoEstoque(r.situacao));
    return matchTexto && matchSituacao && matchMaterial && matchMarca && matchPeso;
  }).sort((a, b) => {
    for (const campo of ordenacao) {
      let comparacao = 0;
      if (campo === 'marca') {
        comparacao = a.filamentos.marcas.nome.localeCompare(b.filamentos.marcas.nome, 'pt-BR', { sensitivity: 'base' });
      } else if (campo === 'cor') {
        comparacao = a.filamentos.cor.localeCompare(b.filamentos.cor, 'pt-BR', { sensitivity: 'base' });
      } else if (campo === 'material') {
        comparacao = a.filamentos.materiais.nome.localeCompare(b.filamentos.materiais.nome, 'pt-BR', { sensitivity: 'base' });
      } else if (campo === 'peso-desc') {
        comparacao = Number(b.peso_atual_g) - Number(a.peso_atual_g);
      } else if (campo === 'peso-asc') {
        comparacao = Number(a.peso_atual_g) - Number(b.peso_atual_g);
      } else if (campo === 'codigo') {
        comparacao = Number(a.codigo_rolo) - Number(b.codigo_rolo);
      }
      if (comparacao !== 0) return comparacao;
    }
    return Number(a.codigo_rolo) - Number(b.codigo_rolo);
  });
  const disponiveis = rolos.filter((rolo) => rolo.situacao === 'Disponível').length;
  const pesoTotal = rolos.reduce((total, rolo) => total + Number(rolo.peso_atual_g || 0), 0);
  const alertas = rolos.filter((rolo) =>
    Number(rolo.peso_atual_g) <= 200 && estaNoEstoque(rolo.situacao)
  ).length;
  const ordenacoesAtivas = ordenacao
    .filter((campo) => campo !== '')
    .map((campo) => opcoesOrdenacao.find((opcao) => opcao.valor === campo)?.rotulo ?? '');

  function aplicarFiltroRapido(filtro: 'Todos' | 'Disponível' | 'Atenção') {
    setFiltroTexto('');
    setMaterialFiltro('Todos');
    setMarcaFiltro('Todos');
    setPesoFiltro('Todos');
    setSituacaoFiltro(filtro);
  }

  useEffect(() => {
    function atualizarAtalhoBusca() {
      const busca = buscaRef.current;
      const lista = listaRef.current;
      if (!busca || !lista) {
        setMostrarAtalhoBusca(false);
        return;
      }
      const buscaForaDaTela = busca.getBoundingClientRect().bottom < 0;
      const listaAindaVisivel = lista.getBoundingClientRect().bottom > window.innerHeight;
      setMostrarAtalhoBusca(buscaForaDaTela && listaAindaVisivel);
    }

    window.addEventListener('scroll', atualizarAtalhoBusca, { passive: true });
    window.addEventListener('resize', atualizarAtalhoBusca);
    atualizarAtalhoBusca();
    return () => {
      window.removeEventListener('scroll', atualizarAtalhoBusca);
      window.removeEventListener('resize', atualizarAtalhoBusca);
    };
  }, [rolosFiltrados.length, filtroTexto, situacaoFiltro, materialFiltro, marcaFiltro, pesoFiltro]);

  if (loading) return <p className="app-page text-slate-600">Carregando estoque...</p>;

  return (
    <main className="app-page">
      <section className="dashboard-hero" aria-label="Gestão de materiais">
        <div className="dashboard-hero__image">
          <Image
            src="/banner%20(1).png"
            alt=""
            fill
            priority
            sizes="(max-width: 700px) 100vw, 1180px"
          />
        </div>
        <div className="dashboard-hero__content">
          <span className="hero-kicker"><Boxes size={14} /> Gestão de materiais</span>
        </div>
      </section>

      {erro && <p role="alert" className="app-toast">{erro}</p>}

      <section className="stats-grid" aria-label="Resumo do estoque">
        <button type="button" className="stat-card stat-card--interactive"
          onClick={() => aplicarFiltroRapido('Todos')}
          aria-pressed={situacaoFiltro === 'Todos' && filtroTexto === '' &&
            materialFiltro === 'Todos' && marcaFiltro === 'Todos' && pesoFiltro === 'Todos'}>
          <span className="stat-card__icon"><Boxes size={20} /></span>
          <span><span className="stat-card__label">Filamentos cadastrados</span><strong className="stat-card__value">{rolos.length}</strong></span>
        </button>
        <button type="button" className="stat-card stat-card--interactive"
          onClick={() => aplicarFiltroRapido('Disponível')} aria-pressed={situacaoFiltro === 'Disponível'}>
          <span className="stat-card__icon"><PackageCheck size={20} /></span>
          <span><span className="stat-card__label">Disponíveis</span><strong className="stat-card__value">{disponiveis}</strong></span>
        </button>
        <button type="button" className="stat-card stat-card--orange stat-card--interactive"
          onClick={() => aplicarFiltroRapido('Atenção')} aria-pressed={situacaoFiltro === 'Atenção'}>
          <span className="stat-card__icon"><CircleAlert size={20} /></span>
          <span><span className="stat-card__label">Atenção (&le; 200 g)</span><strong className="stat-card__value">{alertas}</strong></span>
        </button>
        <article className="stat-card">
          <span className="stat-card__icon"><Scale size={20} /></span>
          <span><span className="stat-card__label">Peso em estoque</span><strong className="stat-card__value">{(pesoTotal / 1000).toFixed(1)} kg</strong></span>
        </article>
      </section>

      <section aria-labelledby="stock-heading">
        <div className="stock-section-heading">
          <div>
            <h2 id="stock-heading">Meus filamentos</h2>
            <p>{rolos.length} filamentos no inventário</p>
          </div>
        </div>
        <div className="stock-toolbar">
          <label className="stock-search">
            <Search size={17} aria-hidden="true" />
            <input
              ref={buscaRef}
              type="search"
              placeholder="Buscar por código, cor, material ou marca..."
              value={filtroTexto}
              onChange={(e) => setFiltroTexto(e.target.value)}
              aria-label="Buscar filamentos"
            />
          </label>
          <div className="stock-toolbar__filters">
            <select aria-label="Filtrar situação" value={situacaoFiltro}
              onChange={(event) => {
                if (isFiltroSituacao(event.target.value)) setSituacaoFiltro(event.target.value);
              }}
              className="border rounded-lg px-3 py-2 text-sm bg-white">
              <option value="Todos">Todas as situações</option>
              <option value="Atenção">Atenção (≤ 200 g)</option>
              <option value="Disponível">Disponível</option>
              <option value="Em uso">Em uso</option>
              <option value="Emprestado">Emprestado</option>
              <option value="Vazio">Vazio</option>
              <option value="Descartado">Descartado</option>
            </select>
            <select aria-label="Filtrar material" value={materialFiltro}
              onChange={(event) => setMaterialFiltro(event.target.value)}
              className="border rounded-lg px-3 py-2 text-sm bg-white">
              <option value="Todos">Todos materiais</option>
              {[...new Set(rolos.map((r) => r.filamentos.materiais.nome))].sort().map((nome) =>
                <option key={nome} value={nome}>{nome}</option>)}
            </select>
            <select aria-label="Filtrar marca" value={marcaFiltro}
              onChange={(event) => setMarcaFiltro(event.target.value)}
              className="border rounded-lg px-3 py-2 text-sm bg-white">
              <option value="Todos">Todas marcas</option>
              {[...new Set(rolos.map((r) => r.filamentos.marcas.nome))].sort().map((nome) =>
                <option key={nome} value={nome}>{nome}</option>)}
            </select>
            <select aria-label="Filtrar faixa de peso" value={pesoFiltro}
              onChange={(event) => setPesoFiltro(event.target.value)}
              className="border rounded-lg px-3 py-2 text-sm bg-white">
              <option value="Todos">Todos pesos</option>
              <option value="Cheio">Cheio (&gt; 700g)</option>
              <option value="Médio">Médio (201g - 700g)</option>
              <option value="Baixo">Estoque baixo (&le; 200g)</option>
            </select>
          </div>
        <div className="stock-toolbar__sorting">
          <div className="catalog-sort">
            <button type="button" className="catalog-sort__trigger"
              aria-expanded={ordenacaoAberta} aria-controls="catalog-sort-panel"
              onClick={() => setOrdenacaoAberta((aberta) => !aberta)}>
              <SlidersHorizontal size={16} aria-hidden="true" />
              <span>Ordenar{ordenacoesAtivas.length ? ` · ${ordenacoesAtivas.length}` : ''}</span>
            </button>
            {ordenacaoAberta && (
              <div id="catalog-sort-panel" className="catalog-sort__panel">
                <h3>Ordenar filamentos</h3>
                <div className="catalog-sort__levels">
                  {ordenacao.map((campo, index) => (
                    <label key={index}>
                      <span>{index + 1}º</span>
                      <select value={campo} onChange={(event) => {
                        if (!isCampoOrdenacao(event.target.value)) return;
                        const novoCampo = event.target.value;
                        setOrdenacao(([primeiro, segundo, terceiro]) =>
                          index === 0 ? [novoCampo, segundo, terceiro]
                            : index === 1 ? [primeiro, novoCampo, terceiro]
                              : [primeiro, segundo, novoCampo]
                        );
                      }}>
                        {opcoesOrdenacao.map((opcao) =>
                          <option key={opcao.valor || 'none'} value={opcao.valor}>{opcao.rotulo}</option>
                        )}
                      </select>
                    </label>
                  ))}
                </div>
                <button type="button" className="catalog-sort__clear"
                  onClick={() => setOrdenacao(['', '', ''])}>
                  Limpar ordenação
                </button>
              </div>
            )}
          </div>
        </div>
        </div>
      </section>
      {ordenacoesAtivas.length > 0 && (
        <p className="catalog-sort__summary">
          <strong>Ordem:</strong> {ordenacoesAtivas.join(' → ')}
        </p>
      )}

      <section ref={listaRef} className="stock-grid" aria-label="Filamentos cadastrados">
        {rolosFiltrados.map((rolo) => (
          <FilamentoCard
            key={rolo.id}
            id={rolo.id}
            codigo={rolo.codigo_rolo}
            cor={rolo.filamentos.cor}
            material={rolo.filamentos.materiais.nome}
            marca={rolo.filamentos.marcas.nome}
            pesoAtual={rolo.peso_atual_g}
            pesoInicial={rolo.peso_inicial_g}
            situacao={rolo.situacao}
            fotoUrl={rolo.foto_rolo_url || rolo.filamentos.foto_principal_url || undefined}
            onPesarClick={() => handlePesarRapido(rolo)}
          />
        ))}
        {rolosFiltrados.length === 0 && !erro && (
          <p className="empty-state">
            {rolos.length === 0 ? 'Nenhum filamento cadastrado ainda.' : 'Nenhum resultado para essa busca.'}
          </p>
        )}
      </section>
      {roloPesagem && (
        <ModalPesagem
          aberto
          pesoAtual={roloPesagem.peso_atual_g}
          situacaoAtual={roloPesagem.situacao}
          titulo={`Pesar filamento #${roloPesagem.codigo_rolo} — ${roloPesagem.filamentos.cor}`}
          onFechar={() => setRoloPesagem(null)}
          onConfirmar={(dados) => void confirmarPesagemRapidada(dados)}
        />
      )}
      {mostrarAtalhoBusca && (
        <button type="button" onClick={voltarParaBusca}
          aria-label="Voltar ao início da lista e pesquisar"
          title="Voltar à pesquisa"
          className="fixed bottom-5 right-5 z-30 inline-flex h-11 items-center gap-2 rounded-full border border-white/60 bg-white/80 px-3 text-slate-700 shadow-lg backdrop-blur-md transition hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-600">
          <ArrowUp size={16} aria-hidden="true" />
          <Search size={16} aria-hidden="true" />
        </button>
      )}
    </main>
  );
}