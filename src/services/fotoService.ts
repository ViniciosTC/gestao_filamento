import { supabase } from '@/lib/supabase';

interface UploadFotoParams {
  arquivo: File;
  categoria: 'Principal - Rolo/Cor' | 'Principal - Configuração' | 'Complementar';
  filamentoId?: string;
  roloId?: string;
  descricao?: string;
}

export async function uploadFotografia({
  arquivo,
  categoria,
  filamentoId,
  roloId,
  descricao = ''
}: UploadFotoParams) {
  const extensao = arquivo.name.split('.').pop();
  const caminho = `${Date.now()}-${Math.random().toString(36).substring(2)}.${extensao}`;

  // 1. Envia o arquivo para o bucket no Supabase Storage
  const { error: uploadError } = await supabase.storage
    .from('filamentos-fotos')
    .upload(caminho, arquivo);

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