import Link from 'next/link';
import Image from 'next/image';

interface FilamentoCardProps {
  id: string; // <-- Adicionado para saber qual ficha abrir
  codigo: number;
  cor: string;
  material: string;
  marca: string;
  pesoAtual: number;
  pesoInicial: number;
  situacao: string;
  fotoUrl?: string;
  onPesarClick: () => void;
}

export function FilamentoCard({
  id, codigo, cor, material, marca, pesoAtual, pesoInicial, situacao, fotoUrl, onPesarClick
}: FilamentoCardProps) {
  const percentual = pesoInicial > 0
    ? Math.max(0, Math.min(100, Math.round((pesoAtual / pesoInicial) * 100)))
    : 0;
  const statusClass = situacao === 'Disponível'
    ? 'filament-card__status--available'
    : situacao === 'Em uso'
      ? 'filament-card__status--use'
      : situacao === 'Emprestado' || percentual < 20
        ? 'filament-card__status--borrowed'
        : '';

  return (
    <article className="filament-card">
      <Link href={`/rolo/${id}`} className="filament-card__product">
        <span className="filament-card__photo">
          <Image
            src={fotoUrl || '/icon.svg'}
            alt={cor}
            width={64}
            height={64}
            unoptimized
          />
        </span>
        <div className="filament-card__details">
          <div className="filament-card__meta">
            <span className="filament-card__code">#{String(codigo).padStart(3, '0')}</span>
            <span className={`filament-card__status ${statusClass}`}>{situacao}</span>
          </div>
          <strong className="filament-card__title">{cor}</strong>
          <p className="filament-card__subtitle">{material} • {marca}</p>
        </div>
      </Link>

      <div>
        <div className="filament-card__weight">
          <span className="tabular-nums">{pesoAtual}g / {pesoInicial}g</span>
          <span className="tabular-nums">{percentual}%</span>
        </div>
        <div
          className="filament-card__track"
          role="progressbar"
          aria-label="Peso restante"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percentual}
        >
          <div
            className={`filament-card__fill${percentual < 20 ? ' filament-card__fill--low' : ''}`}
            style={{ width: `${percentual}%` }}
          />
        </div>
      </div>

      <button
        type="button"
        onClick={onPesarClick}
        className="filament-card__action"
      >
        Atualizar peso
      </button>
    </article>
  );
}