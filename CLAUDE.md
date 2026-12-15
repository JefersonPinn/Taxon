# CLAUDE.md — Taxon

SaaS multi-tenant de gestão para **laboratórios de análises clínicas veterinárias**, construído com integridade de dados **ALCOA++** e desenvolvido em **TDD estrito**.

Documentos de referência (leia antes de mudar comportamento):
- `PLANEJAMENTO.md` — decisões de produto, regras de negócio, modelo de dados, máquinas de estado, requisitos legais. **É a fonte da verdade do domínio**; o `prompt.md` é histórico.
- `PLANO_DE_TESTES.md` — estratégia de testes, matriz requisito → teste e gates de qualidade.

Se uma tarefa contrariar esses documentos, **pare e pergunte**. Não "resolva" a divergência por conta própria. Quando uma decisão nova for tomada, atualize o documento correspondente no mesmo PR.

---

## 1. Comandos

```bash
pnpm install
cp .env.example .env                # ajuste DATABASE_URL / TEST_DATABASE_URL
pnpm db:migrate && pnpm db:seed     # (a partir da Fase 1)
pnpm dev                            # api + web

pnpm typecheck                      # tsc --noEmit em todos os pacotes
pnpm lint                           # eslint + dependency-cruiser (fronteiras de camada)
pnpm test                           # todos os testes (roda no pre-push)
pnpm test:unit                      # vitest — domínio e shared, sem I/O
pnpm test:int                       # vitest contra o Postgres local real (TEST_DATABASE_URL)
pnpm test:e2e                       # Playwright, fluxo completo (Fase 7)
pnpm test:mutation                  # Stryker em packages/shared e camadas de domínio
pnpm --filter <pacote> exec vitest run <arquivo>   # rodar um teste específico
pnpm format                         # prettier
```

### Ambiente local (sem Docker)
Os serviços rodam **nativos**, sem Docker, em um de dois ambientes suportados: **WSL2 (Ubuntu 24.04)** ou **Windows**. O ambiente deve ser um só por clone (não misture Node do Windows com repo no WSL).

| Serviço | Local | Observação |
|---|---|---|
| Node | **26 LTS** + pnpm 12 | `.node-version`. O Node 26 não traz corepack: instale o pnpm com `npm i -g pnpm@<versão do packageManager>`. No WSL, use nvm |
| TypeScript | **6.0.x fixado** | O `typescript-eslint` ainda não suporta o TS 7. Não atualize sem verificar |
| PostgreSQL 16 | WSL: pacote `postgresql-16` do Ubuntu (systemd). Windows: serviço `postgresql-x64-16` | Banco `taxon` (dev) e `taxon_test` (testes), usuário `taxon` com CREATEDB/CREATEROLE |
| Redis (Fase 6) | WSL: `redis-server` do Ubuntu. Windows: **Memurai Developer 4.1.2** (compatível com Redis 7.2.5), serviço `Memurai` | Em `127.0.0.1:6379`. Memurai: licença só para dev/teste; instale a partir de um terminal **elevado** (ver PLANEJAMENTO §5.3) |
| Storage de laudos | adapter de sistema de arquivos com regras WORM em dev | O object lock real é testado no CI e em staging com S3/MinIO (Fase 5) |

O **CI (GitHub Actions)** usa containers (`postgres:16`) na máquina do GitHub e roda os mesmos testes.

Antes de declarar uma tarefa concluída, rode `pnpm typecheck && pnpm lint && pnpm test` e informe o resultado real. Se algo falhar ou não tiver sido executado, diga isso explicitamente.

---

## 2. TDD — regra de trabalho obrigatória

Todo código de produção nasce de um teste que falhou primeiro.

