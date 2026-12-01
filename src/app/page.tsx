'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import { Boxes, CircleAlert, PackageCheck, Scale, Search } from 'lucide-react';
import { FilamentoCard } from '@/components/FilamentoCard';
import {
  HistoricoPesagemError,
  PesoAcimaInicialError,
  registrarPesagem,
} from '@/services/estoqueService';
import { CatalogoRolo, firstRelation, getErrorMessage } from '@/lib/domain';
import { ModalPesagem } from '@/components/ModalPesagem';
import type { SituacaoRolo } from '@/lib/domain';

export default function HomePage() {
  const router = useRouter();
  const [rolos, setRolos] = useState<CatalogoRolo[]>([]);
  const [filtroTexto, setFiltroTexto] = useState('');
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [situacaoFiltro, setSituacaoFiltro] = useState<'Todos' | SituacaoRolo>('Todos');
  const [materialFiltro, setMaterialFiltro] = useState('Todos');
  const [marcaFiltro, setMarcaFiltro] = useState('Todos');
  const [pesoFiltro, setPesoFiltro] = useState('Todos');
  const [roloPesagem, setRoloPesagem] = useState<CatalogoRolo | null>(null);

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
              cor, nome_comercial, foto_principal_url, material_id, marca_id,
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
    const matchSituacao = situacaoFiltro === 'Todos' || r.situacao === situacaoFiltro;
    const matchMaterial = materialFiltro === 'Todos' || r.filamentos.materiais.nome === materialFiltro;
    const matchMarca = marcaFiltro === 'Todos' || r.filamentos.marcas.nome === marcaFiltro;
    const peso = Number(r.peso_atual_g);
    const matchPeso = pesoFiltro === 'Todos'
      || (pesoFiltro === 'Cheio' && peso > 700)
      || (pesoFiltro === 'Médio' && peso >= 201 && peso <= 700)
      || (pesoFiltro === 'Baixo' && peso <= 200);
    return matchTexto && matchSituacao && matchMaterial && matchMarca && matchPeso;
  });
  const disponiveis = rolos.filter((rolo) => rolo.situacao === 'Disponível').length;
  const pesoTotal = rolos.reduce((total, rolo) => total + Number(rolo.peso_atual_g || 0), 0);
  const alertas = rolos.filter((rolo) => rolo.peso_atual_g <= 200 && rolo.situacao !== 'Vazio').length;

  if (loading) return <p className="app-page text-slate-600">Carregando estoque...</p>;

  return (
    <main className="app-page">
      <section className="dashboard-hero" aria-labelledby="dashboard-title">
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
          <h1 id="dashboard-title" className="dashboard-hero__title">
            Seu estoque, <span className="dashboard-hero__accent">sob controle.</span>
          </h1>
          <p className="dashboard-hero__description">
            Acompanhe seus rolos, pesagens e disponibilidade em um só lugar.
          </p>
        </div>
      </section>

      {erro && <p role="alert" className="app-toast">{erro}</p>}

      <section className="stats-grid" aria-label="Resumo do estoque">
        <article className="stat-card">
          <span className="stat-card__icon"><Boxes size={20} /></span>
          <span><span className="stat-card__label">Rolos cadastrados</span><strong className="stat-card__value">{rolos.length}</strong></span>
        </article>
        <article className="stat-card">
          <span className="stat-card__icon"><PackageCheck size={20} /></span>
          <span><span className="stat-card__label">Disponíveis</span><strong className="stat-card__value">{disponiveis}</strong></span>
        </article>
        <article className="stat-card stat-card--orange">
          <span className="stat-card__icon"><CircleAlert size={20} /></span>
          <span><span className="stat-card__label">Atenção (&le; 200 g)</span><strong className="stat-card__value">{alertas}</strong></span>
        </article>
        <article className="stat-card">
          <span className="stat-card__icon"><Scale size={20} /></span>
          <span><span className="stat-card__label">Peso em estoque</span><strong className="stat-card__value">{(pesoTotal / 1000).toFixed(1)} kg</strong></span>
        </article>
      </section>

      <section aria-labelledby="stock-heading">
        <div className="stock-section-heading">
          <div>
            <h2 id="stock-heading">Meus filamentos</h2>
            <p>{rolos.length} rolos no inventário</p>
          </div>
        </div>
        <div className="stock-toolbar">
          <label className="stock-search">
            <Search size={17} aria-hidden="true" />
            <input
              type="search"
              placeholder="Buscar por código, cor, material ou marca..."
              value={filtroTexto}
              onChange={(e) => setFiltroTexto(e.target.value)}
              aria-label="Buscar filamentos"
            />
          </label>
          <div className="stock-toolbar__filters">
            <select aria-label="Filtrar situação" value={situacaoFiltro}
              onChange={(event) => setSituacaoFiltro(event.target.value as 'Todos' | SituacaoRolo)}
              className="border rounded-lg px-3 py-2 text-sm bg-white">
              <option value="Todos">Todas as situações</option>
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
        </div>
      </section>

      <section className="stock-grid" aria-label="Rolos cadastrados">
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
            {rolos.length === 0 ? 'Nenhum rolo cadastrado ainda.' : 'Nenhum resultado para essa busca.'}
          </p>
        )}
      </section>
      {roloPesagem && (
        <ModalPesagem
          aberto
          pesoAtual={roloPesagem.peso_atual_g}
          situacaoAtual={roloPesagem.situacao}
          titulo={`Pesar Rolo #${roloPesagem.codigo_rolo} — ${roloPesagem.filamentos.cor}`}
          onFechar={() => setRoloPesagem(null)}
          onConfirmar={(dados) => void confirmarPesagemRapidada(dados)}
        />
      )}
    </main>
  );
}