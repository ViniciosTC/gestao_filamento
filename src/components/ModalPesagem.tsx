'use client';

import { useEffect, useState } from 'react';
import type { SituacaoRolo } from '@/lib/domain';

interface ModalPesagemProps {
  aberto: boolean;
  pesoAtual: number;
  situacaoAtual: SituacaoRolo;
  titulo?: string;
  onFechar: () => void;
  onConfirmar: (dados: {
    novoPesoG: number;
    novaSituacao?: SituacaoRolo;
    observacao: string;
  }) => void;
}

export function ModalPesagem({
  aberto,
  pesoAtual,
  situacaoAtual,
  titulo = 'Pesagem rápida',
  onFechar,
  onConfirmar,
}: ModalPesagemProps) {
  const [peso, setPeso] = useState(String(pesoAtual));
  const [situacao, setSituacao] = useState<SituacaoRolo | ''>(situacaoAtual);
  const [observacao, setObservacao] = useState('');

  useEffect(() => {
    if (aberto) {
      setPeso(String(pesoAtual));
      setSituacao(situacaoAtual);
      setObservacao('');
    }
  }, [aberto, pesoAtual, situacaoAtual]);

  if (!aberto) return null;

  return (
    <div className="modal-pesagem__backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onFechar();
    }}>
      <section className="modal-pesagem" role="dialog" aria-modal="true" aria-labelledby="modal-pesagem-titulo">
        <h2 id="modal-pesagem-titulo">{titulo}</h2>
        <label>
          Novo peso (g)
          <input type="number" min="0" step="0.01" value={peso}
            onChange={(event) => setPeso(event.target.value)} autoFocus />
        </label>
        <label>
          Nova situação
          <select value={situacao} onChange={(event) => setSituacao(event.target.value as SituacaoRolo)}>
            <option value="">Manter situação atual</option>
            <option value="Disponível">Disponível</option>
            <option value="Em uso">Em uso</option>
            <option value="Emprestado">Emprestado</option>
            <option value="Vazio">Vazio</option>
            <option value="Descartado">Descartado</option>
          </select>
        </label>
        <label>
          Observação
          <textarea rows={3} value={observacao}
            onChange={(event) => setObservacao(event.target.value)}
            placeholder="Opcional" />
        </label>
        <div className="modal-pesagem__acoes">
          <button type="button" onClick={onFechar}>Cancelar</button>
          <button type="button" onClick={() => {
            const novoPeso = Number(peso);
            if (!peso.trim() || !Number.isFinite(novoPeso) || novoPeso < 0) return;
            onConfirmar({
              novoPesoG: novoPeso,
              novaSituacao: situacao || undefined,
              observacao: observacao.trim(),
            });
          }}>Confirmar pesagem</button>
        </div>
      </section>
    </div>
  );
}