1. **Red.** Escreva o menor teste que expresse o próximo comportamento. Rode-o e **confirme que ele falha pelo motivo esperado**. Um teste que passa de primeira ou falha por erro de compilação ou setup não conta.
2. **Green.** Escreva o mínimo de código para o teste passar. Não antecipe nada.
3. **Refactor.** Melhore o código com todos os testes verdes. Não mude comportamento nesta etapa.
4. **Ciclo duplo (outside-in) para features:**
   - Comece com um **teste de aceitação/integração** que falha (endpoint ou caso de uso), que é o loop externo.
   - Desça para testes unitários de domínio, que formam o loop interno.
   - A feature termina quando o teste externo passa.
5. **Bug:** primeiro escreva o teste que reproduz o bug, mostre que ele falha e só depois corrija.
6. **Nunca** altere ou apague um teste existente para fazê-lo passar sem justificar no PR por que a especificação mudou. Se a mudança for de regra de negócio, atualize o `PLANEJAMENTO.md` junto.
7. São proibidos `it.only`, `describe.only`, `it.skip`, `xit`, `test.todo` no código comitado, testes comentados e `expect` ausente. O lint bloqueia esses casos.
8. Commits seguem o ciclo. O ideal é que cada commit tenha teste e implementação juntos e verdes. Um commit só com teste vermelho é permitido apenas em branch local, nunca no PR.

Detalhes, níveis, ferramentas e metas estão em `PLANO_DE_TESTES.md`.

---

## 3. Idioma e nomenclatura

| O quê | Idioma / formato |
|---|---|
| Identificadores de código (variáveis, funções, classes, arquivos, tabelas, colunas) | **Inglês** |
| Valores de enum do domínio (`SOLICITADO`, `EM_ANALISE`, `CRITICO_BAIXO`, `LIBERADO`…) | **Português**, exatamente como no `PLANEJAMENTO.md` (aparecem em laudo e auditoria) |
| Códigos de permissão | Inglês, `recurso.acao` (`report.sign`) — fonte: `packages/shared/src/permissions` |
| Textos de UI, mensagens de erro ao usuário, templates | **pt-BR** |
| Comentários, docs, descrições de teste, mensagens de commit | **pt-BR** |

- Arquivos usam `kebab-case`: `exam-order.entity.ts`, `select-range.ts`, `select-range.spec.ts`.
- Tipos e classes usam `PascalCase`; variáveis e funções, `camelCase`; constantes globais, `SCREAMING_SNAKE_CASE`.
- No banco, tabelas e colunas ficam em `snake_case`, com tabelas no plural. Em TypeScript, o Drizzle mapeia para `camelCase`.
- Nomes de teste descrevem comportamento em pt-BR: `it('classifica como CRITICO_BAIXO quando o valor é menor que critical_min')`.

---

## 4. Arquitetura

### 4.1 Monorepo
```
apps/api          NestJS (backend)
apps/web          React + Vite (frontend)
packages/shared   Zod schemas, enums, DTOs, catálogo de permissões, funções puras de domínio
                  (range, formula, state machines, money, canonical-json)
```
`packages/shared` é **puro**: não tem I/O, Node APIs, React nem Nest. Tudo ali roda no browser e no servidor.

### 4.2 Camadas por módulo da API (`apps/api/src/modules/<modulo>/`)
```
domain/          entidades, value objects, regras, erros de domínio, portas (interfaces)
                 → sem Nest, sem Drizzle, sem I/O. Testável com unit puro.
application/     casos de uso (um por arquivo: `release-order-item.use-case.ts`)
                 → orquestra domínio + portas; define a transação.
infrastructure/  adapters: repositórios Drizzle, PDF, storage, KMS, canais de notificação
interface/       controllers HTTP, DTOs de entrada/saída (Zod), mapeamento de erros
```
- As dependências apontam **sempre para dentro**: interface → application → domain. A infrastructure implementa portas do domain. O `dependency-cruiser` bloqueia violações.
- Um módulo **não importa a infrastructure de outro módulo**. A comunicação passa por casos de uso exportados ou por eventos de domínio.
- Controllers são finos: validam a entrada, chamam um caso de uso e mapeiam a saída. Regra de negócio não fica em controller, guard, interceptor nem repositório.
- Os efeitos colaterais externos (e-mail, WhatsApp, PDF) acontecem **somente** via outbox (`domain_events`) e workers, nunca dentro da transação de domínio.

