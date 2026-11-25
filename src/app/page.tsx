'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { FilamentoCard } from '@/components/FilamentoCard';
import {
  HistoricoPesagemError,
  PesoAcimaInicialError,
  registrarPesagem,
} from '@/services/estoqueService';
import { CatalogoRolo, firstRelation, getErrorMessage } from '@/lib/domain';

export default function HomePage() {
  const router = useRouter();
  const [rolos, setRolos] = useState<CatalogoRolo[]>([]);
  const [filtroTexto, setFiltroTexto] = useState('');
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [saindo, setSaindo] = useState(false);

  async function handleSair() {
    setSaindo(true);
    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      router.replace('/login');
    } catch (error: unknown) {
      setErro(`Não foi possível encerrar a sessão: ${getErrorMessage(error)}`);
      setSaindo(false);
    }
  }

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
              cor, nome_comercial, foto_principal_url,
              materiais ( nome ),
              marcas ( nome )
            )
          `)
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
    const entrada = prompt(
      `Novo peso em gramas para #${rolo.codigo_rolo} (${rolo.filamentos.cor}):`,
      String(rolo.peso_atual_g)
    );
    if (entrada === null) return;

    const novoPeso = Number(entrada.trim());
    if (!entrada.trim() || !Number.isFinite(novoPeso) || novoPeso < 0) {
      alert('Digite um peso válido.');
      return;
    }

    try {
      await registrarPesagem({ roloId: rolo.id, novoPesoG: novoPeso });
      setReloadKey((key) => key + 1);
    } catch (error: unknown) {
      if (error instanceof HistoricoPesagemError) {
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
          await registrarPesagem({ roloId: rolo.id, novoPesoG: novoPeso, ajusteJustificado: true });
          setReloadKey((key) => key + 1);
        } catch (adjustmentError: unknown) {
          alert(`Não foi possível registrar o ajuste: ${getErrorMessage(adjustmentError)}`);
        }
      }
    }
  }

  const rolosFiltrados = rolos.filter((r) => {
    const termo = filtroTexto.toLowerCase();
    return (
      String(r.codigo_rolo).includes(termo) ||
      r.filamentos.cor.toLowerCase().includes(termo) ||
      r.filamentos.materiais.nome.toLowerCase().includes(termo) ||
      r.filamentos.marcas.nome.toLowerCase().includes(termo) ||
      r.filamentos.nome_comercial.toLowerCase().includes(termo)
    );
  });

  if (loading) return <p className="p-6 text-slate-600">Carregando estoque...</p>;

  return (
    <main className="max-w-5xl mx-auto p-4 space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Meus Filamentos</h1>
          <p className="text-sm text-slate-500">{rolos.length} rolos cadastrados</p>
        </div>
        <nav className="flex flex-wrap gap-2" aria-label="Navegação principal">
          <Link href="/perfis" className="border px-3 py-2 rounded-lg text-sm font-medium hover:bg-slate-50">
            Perfis
          </Link>
          <Link href="/relatorios" className="border px-3 py-2 rounded-lg text-sm font-medium hover:bg-slate-50">
            Relatórios
          </Link>
          <button type="button" onClick={handleSair} disabled={saindo}
            className="border px-3 py-2 rounded-lg text-sm font-medium hover:bg-slate-50 disabled:opacity-50">
            {saindo ? 'Saindo...' : 'Sair'}
          </button>
          <Link
            href="/novo"
            className="bg-emerald-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-emerald-700"
          >
            + Novo Filamento
          </Link>
        </nav>
      </header>

      {erro && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{erro}</p>}

      <input
        type="search"
        placeholder="Buscar por #código, cor, material ou marca..."
        value={filtroTexto}
        onChange={(e) => setFiltroTexto(e.target.value)}
        className="w-full border rounded-xl p-3 bg-white shadow-sm text-sm"
      />

      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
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
            fotoUrl={rolo.filamentos.foto_principal_url ?? undefined}
            onPesarClick={() => handlePesarRapido(rolo)}
          />
        ))}
      </section>
      {rolosFiltrados.length === 0 && !erro && (
        <p className="rounded-xl border bg-white p-6 text-center text-slate-600">
          {rolos.length === 0 ? 'Nenhum rolo cadastrado ainda.' : 'Nenhum resultado para essa busca.'}
        </p>
      )}
    </main>
  );
}