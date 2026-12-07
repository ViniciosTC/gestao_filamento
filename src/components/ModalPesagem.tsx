'use client';

import { useEffect, useState } from 'react';
import { ChevronDown } from 'lucide-react';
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

  function alterarPeso(novoPeso: string) {
    setPeso(novoPeso);
    if (novoPeso.trim() && Number(novoPeso) === 0) {
      setSituacao('Vazio');
    } else if (novoPeso.trim() && Number(novoPeso) > 0 && situacao === 'Vazio') {
      setSituacao('Disponível');
    }
  }

  function reduzirPeso(gramas: number) {
    const pesoNumerico = Number(peso);
    const pesoBase = Number.isFinite(pesoNumerico) ? pesoNumerico : 0;
    alterarPeso(String(Math.max(0, Number((pesoBase - gramas).toFixed(2)))));
  }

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
            onChange={(event) => alterarPeso(event.target.value)} autoFocus />
          <div className="modal-pesagem__atalhos" aria-label="Atalhos de peso">
            {[50, 100, 250].map((gramas) => (
              <button key={gramas} type="button" onClick={() => reduzirPeso(gramas)}>
                -{gramas}g
              </button>
            ))}
            <button type="button" onClick={() => alterarPeso('0')}>Zerar / Vazio (0g)</button>
          </div>
        </label>
        <label>
          Nova situação
          <span className="modal-pesagem__select-wrap">
            <select value={situacao} onChange={(event) => {
              const novaSituacao = event.target.value as SituacaoRolo;
              if (novaSituacao === 'Vazio') {
                alterarPeso('0');
                setSituacao('Vazio');
              } else if (peso.trim() && Number(peso) === 0) {
                setSituacao('Vazio');
              } else {
                setSituacao(novaSituacao);
              }
            }}>
              <option value="">Manter situação atual</option>
              <option value="Disponível">Disponível</option>
              <option value="Em uso">Em uso</option>
              <option value="Emprestado">Emprestado</option>
              <option value="Vazio">Vazio</option>
              <option value="Descartado">Descartado</option>
            </select>
            <ChevronDown size={16} aria-hidden="true" />
          </span>
        </label>
        <label>
          Observação
          <textarea rows={3} value={observacao}
            onChange={(event) => setObservacao(event.target.value)}
            placeholder="Opcional" />
        </label>
        <div className="modal-pesagem__acoes">
          <button type="button" className="modal-pesagem__cancelar" onClick={onFechar}>Cancelar</button>
          <button type="button" className="modal-pesagem__confirmar" onClick={() => {
            const pesoInformado = Number(peso);
            if (!peso.trim() || !Number.isFinite(pesoInformado) || pesoInformado < 0) return;
            const novaSituacao = pesoInformado === 0 || situacao === 'Vazio'
              ? 'Vazio'
              : situacao || undefined;
            onConfirmar({
              novoPesoG: novaSituacao === 'Vazio' ? 0 : pesoInformado,
              novaSituacao,
              observacao: observacao.trim(),
            });
          }}>Confirmar pesagem</button>
        </div>
      </section>
    </div>
  );
}
