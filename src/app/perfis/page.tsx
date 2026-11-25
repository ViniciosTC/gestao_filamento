'use client';

import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { supabase } from '@/lib/supabase';
import { firstRelation, getErrorMessage } from '@/lib/domain';
import type { Impressora, Material, PerfilImpressao } from '@/lib/domain';
import Link from 'next/link';

export default function PerfisPage() {
  const [perfis, setPerfis] = useState<PerfilImpressao[]>([]);
  const [materiais, setMateriais] = useState<Material[]>([]);
  const [marcas, setMarcas] = useState<{ id: string; nome: string }[]>([]);
  const [impressoras, setImpressoras] = useState<Impressora[]>([]);
  const [nomePerfil, setNomePerfil] = useState('');
  const [materialId, setMaterialId] = useState('');
  const [marcaId, setMarcaId] = useState('');
  const [impressoraId, setImpressoraId] = useState('');
  const [bicoMm, setBicoMm] = useState('0.4');
  const [tempBico, setTempBico] = useState('');
  const [tempMesa, setTempMesa] = useState('');
  const [velocidade, setVelocidade] = useState('');
  const [ventilacao, setVentilacao] = useState('');
  const [retracaoDistancia, setRetracaoDistancia] = useState('');
  const [retracaoVelocidade, setRetracaoVelocidade] = useState('');
  const [secagemInfo, setSecagemInfo] = useState('');
  const [classificacao, setClassificacao] =
    useState<PerfilImpressao['classificacao']>('Experimental');
  const [observacoes, setObservacoes] = useState('');
  const [fabricante, setFabricante] = useState('');
  const [modelo, setModelo] = useState('');
  const [versaoImpressora, setVersaoImpressora] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [erro, setErro] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;

    void Promise.all([
      supabase.from('perfis_impressao')
        .select('*, materiais(nome), marcas(nome), impressoras(fabricante, modelo)')
        .order('criado_em', { ascending: false }),
      supabase.from('materiais').select('id, nome').order('nome'),
      supabase.from('marcas').select('id, nome').order('nome'),
      supabase.from('impressoras').select('id, fabricante, modelo, versao').order('fabricante'),
    ])
      .then(([profilesResult, materialsResult, brandsResult, printersResult]) => {
        if (!active) return;
        const queryError = profilesResult.error || materialsResult.error ||
          brandsResult.error || printersResult.error;
        if (queryError) throw queryError;

        const loadedMaterials = materialsResult.data ?? [];
        setPerfis((profilesResult.data ?? []).map((profile) => ({
          ...profile,
          materiais: firstRelation(profile.materiais),
          marcas: firstRelation(profile.marcas),
          impressoras: firstRelation(profile.impressoras),
        })));
        setMateriais(loadedMaterials);
        setMarcas(brandsResult.data ?? []);
        setImpressoras(printersResult.data ?? []);
        setMaterialId((current) => current || loadedMaterials[0]?.id || '');
        setErro('');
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
  }, [reloadKey]);

  function valorNumericoOuNulo(value: string): number | null {
    if (!value.trim()) return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  async function criarPerfil(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErro('');

    const bico = Number(bicoMm);
    if (!materialId || !Number.isFinite(bico) || bico <= 0) {
      setErro('Informe um material e um diâmetro de bico válido.');
      return;
    }

    setSaving(true);
    try {
      const { error } = await supabase.from('perfis_impressao').insert({
        nome_perfil: nomePerfil.trim(),
        material_id: materialId,
        marca_id: marcaId || null,
        impressora_id: impressoraId || null,
        bico_mm: bico,
        temp_bico: valorNumericoOuNulo(tempBico),
        temp_mesa: valorNumericoOuNulo(tempMesa),
        velocidade_mms: valorNumericoOuNulo(velocidade),
        ventilacao_percent: valorNumericoOuNulo(ventilacao),
        retracao_distancia_mm: valorNumericoOuNulo(retracaoDistancia),
        retracao_velocidade_mms: valorNumericoOuNulo(retracaoVelocidade),
        secagem_info: secagemInfo.trim() || null,
        classificacao,
        observacoes: observacoes.trim() || null,
      });
      if (error) throw error;

      setNomePerfil('');
      setTempBico('');
      setTempMesa('');
      setVelocidade('');
      setVentilacao('');
      setRetracaoDistancia('');
      setRetracaoVelocidade('');
      setSecagemInfo('');
      setObservacoes('');
      setReloadKey((key) => key + 1);
    } catch (error: unknown) {
      setErro(`Não foi possível salvar o perfil: ${getErrorMessage(error)}`);
    } finally {
      setSaving(false);
    }
  }

  async function criarImpressora(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErro('');
    setSaving(true);
    try {
      const { error } = await supabase.from('impressoras').insert({
        fabricante: fabricante.trim(),
        modelo: modelo.trim(),
        versao: versaoImpressora.trim() || null,
      });
      if (error) throw error;
      setFabricante('');
      setModelo('');
      setVersaoImpressora('');
      setReloadKey((key) => key + 1);
    } catch (error: unknown) {
      setErro(`Não foi possível cadastrar a impressora: ${getErrorMessage(error)}`);
    } finally {
      setSaving(false);
    }
  }

  async function duplicarPerfil(perfil: PerfilImpressao) {
    setErro('');
    try {
      const { error } = await supabase.from('perfis_impressao').insert({
        nome_perfil: `${perfil.nome_perfil} (Cópia v${perfil.versao + 1})`,
        material_id: perfil.material_id,
        marca_id: perfil.marca_id,
        impressora_id: perfil.impressora_id,
        bico_mm: perfil.bico_mm,
        temp_bico: perfil.temp_bico,
        temp_mesa: perfil.temp_mesa,
        velocidade_mms: perfil.velocidade_mms,
        ventilacao_percent: perfil.ventilacao_percent,
        retracao_distancia_mm: perfil.retracao_distancia_mm,
        retracao_velocidade_mms: perfil.retracao_velocidade_mms,
        secagem_info: perfil.secagem_info,
        classificacao: perfil.classificacao,
        favorito: false,
        versao: perfil.versao + 1,
        observacoes: perfil.observacoes,
      });
      if (error) throw error;
      setReloadKey((key) => key + 1);
    } catch (error: unknown) {
      setErro(`Não foi possível duplicar o perfil: ${getErrorMessage(error)}`);
    }
  }

  async function alternarFavorito(perfil: PerfilImpressao) {
    setErro('');
    try {
      const { error } = await supabase
        .from('perfis_impressao')
        .update({ favorito: !perfil.favorito })
        .eq('id', perfil.id);
      if (error) throw error;
      setReloadKey((key) => key + 1);
    } catch (error: unknown) {
      setErro(`Não foi possível atualizar o favorito: ${getErrorMessage(error)}`);
    }
  }

  const camposNumericos: {
    label: string;
    value: string;
    step: string;
    onChange: (value: string) => void;
  }[] = [
    { label: 'Temperatura do bico (°C)', value: tempBico, step: '1', onChange: setTempBico },
    { label: 'Temperatura da mesa (°C)', value: tempMesa, step: '1', onChange: setTempMesa },
    { label: 'Velocidade (mm/s)', value: velocidade, step: '1', onChange: setVelocidade },
    { label: 'Ventilação (%)', value: ventilacao, step: '1', onChange: setVentilacao },
    { label: 'Retração (mm)', value: retracaoDistancia, step: '0.1', onChange: setRetracaoDistancia },
    { label: 'Velocidade retração (mm/s)', value: retracaoVelocidade, step: '1', onChange: setRetracaoVelocidade },
  ];

  return (
    <main className="max-w-5xl mx-auto p-4 space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/" className="text-sm text-slate-500 hover:text-slate-900">← Voltar ao estoque</Link>
          <h1 className="text-xl font-bold text-slate-900">Biblioteca de Perfis de Impressão</h1>
        </div>
      </header>

      {erro && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{erro}</p>}

      <form onSubmit={criarPerfil} className="bg-white p-4 rounded-xl border space-y-4">
        <h2 className="font-semibold text-slate-800">Cadastrar perfil</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="text-xs font-medium text-slate-600 sm:col-span-2">
            Nome do perfil *
            <input required value={nomePerfil} onChange={(e) => setNomePerfil(e.target.value)}
              className="mt-1 w-full border rounded-lg p-2 text-sm" />
          </label>
          <label className="text-xs font-medium text-slate-600">
            Material *
            <select required value={materialId} onChange={(e) => setMaterialId(e.target.value)}
              className="mt-1 w-full border rounded-lg p-2 text-sm">
              {materiais.map((material) => <option key={material.id} value={material.id}>{material.nome}</option>)}
            </select>
          </label>
          <label className="text-xs font-medium text-slate-600">
            Marca
            <select value={marcaId} onChange={(e) => setMarcaId(e.target.value)}
              className="mt-1 w-full border rounded-lg p-2 text-sm">
              <option value="">Qualquer marca</option>
              {marcas.map((marca) => <option key={marca.id} value={marca.id}>{marca.nome}</option>)}
            </select>
          </label>
          <label className="text-xs font-medium text-slate-600">
            Impressora
            <select value={impressoraId} onChange={(e) => setImpressoraId(e.target.value)}
              className="mt-1 w-full border rounded-lg p-2 text-sm">
              <option value="">Não especificada</option>
              {impressoras.map((printer) => (
                <option key={printer.id} value={printer.id}>{printer.fabricante} {printer.modelo}</option>
              ))}
            </select>
          </label>
          <label className="text-xs font-medium text-slate-600">
            Diâmetro do bico (mm)
            <input required type="number" min="0.01" step="0.01" value={bicoMm}
              onChange={(e) => setBicoMm(e.target.value)}
              className="mt-1 w-full border rounded-lg p-2 text-sm" />
          </label>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {camposNumericos.map((field) => (
            <label key={field.label} className="text-xs font-medium text-slate-600">
              {field.label}
              <input type="number" min="0" step={field.step} value={field.value}
                onChange={(e) => field.onChange(e.target.value)}
                className="mt-1 w-full border rounded-lg p-2 text-sm" />
            </label>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="text-xs font-medium text-slate-600">
            Classificação
            <select value={classificacao}
              onChange={(e) => {
                const value = e.target.value;
                if (
                  value === 'Padrão do fabricante' ||
                  value === 'Testado/aprovado' ||
                  value === 'Experimental'
                ) setClassificacao(value);
              }}
              className="mt-1 w-full border rounded-lg p-2 text-sm">
              <option>Padrão do fabricante</option>
              <option>Testado/aprovado</option>
              <option>Experimental</option>
            </select>
          </label>
          <label className="text-xs font-medium text-slate-600">
            Secagem
            <input value={secagemInfo} onChange={(e) => setSecagemInfo(e.target.value)}
              placeholder="Ex.: 55 °C por 6 h"
              className="mt-1 w-full border rounded-lg p-2 text-sm" />
          </label>
        </div>
        <label className="block text-xs font-medium text-slate-600">
          Observações
          <textarea value={observacoes} onChange={(e) => setObservacoes(e.target.value)}
            rows={2} className="mt-1 w-full border rounded-lg p-2 text-sm" />
        </label>
        <button type="submit" disabled={saving || materiais.length === 0}
          className="bg-slate-900 text-white py-2 px-4 rounded-lg text-sm font-medium disabled:opacity-50">
          {saving ? 'Salvando...' : 'Salvar perfil'}
        </button>
      </form>

      <form onSubmit={criarImpressora} className="bg-white p-4 rounded-xl border space-y-3">
        <h2 className="font-semibold text-slate-800">Adicionar impressora</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input required value={fabricante} onChange={(e) => setFabricante(e.target.value)}
            placeholder="Fabricante" aria-label="Fabricante"
            className="border rounded-lg p-2 text-sm" />
          <input required value={modelo} onChange={(e) => setModelo(e.target.value)}
            placeholder="Modelo" aria-label="Modelo"
            className="border rounded-lg p-2 text-sm" />
          <input value={versaoImpressora} onChange={(e) => setVersaoImpressora(e.target.value)}
            placeholder="Versão (opcional)" aria-label="Versão da impressora"
            className="border rounded-lg p-2 text-sm" />
        </div>
        <button type="submit" disabled={saving}
          className="border px-4 py-2 rounded-lg text-sm font-medium disabled:opacity-50">
          Cadastrar impressora
        </button>
      </form>

      {loading ? <p className="text-slate-600">Carregando perfis...</p> : (
        <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {perfis.map((perfil) => (
            <article key={perfil.id} className="bg-white p-4 rounded-xl border space-y-2">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                    {perfil.materiais?.nome}
                  </span>
                  <h3 className="font-bold text-slate-900 mt-1">{perfil.nome_perfil}</h3>
                  <p className="text-xs text-slate-500">
                    {[perfil.marcas?.nome, perfil.impressoras && `${perfil.impressoras.fabricante} ${perfil.impressoras.modelo}`]
                      .filter(Boolean).join(' • ') || 'Sem marca ou impressora definida'}
                  </p>
                </div>
                <button type="button" onClick={() => alternarFavorito(perfil)}
                  aria-label={perfil.favorito ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}
                  className="text-xl text-amber-500">
                  {perfil.favorito ? '★' : '☆'}
                </button>
              </div>
              <p className="text-xs text-slate-600">
                Bico {perfil.bico_mm} mm
                {perfil.temp_bico !== null && ` • Bico: ${perfil.temp_bico}°C`}
                {perfil.temp_mesa !== null && ` • Mesa: ${perfil.temp_mesa}°C`}
                {perfil.velocidade_mms !== null && ` • ${perfil.velocidade_mms} mm/s`}
              </p>
              <p className="text-xs text-slate-600">
                {perfil.classificacao} • Versão {perfil.versao}
              </p>
              {perfil.observacoes && <p className="text-sm text-slate-600">{perfil.observacoes}</p>}
              <button type="button" onClick={() => duplicarPerfil(perfil)}
                className="text-xs border px-2.5 py-1.5 rounded-lg hover:bg-slate-50">
                Duplicar versão
              </button>
            </article>
          ))}
          {!perfis.length && <p className="text-sm text-slate-500">Nenhum perfil cadastrado.</p>}
        </section>
      )}
    </main>
  );
}
