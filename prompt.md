# Contexto e Objetivo do Projeto
Atue como um Engenheiro de Software Sênior Full-Stack. Vamos construir o MVP de um **Sistema SaaS Multi-Tenant de Gestão para Laboratórios de Análises Clínicas Veterinárias**.

O sistema conecta clínicas veterinárias (solicitantes) e laboratórios de análises clínicas (executores) de ponta a ponta: solicitação de exame, rastreio de amostras por QR Code, digitação de resultados com avaliação automática de faixas de referência por espécie, assinatura eletrônica pelo Responsável Técnico (RT), emissão de laudo versionado, notificações automáticas e fechamento de faturamento.

O sistema deve operar em conformidade rigorosa com os princípios de integridade de dados **ALCOA++** (Atribuível, Legível, Contemporâneo, Original, Preciso, Completo, Consistente, Duradouro e Disponível).

---

# Stack Tecnológica e Arquitetura
Estruture o projeto como um monorepo (`pnpm workspaces` ou `Turborepo`):
- **`apps/api` (Backend):** Node.js (LTS), TypeScript (`strict: true`), **NestJS**, **Drizzle ORM** (ou Prisma), **PostgreSQL**, **BullMQ + Redis** (filas assíncronas), **Playwright/Puppeteer** (geração de PDF do laudo), `qrcode` (geração de QR Code) e `crypto` nativo (hash SHA-256).
- **`apps/web` (Frontend):** **React + Vite + TypeScript**, **Tailwind CSS**, **shadcn/ui**, **Lucide Icons**, **TanStack Query**, **React Hook Form + Zod** e `html5-qrcode` (leitura de QR Code pela câmera/leitor).
- **`packages/shared`:** Schemas Zod, enums de status/cargos, DTOs compartilhados e funções puras de cálculo de faixa ótima.

---

# Regras de Domínio, Multi-Tenancy e Hierarquia
1. **Multi-tenant e Matriz/Filial (2 níveis):**
   - **Laboratórios:** `tenants` (Rede/Empresa SaaS) -> `lab_units` (Unidades/Filiais). Um pedido possui `origin_lab_unit_id` e `processing_lab_unit_id`.
   - **Clínicas:** `clinics` (Matriz/Rede) -> `clinic_branches` (Filiais da clínica). O faturamento pode ser configurado como `CONSOLIDATED` (por matriz) ou `BY_BRANCH` (por filial).
   - **Isolamento:** Todas as tabelas de domínio possuem `tenant_id` e chaves estrangeiras compostas `(tenant_id, id)` para impedir vazamento entre tenants no nível do banco de dados.

2. **Controle de Acesso (RBAC) e Acúmulo de Cargos:**
   - **Equipe do Laboratório (`LAB_STAFF`):** Relação **N:N** em `lab_user_roles` (`TECNICO`, `ANALISTA`, `RT`, `GERENTE`), opcionalmente escopada por `lab_unit_id` (`NULL` = acesso a todas as filiais). **Regra crítica:** Uma mesma pessoa (ex.: o dono do laboratório) pode acumular todos os 4 cargos simultaneamente. Toda ação crítica deve registrar qual papel ativo estava sendo exercido.
   - **Equipe da Clínica (`CLINIC_STAFF`):** Cadastrada pelo laboratório e vinculada a uma ou mais `clinic_branches` com papel `VET` (veterinário responsável clínico) ou `ASSISTANT` (assistente que pode abrir solicitações e acompanhar status/laudos).

3. **Cadastro de Pacientes e Espécies Dinâmicas:**
   - Tanto usuários da clínica (`VET`/`ASSISTANT`) quanto do laboratório podem cadastrar e consultar `patients` dentro do `tenant_id`.
   - Entidade `species` dinâmica e cadastrável por tenant (suportando cães, gatos, equinos, silvestres, exóticos ou qualquer espécie incomum, ex.: grilo).
   - `reference_ranges` parametrizadas por `tenant_id` + `analyte_id` + `species_id` + `sex` + faixa etária (`min_age_months`, `max_age_months`), contendo `optimal_min`, `optimal_max`, `critical_min`, `critical_max` e `reference_text`. Se não houver faixa cadastrada para a espécie/parâmetros, sinalizar explicitamente `SEM_REFERENCIA` sem aplicar faixa de outra espécie.

4. **Rastreabilidade de Amostras com QR Code:**
   - Cada amostra física (`samples`) possui `sample_code` legível e um `qr_payload` único codificado em **QR Code** (nível de correção de erro M/Q) para leitura na coleta e bancada.

---

