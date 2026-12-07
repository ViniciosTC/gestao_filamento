'use client';

import { useId, useState } from 'react';
import { uploadFotografia } from '@/services/fotoService';
import { getErrorMessage } from '@/lib/domain';

type CategoriaFoto = 'Principal - Rolo/Cor' | 'Complementar';

const categoriasFoto: CategoriaFoto[] = [
  'Principal - Rolo/Cor',
  'Complementar',
];

function isCategoriaFoto(value: string): value is CategoriaFoto {
  return categoriasFoto.some((categoria) => categoria === value);
}

export function UploadFotoForm({ roloId, onSucesso }: {
  roloId: string;
  onSucesso: () => void;
}) {
  const inputId = useId();
  const [categoria, setCategoria] = useState<CategoriaFoto>('Principal - Rolo/Cor');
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
        roloId,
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
    <div className="space-y-3 rounded-xl border border-slate-200/80 bg-slate-50 p-4">
      {erro && <p role="alert" className="text-sm text-red-700">{erro}</p>}
      <select
        value={categoria}
        onChange={(e) => {
          const value = e.target.value;
          if (isCategoriaFoto(value)) setCategoria(value);
        }}
        className="w-full rounded-xl border border-slate-200/80 bg-white px-3.5 py-2.5 text-sm"
      >
        <option value="Principal - Rolo/Cor">Foto Principal – Filamento / Cor</option>
        <option value="Complementar">Foto Complementar</option>
      </select>

      <input
        type="text"
        placeholder="Descrição opcional (ex: Teste de torre de temperatura)"
        value={descricao}
        onChange={(e) => setDescricao(e.target.value)}
        className="w-full rounded-xl border border-slate-200/80 bg-white px-3.5 py-2.5 text-sm"
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div>
          <label htmlFor={`${inputId}-camera`}
            className="flex min-h-[44px] w-full cursor-pointer items-center justify-center rounded-xl bg-slate-900 py-2.5 text-center text-sm font-medium text-white">
            {enviando ? 'Enviando...' : 'Tirar foto'}
          </label>
          <input
            id={`${inputId}-camera`}
            type="file"
            accept="image/*"
            capture="environment"
            disabled={enviando}
            onChange={handleArquivo}
            className="hidden"
          />
        </div>
        <div>
          <label htmlFor={`${inputId}-galeria`}
            className="flex min-h-[44px] w-full cursor-pointer items-center justify-center rounded-xl border border-slate-200/80 bg-white py-2.5 text-center text-sm font-medium text-slate-700">
            {enviando ? 'Enviando...' : 'Escolher da galeria'}
          </label>
          <input
            id={`${inputId}-galeria`}
            type="file"
            accept="image/*"
            disabled={enviando}
            onChange={handleArquivo}
            className="hidden"
          />
        </div>
      </div>
    </div>
  );
}