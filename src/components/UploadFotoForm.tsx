'use client';

import { useState } from 'react';
import { uploadFotografia } from '@/services/fotoService';
import { getErrorMessage } from '@/lib/domain';

type CategoriaFoto = 'Principal - Rolo/Cor' | 'Principal - Configuração' | 'Complementar';

const categoriasFoto: CategoriaFoto[] = [
  'Principal - Rolo/Cor',
  'Principal - Configuração',
  'Complementar',
];

function isCategoriaFoto(value: string): value is CategoriaFoto {
  return categoriasFoto.some((categoria) => categoria === value);
}

export function UploadFotoForm({ filamentoId, roloId, onSucesso }: {
  filamentoId?: string;
  roloId?: string;
  onSucesso: () => void;
}) {
  const [categoria, setCategoria] = useState<CategoriaFoto>('Principal - Rolo/Cor');
  const [vinculo, setVinculo] = useState<'produto' | 'rolo'>('rolo');
  const [descricao, setDescricao] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');

  async function handleArquivo(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setErro('');
    if (!file.type.startsWith('image/')) {
      setErro('Selecione um arquivo de imagem.');
      e.target.value = '';
      return;
    }

    setEnviando(true);
    try {
      await uploadFotografia({
        arquivo: file,
        categoria,
        filamentoId: vinculo === 'produto' ? filamentoId : undefined,
        roloId: vinculo === 'rolo' ? roloId : undefined,
        descricao,
      });
      setDescricao('');
      onSucesso();
    } catch (error: unknown) {
      setErro(`Erro ao enviar foto: ${getErrorMessage(error)}`);
    } finally {
      setEnviando(false);
      e.target.value = '';
    }
  }

  return (
    <div className="p-4 border rounded-xl bg-slate-50 space-y-3">
      {erro && <p role="alert" className="text-sm text-red-700">{erro}</p>}
      <select
        value={categoria}
        onChange={(e) => {
          const value = e.target.value;
          if (isCategoriaFoto(value)) setCategoria(value);
        }}
        className="w-full border rounded-lg p-2 text-sm bg-white"
      >
        <option value="Principal - Rolo/Cor">Foto Principal – Rolo / Cor</option>
        <option value="Principal - Configuração">Foto Principal – Etiqueta / Configuração</option>
        <option value="Complementar">Foto Complementar</option>
      </select>

      {filamentoId && roloId && (
        <fieldset className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <legend className="sr-only">Vínculo da fotografia</legend>
          <label className="flex items-center gap-2 border rounded-lg p-2 text-sm bg-white">
            <input
              type="radio"
              name="vinculo-foto"
              checked={vinculo === 'produto'}
              onChange={() => setVinculo('produto')}
            />
            Produto (Filamento)
          </label>
          <label className="flex items-center gap-2 border rounded-lg p-2 text-sm bg-white">
            <input
              type="radio"
              name="vinculo-foto"
              checked={vinculo === 'rolo'}
              onChange={() => setVinculo('rolo')}
            />
            Apenas este Rolo
          </label>
        </fieldset>
      )}

      <input
        type="text"
        placeholder="Descrição opcional (ex: Teste de torre de temperatura)"
        value={descricao}
        onChange={(e) => setDescricao(e.target.value)}
        className="w-full border rounded-lg p-2 text-sm bg-white"
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <label className="block w-full text-center py-2.5 bg-slate-900 text-white rounded-lg text-sm font-medium cursor-pointer">
          {enviando ? 'Enviando...' : 'Tirar foto'}
          <input
            type="file"
            accept="image/*"
            capture="environment"
            disabled={enviando}
            onChange={handleArquivo}
            className="hidden"
          />
        </label>
        <label className="block w-full text-center py-2.5 border border-slate-300 bg-white text-slate-800 rounded-lg text-sm font-medium cursor-pointer">
          {enviando ? 'Enviando...' : 'Escolher arquivo / galeria'}
          <input
            type="file"
            accept="image/*"
            disabled={enviando}
            onChange={handleArquivo}
            className="hidden"
          />
        </label>
      </div>
    </div>
  );
}