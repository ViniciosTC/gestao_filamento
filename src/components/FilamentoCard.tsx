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

  return (
    <div className="border rounded-xl p-4 bg-white shadow-sm flex flex-col justify-between gap-3">
      {/* Clicar na foto ou no nome abre a Ficha Completa */}
      <Link href={`/rolo/${id}`} className="flex gap-3 items-center group">
        <Image
          src={fotoUrl || '/icon.svg'}
          alt={cor}
          width={64}
          height={64}
          unoptimized
          className="w-16 h-16 rounded-lg object-cover bg-slate-100"
        />
        <div>
          <span className="text-xs font-mono text-slate-500">#{codigo} • {situacao}</span>
          <h3 className="font-bold text-slate-900 leading-tight group-hover:text-emerald-600 transition">
            {cor}
          </h3>
          <p className="text-sm text-slate-600">{material} • {marca}</p>
        </div>
      </Link>

      <div>
        <div className="flex justify-between text-xs font-medium mb-1">
          <span>{pesoAtual}g / {pesoInicial}g</span>
          <span>{percentual}%</span>
        </div>
        <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden">
          <div
            className={`h-full ${percentual < 20 ? 'bg-red-500' : 'bg-emerald-600'}`}
            style={{ width: `${percentual}%` }}
          />
        </div>
      </div>

      <button
        onClick={onPesarClick}
        className="w-full py-2 text-sm font-medium bg-slate-900 text-white rounded-lg active:scale-95 transition"
      >
        Atualizar Peso
      </button>
    </div>
  );
}