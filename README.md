# Controle de Filamentos 3D

Aplicação web para acompanhar filamentos, pesagens, empréstimos, perfis de impressão e relatórios.

## Recursos

- Cadastro de filamentos por nota fiscal ou como unidade avulsa, com formato **Carretel completo** ou **Refil**.
- Catálogo com filtros por texto, situação, material, marca e faixa de peso, além de ordenação por até três critérios.
- Ficha individual com histórico de pesagens e movimentações, empréstimos, perfis de impressão e fotografias.
- Pesagem rápida com atalhos para reduzir o peso. Peso parcial passa a situação para **Em uso**; ao registrar `0 g`, a situação passa a **Vazio**; ao selecionar **Vazio**, o peso é ajustado para `0 g`.
- Valores totais dos itens e da nota são calculados pela quantidade e pelo valor unitário quando não forem informados manualmente.
- Relatórios de estoque e resumos por material, marca e cor.

As fotografias são armazenadas no bucket `filamentos-fotos` do Supabase Storage e registradas com URLs públicas permanentes. O bucket deve permitir leitura pública para que as imagens sejam carregadas sem autenticação; as permissões de envio e exclusão devem continuar restritas pelas políticas do Storage.

## Requisitos

- Node.js compatível com a versão LTS atual.
- Projeto Supabase com o esquema SQL já aplicado.
- Usuário criado em **Authentication** no Supabase. O app oferece login, mas não cadastro público.
- Bucket de Storage `filamentos-fotos`, com as políticas necessárias para upload e leitura.

## Configuração local

Crie `.env.local` na raiz do projeto:

```env
NEXT_PUBLIC_SUPABASE_URL=https://SEU-PROJETO.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=SUA_CHAVE_PUBLICAVEL
```

O nome `NEXT_PUBLIC_SUPABASE_ANON_KEY` é mantido por compatibilidade; pode receber a chave publicável do Supabase. Nunca use uma chave `service_role` ou `sb_secret_` em uma variável `NEXT_PUBLIC_*`.

No PowerShell:

```powershell
npm.cmd install
npm.cmd run dev
```

Abra `http://localhost:3000` e entre com uma conta criada no Supabase.

## Verificações

```powershell
npm.cmd run lint
npx.cmd tsc --noEmit
npm.cmd run build
```

## Implantação

O projeto pode ser implantado em uma plataforma compatível com Next.js, como Vercel:

1. Publique o código em um repositório privado.
2. Importe o repositório na plataforma de hospedagem.
3. Configure `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_ANON_KEY` nas variáveis do ambiente de produção.
4. Configure o domínio de produção nas URLs permitidas de autenticação do Supabase.
5. Confirme as políticas do Storage para o bucket `filamentos-fotos`.
6. Faça o deploy e teste login, cadastro, pesagem, empréstimo, upload e exportações no domínio HTTPS.

O manifesto e o ícone permitem instalação como aplicativo em navegadores compatíveis. O service worker mantém o shell do app e recursos da mesma origem em cache; requisições para origens externas, como o Supabase Storage, não são interceptadas. O app ainda não oferece operação offline; dados privados do estoque não devem ser armazenados em cache sem uma estratégia de sincronização e segurança.

## Observações sobre o banco

- Para bancos existentes, aplique `supabase/migrations/005_formato_filamento.sql` para armazenar o formato do filamento.
- A migração de dados da planilha foi executada separadamente e não deve ser repetida ao iniciar ou implantar este app.
- As políticas RLS compartilhadas permitem acesso a todos os dados para qualquer usuário autenticado. Se cada conta precisar ver somente seus próprios dados, o esquema e as políticas precisam ser adaptados antes de abrir o acesso a múltiplos usuários.
- Operações que gravam estado e histórico em tabelas diferentes ainda dependem de várias chamadas ao Supabase. Para consistência transacional, implemente funções RPC no banco antes de considerar o uso multiusuário ou concorrente como concluído.
