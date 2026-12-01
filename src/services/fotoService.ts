import { supabase } from '@/lib/supabase';

interface UploadFotoParams {
  arquivo: File;
  categoria: 'Principal - Rolo/Cor' | 'Principal - Configuração' | 'Complementar';
  filamentoId?: string;
  roloId?: string;
  descricao?: string;
}

async function comprimirImagem(arquivo: File): Promise<File> {
  const bitmap = await createImageBitmap(arquivo);
  try {
    const largura = Math.min(1280, bitmap.width);
    const altura = Math.round(bitmap.height * (largura / bitmap.width));
    const canvas = document.createElement('canvas');
    canvas.width = largura;
    canvas.height = altura;
    const contexto = canvas.getContext('2d');
    if (!contexto) throw new Error('Não foi possível preparar a imagem.');
    contexto.drawImage(bitmap, 0, 0, largura, altura);
    const tipo = arquivo.type === 'image/png' ? 'image/webp' : 'image/jpeg';
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (resultado) => resultado ? resolve(resultado) : reject(new Error('Não foi possível comprimir a imagem.')),
        tipo,
        0.82
      );
    });
    const extensao = tipo === 'image/webp' ? 'webp' : 'jpg';
    return new File([blob], `foto.${extensao}`, { type: tipo });
  } finally {
    bitmap.close();
  }
}

function caminhoDoStorage(url: string): string | null {
  const marcador = '/storage/v1/object/public/filamentos-fotos/';
  const indice = url.indexOf(marcador);
  return indice >= 0 ? decodeURIComponent(url.slice(indice + marcador.length)) : null;
}

export async function excluirFotografia(foto: {
  id: string;
  url: string;
  categoria: string;
  filamento_id: string | null;
  rolo_id: string | null;
}) {
  const caminho = caminhoDoStorage(foto.url);
  if (caminho) {
    const { error: storageError } = await supabase.storage
      .from('filamentos-fotos')
      .remove([caminho]);
    if (storageError) throw storageError;
  }

  const { error: dbError } = await supabase
    .from('fotografias')
    .delete()
    .eq('id', foto.id);
  if (dbError) throw dbError;

  if (foto.categoria === 'Principal - Rolo/Cor' && foto.filamento_id) {
    const { error: capaError } = await supabase
      .from('filamentos')
      .update({ foto_principal_url: null })
      .eq('id', foto.filamento_id);
    if (capaError) throw capaError;
  }
}

export async function uploadFotografia({
  arquivo,
  categoria,
  filamentoId,
  roloId,
  descricao = ''
}: UploadFotoParams) {
  const arquivoComprimido = await comprimirImagem(arquivo);
  const caminho = `fotos/${Date.now()}-${Math.random().toString(36).substring(2)}.${arquivoComprimido.name.split('.').pop()}`;

  let consultaAnterior = supabase
    .from('fotografias')
    .select('id, categoria, url, filamento_id, rolo_id')
    .eq('categoria', categoria);

  if (categoria !== 'Complementar' && filamentoId) {
    consultaAnterior = consultaAnterior.eq('filamento_id', filamentoId);
  } else if (roloId) {
    consultaAnterior = consultaAnterior.eq('rolo_id', roloId);
  }

  if (categoria !== 'Complementar') {
    const { data: anteriores, error: consultaError } = await consultaAnterior.limit(10);
    if (consultaError) throw consultaError;
    for (const anterior of anteriores ?? []) {
      await excluirFotografia(anterior);
    }
  }

  // 1. Envia o arquivo para o bucket no Supabase Storage
  const { error: uploadError } = await supabase.storage
    .from('filamentos-fotos')
    .upload(caminho, arquivoComprimido, {
      contentType: arquivoComprimido.type,
      cacheControl: '3600',
    });

  if (uploadError) throw uploadError;

  // 2. Obtém a URL pública
  const { data: { publicUrl } } = supabase.storage
    .from('filamentos-fotos')
    .getPublicUrl(caminho);

  // 3. Registra no banco de dados
  const { error: dbError } = await supabase.from('fotografias').insert({
    filamento_id: filamentoId || null,
    rolo_id: roloId || null,
    categoria,
    url: publicUrl,
    descricao
  });

  if (dbError) {
    const { error: cleanupError } = await supabase.storage
      .from('filamentos-fotos')
      .remove([caminho]);
    if (cleanupError) {
      throw new Error(
        `Não foi possível registrar a foto e também falhou a limpeza do arquivo: ${dbError.message}; ${cleanupError.message}`
      );
    }
    throw dbError;
  }

  // 4. Se for foto principal do produto, atualiza a capa do catálogo
  if (categoria === 'Principal - Rolo/Cor' && filamentoId) {
    const { error: updateError } = await supabase
      .from('filamentos')
      .update({ foto_principal_url: publicUrl })
      .eq('id', filamentoId);
    if (updateError) {
      throw new Error(`A foto foi salva, mas não foi possível atualizar a capa: ${updateError.message}`);
    }
  }

  return publicUrl;
}