### 4.3 Dependências injetáveis (para testes determinísticos)
O domínio e os casos de uso **nunca** chamam diretamente `new Date()`, `Date.now()`, `crypto.randomUUID()`, `Math.random()` ou `process.env`. No lugar deles, usam as portas:
- `Clock` — `now(): Date`
- `IdGenerator` — UUID v7
- `TokenGenerator` — tokens opacos (QR, verificação, requisição)
- `Signer` / `SignatureProvider`, `ObjectStorage`, `Kms`, `PdfRenderer`
- A configuração é tipada e validada por Zod na inicialização, e injetada.

**Exceção crítica (ALCOA):** os timestamps persistidos de auditoria e transição vêm do `now()` **do banco** (default de coluna ou trigger), nunca de um valor enviado pelo cliente.

---

## 5. TypeScript

- `strict: true` + `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`, `noFallthroughCasesInSwitch`.
- **Proibidos:** `any` (use `unknown` + parse), non-null assertion `!`, `@ts-ignore` (`@ts-expect-error` só com comentário explicando), `enum` do TS (use `as const` + tipo derivado), default exports, `namespace`.
- `as` só é aceito em fronteira e logo depois de validação. Prefira o tipo inferido do `schema.parse()`.
- Use `type` para dados e uniões e `interface` para portas e contratos implementáveis.
- **IDs com brand:** `TenantId`, `OrderId`, `UserId`… (`string & { __brand: 'OrderId' }`). Isso evita trocar um ID por outro.
- Uniões discriminadas para estados. `switch` exaustivo com `assertNever(x)` no `default`.
- Funções puras e imutabilidade por padrão: `readonly` em props e `ReadonlyArray` em parâmetros.
- Sempre `import type` para tipos. O lint (`consistent-type-imports`) cobra.
- Promises nunca ficam soltas (`no-floating-promises`, `no-misused-promises`).
- **Erros:**
  - O domínio lança subclasses de `DomainError` com `code` estável (ex.: `INVALID_TRANSITION`, `RANGE_OVERLAP`, `CREDENTIAL_REQUIRED`).
  - Um filtro global mapeia para `application/problem+json` com HTTP coerente (400/403/404/409/422).
  - Nunca lance `Error` genérico com regra de negócio.
- **Números:**
  - **Dinheiro e resultados laboratoriais nunca usam `number`/float.** Use `Decimal` (decimal.js) no código, `numeric` no banco e `string` no transporte JSON.
  - O arredondamento para `decimals` acontece **só na apresentação**. A classificação usa o valor digitado.

---

## 6. Regras inegociáveis do domínio

Estas regras têm testes automatizados obrigatórios. Uma violação é um bug de severidade máxima.

### 6.1 Multi-tenancy
- O `tenant_id` vem **exclusivamente** do JWT, via `TenantContext` (AsyncLocalStorage). Ele nunca é lido de path, query ou body.
- Toda query roda dentro de uma transação que executa `SET LOCAL app.tenant_id`, e o RLS fica ativo. O papel de banco da aplicação (`taxon_app`) não tem `BYPASSRLS`.
- **Toda tabela de domínio nova** precisa ter:
  1. `tenant_id uuid not null`;
  2. PK `(tenant_id, id)`;
  3. FKs compostas `(tenant_id, x_id)`;
  4. política de RLS;
  5. entrada no teste de introspecção de schema.

  O teste de introspecção falha se faltar algum desses itens.
- Os repositórios recebem o `TenantContext`. Não existe método "buscar por id" sem tenant.

