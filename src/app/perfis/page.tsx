'use client';

import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { supabase } from '@/lib/supabase';
import { firstRelation, getErrorMessage } from '@/lib/domain';
import type { Impressora, Material, PerfilImpressao } from '@/lib/domain';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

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
  const [linhaComercial, setLinhaComercial] = useState('');
  const [anexoPerfil, setAnexoPerfil] = useState<File | null>(null);
  const [buscaPerfil, setBuscaPerfil] = useState('');
  const [filtroMaterial, setFiltroMaterial] = useState('');
  const [filtroMarca, setFiltroMarca] = useState('');
  const [filtroImpressora, setFiltroImpressora] = useState('');
  const [perfilEditando, setPerfilEditando] = useState<PerfilImpressao | null>(null);
  const [edicaoDraft, setEdicaoDraft] = useState({
    nome: '',
    linhaComercial: '',
    materialId: '',
    marcaId: '',
    impressoraId: '',
    bico: '0.4',
    tempBico: '',
    tempMesa: '',
    velocidade: '',
    ventilacao: '',
    retracaoDistancia: '',
    retracaoVelocidade: '',
    secagem: '',
    classificacao: 'Experimental' as PerfilImpressao['classificacao'],
    observacoes: '',
  });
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

  async function enviarAnexoPerfil(arquivo: File | null): Promise<string | null> {
    if (!arquivo) return null;
    const extensao = arquivo.name.split('.').pop()?.toLowerCase() || 'arquivo';
    const caminho = `perfis-impressao/${Date.now()}-${Math.random().toString(36).slice(2)}.${extensao}`;
    const { error } = await supabase.storage
      .from('filamentos-fotos')
      .upload(caminho, arquivo);
    if (error) throw error;
    return supabase.storage.from('filamentos-fotos').getPublicUrl(caminho).data.publicUrl;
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
      const anexoUrl = await enviarAnexoPerfil(anexoPerfil);
      const { error } = await supabase.from('perfis_impressao').insert({
        nome_perfil: nomePerfil.trim(),
        linha_comercial: linhaComercial.trim() || null,
        anexo_url: anexoUrl,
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
      setLinhaComercial('');
      setAnexoPerfil(null);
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

  function iniciarEdicao(perfil: PerfilImpressao) {
    setPerfilEditando(perfil);
    setEdicaoDraft({
      nome: perfil.nome_perfil,
      linhaComercial: perfil.linha_comercial ?? '',
      materialId: perfil.material_id,
      marcaId: perfil.marca_id ?? '',
      impressoraId: perfil.impressora_id ?? '',
      bico: String(perfil.bico_mm),
      tempBico: perfil.temp_bico?.toString() ?? '',
      tempMesa: perfil.temp_mesa?.toString() ?? '',
      velocidade: perfil.velocidade_mms?.toString() ?? '',
      ventilacao: perfil.ventilacao_percent?.toString() ?? '',
      retracaoDistancia: perfil.retracao_distancia_mm?.toString() ?? '',
      retracaoVelocidade: perfil.retracao_velocidade_mms?.toString() ?? '',
      secagem: perfil.secagem_info ?? '',
      classificacao: perfil.classificacao,
      observacoes: perfil.observacoes ?? '',
    });
  }

  function montarPayloadEdicao() {
    const bico = Number(edicaoDraft.bico);
    if (!edicaoDraft.nome.trim() || !edicaoDraft.materialId || !Number.isFinite(bico) || bico <= 0) {
      throw new Error('Informe nome, material e diâmetro de bico válidos.');
    }
    return {
      nome_perfil: edicaoDraft.nome.trim(),
      linha_comercial: edicaoDraft.linhaComercial.trim() || null,
      material_id: edicaoDraft.materialId,
      marca_id: edicaoDraft.marcaId || null,
      impressora_id: edicaoDraft.impressoraId || null,
      bico_mm: bico,
      temp_bico: valorNumericoOuNulo(edicaoDraft.tempBico),
      temp_mesa: valorNumericoOuNulo(edicaoDraft.tempMesa),
      velocidade_mms: valorNumericoOuNulo(edicaoDraft.velocidade),
      ventilacao_percent: valorNumericoOuNulo(edicaoDraft.ventilacao),
      retracao_distancia_mm: valorNumericoOuNulo(edicaoDraft.retracaoDistancia),
      retracao_velocidade_mms: valorNumericoOuNulo(edicaoDraft.retracaoVelocidade),
      secagem_info: edicaoDraft.secagem.trim() || null,
      classificacao: edicaoDraft.classificacao,
      observacoes: edicaoDraft.observacoes.trim() || null,
    };
  }

  async function salvarEdicaoPerfil() {
    if (!perfilEditando) return;
    setErro('');
    if (!confirm('ATENÇÃO: esta edição afetará todos os filamentos compatíveis vinculados a este perfil compartilhado. Deseja continuar salvando a alteração?')) return;
    setSaving(true);
    try {
      const payload = montarPayloadEdicao();
      const { error } = await supabase.from('perfis_impressao')
        .update(payload)
        .eq('id', perfilEditando.id);
      if (error) throw error;
      setPerfilEditando(null);
      setReloadKey((key) => key + 1);
    } catch (error: unknown) {
      setErro(`Não foi possível editar o perfil: ${getErrorMessage(error)}`);
    } finally {
      setSaving(false);
    }
  }

  async function salvarComoNovaVersao() {
    if (!perfilEditando) return;
    setSaving(true);
    setErro('');
    try {
      const payload = montarPayloadEdicao();
      const { error } = await supabase.from('perfis_impressao').insert({
        ...payload,
        nome_perfil: `${edicaoDraft.nome.trim()} (Nova versão)`,
        favorito: false,
        versao: perfilEditando.versao + 1,
        anexo_url: perfilEditando.anexo_url,
      });
      if (error) throw error;
      setPerfilEditando(null);
      setReloadKey((key) => key + 1);
    } catch (error: unknown) {
      setErro(`Não foi possível criar a nova versão: ${getErrorMessage(error)}`);
    } finally {
      setSaving(false);
    }
  }

  async function duplicarPerfil(perfil: PerfilImpressao) {
    setErro('');
    try {
      const { error } = await supabase.from('perfis_impressao').insert({
        nome_perfil: `${perfil.nome_perfil} (Cópia v${perfil.versao + 1})`,
        linha_comercial: perfil.linha_comercial,
        anexo_url: perfil.anexo_url,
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

  const perfisFiltrados = perfis.filter((perfil) => {
    const texto = buscaPerfil.toLowerCase();
    const correspondeTexto = !texto ||
      perfil.nome_perfil.toLowerCase().includes(texto) ||
      (perfil.observacoes ?? '').toLowerCase().includes(texto);
    const correspondeMaterial = !filtroMaterial || perfil.material_id === filtroMaterial;
    const correspondeMarca = !filtroMarca || perfil.marca_id === filtroMarca;
    const correspondeImpressora = !filtroImpressora || perfil.impressora_id === filtroImpressora;
    return correspondeTexto && correspondeMaterial && correspondeMarca && correspondeImpressora;
  });

  return (
    <main className="form-page">
      <header className="mb-6 flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs sm:p-5">
        <Link href="/" aria-label="Voltar ao catálogo" title="Voltar ao catálogo"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 hover:text-slate-900">
          <ArrowLeft size={18} aria-hidden="true" />
        </Link>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Biblioteca de Perfis de Impressão</h1>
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

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="text-xs font-medium text-slate-600">
            Linha comercial
            <input value={linhaComercial} onChange={(e) => setLinhaComercial(e.target.value)}
              className="mt-1 w-full border rounded-lg p-2 text-sm" />
          </label>
          <label className="text-xs font-medium text-slate-600">
            Anexo de referência
            <input type="file" accept="image/*,.pdf,.txt,.doc,.docx"
              onChange={(e) => setAnexoPerfil(e.target.files?.[0] ?? null)}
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

      <section className="bg-white p-4 rounded-xl border space-y-3">
        <h2 className="font-semibold text-slate-800">Pesquisar perfis</h2>
        <div className="profile-filters">
          <input type="search" value={buscaPerfil} onChange={(e) => setBuscaPerfil(e.target.value)}
            placeholder="Nome ou observação"
            className="border rounded-lg p-2 text-sm" />
          <select value={filtroMaterial} onChange={(e) => setFiltroMaterial(e.target.value)}
            className="border rounded-lg p-2 text-sm">
            <option value="">Todos materiais</option>
            {materiais.map((material) => <option key={material.id} value={material.id}>{material.nome}</option>)}
          </select>
          <select value={filtroMarca} onChange={(e) => setFiltroMarca(e.target.value)}
            className="border rounded-lg p-2 text-sm">
            <option value="">Todas marcas</option>
            {marcas.map((marca) => <option key={marca.id} value={marca.id}>{marca.nome}</option>)}
          </select>
          <select value={filtroImpressora} onChange={(e) => setFiltroImpressora(e.target.value)}
            className="border rounded-lg p-2 text-sm">
            <option value="">Todas impressoras</option>
            {impressoras.map((impressora) => (
              <option key={impressora.id} value={impressora.id}>
                {impressora.fabricante} {impressora.modelo}
              </option>
            ))}
          </select>
        </div>
      </section>

      {loading ? <p className="text-slate-600">Carregando perfis...</p> : (
        <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {perfisFiltrados.map((perfil) => (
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
              {perfil.linha_comercial && <p className="text-xs text-slate-600">Linha: {perfil.linha_comercial}</p>}
              {perfil.anexo_url && <a href={perfil.anexo_url} target="_blank" rel="noreferrer"
                className="block text-xs text-blue-700 underline">Abrir anexo de referência</a>}

              {perfilEditando?.id === perfil.id ? (
                <div className="border-t pt-3 space-y-3">
                  <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2">
                    Perfil compartilhado: as alterações poderão afetar todos os filamentos compatíveis vinculados.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input value={edicaoDraft.nome} onChange={(e) => setEdicaoDraft((d) => ({ ...d, nome: e.target.value }))}
                      aria-label="Nome do perfil" className="border rounded-lg p-2 text-sm" />
                    <input value={edicaoDraft.linhaComercial} onChange={(e) => setEdicaoDraft((d) => ({ ...d, linhaComercial: e.target.value }))}
                      aria-label="Linha comercial" placeholder="Linha comercial" className="border rounded-lg p-2 text-sm" />
                    <select value={edicaoDraft.materialId} onChange={(e) => setEdicaoDraft((d) => ({ ...d, materialId: e.target.value }))}
                      className="border rounded-lg p-2 text-sm">
                      {materiais.map((material) => <option key={material.id} value={material.id}>{material.nome}</option>)}
                    </select>
                    <select value={edicaoDraft.marcaId} onChange={(e) => setEdicaoDraft((d) => ({ ...d, marcaId: e.target.value }))}
                      className="border rounded-lg p-2 text-sm">
                      <option value="">Qualquer marca</option>
                      {marcas.map((marca) => <option key={marca.id} value={marca.id}>{marca.nome}</option>)}
                    </select>
                    <select value={edicaoDraft.impressoraId} onChange={(e) => setEdicaoDraft((d) => ({ ...d, impressoraId: e.target.value }))}
                      className="border rounded-lg p-2 text-sm">
                      <option value="">Não especificada</option>
                      {impressoras.map((impressora) =>
                        <option key={impressora.id} value={impressora.id}>
                          {impressora.fabricante} {impressora.modelo}
                        </option>)}
                    </select>
                    <input type="number" min="0.01" step="0.01" value={edicaoDraft.bico}
                      onChange={(e) => setEdicaoDraft((d) => ({ ...d, bico: e.target.value }))}
                      aria-label="Diâmetro do bico" className="border rounded-lg p-2 text-sm" />
                    {([
                      ['tempBico', 'Bico °C'],
                      ['tempMesa', 'Mesa °C'],
                      ['velocidade', 'Velocidade'],
                      ['ventilacao', 'Ventilação'],
                      ['retracaoDistancia', 'Retração mm'],
                      ['retracaoVelocidade', 'Retração mm/s'],
                    ] as const).map(([key, label]) => (
                      <input key={key} value={edicaoDraft[key]}
                        onChange={(e) => setEdicaoDraft((d) => ({ ...d, [key]: e.target.value }))}
                        placeholder={label} className="border rounded-lg p-2 text-sm" />
                    ))}
                  </div>
                  <textarea rows={2} value={edicaoDraft.observacoes}
                    onChange={(e) => setEdicaoDraft((d) => ({ ...d, observacoes: e.target.value }))}
                    placeholder="Observações" className="w-full border rounded-lg p-2 text-sm" />
                  <div className="flex flex-wrap gap-2">
                    <button type="button" disabled={saving} onClick={() => void salvarEdicaoPerfil()}
                      className="text-xs bg-slate-900 text-white px-3 py-2 rounded-lg">Salvar alteração compartilhada</button>
                    <button type="button" disabled={saving} onClick={() => void salvarComoNovaVersao()}
                      className="text-xs border px-3 py-2 rounded-lg">Salvar como nova versão</button>
                    <button type="button" onClick={() => setPerfilEditando(null)}
                      className="text-xs border px-3 py-2 rounded-lg">Cancelar</button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => iniciarEdicao(perfil)}
                    className="text-xs border px-2.5 py-1.5 rounded-lg hover:bg-slate-50">Editar</button>
                  <button type="button" onClick={() => duplicarPerfil(perfil)}
                    className="text-xs border px-2.5 py-1.5 rounded-lg hover:bg-slate-50">Duplicar versão</button>
                </div>
              )}
            </article>
          ))}
          {!perfisFiltrados.length && <p className="text-sm text-slate-500">Nenhum perfil corresponde aos filtros.</p>}
        </section>
      )}
    </main>
  );
}
