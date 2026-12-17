# Taxon — Plano de Testes Automatizados (TDD)

> Estratégia de testes do MVP. O projeto é desenvolvido em **TDD estrito**: nenhum código de produção é escrito sem um teste que falhou antes.
> Complementa o `PLANEJAMENTO.md` (regras de negócio) e o `CLAUDE.md` (convenções).
> Última revisão: 2026-12-10.

---

## Sumário
1. [Princípios](#1-princípios)
2. [Ferramentas](#2-ferramentas)
3. [Níveis de teste](#3-níveis-de-teste)
4. [Matriz de rastreabilidade: requisito → teste](#4-matriz-de-rastreabilidade-requisito--teste)
5. [Testes de banco de dados](#5-testes-de-banco-de-dados)
6. [Testes de contrato e introspecção (guardiões)](#6-testes-de-contrato-e-introspecção-guardiões)
7. [Testes baseados em propriedades](#7-testes-baseados-em-propriedades)
8. [Testes de segurança](#8-testes-de-segurança)
9. [Testes de frontend](#9-testes-de-frontend)
10. [E2E ponta a ponta](#10-e2e-ponta-a-ponta)
11. [Infraestrutura de teste](#11-infraestrutura-de-teste)
12. [Dados de teste: builders e cenários](#12-dados-de-teste-builders-e-cenários)
13. [Mutation testing e cobertura](#13-mutation-testing-e-cobertura)
14. [Pipeline de CI e gates](#14-pipeline-de-ci-e-gates)
15. [Ordem TDD por fase do projeto](#15-ordem-tdd-por-fase-do-projeto)
16. [Política de flakiness e manutenção](#16-política-de-flakiness-e-manutenção)

---

## 1. Princípios

As regras de trabalho (TDD, outside-in, nomes, determinismo, mocks só em portas) são convenções do `CLAUDE.md` §2 e §10. Este plano define a estratégia:

1. **O teste é a especificação executável.** Cada regra do `PLANEJAMENTO.md` tem um ID e pelo menos um teste (§4).
2. **Testar comportamento, não implementação.** As asserções olham saídas, estado persistido, eventos emitidos e erros com `code`. Não verificam chamadas internas.
3. **Realismo onde importa:** banco, fila e storage são **reais** nos testes de integração (§11).
4. **Guardiões automáticos:** invariantes transversais (isolamento de tenant, permissão por endpoint, append-only, RLS) são verificados por testes que **introspectam** o código e o banco. Tabela ou endpoint novo é coberto automaticamente, e o teste falha se a regra for esquecida.
5. **A qualidade do teste é medida.** Cobertura é piso, não meta. Mutation testing prova que os testes detectam erros de lógica (§13).

---

## 2. Ferramentas

| Finalidade | Ferramenta | Observações |
|---|---|---|
| Runner unit/integração (api, shared, web) | **Vitest** | API Nest com `unplugin-swc` (decorators e metadata); `pool: 'forks'` na integração |
| Banco, Redis e storage reais | **Local:** serviços nativos (`PLANEJAMENTO.md` §5.3). **CI:** service containers do GitHub Actions | Postgres 16 com as mesmas extensões de produção |
| HTTP | **Supertest** sobre `INestApplication` | |
| Propriedades | **fast-check** | Integrado ao Vitest |
| Mutação | **Stryker** (`@stryker-mutator/vitest-runner`) | Incremental no PR, completo no nightly |
| Front: componentes | **Testing Library** + `@testing-library/user-event` + **jsdom** | |
| Front: mocks de API | **MSW** | Handlers gerados a partir dos schemas Zod compartilhados |
| Acessibilidade | **axe-core** (`vitest-axe`, `@axe-core/playwright`) | Zero violações sérias ou críticas |
| E2E | **Playwright** | Stack completa (serviços locais ou do CI); trace em falha |
| Regressão visual de PDF | Playwright + `pdf-to-img` + `toMatchSnapshot` | Comparação por pixel com limiar |
| Carga (smoke) | **k6** | Fase 8 |
| Fronteiras de camada | **dependency-cruiser** | Regra de arquitetura como teste estático |
| Lint de testes | `eslint-plugin-vitest`, `eslint-plugin-playwright` | Bloqueia `.only`, `.skip`, teste sem `expect` |

---

## 3. Níveis de teste

Sufixos e localização dos arquivos: `CLAUDE.md` §10.

| Nível | Escopo | I/O | Orçamento de tempo | Quando roda |
|---|---|---|---|---|
| **Unitário** | Funções puras de `packages/shared`, entidades, VOs, máquinas de estado, casos de uso com fakes de portas | Nenhum | < 5 ms/teste; suíte < 30 s | watch, pre-push, CI |
| **Propriedade** | Invariantes de range, formula, money, canonical JSON, state machine | Nenhum | suíte < 60 s (`numRuns` 200 local, 2000 nightly) | pre-push, CI, nightly |
| **Integração** | Casos de uso com DB real, repositórios, triggers, RLS, workers, outbox, PDF, storage | Postgres real (local / container no CI) | suíte < 5 min (paralela) | pre-push, CI |
| **Contrato / guardião** | Introspecção de rotas, schema e permissões; matriz endpoint × permissão × tenant | App + DB | < 3 min | pre-push, CI |
| **Componente (web)** | Componentes e telas com MSW | jsdom | < 60 s | pre-push, CI |
| **E2E** | Jornadas completas no navegador | Stack completa | < 10 min | CI (PR para main), nightly |
| **Visual PDF** | Layout do laudo nos 3 cabeçalhos, retificação e etiqueta | Stack parcial | < 3 min | CI |
| **Mutação** | Escopo do §13.2 | — | < 10 min | CI (§13.2) |

**Pirâmide-alvo, em quantidade:** unit + propriedade ≈ 65% · integração + contrato ≈ 28% · componente ≈ 5% · E2E ≈ 2%. Poucos E2E, cobrindo as jornadas críticas.

---

## 4. Matriz de rastreabilidade: requisito → teste

Cada regra tem um ID usado no `describe` do teste, por exemplo `describe('[RN-RANGE-03] ...')`. O `pnpm test:trace` cruza os IDs desta tabela com os testes e **falha no CI** se um teste citar ID que não está aqui ou se um ID listado para uma fase concluída (§15) ficar sem teste.

Legenda de nível: **U** unit · **P** propriedade · **I** integração · **C** contrato · **W** componente web · **E** E2E.

### 4.1 Multi-tenancy e identidade (TEN, IDN)
| ID | Regra | Casos de teste | Nível |
|---|---|---|---|
| RN-TEN-01 | O tenant vem só do JWT | Enviar `tenant_id` diferente em body, query ou path é ignorado e o recurso é resolvido pelo tenant do token | I, C |
| RN-TEN-02 | FK composta impede referência entre tenants | Inserir `exam_order` do tenant A apontando para `patient` do tenant B é rejeitado pelo banco | I (DB) |
| RN-TEN-03 | RLS isola leitura e escrita | Com `app.tenant_id = A`, `SELECT` não retorna linhas de B, e `UPDATE` ou `INSERT` em B falha; sem `app.tenant_id`, retorna zero linhas | I (DB) |
| RN-TEN-04 | Todo endpoint autenticado é isolado | Para **cada rota** (introspecção): criar o recurso no tenant B e acessar com token de A deve dar 404 (sem vazar existência) | C |
| RN-TEN-05 | Toda tabela de domínio segue o padrão | Introspecção de `information_schema`: `tenant_id NOT NULL`, PK começando por `tenant_id`, FKs compostas, RLS habilitado com política | C (DB) |
| RN-IDN-01 | E-mail é único global e case-insensitive | Criar `A@x.com` e depois `a@x.com` dá conflito | I |
| RN-IDN-02 | Escolha e troca de tenant | Usuário com 2 vínculos recebe a lista; `switch-tenant` emite token com o novo tenant; vínculo inativo é recusado | I |
| RN-IDN-03 | Refresh rotativo detecta reuso | Reusar um refresh já trocado revoga toda a família de sessões | I |
| RN-IDN-04 | MFA obrigatório por permissão | Usuário com `report.sign` sem MFA configurado fica bloqueado nessas ações com `MFA_REQUIRED` | I |
| RN-IDN-05 | Step-up expira | Assinar com step-up de mais de 5 min dá `STEP_UP_REQUIRED` | U, I |
| RN-IDN-06 | Suporte sem acesso padrão | Admin da plataforma sem concessão recebe 403; com concessão válida, acessa e tudo é auditado; concessão expirada recebe 403 | I |
| RN-IDN-07 | Sessão tem duração máxima | Renovar o refresh ou trocar de tenant não estende o prazo: a sessão expira 12 h após o login | I |
| RN-IDN-08 | Convite de usuário | O token só existe como hash e vale uma vez, por 7 dias; aceite sem conta cria conta e vínculo com os perfis do convite; com conta, só logado com o mesmo e-mail; revogado, aceito ou expirado dá 409; convidar segue o RN-PRM-11 | I (DB) |

### 4.2 Permissões (PRM)
| ID | Regra | Casos de teste | Nível |
|---|---|---|---|
| RN-PRM-01 | Endpoint declara exatamente uma: permissão, `@Authenticated` ou `@Public` | Introspecção de rotas Nest: nenhuma rota sem declaração nem com mais de uma | C |
| RN-PRM-02 | Sem a permissão, 403 | Matriz gerada: para cada rota, token com todas as permissões **exceto** a exigida dá 403 | C |
| RN-PRM-03 | Escopo por unidade | Perfil com escopo `LAB_UNIT=X` acessa pedido processado em X e recebe 404/403 em Y | U (`can`), I |
| RN-PRM-04 | Escopo por clínica e filial | Vet com escopo `CLINIC_BRANCH=F1` não vê pedidos de F2; com escopo `CLINIC`, vê ambas | U, I |
| RN-PRM-05 | Audiência de perfil | Perfil só aceita permissões da sua audiência e escopos compatíveis (`LAB` → `TENANT`/`LAB_UNIT`; `CLINIC` → `CLINIC`/`CLINIC_BRANCH`), e o vínculo só recebe perfil da sua audiência (vínculo de clínica não recebe perfil `LAB`), senão `PROFILE_AUDIENCE_MISMATCH`; trocar a audiência do perfil ou o tipo do vínculo com permissões ou atribuições incompatíveis também é recusado | U, I (trigger) |
| RN-PRM-06 | Acúmulo de perfis | Usuário com Técnico + RT + Gerente pode executar as permissões de todos; a auditoria registra **todos os perfis concedentes** da permissão usada | U, I |
| RN-PRM-07 | Assinatura exige credencial | `report.sign` sem credencial dá `CREDENTIAL_REQUIRED`; credencial não verificada, expirada ou inativa também é recusada | U, I |
| RN-PRM-08 | `can()` compartilhado é consistente | Mesma tabela de casos executada contra `can` do shared (front) e o guard (back) | U, C |
| RN-PRM-09 | Catálogo de permissões sincronizado | O seed grava na tabela `permissions` exatamente o catálogo de `packages/shared`, é idempotente e corrige flags alteradas; um código no banco fora do catálogo interrompe a sincronização (remover permissão exige migration explícita) | I |
| RN-PRM-10 | Perfis-modelo conforme o §6.4 | `PROFILE_TEMPLATES` do shared concede exatamente as permissões da tabela do PLANEJAMENTO §6.4, sem repetição e só da audiência do perfil | U |
| RN-PRM-11 | Só concede o que já tem | Criar perfil, acrescentar permissão, reativar perfil ou atribuí-lo exige que quem faz tenha cada permissão `LAB` com escopo `TENANT` (e `clinic.manage` com escopo `TENANT` para as `CLINIC`), senão `PERMISSION_NOT_GRANTABLE`; ninguém atribui nem remove os próprios perfis (`OWN_PROFILES_LOCKED`) | U, I |
| RN-PRM-12 | Ciclo da credencial | Nasce `PENDENTE`; verificar (de `PENDENTE`, `SUSPENSA` ou `VERIFICADA`, renovando a validade) grava quem e quando pelo banco; suspender exige motivo e não vale para já suspensa (`CREDENTIAL_INVALID_TRANSITION`); ninguém verifica nem suspende a própria (`OWN_CREDENTIAL_LOCKED`); validade vencida aparece como `EXPIRADA` | U, I |
| RN-DB-01 | Schema e migrations sincronizados | `drizzle-kit check` e `generate` contra cópia das migrations comitadas não geram nada para o schema real e detectam um schema-fixture divergente | I |
| RN-DB-02 | Migrations aplicadas do zero | `runMigrations` aplica todas as migrations comitadas num banco vazio, e rodar de novo não reaplica nada | I |
| RN-TRACE-01 | Rastreabilidade da matriz | `pnpm test:trace` falha se um teste citar ID fora da matriz ou se um ID de fase concluída (§15) ficar sem teste | U |
| RN-SEED-01 | Seed do tenant demo | Cria tenant demo com os perfis-modelo clonados, dono com todos os perfis LAB em escopo `TENANT`, espécies comuns e hemograma com faixa vigente para cão e gato em todo analito; rodar de novo não duplica nada | I |

### 4.3 Catálogo e faixas (CAT, RANGE, FORM)
| ID | Regra | Casos de teste | Nível |
|---|---|---|---|
| RN-CAT-01 | Espécie dinâmica por tenant | Cadastrar "Grilo" no tenant A não aparece em B; nome único case-insensitive no tenant | I |
| RN-CAT-02 | Exame ↔ analitos N:N ordenados | Um analito usado em 2 exames; a ordem de exibição é respeitada | I |
| RN-CAT-03 | Formato do código do analito | `rel_ag` é salvo como `REL_AG`; `A/G`, `Na+`, `4T` e vazio são rejeitados; todo código aceito pode ser referenciado em fórmula | U |
| RN-RANGE-01 | Sem sobreposição | Duas faixas vigentes que se sobrepõem em idade (mesmo analito, espécie e sexo) são rejeitadas pela EXCLUDE; faixas adjacentes `[0,12)` e `[12,∞)` são aceitas | I (DB) |
| RN-RANGE-02 | Coerência dos limites | `critical_min > optimal_min` é rejeitado (CHECK e Zod) | U, I |
| RN-RANGE-03 | Sem faixa é `SEM_REFERENCIA` | Espécie sem faixa cadastrada dá `SEM_REFERENCIA`, **mesmo havendo faixa de outra espécie** para o analito | U, I |
| RN-RANGE-04 | Prioridade de sexo | Paciente F com faixas F e ANY usa F; com só ANY, usa ANY; paciente UNKNOWN usa só ANY e, sem ela, dá `SEM_REFERENCIA` | U |
| RN-RANGE-05 | Idade | Limite inferior inclusivo e superior exclusivo; idade desconhecida usa só a faixa sem limites de idade | U, P |
| RN-RANGE-06 | Idade calculada na coleta | Paciente nascido em 2024-01-15 com coleta em 2025-01-14 tem 11 meses, e em 2025-01-15 tem 12 meses | U |
| RN-RANGE-07 | Classificação | Tabela de casos: OK nos limites exatos (inclusivo); ABAIXO, ACIMA, CRITICO_BAIXO, CRITICO_ALTO; crítico tem precedência; limites nulos são ignorados | U, P |
| RN-RANGE-08 | Qualitativo e texto | Opção `is_normal` dá OK, opção anormal dá ALTERADO, texto dá NAO_APLICAVEL | U |
| RN-RANGE-09 | Decimal, não float | `0.1 + 0.2` vs limite `0.3` classifica OK; valor `"5,0"` com vírgula é normalizado, e `value_raw` preserva o original | U, P |
| RN-RANGE-10 | Vigência | Alterar faixa encerra a anterior (`valid_to`) e cria nova; resultado antigo mantém o `reference_range_id` antigo; `UPDATE` em outros campos é bloqueado pelo trigger | I (DB) |
| RN-RANGE-11 | Faixa mudou entre digitação e submissão | O snapshot é recalculado na submissão e a divergência é sinalizada | I |
| RN-PRICE-01 | Vigência do preço | Preço novo encerra o vigente do mesmo exame na tabela no mesmo instante do banco, sem início retroativo; encerrar tira o exame sem apagar o histórico; encerrar de novo dá `PRICE_ITEM_CLOSED` | I |
| RN-PRICE-02 | Uma tabela padrão | Marcar uma tabela como padrão desmarca a anterior; nunca há duas padrão no laboratório | I |
| RN-FORM-01 | DSL segura | Aceita `+ - * / ()`, números e `{COD}`; rejeita identificadores livres, chamadas, `constructor`, `__proto__` e strings | U, P |
| RN-FORM-02 | Avaliação correta | VCM = `{HT}/{HEM}*10` com casos conhecidos; precedência de operadores; divisão por zero dá `FORMULA_DIV_ZERO` e o resultado fica pendente | U, P |
| RN-FORM-03 | Dependências | Referência inexistente no exame é rejeitada no cadastro; ciclo `A→B→A` é rejeitado; calculado só resolve quando todos os insumos existem | U, I |

### 4.4 Pacientes e LGPD (PAT, LGPD)
| ID | Regra | Casos de teste | Nível |
|---|---|---|---|
| RN-PAT-01 | Paciente pertence à clínica | Vet da clínica C1 não lista nem acessa paciente da C2 (404); o lab vê ambos | I, C |
| RN-PAT-02 | Lab precisa indicar a clínica | Criar paciente pelo lab sem `clinic_id` dá 422 | I |
| RN-PAT-03 | Idade estimada | `birth_date_is_estimated` aparece no snapshot e no laudo ("idade estimada") | U, I |
| RN-LGPD-01 | Dados pessoais do tutor cifrados | Leitura direta da coluna `phone_enc` no banco não contém o telefone em claro; leitura via repositório devolve o valor | I |
| RN-LGPD-02 | Sem dados pessoais na auditoria | Criar ou alterar tutor gera `audit_logs.new_data` sem o telefone ou e-mail em claro | I |
| RN-LGPD-03 | Sem dados pessoais nos logs | Capturar a saída do pino durante o fluxo completo e verificar que nenhum nome, telefone, e-mail de tutor, valor de resultado ou token aparece (regex de valores semeados) | I |
| RN-LGPD-04 | Crypto-shredding | Destruir a chave do tutor (fora da retenção) torna os campos ilegíveis e mantém a cadeia de hash da auditoria válida | I |
| RN-LGPD-05 | Exportação do titular | A exportação de um tutor contém os seus dados e de seus pacientes, e nada de outros | I |
| RN-LGPD-06 | Tokens opacos | `qr_payload`, `verification_code` e `requisition_token` são aleatórios, não sequenciais, sem dado pessoal (teste de formato e de entropia mínima) | U, P |

### 4.5 Pedidos e máquinas de estado (ORD, ITEM, SMP)
| ID | Regra | Casos de teste | Nível |
|---|---|---|---|
| RN-ORD-01 | Criação congela o preço | O preço vem da tabela da clínica ou da padrão; alterar a tabela depois não muda o `unit_price_snapshot` | U, I |
| RN-ORD-02 | Sem preço, bloqueia | Exame ausente nas duas tabelas dá `PRICE_NOT_FOUND` | U, I |
| RN-ORD-03 | Vet solicitante obrigatório | Assistente sem `requesting_vet_user_id` dá 422; o vet precisa ter CRMV e pertencer à filial | U, I |
| RN-ORD-04 | Notificação ao criar | Criar pedido gera `domain_events(OrderRequested)` na mesma transação | I |
| RN-ORD-05 | Validação | SOLICITADO → AGUARDANDO_COLETA com `order.validate`; gera guia PDF e evento | I |
| RN-ORD-06 | Pedido de balcão | Receber amostra direto de SOLICITADO exige `order.validate` + `sample.receive`; a validação implícita fica auditada | I |
| RN-ORD-07 | Status derivado | Itens {LIBERADO, CANCELADO} com pelo menos um LIBERADO dão CONCLUIDO; todos CANCELADO antes de liberar dão CANCELADO | U, P |
| RN-ORD-08 | Cancelamento por estado | A clínica cancela só antes do recebimento; depois, só o lab; com item LIBERADO, os restantes são cancelados e o pedido vira CONCLUIDO; motivo obrigatório | U, I |
| RN-ITEM-01 | Transições válidas | Para cada linha da tabela declarativa: transição permitida com a permissão correta funciona | U |
| RN-ITEM-02 | Transições inválidas | **Todos** os pares (de, para) fora da tabela dão `INVALID_TRANSITION` (gerado exaustivamente) | U, P |
| RN-ITEM-03 | Submissão exige completude | Analito obrigatório vazio ou calculado não resolvido dá `RESULTS_INCOMPLETE` | U, I |
| RN-ITEM-04 | Conferência independente | Com `require_independent_review = true`, a mesma pessoa que digitou não pode revisar; sem a flag, assina e o laudo registra `independent_review = false` | U, I |
| RN-ITEM-05 | Devolução | AGUARDANDO_LIBERACAO → EM_ANALISE exige motivo e destrava a edição | I |
| RN-ITEM-06 | Concorrência | Duas transições simultâneas do mesmo item (submissão na Fase 4, liberação na Fase 5): exatamente uma sucede e a outra dá 409 (`FOR UPDATE`) | I |
| RN-ITEM-07 | Prazo | `due_at` = recebimento + `turnaround_hours` (÷ `urgent_factor` se urgente); item vencido aparece na fila de atrasados | U, I |
| RN-SMP-01 | Geração de amostra | Recebimento gera `sample_code` no formato `{UNIDADE}-{AAMMDD}-{seq}` sequencial por unidade e dia, e `qr_payload` único global | U, I |
| RN-SMP-02 | QR | QR gerado com ECC Q; decodificar a imagem devolve exatamente o `qr_payload` | I |
| RN-SMP-03 | Busca por QR | `GET /samples/by-qr/:payload` de outro tenant dá 404 | I, C |
| RN-SMP-04 | Uma amostra para vários exames | Amostra vinculada a 3 itens leva os 3 para EM_ANALISE | I |
| RN-SMP-05 | Rejeição | Motivo padronizado é obrigatório; itens sem outra amostra válida vão para AGUARDANDO_RECOLETA; evento `SampleRejected` | U, I |
| RN-SMP-06 | Custódia | Cada mudança de amostra gera `sample_custody_events`; transferência registra origem e destino; a tabela é append-only | I |
| RN-SMP-07 | Coleta declarada | `collected_at` informado não pode ser futuro nem posterior ao recebimento; `received_at` vem do servidor, e o corpo que tenta enviá-lo é recusado | U, I |

### 4.6 Resultados, laudo e assinatura (RES, REP, SIG)
| ID | Regra | Casos de teste | Nível |
|---|---|---|---|
| RN-RES-01 | Snapshot completo | O resultado gravado contém unidade, metodologia, limites, `reference_text`, idade, sexo, espécie e `reference_range_id` | I |
| RN-RES-02 | Edição antes da liberação | Corrigir um valor em EM_ANALISE é permitido e auditado com `old_data`/`new_data` | I |
| RN-RES-03 | Trava após assinatura | `UPDATE`/`DELETE` em `exam_results` com `is_locked` falha no banco (trigger) e na aplicação (`RESULT_LOCKED`) | I (DB) |
| RN-REP-01 | Snapshot canônico | O mesmo conteúdo dá sempre os mesmos bytes (JCS); a ordem das chaves não altera o hash | U, P |
| RN-REP-02 | Laudo usa só o snapshot | Depois de emitir, alterar o nome do paciente, a logo da clínica ou o CRMV do RT não altera o laudo nem o PDF existentes | I |
| RN-REP-03 | Hash do PDF | O `pdf_sha256` registrado é igual ao SHA-256 do objeto no storage | I |
| RN-REP-04 | WORM | Tentar sobrescrever ou apagar o objeto do PDF no bucket com object lock falha | I |
| RN-REP-05 | Append-only | `UPDATE`/`DELETE` em `lab_reports` falha | I (DB) |
| RN-REP-06 | Cabeçalho | A resolução override → filial → clínica → LAB_DEFAULT segue a tabela de casos; em todos os modos estão presentes a razão social, CNPJ e CRMV do executor e os dados do RT | U, Visual |
| RN-REP-07 | Retificação | Sem motivo, ou motivo com menos de 15 caracteres, dá 422; com motivo, gera v2 com `supersedes`, a v1 fica intacta (mesmo hash) e o PDF v2 traz a menção à retificação | U, I, Visual |
| RN-REP-08 | Retificação não refatura | Item retificado não reaparece como faturável | I |
| RN-REP-09 | Anulação | "Tornar sem efeito" gera versão `nullified`; a verificação mostra o status; sugere ajuste de crédito se já faturado | I |
| RN-REP-10 | Valor crítico | Liberar com resultado CRITICO_* cria uma pendência de comunicação; registrar `critical_communications` a resolve; após 30 min sem registro, sai um lembrete ao RT (relógio fake) | I |
| RN-REP-11 | Notificável | Item com analito `is_notifiable` e resultado alterado bloqueia a liberação até o checklist SVO ser preenchido | U, I |
| RN-REP-12 | PDF não é regerado | Pedir o PDF duas vezes devolve o mesmo objeto (mesmo hash) | I |
| RN-SIG-01 | Manifesto | Contém signatário, credencial, `signed_at` do servidor, `snapshot_sha256`, IP e método | U, I |
| RN-SIG-02 | Assinatura verificável | `verify(manifest, signature)` é verdadeiro; alterar 1 byte do snapshot ou do manifesto o torna falso | U, P |
| RN-SIG-03 | Verificação pública | `/public/verify/:code` mostra metadados e status (vigente ou substituída) **sem resultados nem dados pessoais**; código inexistente dá 404; há rate limit; gera `access_logs(VERIFY_PUBLIC)` | I, C |
| RN-SIG-04 | Declaração de intenção | Liberação sem o aceite da declaração dá 422 | I, W |

### 4.7 Notificações (NOT)
| ID | Regra | Casos de teste | Nível |
|---|---|---|---|
| RN-NOT-01 | Outbox transacional | Rollback da transação de domínio não deixa evento; commit deixa evento que o relay despacha | I |
| RN-NOT-02 | Sem perda | Simular crash do relay depois de ler e antes de marcar: o evento é reentregue, e a idempotência impede envio duplicado | I |
| RN-NOT-03 | Idempotência | O mesmo `(event_id, channel, recipient)` processado 2 vezes gera 1 envio | I |
| RN-NOT-04 | Destinatários | `OrderRequested` vai para quem tem `order.validate` no escopo da unidade; `ReportIssued` vai para o vet solicitante e a filial | U, I |
| RN-NOT-05 | Retry e DLQ | O canal falha 5 vezes e o job vai para a DLQ, com `notification_logs.status = FAILED`, `attempts = 5` e `last_error` | I |
| RN-NOT-06 | WhatsApp exige opt-in | Sem consentimento dá `SKIPPED`; com consentimento revogado também dá `SKIPPED` | U, I |
| RN-NOT-07 | Sem conteúdo clínico | O e-mail e o WhatsApp renderizados não contêm valores de resultado nem nome do tutor; contêm só o link autenticado | U |
| RN-NOT-08 | In-app | Notificação criada para o usuário certo; `read_at` é marcado; outro usuário não lê | I |

### 4.8 Faturamento (BIL)
| ID | Regra | Casos de teste | Nível |
|---|---|---|---|
| RN-BIL-01 | Faturável = LIBERADO no período | Item liberado no período entra; fora dele, cancelado ou ainda não liberado não entra | U, I |
| RN-BIL-02 | Modo consolidado × por filial | Clínica `CONSOLIDATED` com 2 filiais gera 1 lote; `BY_BRANCH` gera 2 | U, I |
| RN-BIL-03 | Sem cobrança duplicada | Inserir o mesmo item em 2 lotes falha pelo UNIQUE; gerar lotes em paralelo para o mesmo período não duplica (concorrência) | I (DB) |
| RN-BIL-04 | Lote fechado é imutável | `UPDATE` de lote `CLOSED` ou de seus itens falha (trigger); remover item só em `DRAFT`, e o item volta a ficar disponível | I (DB) |
| RN-BIL-05 | Totais em decimal | 3 × R$ 33,33 + ajuste de −R$ 0,99 = R$ 99,00 exato; nenhum float | U, P |
| RN-BIL-06 | Snapshot do faturado | Mudar a razão social da clínica depois do fechamento não altera o lote | I |
| RN-BIL-07 | Ajustes | Ajuste pendente entra no próximo lote da clínica uma única vez (`applied_batch_id`) | I |
| RN-BIL-08 | Permissão e MFA | Gerar ou fechar exige `billing.manage` + MFA | C, I |

### 4.9 Auditoria (AUD)
| ID | Regra | Casos de teste | Nível |
|---|---|---|---|
| RN-AUD-01 | Append-only | `UPDATE`, `DELETE` e `TRUNCATE` em `audit_logs` com `taxon_app` falham (trigger + privilégio) | I (DB) |
| RN-AUD-02 | Toda mutação audita | Introspecção: todo caso de uso com o decorator `@Mutation` gera exatamente 1 linha de auditoria (mais as de efeitos colaterais) com os campos obrigatórios preenchidos | C |
| RN-AUD-03 | Atomicidade | Falha forçada no insert de auditoria faz rollback da mudança de domínio | I |
| RN-AUD-04 | Horário do servidor | `occurred_at` ignora qualquer valor enviado e fica dentro de ±1 s do `now()` do banco | I |
| RN-AUD-05 | Atribuição | Registra `actor_user_id`, `permission_used`, `granting_profiles`, `scope_used`, `request_id` e IP; assinatura inclui `credential_snapshot` | I |
| RN-AUD-06 | Cadeia de hash | 1000 inserts concorrentes no mesmo tenant formam uma cadeia contínua e válida; adulterar uma linha (como superuser, no teste) faz o verificador apontar a ruptura | I |
| RN-AUD-07 | Motivo obrigatório | Cancelar, rejeitar, devolver ou retificar sem motivo dá 422, e nada é gravado | I |
| RN-AUD-08 | Log de acesso | Visualizar ou baixar um laudo gera `access_logs` | I |

### 4.10 Frontend e UX (UI)
| ID | Regra | Casos de teste | Nível |
|---|---|---|---|
| RN-UI-01 | `tabular-nums` | Toda célula numérica da tabela de resultados, faixas e valores monetários tem a classe `num` | W |
| RN-UI-02 | Badge textual | Cada status é renderizado com o texto exato; a cor nunca aparece sem texto (snapshot de acessibilidade) | W |
| RN-UI-03 | Navegação por permissão | O menu esconde o que o usuário não pode; uma rota acessada direto sem permissão mostra a tela 403 | W |
| RN-UI-04 | Bancada por teclado | Enter avança o campo; o leitor USB (input rápido + Enter) abre a amostra | W, E |
| RN-UI-05 | Classificação ao vivo igual ao backend | O mesmo resultado mostra o mesmo badge no front (shared) e no laudo emitido | W, E |
| RN-UI-06 | Acessibilidade | axe sem violações sérias ou críticas em todas as telas principais | W, E |
| RN-UI-07 | Formatação pt-BR | Moeda `R$ 1.234,56`; datas no fuso do tenant | W |

---

## 5. Testes de banco de dados

Os testes de banco são escritos **antes** do schema da Fase 1. Rodam contra o Postgres real (o local em dev, o container no CI), num banco clonado de template com as migrations reais aplicadas, conectando com o papel `taxon_app`, que é o mesmo da produção, e não como superuser.

**Helpers:**
- `withTenant(tenantId, fn)`: abre a transação e executa `SET LOCAL app.tenant_id`.
- `asMigrator(fn)`: usado só para preparar cenários impossíveis via app (ex.: adulterar dados para testar o verificador de hash).
- `expectDbError(promise, { code: '23505' | '23503' | '23P01' | 'P0001' | '42501', constraint? })`: verifica a falha pelo SQLSTATE e pelo nome da constraint, nunca pela mensagem.

**Casos obrigatórios** (além dos já marcados como "I (DB)" na matriz):
- **Gerado por tabela append-only:** para cada tabela da lista do `CLAUDE.md` §6.4, verificar que `UPDATE`, `DELETE` e `TRUNCATE` falham.
- **Gerado por tabela de domínio:** cross-tenant FK e RLS (leitura, escrita e ausência de `app.tenant_id`).
- Checks: `version_number = 1 ⇔ amendment_reason IS NULL`; escopo de `membership_profiles` com exatamente uma coluna preenchida; limites de faixa coerentes.
- Exclusion constraints de faixas e de preços, com casos de borda nos limites dos ranges.
- Migrations: aplicar do zero e verificar que o `drizzle-kit check` não aponta divergência entre schema e banco.

---

## 6. Testes de contrato e introspecção (guardiões)

Esses testes leem a aplicação e o banco **dinamicamente**, então novas rotas e tabelas são cobertas sem precisar escrever um teste à mão. São a principal proteção contra esquecimentos.

| Guardião | Como funciona |
|---|---|
| **Rotas declaram permissão** | `DiscoveryService` do Nest lista todos os handlers; cada um precisa ter metadado `REQUIRE_PERMISSION` ou `PUBLIC` |
| **Lista de rotas públicas congelada** | Snapshot da lista de rotas `@Public`; adicionar uma rota pública exige atualizar o snapshot, o que aparece no diff do PR |
| **Matriz de autorização** | Para cada rota com permissão: request sem token dá 401; token sem a permissão dá 403; token com a permissão de outro tenant dá 404. Os parâmetros vêm de um `RouteFixtureRegistry`, e uma rota sem fixture faz o teste falhar |
| **Schema de tenancy** | Consulta ao `information_schema` e ao `pg_policies` para todas as tabelas fora da allowlist de plataforma |
| **Append-only** | A lista de tabelas append-only no código (`APPEND_ONLY_TABLES`) bate com as tabelas que têm o trigger no banco |
| **Mutação audita** | Todo caso de uso marcado `@Mutation` é executado com fixture e deve produzir auditoria |
| **Contrato de API** | O OpenAPI gerado a partir dos schemas Zod é versionado por snapshot. Uma mudança incompatível (campo removido ou tipo alterado) falha, a menos que haja uma flag explícita de versão |
| **Fronteiras de camada** | `dependency-cruiser`: domain não importa Nest, Drizzle nem infrastructure; módulos não importam a infrastructure de outros; `packages/shared` não importa Node APIs |
| **Rastreabilidade** | `pnpm test:trace`: cada ID da §4 aparece em pelo menos um `describe` |

---

## 7. Testes baseados em propriedades

Ficam em `*.prop-spec.ts`, usando fast-check. A seed é registrada em caso de falha para reprodução.

| Alvo | Propriedades |
|---|---|
| `classify` | **Monotonicidade**: se v₁ ≤ v₂, o status de v₁ nunca é "mais alto" que o de v₂ na ordem CRITICO_BAIXO < ABAIXO < OK < ACIMA < CRITICO_ALTO. **Totalidade**: sempre devolve um status válido. Valor dentro de `[optimal_min, optimal_max]` dá OK |
| `selectRange` | **Determinismo**: a ordem de entrada das faixas não altera o resultado. **Unicidade**: com faixas não sobrepostas geradas, há no máximo uma escolhida. **Espécie**: nunca devolve faixa de outra espécie |
| `formula` | **parse ∘ print = id** em ASTs geradas. A avaliação bate com uma implementação de referência em Decimal. Entradas aleatórias nunca executam código nem lançam exceção não tipada |
| `money` | Soma associativa e comutativa; total do lote = soma dos itens + ajustes, sempre com 2 casas |
| `canonicalJson` | Permutar chaves não altera os bytes; `parse(canonical(x))` é profundamente igual a `x` |
| Máquinas de estado | Sequências aleatórias de comandos (model-based testing com `fc.commands`) nunca levam a um estado fora do grafo; o status do pedido é sempre igual à derivação dos itens; item LIBERADO nunca volta a um estado anterior |
| Tokens | Nenhuma colisão em 100k gerações; alfabeto e tamanho corretos |
| Assinatura | Qualquer mutação de 1 byte no manifesto faz `verify` falhar |

---

## 8. Testes de segurança

| Tema | Casos |
|---|---|
| Autenticação | Senha errada; usuário inativo; brute force aciona o rate limit; JWT com assinatura alterada, `alg: none`, expirado ou com tenant forjado é recusado |
| Sessão | Refresh reusado revoga a família; logout revoga; cookie `httpOnly`, `Secure`, `SameSite=Strict` |
| Autorização / IDOR | Matriz de autorização (§6); IDs de outro tenant em todos os parâmetros, inclusive aninhados (`/orders/:id/samples` com o id de A e o token de B) |
| Injeção | Payloads clássicos de SQLi e XSS em campos de texto (nome do paciente, observação) são persistidos literalmente e renderizados escapados no HTML do laudo e no front |
| PDF / SSRF | O renderizador do laudo bloqueia requisições de rede externas (`page.route` só aceita assets locais); um `<img src="http://169.254.169.254">` no conteúdo não é carregado |
| Uploads (logos) | Só PNG, JPG e SVG sanitizado, com limite de tamanho; SVG com `<script>` é rejeitado ou sanitizado; MIME verificado por magic bytes |
| Fórmula | Payloads de *prototype pollution* e de execução são rejeitados pela DSL (RN-FORM-01) |
| Headers | CSP, HSTS, `X-Content-Type-Options`, `frame-ancestors` presentes |
| Segredos | Teste de que nenhum segredo aparece em logs ou respostas de erro (stack trace oculto em produção) |
| Revisão | `/security-review` antes de cada release do piloto |

---

## 9. Testes de frontend

- **Componentes** (Testing Library + MSW):
  - `ResultsTable`: badges, classe `num`, metodologia, unidade, faixa, valor crítico destacado, navegação por teclado.
  - `ReleaseDialog`: declaração obrigatória, step-up, erros `CREDENTIAL_REQUIRED` e `STEP_UP_REQUIRED` exibidos de forma clara.
  - `OrderForm`: validação com o schema compartilhado, vet solicitante obrigatório para assistente, preço exibido.
  - `ReceiveSamples`: leitura de QR (simulada), seleção de exames por tubo, impressão de etiquetas.
  - `PermissionGate` / menu: visibilidade por `can()`.
  - `ReportViewer`: histórico de versões e aviso de "versão substituída".
- **Hooks de dados:** testes com `QueryClient` isolado e MSW, cobrindo invalidação após mutação.
- **Sem testes de implementação:** consultas por papel acessível (`getByRole`, `getByLabelText`), nunca por classe CSS, exceto na verificação da classe `num`, que é requisito.
- **Acessibilidade:** `expect(await axe(container)).toHaveNoViolations()` em cada tela.

---

## 10. E2E ponta a ponta

São Playwright contra a stack completa (api, web, workers, Postgres, Redis, MinIO e Mailpit), com o seed de cenário `scenario:e2e`. Cada teste cria o próprio tenant, o que garante isolamento e permite paralelismo.

| Jornada | Passos verificados |
|---|---|
| **J1 — Fluxo feliz completo** | Assistente da clínica abre o pedido (hemograma + bioquímico) → o lab valida → baixa a guia → a recepção lê o QR da guia e imprime 2 etiquetas → a bancada lê o QR e digita (calculados automáticos, badges corretos) → submete → o RT faz step-up e assina o hemograma → a clínica recebe a notificação (in-app + e-mail no Mailpit, sem resultado no corpo) e vê o laudo → o RT assina o bioquímico → o pedido fica CONCLUIDO → o gerente gera e fecha o lote → o demonstrativo bate com os preços congelados |
| **J2 — Rejeição e recoleta** | Amostra hemolisada é rejeitada → a clínica é notificada → o item fica AGUARDANDO_RECOLETA → nova amostra → fluxo segue |
| **J3 — Retificação** | Laudo v1 liberado → RT retifica com motivo → v2 com menção → a verificação pública da v1 mostra "SUBSTITUÍDA" → o faturamento não duplica |
| **J4 — Valor crítico** | Resultado crítico → alerta na liberação → registro de comunicação obrigatório → pendência resolvida |
| **J5 — Isolamento** | Vet de outra clínica e usuário de outro tenant não conseguem abrir o pedido, a amostra ou o laudo, nem pela URL direta |
| **J6 — Acúmulo de perfis** | Dono com todos os perfis executa o fluxo inteiro sozinho; o laudo registra `independent_review = false`; a auditoria mostra as permissões usadas em cada passo |
| **J7 — Verificação pública** | Escanear o QR do PDF abre `/v/:code`; enviar o PDF confere o hash localmente; enviar um PDF alterado mostra divergência |
| **J8 — Troca de tenant** | Vet com vínculo em 2 laboratórios troca de tenant e vê dados diferentes, sem vazamento |

---

## 11. Infraestrutura de teste

### 11.1 Banco por arquivo de teste (rápido e isolado)
- O **global setup** conecta no servidor apontado por `TEST_DATABASE_URL` (o Postgres local em dev; o service container no CI), recria o banco `taxon_template`, aplica todas as migrations e cria os papéis.
- Cada arquivo de integração executa `CREATE DATABASE test_<worker>_<n> TEMPLATE taxon_template`, o que leva cerca de 50–150 ms, e conecta como `taxon_app`.
- O banco é descartado no `afterAll`.
- Não usamos truncate nem rollback para limpar. Tabelas append-only não aceitam limpeza, e muitos testes precisam de várias transações reais (concorrência, outbox).

### 11.2 Outros serviços
- **Redis:** o Redis local (`PLANEJAMENTO.md` §5.3) ou o service container `redis:7` no CI; cada arquivo usa um prefixo de fila exclusivo.
- **Storage:** em dev e na integração local, o adapter de sistema de arquivos aplica as regras WORM (sem sobrescrita nem exclusão). O object lock real (RN-REP-04) roda num job do CI com MinIO ou S3 em container.
- **E-mail:** o adapter SMTP aponta para o Mailpit nos E2E; na integração, usa o `FakeEmailChannel`, que guarda as mensagens em memória.
- **KMS / assinatura:** `FakeKms` com par de chaves Ed25519 fixo (fixture comitada, só para teste).
- **PDF:** a integração usa Playwright real (Chromium do container de CI); os unitários usam o `FakePdfRenderer`, que devolve o HTML como bytes.

### 11.3 Determinismo
- `FixedClock` controlável (`clock.advance({ minutes: 31 })`) injetado na API de teste. Os timestamps do banco (`now()`) são comparados com tolerância ou por ordem relativa, nunca por valor exato.
- `SequentialIdGenerator` nos unitários; UUID v7 real na integração (as asserções nunca dependem do valor).
- `TZ=UTC` no processo de teste; testes de fuso definem o fuso do tenant explicitamente.
- Workers assíncronos: helper `await drainQueues()` e `await waitFor(() => condição, { timeout })`. **`sleep` é proibido.**

### 11.4 App de teste
`createTestApp({ overrides })` monta o `INestApplication` com as portas fake e devolve:
- `app`
- `http` (supertest)
- `db`
- `clock`
- `outbox` (inspeção de eventos)
- `login(user, { tenant, stepUp })` (token pronto)

---

## 12. Dados de teste: builders e cenários

Ficam em `apps/api/test/support/` e `packages/shared/test-support/`.

- **Builders fluentes** em memória, para unitários:
  ```ts
  anExamOrder().forClinic(c).withItem(anItem().of(hemograma).inStatus('EM_ANALISE')).build()
  aReferenceRange().forAnalyte('HEM').species(canino).sex('ANY').ages(12, null).optimal('5.5','8.5').critical('3.0','10.0').build()
  ```
- **Fábricas persistentes** para integração, que gravam via repositórios ou casos de uso (respeitando auditoria) e nunca por insert cru, salvo nos testes de banco:
  ```ts
  const t = await given.tenant();
  const vet = await given.clinicUser(t, { profile: 'VET', branch: f1 });
  const order = await given.order(t, { by: vet, exams: [hemograma] });
  ```
- **Cenários nomeados** reutilizáveis: `scenario.labWithTwoUnits()`, `scenario.clinicWithBranches({ billing: 'BY_BRANCH' })`, `scenario.orderReadyToSign()`, `scenario.ownerWithAllProfiles()`.
- **Catálogo de referência de teste:** hemograma e bioquímico de cão e gato, com faixas **fictícias porém plausíveis**, e o cálculo esperado documentado ao lado. Não usar dados reais de pacientes nem de tutores.
- **Golden files:** `report_snapshot` canônico do cenário J1 versionado (`__golden__/report-v1.json`); uma mudança exige atualização consciente.

---

## 13. Mutation testing e cobertura

### 13.1 Cobertura (Vitest v8) — gates de CI
| Área | Linhas | Branches |
|---|---|---|
| `packages/shared/**` | ≥ 95% | ≥ 90% |
| `apps/api/src/modules/*/domain/**` | ≥ 95% | ≥ 90% |
| `apps/api/src/modules/*/application/**` | ≥ 90% | ≥ 85% |
| `apps/api/src/core/**` (auth, tenancy, audit, permissions) | ≥ 90% | ≥ 85% |
| `apps/web/src/features/**` | ≥ 80% | ≥ 75% |
| Global | ≥ 85% | ≥ 80% |

- Os gates valem desde a Fase 0 e são aplicados por `pnpm test` (pre-push e CI), em cada pacote: `vitest.config.ts` de `packages/shared` e `apps/api` e `vite.config.ts` de `apps/web`. Na API, unit e integração são medidos juntos.
- Globs de áreas que ainda não existem (ex.: `modules/*/domain`) já ficam configurados e passam a valer quando o primeiro arquivo aparecer.
- Arquivos excluídos explicitamente (com comentário do motivo na configuração): entrypoints de processo (`main.ts`, `main.tsx`, `*-cli.ts`), módulos Nest de pura composição e o schema Drizzle, que é declarativo e coberto pelos guardiões de banco (§5) e pelo RN-DB-01.
- Fora do gate: os pacotes de ferramentas (`packages/eslint-config`, `tools/*`), que têm testes de comportamento próprios.

### 13.2 Mutação (Stryker)
- **Escopo:** `packages/shared/src/**` e `apps/api/src/modules/*/domain/**`. Na API, o Stryker roda só os testes unitários do domínio (`vitest.mutation.config.ts`), sem banco: regra de domínio precisa de teste unitário que a mate.
- **Limites:** `break: 80`, `low: 85` e `high: 90`, que é a meta.
- **No CI:** execução completa via `pnpm test:mutation` enquanto couber no orçamento de 10 min; acima disso, passa a modo incremental (só arquivos alterados) no PR, com a execução completa no nightly.
- Mutantes sobreviventes em `range`, `formula` e `state-machines` são tratados como bug de teste e corrigidos antes do merge.

---

## 14. Pipeline de CI e gates

| Gate | Comando | Ativo desde |
|---|---|---|
| Formatação | `pnpm format:check` | Fase 0 |
| Typecheck | `pnpm typecheck` | Fase 0 |
| Lint + fronteiras de camada | `pnpm lint` (eslint + dependency-cruiser) | Fase 0 |
| Testes (unit, propriedade, integração, contrato, componentes) + cobertura (§13.1) | `pnpm test`, com Postgres em service container | Fase 0 (cobertura desde a Fase 1) |
| Mutação (§13.2) | `pnpm test:mutation` | Fase 1 |
| Rastreabilidade: ID citado existe na matriz; todo ID das fases concluídas (§15) tem teste | `pnpm test:trace` | Fase 1 |
| Acessibilidade (axe) nos testes de componente | dentro de `pnpm test` | Fase 3 (primeiras telas) |
| Build api/web + imagens | `pnpm build` | Fase 7 |
| E2E + visual (somente PR → main), trace/vídeo em falha | `pnpm test:e2e` | Fase 7 |

**Nightly** (a criar junto com o E2E, Fase 7): property tests com `numRuns` alto, mutação completa (se o PR estiver em modo incremental), E2E em Chromium + Firefox e, a partir da Fase 8, k6 smoke. As migrations do zero já rodam em todo `pnpm test` (RN-DB-02).

- **Todos os gates bloqueiam o merge.** Não existe "allowed to fail".
- **Local:**
  - pre-commit (lint-staged): prettier e eslint nos arquivos staged;
  - pre-push: `typecheck + lint + test`.

---

## 15. Ordem TDD por fase do projeto

Em cada fase, os testes listados são escritos **primeiro**, na ordem indicada. Quando uma fase é concluída, ela entra na linha abaixo; a partir daí o `pnpm test:trace` exige teste para todo ID listado nela.

**Fases concluídas:** 0, 1, 2, 3, 4

| Fase | Primeiros testes (Red) | Depois (Green) |
|---|---|---|
| **0 — Fundação** | Teste-sentinela de cada pacote (`shared`: função trivial; `api`: `GET /health` dá 200 via Supertest; `web`: renderizar o App); teste do lint que falha com `.only` (fixture); fixtures de violação de camada (dependency-cruiser); sentinela do Postgres de teste (versão ≥ 16 e extensões) | Monorepo, configs, CI |
| **1 — Schema** | §5 inteiro: guardião de tenancy (RN-TEN-05), cross-tenant FK (RN-TEN-02), RLS (RN-TEN-03), append-only (RN-AUD-01, RN-REP-05), EXCLUDE de faixas (RN-RANGE-01), CHECKs, trava de resultado (RN-RES-03), lote fechado (RN-BIL-04), UNIQUE do faturamento (RN-BIL-03), cadeia de hash (RN-AUD-06), migrations do zero e sincronizadas com o schema (RN-DB-01, 02), catálogo e perfis-modelo (RN-PRM-09, 10), seed demo (RN-SEED-01) | Schema Drizzle + migrations SQL |
| **2 — Identidade e acesso** | `can()` em unit (RN-PRM-03..06, 08) → guardião de rotas (RN-PRM-01) → matriz 401/403/404 (RN-PRM-02, RN-TEN-04) → credencial para assinar (RN-PRM-07) → login, refresh, MFA, step-up (RN-IDN-*) → auditoria (RN-AUD-02..05) | Auth, guards, TenantContext, AuditService |
| **3 — Cadastros** | `selectRange`/`classify` unit + prop (RN-RANGE-03..09) → DSL de fórmula (RN-FORM-*) → integração dos CRUDs com isolamento (RN-CAT-*, RN-PAT-01, 02, RN-LGPD-01, 02) | shared/range, shared/formula, módulos de cadastro |
| **4 — Fluxo operacional** | Tabela da máquina de estados exaustiva (RN-ITEM-01, 02) + model-based (§7) → status derivado (RN-ORD-07) → casos de uso de pedido, amostra e resultado (RN-ORD-*, RN-SMP-*, RN-RES-*, RN-PAT-03 no snapshot) → concorrência (RN-ITEM-06) | StateMachineService, orders, samples, results |
| **5 — Laudo** | canonical JSON (RN-REP-01) → assinatura e verificação (RN-SIG-02) → liberação integrada (RN-REP-02..05, RN-SIG-01) → retificação (RN-REP-07..09) → log de acesso ao laudo (RN-AUD-08) → crítico e notificável (RN-REP-10, 11) → visual dos cabeçalhos (RN-REP-06) | reports, signature, pdf worker, verification |
| **6 — Notificações e faturamento** | Outbox (RN-NOT-01..03) → destinatários e canais (RN-NOT-04..08) → faturamento unit (RN-BIL-01, 02, 05) → integração e concorrência (RN-BIL-03, 04, 06, 07) | notifications, billing |
| **7 — Frontend** | Testes de componente (§9) e RN-UI-* → E2E J1 escrito primeiro (falhando) e implementado tela a tela até passar → J2–J8 | Telas |
| **8 — Endurecimento** | Testes de segurança (§8), RN-LGPD-03..05, verificador diário da cadeia, restore de backup | Hardening |

---

## 16. Política de flakiness e manutenção

- **Tolerância zero para flaky.** Um teste instável é tratado como bug, com prioridade sobre features.
  - Unit e integração: **sem retry**.
  - E2E: no máximo 1 retry no CI, e todo teste que passou só no retry é reportado e vira issue obrigatória.
- Não há quarentena silenciosa. Desabilitar um teste exige uma issue com prazo, e o `.skip` só é aceito com o ID da issue (exceção monitorada pelo lint).
- **Teste lento:** um unitário acima de 50 ms ou uma integração acima de 2 s gera alerta no relatório do CI para otimização.
- **Revisão de testes no PR:** o revisor verifica nomes em pt-BR que descrevem a regra, asserções de comportamento, ausência de mocks desnecessários e uso dos builders.
- **Mudança de regra de negócio:** atualizar nesta ordem o `PLANEJAMENTO.md`, a matriz da §4 (ID novo ou alterado), o teste (Red) e por fim o código (Green).