### 6.2 Permissões
- Todo endpoint declara `@RequirePermission(code, resourceResolver?)` **ou** `@Public()`. Um teste de introspecção de rotas falha para endpoints sem declaração.
- Use apenas códigos do catálogo em `packages/shared`. Nunca use string solta.
- **Não existe "papel ativo".** A autorização é sempre por permissão e escopo (`TENANT`, `LAB_UNIT`, `CLINIC`, `CLINIC_BRANCH`).
- `report.sign` e `report.amend` exigem permissão, credencial profissional ativa e verificada, MFA e reautenticação recente (step-up ≤ 5 min).
- O front usa `can(permission, resource)` só para UX. A **segurança é sempre do backend**.

### 6.3 Mudanças de estado e auditoria (ALCOA++)
- Toda mutação de dado de domínio passa por um caso de uso que, **na mesma transação**:
  1. aplica a regra;
  2. grava em `audit_logs`, com `permission_used`, `granting_profiles`, `scope_used`, `old_data`/`new_data` e `reason` quando exigido;
  3. grava em `domain_events` (outbox) quando houver efeito externo.

  Se a auditoria falhar, a operação inteira faz rollback.
- Status de pedido, item, amostra e lote **só mudam pelo `StateMachineService`**, usando as tabelas declarativas em `packages/shared`. Nunca grave `status` direto.
- O agregado alterado é travado com `SELECT … FOR UPDATE`.
- O motivo é obrigatório em cancelamento, rejeição, devolução e retificação, validado no schema Zod e no domínio.

### 6.4 Imutabilidade
- **Append-only** (sem `UPDATE`/`DELETE` em código; trigger e `REVOKE` no banco): `audit_logs`, `access_logs`, `lab_reports`, `lab_report_artifacts`, `sample_custody_events`, `critical_communications`, `notifiable_disease_reports`, `contact_consents`, `support_access_grants`.
- **Imutáveis condicionalmente:**
  - `exam_results` com `is_locked = true`;
  - `billing_batches` com status `CLOSED`;
  - `reference_ranges` e `price_table_items`, em que só se fecha a vigência (`valid_to`) e uma alteração cria uma nova linha.
- Corrigir laudo = **nova versão** (`version_number + 1`), com `amendment_reason` e nova `revision` dos resultados. A versão anterior nunca é alterada.
- **Snapshots:** preço no item (na criação); faixa, unidade, metodologia, idade, sexo e espécie no resultado; cabeçalho, credencial do RT e conteúdo canônico no laudo. **Leitura de laudo nunca consulta cadastros vivos**, só o snapshot.

### 6.5 Faixas de referência
- Use somente `selectRange` e `classify` de `packages/shared/range`. Não reimplemente essa lógica no front nem no back.
- Sem faixa aplicável o resultado é `SEM_REFERENCIA`. **Nunca** use faixa de outra espécie e nunca invente um fallback.
- Fórmulas de analitos calculados passam só pelo parser da DSL em `packages/shared/formula`. **`eval`, `new Function` e libs de expressão genéricas são proibidos.**

### 6.6 Dados pessoais (LGPD)
- Nunca logue dados pessoais. Isso inclui nome do tutor, telefone, e-mail, conteúdo de resultado e tokens. O pino aplica `redact` e há um teste que captura os logs e verifica.
- Os dados pessoais do tutor são cifrados em campo com a chave do tenant e nunca aparecem em claro no `audit_logs`.
- QR codes, tokens de requisição e de verificação são **opacos** e não carregam dado pessoal nem ID sequencial.
- Notificações externas (e-mail, WhatsApp) levam apenas aviso e link autenticado, **nunca o resultado**.
- Colete só o necessário. Um campo pessoal novo exige justificativa no PR e atualização do `PLANEJAMENTO.md` §4.

### 6.7 Datas
- No banco, sempre `timestamptz` em UTC. A exibição usa o fuso do tenant (padrão `America/Sao_Paulo`).
- A data de coleta é **declarada** pela clínica e marcada como tal. Recebimento, assinatura e auditoria usam o horário do servidor.
- A idade do paciente é calculada na data da coleta e congelada.

---

## 7. Banco de dados e migrations