# Máquina de Estados e Fluxo Operacional
Implemente uma **State Machine** explícita para `exam_orders` com validação de transição e permissão por cargo:
1. **`SOLICITADO`:** Criado por `VET`, `ASSISTANT` ou equipe do laboratório. Dispara notificação para a recepção/triagem do laboratório.
2. **`AGUARDANDO_COLETA`:** Laboratório valida a solicitação e agenda/aguarda coleta na clínica. Dispara notificação para a filial da clínica solicitante.
3. **`EM_ANALISE`:** Amostra coletada/recebida e bipada via QR Code. Libera inserção de resultados por `ANALISTA` (e `TECNICO` conforme permissão).
4. **`CONCLUIDO`:** Resultados conferidos, assinados eletronicamente pelo **`RT` (Responsável Técnico)** e laudo PDF gerado/emitido. Dispara notificação imediata para o veterinário e filial da clínica com acesso ao laudo, e disponibiliza os itens para faturamento.
5. **`CANCELADO`:** Transição controlada com motivo obrigatório e registro em auditoria.

---

# Requisitos ALCOA++, Laudo Personalizável e Faturamento
1. **ALCOA++ (Integridade e Auditoria):**
   - **Tabela `audit_logs` append-only:** Proibir `UPDATE` e `DELETE` (via trigger no PostgreSQL e camada de aplicação). Registrar `tenant_id`, `entity_name`, `entity_id`, `action`, `actor_user_id`, `actor_role`, `occurred_at` (timestamp do servidor), `reason`, `old_data` e `new_data`.
   - **Snapshot Pattern:** No momento da análise e da emissão do laudo, congelar nos registros (`exam_results` e `lab_reports`) os valores de faixa ótima (`optimal_min_snapshot`, `optimal_max_snapshot`), unidade, preço do exame (`unit_price_snapshot`), registro profissional do RT e cabeçalho usado.
   - **Imutabilidade e Versionamento de Laudos (`lab_reports`):** Após assinatura do RT, os resultados ficam travados (`is_locked = true`). O laudo emitido salva o `report_snapshot` JSONB, a chave do PDF e o `sha256_hash` do arquivo. Qualquer correção posterior exige `amendment_reason` obrigatório e gera `version_number + 1`, preservando versões anteriores intactas.

2. **Cabeçalho Configurável do Laudo:**
   - Suportar modos `LAB_DEFAULT` (logo e dados do laboratório), `CO_BRANDED` (logo do laboratório + logo da clínica/filial solicitante) e `CLINIC_TOP` (destaque para a logo da clínica parceira), configurável por clínica e sobrescrevível no pedido (`header_mode_override`), mantendo intactos os dados técnicos e a assinatura/registro do RT.

3. **Notificações Desacopladas:**
   - Usar eventos de domínio + fila BullMQ com Strategy Pattern para canais (`IN_APP`, `EMAIL`, `WHATSAPP`) e persistência de tentativas/status em `notification_logs`.

4. **Faturamento:**
   - Congelar `unit_price_snapshot` em `exam_order_items` na solicitação.
   - Permitir que o `GERENTE` gere lotes de fechamento (`billing_batches` e `billing_batch_items`) por período e clínica (consolidado ou por filial), com restrição `UNIQUE (tenant_id, exam_order_item_id)` para impedir cobrança duplicada.

---

# Diretrizes de UI/UX (Frontend)
- **Estética:** Visual moderno, minimalista e imponente. Superfícies claras de alto contraste, bordas finas (`1px`), tipografia limpa com `font-variant-numeric: tabular-nums` obrigatório em todos os valores numéricos, faixas de referência e valores monetários.
- **Tela de Resultados e Laudo:** Exibir claramente para cada analito: nome, metodologia, resultado obtido, unidade e faixa ótima de referência, alterando a cor e exibindo badge textual explícita (`OK`, `ABAIXO`, `ACIMA`, `CRÍTICO`, `SEM REFERÊNCIA`) para leitura imediata sem depender apenas de cor.

---

# Plano de Execução (Comece Agora)
Execute passo a passo, validando tipagem (`tsc --noEmit`) e migrations a cada etapa:
1. Inicialize a estrutura do monorepo (`apps/api`, `apps/web`, `packages/shared`) com TypeScript estrito, Tailwind CSS e shadcn/ui.
2. Crie o schema do banco de dados no PostgreSQL (com Drizzle/Prisma), incluindo todas as tabelas, chaves compostas `(tenant_id, id)`, índices e trigger bloqueando `UPDATE`/`DELETE` em `audit_logs`.
3. Implemente no NestJS a autenticação JWT, o `TenantGuard`, o `RolesGuard` (suportando múltiplos papéis N:N por usuário) e o interceptor/serviço de auditoria ALCOA++.
4. Implemente o CRUD base (tenants/unidades, usuários/cargos, clínicas/filiais, espécies, pacientes, exames/analitos e faixas de referência).
5. Implemente a State Machine de `exam_orders`, geração/leitura de QR Code de `samples`, digitação de `exam_results` com cálculo automático de `range_status` e assinatura/emissão de `lab_reports` (PDF + SHA-256).
6. Implemente o módulo de notificações (eventos + fila) e o fechamento de `billing_batches`.
7. Construa as telas do frontend conectadas à API, priorizando o fluxo completo de ponta a ponta e a tela de visualização de resultados/laudo.

Comece pela **Etapa 1 e Etapa 2** (estrutura do monorepo e schema completo do banco de dados).
