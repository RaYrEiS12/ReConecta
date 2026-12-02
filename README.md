# ReConecta

Sistema web com impacto socioambiental que acompanha eletrônicos usados da coleta à doação, venda ou reciclagem. Desenvolvido com HTML, CSS, JavaScript e Supabase, com indicadores de impacto e controle de acesso por ponto de coleta.

Protótipo acadêmico para acompanhar a coleta, a triagem e o destino de eletrônicos. O Canvas de negócio social propõe Samambaia Sul, DF, como futuro piloto. Os pontos, contas de teste e itens usados na demonstração são fictícios.

**Descrição para o cartão do portfólio**  
Sistema web de gestão de eletrônicos usados, com acompanhamento da coleta à doação ou reciclagem, indicadores de impacto e acesso por ponto de coleta. Desenvolvido com JavaScript, Supabase e PostgreSQL.

## Arquitetura

- `docs/` contém o frontend estático em HTML5, CSS3 e JavaScript. O navegador usa o Supabase Auth e acessa o banco pela API do Supabase com a sessão autenticada.
- `supabase/migrations/` define o banco, o fluxo de triagem e as políticas RLS.
- `supabase/functions/invite-collaborator/` contém a Edge Function que valida a sessão, confere o perfil de administrador, envia o convite e vincula o colaborador a um ponto.
- `supabase/seed.sql` contém os dados fictícios para um projeto de demonstração novo.
- `tests/api.mjs` exercita as permissões pela API e percorre o fluxo até a doação.

## Permissões e fluxo de triagem

| Acesso | O que pode fazer |
| --- | --- |
| Visitante | Abrir a página inicial e acessar a tela de login. |
| Colaborador | Consultar, cadastrar e atualizar eletrônicos dos pontos aos quais está vinculado. |
| Administrador | Gerenciar pontos, equipamentos, vínculos e convites. |

Todo item começa como **Recebido** e passa para **Em triagem**. Da triagem, pode seguir para **Recuperado** ou **Encaminhado para reciclagem**. Um aparelho recuperado pode seguir para **Doado**, **Vendido** ou **Encaminhado para reciclagem**. O PostgreSQL valida as transições, e as regras de acesso também valem para consultas feitas diretamente à API.

## Configurar o Supabase

1. Crie um projeto Supabase de demonstração. Em **Authentication**, mantenha o login por e-mail habilitado e desabilite o cadastro público. Cadastre o primeiro usuário por **Authentication → Users** ou convide-o pelo painel do Supabase.
2. Com a CLI do Supabase, execute `supabase login`, `supabase link --project-ref SEU_PROJECT_REF` e `supabase db push` a partir da raiz do repositório. Para a demonstração em um projeto vazio, use `supabase db push --include-seed` na primeira execução ou execute o conteúdo de `supabase/seed.sql` uma vez no SQL Editor.
3. No SQL Editor, promova a conta escolhida. Informe o UUID exibido na lista de usuários.

   ```sql
   update public.profiles set role = 'admin'
   where id = 'SUBSTITUA_PELO_UUID_DO_ADMINISTRADOR';
   ```

4. Preencha `docs/assets/config.js` com a URL do projeto e a chave **publicável** (`sb_publishable_…`). A chave de serviço fica exclusivamente no ambiente da Edge Function.
5. Em **Authentication → URL Configuration**, adicione `http://localhost:8000/painel.html` à lista de redirecionamentos. Caso personalize os e-mails de convite ou recuperação, mantenha o link de confirmação do Supabase e o redirecionamento configurado para a aplicação. Para enviar e-mails a usuários fora da equipe do projeto, configure um provedor SMTP conforme sua instância.
6. No ambiente de teste, execute `supabase secrets set RECONNECT_INVITE_URL=http://localhost:8000/painel.html` e `supabase functions deploy invite-collaborator --no-verify-jwt`. A função valida o token do usuário pelo Supabase Auth antes de ler o perfil administrativo. A opção da CLI desativa a verificação anterior à execução da função.

## Abrir localmente

Na raiz, rode `python -m http.server 8000 --directory docs` e abra [http://localhost:8000](http://localhost:8000). No Windows, use `py` se esse for o comando do Python. O painel exige a configuração do Supabase e o frontend carrega o SDK pela internet.

## Demonstrar a operação

1. Entre como administradora e abra **Equipe e pontos de coleta**. Cadastre ou renomeie um ponto, convide um colaborador e vincule sua conta ao ponto desejado. Para contas existentes, selecione a pessoa e o ponto e clique em **Vincular**. Use **Remover vínculo** para revogar o acesso ao ponto.
2. Entre com um colaborador do Ponto A. Registre um celular fictício e use **Editar** para mudar o status de Recebido para Em triagem, depois Recuperado e Doado.
3. Compare os indicadores antes e depois. A doação aumenta a contagem de celulares doados e mantém o aparelho na contagem de recuperados. A soma para reciclagem usa apenas itens encaminhados com peso informado.
4. Entre com uma conta do Ponto B e confirme que ela vê somente seus registros. Os links de convite e de recuperação abrem a tela de definição de senha.

## Validação da API

Em uma instância de demonstração com os dados do seed, crie dois colaboradores com e-mail confirmado e senha. Vincule cada conta somente ao seu respectivo ponto, pelo painel administrativo. Use uma instância sem alterações concorrentes nos dados durante a validação. O teste cria um celular fictício no Ponto A e o mantém como doado ao terminar.

Configure `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `TEST_A_EMAIL`, `TEST_A_PASSWORD`, `TEST_B_EMAIL` e `TEST_B_PASSWORD` no ambiente. Execute `node tests/api.mjs` com Node.js 20 ou posterior. O teste autentica as duas contas, confirma que A só recebe uma lista vazia ao consultar ou tentar alterar registros de B, verifica a rejeição de cadastro no ponto alheio e percorre o fluxo até a doação.

## Publicar após aprovação

1. Envie o conteúdo ao repositório GitHub escolhido em uma branch `main`.
2. Em **Settings → Pages**, selecione **Deploy from a branch**, `main` e `/docs`.
3. No Supabase, defina a URL pública do site, por exemplo `https://USUARIO.github.io/reconecta/`, e permita o redirecionamento exato `https://USUARIO.github.io/reconecta/painel.html`. Atualize `RECONNECT_INVITE_URL` com esse mesmo endereço na instância usada pelo site.
4. Abra a URL gerada pelo GitHub e verifique página inicial, login, atualização dos itens e redirecionamentos de convite e de recuperação.

## Como explicar o projeto em uma entrevista

“Transformei um Canvas de negócio social em um painel de rastreamento. O colaborador registra e acompanha os eletrônicos dos seus pontos de coleta, e o banco valida tanto as permissões quanto a sequência da triagem. Guardo a data em que o celular foi recuperado para que ele continue no indicador após a doação ou a venda. A função de convite usa uma credencial de servidor e só executa a operação depois de validar a conta administrativa.”