- Usamos Drizzle ORM. O schema fica em `apps/api/src/core/db/schema/`, com um arquivo por agregado.
- **Nunca edite uma migration já comitada.** Toda alteração entra numa migration nova.
- SQL que o Drizzle não gera vai em migration SQL manual nomeada e testada: triggers, RLS, EXCLUDE, CHECK complexos, GRANT/REVOKE e extensões.
- Tipos padronizados:

  | Dado | Tipo |
  |---|---|
  | Dinheiro | `numeric(12,2)` |
  | Valores de resultado | `numeric` sem escala fixa, mais `value_raw text` |
  | IDs | `uuid` (v7 gerado na aplicação) |
  | Texto case-insensitive único | `citext` |
- Índices obrigatórios: FKs, colunas de fila (`tenant_id, status, due_at`) e tokens únicos.
- Ao mexer em schema, primeiro escreva o teste de banco que espera a nova constraint ou o novo comportamento (ver `PLANO_DE_TESTES.md` §5).
- Seeds de dev são idempotentes. Seeds de teste vêm de builders, não do seed de dev.

---

## 8. Backend (NestJS)

- Um módulo Nest por módulo de domínio. Os providers são registrados por token de porta (`{ provide: CLOCK, useClass: SystemClock }`).
- A validação de entrada usa um pipe Zod com schemas de `packages/shared`. A saída é serializada por um schema de resposta, nunca por entidade crua.
- A transação começa no caso de uso, via `UnitOfWork`. Repositórios não abrem transação.
- POSTs críticos (`release`, `amend`, `billing close`, `samples receive`) aceitam `Idempotency-Key`.
- Paginação por cursor. Filtros validados.
- Workers (BullMQ) devem ser **idempotentes**. A chave de idempotência vem do evento (`event_id + channel + recipient`).
- PDF: renderizado **somente a partir do snapshot** e nunca regerado para a mesma versão.

---

## 9. Frontend (React)

- A estrutura é por feature: `src/features/<feature>/{api,components,hooks,schemas,routes}`. Componentes genéricos ficam em `src/components/ui` (shadcn).
- Dados do servidor usam **TanStack Query**, com fábrica de query keys por feature (`orderKeys.detail(id)`). Não copie dados do servidor para estado global.
- Formulários usam **React Hook Form + zodResolver** com o schema de `packages/shared`, o mesmo usado pela API.
- Regras de domínio no front (classificação, transições possíveis, permissões) importam de `packages/shared`. **Não duplique a lógica.**
- **Visual:**
  - superfícies claras de alto contraste e bordas de 1px;
  - ícones Lucide;
  - **todo valor numérico** (resultados, faixas, idades, dinheiro, contagens em tabela) usa a classe `num`, que aplica `font-variant-numeric: tabular-nums`. Um teste de componente verifica isso na tabela de resultados.
- O status de resultado é **sempre um badge com texto** (`OK`, `ABAIXO`, `ACIMA`, `CRÍTICO ↓`, `CRÍTICO ↑`, `ALTERADO`, `SEM REFERÊNCIA`). A cor só reforça e nunca é a única informação.
- **Acessibilidade:** a tela inteira pode ser usada por teclado (a bancada é keyboard-first), há labels em todos os inputs, contraste AA, e o axe roda sem violações nos testes.
- Formatação usa `Intl` em pt-BR: moeda `BRL` e datas no fuso do tenant. Nunca formate data à mão.
- Textos ficam em pt-BR, centralizados por feature (`messages.ts`), para facilitar uma revisão futura.

---

## 10. Testes — convenções rápidas

Os detalhes estão em `PLANO_DE_TESTES.md`.

| Tipo | Sufixo | Onde | I/O |
|---|---|---|---|
| Unitário | `*.spec.ts(x)` | ao lado do arquivo | nenhum |
| Integração (API/DB/fila) | `*.int-spec.ts` | `apps/api/test/integration/` ou ao lado do adapter | Postgres local real (CI: container) |
| Contrato/introspecção | `*.contract-spec.ts` | `apps/api/test/contract/` | app em memória + DB |
| E2E | `*.e2e.ts` | `apps/web/e2e/` | stack completa |
| Propriedade | `*.prop-spec.ts` | ao lado do arquivo | nenhum |

- **Estrutura Arrange / Act / Assert**, com um comportamento por teste e nome em pt-BR descrevendo a regra.
- Dados de teste vêm de **builders** (`anExamOrder().withItem(aHemograma()).inStatus('EM_ANALISE').build()`). Nada de objetos literais gigantes repetidos.
- **Não use mock de banco.** Integração roda contra Postgres real (o local em dev; um container no CI), com um banco clonado de template por arquivo. Mocks e fakes só existem nas **portas** (Clock, Kms, canais de notificação, storage em unit).
- Testes são determinísticos: `FixedClock`, `SequentialIdGenerator` e chave de assinatura fixa. Não pode haver `sleep`. Para assíncrono, use espera por condição.
- Testes são independentes de ordem e rodam em paralelo. Cada arquivo de integração recebe um banco clonado de template.
- Toda regra listada na matriz do `PLANO_DE_TESTES.md` §4 tem um teste que referencia seu ID no nome do `describe` (ex.: `describe('[RN-RANGE-03] sem faixa → SEM_REFERENCIA')`).
- **Metas de cobertura** (o CI bloqueia abaixo delas):
  - `packages/shared` e `*/domain/**`: ≥ 95% de linhas e ≥ 90% de branches;
  - `application/**`: ≥ 90%;
  - global: ≥ 85%;
  - **mutation score (Stryker) ≥ 80%** em `packages/shared` e `*/domain/**`.

---

## 11. Git e PR

- A branch `main` é protegida. Branches seguem `feat/<escopo>-<resumo>`, `fix/…`, `test/…`, `chore/…`, `docs/…`.
- Commits usam **Conventional Commits** com descrição em pt-BR, por exemplo `feat(results): classifica resultado com faixa por espécie e idade`.
- Commit, push ou PR só acontecem quando o usuário pedir.
- Checklist de PR:
  - [ ] Os testes foram escritos antes da implementação (o histórico mostra o ciclo).
  - [ ] Typecheck, lint, testes, cobertura e mutation estão verdes.
  - [ ] Tabela nova tem tenant_id, PK/FK compostas, RLS e entrada no teste de introspecção.
  - [ ] Endpoint novo tem `@RequirePermission`/`@Public` e testes 401/403/cross-tenant.
  - [ ] Mutação nova grava auditoria e, se necessário, outbox.
  - [ ] Nenhum dado pessoal em log, URL ou notificação.
  - [ ] `PLANEJAMENTO.md` e `PLANO_DE_TESTES.md` foram atualizados se a regra mudou.

---

## 12. Definition of Done

Uma tarefa só está pronta quando:
1. o comportamento está especificado por testes que falharam antes e passam agora;
2. `pnpm typecheck && pnpm lint && pnpm test` passa localmente, com a saída informada;
3. as regras da §6 continuam cobertas: os testes de introspecção (tenant, permissão, append-only) passam;
4. não há `TODO` sem issue vinculada, código morto nem log de debug;
5. a documentação foi atualizada quando houve decisão nova.

---

## 13. Proibido

- Ler `tenant_id` do request; query sem contexto de tenant; `BYPASSRLS`.
- `UPDATE`/`DELETE` em tabela append-only; editar laudo, resultado travado ou lote fechado.
- Gravar `status` sem passar pela máquina de estado.
- `number` para dinheiro ou resultado; `eval`/`new Function`; `any`; `!` (non-null).
- `new Date()`/`randomUUID()` no domínio; timestamp de auditoria vindo do cliente.
- Aplicar faixa de outra espécie ou "faixa padrão" quando não há faixa cadastrada.
- Logar dado pessoal; colocar resultado clínico em e-mail ou WhatsApp; QR com dado pessoal.
- Código de produção sem teste que falhou antes; `.only`/`.skip` comitados; enfraquecer um teste para passar.
- Editar migration já comitada.
