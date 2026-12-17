# Taxon — Planejamento Detalhado do MVP

> SaaS multi-tenant de gestão para laboratórios de análises clínicas veterinárias.
> Documento de referência para implementação. Complementa e, onde indicado, **substitui** decisões do `prompt.md`.
> Última revisão: 2026-12-10.

---

## Sumário

1. [Visão e escopo do MVP](#1-visão-e-escopo-do-mvp)
2. [Decisões de produto e usabilidade](#2-decisões-de-produto-e-usabilidade)
3. [Respostas às lacunas do prompt original](#3-respostas-às-lacunas-do-prompt-original)
4. [Conformidade legal e regulatória](#4-conformidade-legal-e-regulatória)
5. [Arquitetura e stack](#5-arquitetura-e-stack)
6. [Identidade, multi-tenancy e permissões](#6-identidade-multi-tenancy-e-permissões)
7. [Modelo de dados](#7-modelo-de-dados)
8. [Máquinas de estado](#8-máquinas-de-estado)
9. [Cálculo de faixa de referência](#9-cálculo-de-faixa-de-referência)
10. [Laudo: geração, assinatura, verificação e versionamento](#10-laudo-geração-assinatura-verificação-e-versionamento)
11. [Notificações](#11-notificações)
12. [Faturamento](#12-faturamento)
13. [Auditoria ALCOA++](#13-auditoria-alcoa)
14. [Frontend: telas por persona](#14-frontend-telas-por-persona)
15. [API: visão geral de endpoints](#15-api-visão-geral-de-endpoints)
16. [Plano de execução por fases](#16-plano-de-execução-por-fases)
17. [Estratégia de testes e qualidade](#17-estratégia-de-testes-e-qualidade)
18. [Riscos e pendências](#18-riscos-e-pendências)

---

## 1. Visão e escopo do MVP

### 1.1 Visão
O sistema conecta **clínicas veterinárias** (que pedem exames) a **laboratórios de análises clínicas** (que executam). O fluxo coberto vai do pedido ao faturamento, passando por amostra, resultado, assinatura e laudo. Tudo é auditável no padrão **ALCOA++**.

- **Tenant = laboratório (rede).** É o cliente pagante do SaaS.
- **Clínicas são clientes do laboratório** e existem dentro do tenant do laboratório.
- **Usuários têm identidade global.** Um único login dá acesso a vários tenants (ver §6.1).

### 1.2 Dentro do escopo (MVP)
- Cadastro de laboratório, unidades, clínicas, filiais, usuários, perfis e permissões
- Catálogo de espécies, tipos de amostra, analitos, exames e faixas de referência
- Tutores e pacientes
- Pedido de exame (portal da clínica e do laboratório) com tabela de preços
- Recebimento de amostra na recepção do laboratório com geração e impressão da etiqueta QR
- Cadeia de custódia, incluindo transferência entre unidades
- Digitação de resultados: numéricos, qualitativos, texto e calculados, com classificação automática
- Liberação **por exame**, com assinatura eletrônica avançada do RT, PDF, SHA-256 e verificação pública
- Retificação versionada de laudos
- Notificações in-app e e-mail; WhatsApp pronto por adapter, ligado por feature flag
- Fechamento de lotes de faturamento (consolidado ou por filial) e demonstrativo
- Auditoria append-only com encadeamento de hash; log de acesso a laudos

### 1.3 Fora do escopo (roadmap)
- Emissão de NFS-e e integração contábil
- Assinatura qualificada ICP-Brasil (PAdES). A arquitetura já fica preparada (§10.3)
- Interfaceamento com equipamentos (LIS/ASTM/HL7)
- App mobile nativo (a web será responsiva)
- Portal do tutor
- Comunicação automática ao Serviço Veterinário Oficial (o MVP apenas alerta e registra; §4.5)
- Controle de estoque de reagentes e controle de qualidade interno (CQI)

---

## 2. Decisões de produto e usabilidade

Decisões tomadas com o usuário:

| # | Tema | Decisão |
|---|---|---|
| D1 | Coleta e etiqueta | **A clínica coleta e o laboratório etiqueta.** A clínica identifica o tubo à mão (nome do paciente e nº do pedido). A amostra vai acompanhada da **guia de requisição**, impressa ou mostrada no celular, com um QR do pedido. Na recepção, o lab lê o QR da guia, registra as amostras e **imprime a etiqueta QR de cada tubo** naquele momento. |
| D2 | Liberação | **Por exame.** Cada exame do pedido é assinado e liberado assim que fica pronto. O pedido só fica `CONCLUIDO` quando todos os itens estão em estado terminal. |
| D3 | Controle de acesso | **Permissões granulares → perfis de acesso → usuários.** Isto substitui o conceito de "cargo/papel ativo". Os cargos do prompt (Técnico, Analista, RT, Gerente, Vet, Assistente) passam a ser **perfis-modelo** pré-cadastrados e editáveis. A auditoria registra a **permissão exercida** e os **perfis que a concederam** (§6.3). |
| D4 | Identidade | **Login único global com troca de tenant.** O e-mail é único na plataforma. Depois do login, o usuário escolhe o laboratório; com um só vínculo, entra direto. |

Decisões de UX propostas (padrões adotados):

| # | Tema | Decisão |
|---|---|---|
| D5 | Guia de requisição | É um PDF A4 ou A5 gerado ao validar o pedido. Traz um QR do pedido (token opaco), a lista de exames com tipo de amostra e tubo exigidos, e instruções de coleta. A clínica imprime ou mostra no celular ao motoboy. |
| D6 | Pedido aberto por assistente | O formulário exige o **veterinário solicitante** da filial. O registro mostra "registrado por *Assistente X* em nome de *Dr(a). Y — CRMV-UF nº*". |
| D7 | Fila de trabalho | Cada usuário do lab vê uma página inicial com filas filtradas pelas próprias permissões: *A validar*, *A receber*, *Em bancada*, *Aguardando liberação*, *Retificações*. Assim não é preciso escolher papel. |
| D8 | Valor crítico | Um resultado `CRITICO_*` gera um alerta na hora da liberação e exige **registro de comunicação**: quem avisou, para quem, por qual meio e quando. O alerta fica pendente até alguém confirmar. |
| D9 | Leitura de QR | A bancada aceita leitor USB (que funciona como teclado) e câmera (`html5-qrcode`). Um campo de busca global, sempre focado, reconhece o QR e abre a amostra. |
| D10 | Dupla checagem | É configurável por tenant: `require_independent_review`. O padrão é **desligado**, como o prompt permite. Quando a mesma pessoa digita e assina, o laudo registra internamente "sem conferência independente" e a tela mostra um aviso. |

---

## 3. Respostas às lacunas do prompt original

| Lacuna | Decisão | Justificativa |
|---|---|---|
| Tutor ausente | Nova tabela `tutors`, ligada à clínica. Só o **nome** é obrigatório; telefone e e-mail são opcionais; CPF **não é coletado** no MVP. | Minimização de dados (LGPD art. 6º, III). O pagador é a clínica, então o lab não precisa do CPF do tutor. |
| Idade do paciente | `birth_date` + `birth_date_is_estimated`. A idade em meses é calculada na **data da coleta** e congelada no resultado. | A faixa etária depende da idade no momento da coleta. Silvestres costumam ter idade estimada. |
| Idade desconhecida | Usa somente faixas sem limite de idade (`min_age_months` e `max_age_months` nulos). Se não houver, o resultado é `SEM_REFERENCIA`. | Evita aplicar uma faixa errada, o que contraria a regra "não usar faixa de outra espécie". |
| Sexo desconhecido | No paciente, sexo é `M`, `F` ou `UNKNOWN`. Na faixa, é `M`, `F` ou `ANY`. A faixa do sexo exato tem prioridade; sem ela, vale `ANY`. Paciente `UNKNOWN` só usa faixa `ANY`. | A regra fica determinística e explicável. |
| Sobreposição de faixas | *Exclusion constraint* (`btree_gist`) sobre `(tenant, analito, espécie, sexo, int4range(idade, '[)'), tstzrange(vigência, '[)'))`. Idade nula conta como 0 no limite inferior; por isso, faixa sem idade e faixa por idade do mesmo sexo não coexistem. | Garante, no próprio banco, no máximo uma faixa aplicável. |
| Edição de faixas | As faixas **não são editadas**. Uma alteração encerra a vigência (`valid_to`) e cria outra linha. | ALCOA (Original/Durável). Resultados antigos continuam rastreáveis até a faixa usada. |
| Exame × analito | Um `exam` é um painel solicitável e faturável. Um `analyte` é o parâmetro medido. A ligação é N:N (`exam_analytes`), com ordem de exibição. | Exemplo: o hemograma é um exame com cerca de 20 analitos, e o mesmo analito pode aparecer em vários exames. |
| Metodologia | Fica no analito (padrão) e pode ser sobrescrita no resultado. Entra no snapshot. | A UI exige exibir a metodologia. |
| Resultados não numéricos | `result_type`: `NUMERIC`, `QUALITATIVE` (opções com marca de "normal"), `TEXT` e `CALCULATED`. | Cobre urinálise, parasitológico, morfologia e índices. |
| Analitos calculados | Fórmula numa **DSL restrita**: operadores `+ - * /`, parênteses, números com ponto decimal e referência `{CODIGO}` a outros analitos do mesmo exame. Não há menos unário (use `0 - {X}`). Usa parser próprio, **sem `eval`**. O cálculo roda quando todos os insumos estão preenchidos; divisão por zero deixa o resultado pendente. O código do analito tem formato único (letra maiúscula seguida de maiúsculas, dígitos ou `_`), normalizado para maiúsculas no cadastro e o mesmo aceito pela DSL. | Exemplos: VCM, HCM, relação A/G, globulinas. A DSL é segura e auditável. |
| Precisão | `decimals` por analito. O valor é guardado como `NUMERIC` mais o texto digitado (`value_raw`). | Preserva o original digitado (ALCOA: Original). |
| `CRÍTICO` sem direção | Os status são `OK`, `ABAIXO`, `ACIMA`, `CRITICO_BAIXO`, `CRITICO_ALTO`, `ALTERADO` (qualitativo fora do normal), `SEM_REFERENCIA` e `NAO_APLICAVEL` (texto). | O laudo fica clínico e inequívoco. |
| Estado do pedido × do item | Três máquinas de estado: **pedido**, **item** e **amostra** (§8). O status do pedido é recalculado a partir dos itens. | Necessário para a liberação por exame (D2). |
| Estado "aguardando RT" | O item tem o estado `AGUARDANDO_LIBERACAO`. | Dá visibilidade à fila do RT. |
| Amostra rejeitada | A amostra pode ir para `REJEITADA`, com motivo padronizado (hemólise, lipemia, volume insuficiente, tubo errado, identificação ilegível, tempo excedido). Os itens vinculados vão para `AGUARDANDO_RECOLETA` e a clínica é notificada. | Prática obrigatória em laboratório. Gera rastreabilidade. |
| Transporte entre unidades | Tabela `sample_custody_events`, append-only: `RECEBIDA`, `ENVIADA`, `RECEBIDA_NA_UNIDADE`, `ALIQUOTADA`, `REJEITADA`, `DESCARTADA`. | Mostra a cadeia de custódia, sustentando o ALCOA (Atribuível/Contemporâneo). |
| Retificação depois de concluído | O item continua `LIBERADO` e ganha uma nova versão de laudo. O pedido continua `CONCLUIDO`. O faturamento não muda. | O exame é o mesmo e não deve ser cobrado de novo. |
| Cancelamento | Antes do recebimento: o solicitante ou o lab cancela. Depois do recebimento: só o lab (`order.cancel`). Item `LIBERADO` **não pode ser cancelado**, apenas retificado; um laudo "tornado sem efeito" é uma versão com motivo. Item já faturado e depois invalidado gera um **ajuste de crédito** no próximo lote. | Preserva a integridade documental e fiscal. |
| Quem valida o pedido | A permissão `order.validate`, incluída nos perfis-modelo Técnico e Gerente. | Substitui a "recepção/triagem", que não era um cargo. |
| Pedido com a amostra junto (balcão) | Quem tem `order.validate` e `sample.receive` pode receber a amostra direto de `SOLICITADO`. A validação fica implícita e é registrada. | Acontece com frequência na prática. |
| Visibilidade de pacientes | O paciente pertence a uma **clínica (matriz)**. Ele é visível às filiais dessa clínica e à equipe do lab com `patient.read`. Clínicas não veem pacientes de outras clínicas. | LGPD (finalidade e necessidade) e sigilo comercial entre clínicas concorrentes. |
| Paciente cadastrado pelo lab | O lab precisa indicar a clínica dona do paciente. | Mantém a regra acima. |
| Origem do preço | `price_tables` com vigência: uma tabela padrão do tenant e tabelas por clínica, opcionais. O preço do pedido segue a ordem: tabela da clínica → tabela padrão. Se nenhuma tiver o exame, o pedido é bloqueado. O preço é congelado em `unit_price_snapshot`. | Preço determinístico e auditável. |
| Identidade entre tenants | Tabelas `users` (global) e `memberships` (usuário × tenant). O JWT carrega o `tenant_id` escolhido. | D4. |
| Prioridade e prazo | O pedido tem `priority` (`ROTINA`/`URGENTE`). O item tem `due_at`, calculado pelo `turnaround_hours` do exame (com fator para urgente). Itens atrasados aparecem destacados nas filas. | Prazo de entrega é o principal indicador operacional de um laboratório. |
| Doença de notificação obrigatória | O analito ou exame pode ter a flag `is_notifiable`. Um resultado positivo ou alterado gera um checklist obrigatório na liberação (§4.5). | Obrigação legal do RT. O sistema dá suporte, mas não automatiza o envio. |
| Acesso do suporte da plataforma | O suporte não tem acesso padrão aos dados do tenant. Só entra com uma **concessão temporária** dada pelo Gerente, com validade e auditoria. | LGPD (o SaaS atua como operador) e segurança. |

---

## 4. Conformidade legal e regulatória

> ⚠️ Esta seção traz a **interpretação técnica** adotada no design. Os itens marcados com 🔎 devem ser **validados com a assessoria jurídica e com o CRMV** antes da produção.

### 4.1 LGPD (Lei 13.709/2018)

**Papéis**
- **Laboratório (tenant): controlador** dos dados de tutores, usuários da clínica e da própria equipe.
- **Plataforma Taxon: operadora.** Exige um **contrato de tratamento de dados (DPA)** no aceite do SaaS. 🔎
- **Clínica:** compartilha os dados do tutor com o lab para executar o serviço.

**Bases legais (art. 7º)**
- Execução de contrato e procedimentos preliminares (inc. V), para o serviço laboratorial.
- Cumprimento de obrigação legal ou regulatória (inc. II), para guarda de laudos, auditoria e notificação de doenças.
- Exercício regular de direitos (inc. VI), para defesa em eventual processo. 🔎

**Medidas no sistema**
- **Minimização (art. 6º, III):** o tutor tem só nome e contato opcional, sem CPF. O QR **não carrega nenhum dado pessoal** (é um token opaco).
- **Segregação:** os dados pessoais do tutor ficam numa tabela própria (`tutors`).
- **Criptografia em campo:** os dados pessoais do tutor (`phone`, `email`) são cifrados com AES-256-GCM em envelope: o KMS embrulha a **chave do tenant** (`tenants.data_key_enc`, criada no primeiro uso), que embrulha uma **chave por tutor** (`tutors.dek_enc`). Apagar a chave do tutor torna os dados dele ilegíveis sem afetar os demais (crypto-shredding). Em dev e teste, o KMS é local, com chave mestra da configuração; o KMS real entra no endurecimento (Fase 8). O nome do tutor fica em claro, para busca.
- **Auditoria × direito de eliminação:** `audit_logs.old_data/new_data` guardam **IDs e campos não pessoais**. Os dados pessoais aparecem só em forma cifrada com a chave do tutor.
  - Quando a eliminação for exigível, encerrada a retenção legal (art. 16), aplica-se **crypto-shredding**: a chave correspondente é destruída e o histórico continua íntegro, porém ilegível nos campos pessoais. 🔎
- **Registro das operações (art. 37):** `audit_logs` para escrita e `access_logs` para leitura e download de laudos.
- **Segurança (art. 46):**
  - TLS 1.2+, argon2id, MFA, RLS e criptografia em repouso.
  - Backups cifrados com PITR.
  - Dados hospedados em região no Brasil (recomendado, não obrigatório).
- **Incidentes (art. 48):** runbook de resposta, com comunicação à ANPD e aos titulares pelo controlador. A plataforma fornece os logs.
- **Direitos do titular (art. 18):** o lab exporta os dados de um tutor (JSON/PDF) e anonimiza o que não estiver sob retenção obrigatória.
- **Portabilidade e saída do cliente:** exportação completa do tenant (dados + PDFs + trilha de auditoria). Também atende ao "Disponível" do ALCOA++.

### 4.2 Exercício profissional veterinário

- **RT do laboratório:** médico-veterinário com **registro ativo no CRMV** (Lei 5.517/1968 e normas do CFMV). O laboratório também deve ser registrado no CRMV (Lei 6.839/1980, registro pela atividade básica). 🔎
- No sistema:
  - Tabela `professional_credentials`: conselho, UF, número, data de verificação e quem verificou.
  - Campo do conselho **parametrizável** (padrão `CRMV`), caso outro profissional legalmente habilitado precise assinar algum exame. 🔎
  - **A permissão `report.sign` sozinha não basta para assinar.** O usuário também precisa de credencial ativa e verificada pelo Gerente, além de MFA. "Ativa" é status `VERIFICADA` e `valid_until` vazio ou ainda não vencido; o último dia de validade vale até o fim, no fuso do laboratório. A checagem é a cada request, então suspender a credencial bloqueia na hora.
  - Quem tem `user.manage` cadastra a credencial de um usuário do laboratório (vínculo LAB ou CLINIC), e ela nasce `PENDENTE`. Listar, verificar e suspender exigem `credential.verify`; ninguém verifica nem suspende a própria credencial.
  - Verificar vale de `PENDENTE`, `SUSPENSA` ou `VERIFICADA` (renova a validade, que é definida no ato e não pode já ter passado). Suspender vale de `PENDENTE` (recusa) ou `VERIFICADA` e exige motivo, gravado na auditoria. `EXPIRADA` não é gravado: aparece na leitura quando a validade passou.
  - Conselho, UF e número não mudam depois do cadastro, porque vão congelados no laudo. Para corrigir, cadastra-se outra credencial e suspende-se a errada.
  - Os dados do estabelecimento (CNPJ, registro no CRMV, endereço) e do RT ficam congelados no laudo.
- **Pedido de exame:** é um ato do médico-veterinário solicitante. Por isso `requesting_vet_user_id` é obrigatório, e o assistente apenas registra o pedido em nome dele (D6). O vet precisa de CRMV cadastrado.

### 4.3 Assinatura eletrônica

- **Referências:** MP 2.200-2/2001 (ICP-Brasil; o art. 10, §2º admite outros meios de comprovar autoria aceitos pelas partes) e Lei 14.063/2020 (níveis simples, avançada e qualificada).
- **MVP: assinatura eletrônica avançada.** Ela é vinculada de forma unívoca ao signatário, sob seu controle exclusivo, e detecta qualquer alteração posterior. Implementação:
  1. **Reautenticação** no ato de assinar: senha + TOTP. Não basta a sessão estar ativa.
  2. **Declaração de intenção** explícita: "Declaro que conferi os resultados e assino este laudo como Responsável Técnico".
  3. **Manifesto de assinatura**: signatário, credencial, timestamp do servidor, IP, `sha256` do `report_snapshot` canônico e `sha256` do PDF.
  4. O manifesto é assinado com a **chave da plataforma** (Ed25519, guardada em KMS), formando o `signature_value`.
  5. Uma página pública de verificação, acessada pelo QR do laudo, confere o hash e a assinatura.
- **Roadmap: qualificada (ICP-Brasil, PAdES)**, com certificado A1/A3 ou em nuvem do RT. A interface `SignatureProvider` já prevê essa troca (§10.3). 🔎 Verificar se o CRMV regional ou clientes específicos exigem certificado qualificado.
- **Termo de adesão:** os usuários da clínica e o tenant aceitam a assinatura eletrônica avançada como meio válido, no termo de uso. Isso fortalece o art. 10, §2º.

### 4.4 Guarda e retenção

| Dado | Retenção proposta | Base |
|---|---|---|
| Laudos (PDF + snapshot + manifesto) | **Mínimo de 20 anos**, configurável para mais | Analogia conservadora com a Lei 13.787/2018 (prontuário humano) e com a defesa civil. 🔎 Confirmar a norma do CFMV |
| Trilha de auditoria | Igual à dos laudos | É inseparável do laudo |
| Documentos de faturamento | 5 anos após o exercício, no mínimo | Prazo decadencial e prescricional tributário (CTN) |
| Logs de acesso a laudos | 5 anos | Prática de segurança; art. 37 da LGPD |
| Logs técnicos da aplicação | 6 meses | Operação |

- O armazenamento de PDFs usa **object lock (WORM)** no bucket (S3 Object Lock / MinIO), em modo *compliance*, durante a retenção.
- O banco usa backup com **PITR** de 30 dias e snapshots mensais guardados por um ano, cifrados.

### 4.5 Doenças de notificação obrigatória

- O RT tem obrigação legal de comunicar ao Serviço Veterinário Oficial os casos de doenças da lista do MAPA (IN MAPA nº 50/2013 e atualizações). 🔎 Confirmar a lista vigente.
- **No sistema:**
  - Analitos e exames podem receber a flag `is_notifiable`.
  - Um resultado positivo ou alterado **bloqueia a liberação** até o RT preencher o checklist "Comunicação ao SVO": data, meio, protocolo e observação. O checklist fica auditado.
  - O sistema **não envia** nada automaticamente a órgãos oficiais.

### 4.6 Outros pontos

- **Integridade de dados (ALCOA++):** as boas práticas vêm de guias de agências reguladoras (FDA, ANVISA, MHRA) e da ISO/IEC 17025 para rastreabilidade. O design segue esses princípios; certificação está fora do escopo.
- **WhatsApp:** usar somente a **API oficial (Meta Cloud API)** ou um BSP homologado, com *templates* aprovados e **opt-in registrado** por contato (`contact_consents`). Só mensagens transacionais. Mensagens com conteúdo clínico levam apenas um link autenticado, **nunca o resultado no corpo da mensagem**.
- **E-mail:** mesma regra. Leva só o aviso e o link autenticado. O PDF não vai anexado por padrão; o tenant pode habilitar o anexo, assumindo a decisão.
- **Termos de uso e política de privacidade** da plataforma e modelo de DPA: entregáveis jurídicos, fora do código, mas **bloqueiam a produção**. 🔎

---

## 5. Arquitetura e stack

### 5.1 Monorepo (pnpm workspaces + Turborepo)

```
taxon/
├─ apps/
│  ├─ api/                 # NestJS
│  │  ├─ src/
│  │  │  ├─ core/          # config, db, auth, tenancy, permissions, audit, crypto, storage
│  │  │  ├─ modules/
│  │  │  │  ├─ identity/       # users, memberships, sessions, mfa
│  │  │  │  ├─ access/         # permissions, profiles, assignments, credentials
│  │  │  │  ├─ organization/   # tenants, lab_units, clinics, branches
│  │  │  │  ├─ catalog/        # species, sample_types, analytes, exams, reference_ranges
│  │  │  │  ├─ pricing/        # price_tables
│  │  │  │  ├─ patients/       # tutors, patients
│  │  │  │  ├─ orders/         # exam_orders, items, state machines
│  │  │  │  ├─ samples/        # samples, custody, labels
│  │  │  │  ├─ results/        # exam_results, calc engine
│  │  │  │  ├─ reports/        # lab_reports, pdf, signature, verification
│  │  │  │  ├─ notifications/  # outbox relay, BullMQ, channels
│  │  │  │  └─ billing/        # batches, adjustments
│  │  │  └─ main.ts
│  │  ├─ drizzle/          # migrations (geradas + SQL manual: triggers, RLS, constraints)
│  │  └─ test/
│  └─ web/                 # React + Vite
│     └─ src/
│        ├─ app/           # router, providers, layout, tenant switcher
│        ├─ features/      # por domínio (orders, samples, results, reports, billing, admin...)
│        ├─ components/ui/ # shadcn/ui
│        └─ lib/           # api client, auth, permissions (can())
├─ packages/
│  ├─ shared/              # Zod schemas, enums, DTOs, permission catalog, range calc, formula DSL
│  ├─ tsconfig/            # bases strict
│  └─ eslint-config/
├─ tools/architecture/     # testes das fronteiras de camada (dependency-cruiser + fixtures)
├─ .github/workflows/ci.yml
├─ turbo.json
└─ pnpm-workspace.yaml
```

### 5.2 Escolhas técnicas

| Tema | Escolha | Motivo |
|---|---|---|
| ORM | **Drizzle** | Controle de SQL para FKs compostas, *exclusion constraints*, triggers e RLS; tipagem forte; migrations em SQL legível. |
| Isolamento | FK composta `(tenant_id, id)` + **RLS do Postgres** (`current_setting('app.tenant_id')`) + filtro na aplicação | Defesa em profundidade com três camadas. |
| Papéis do banco | `taxon_migrator` (DDL), `taxon_app` (sem `UPDATE/DELETE/TRUNCATE` em tabelas append-only; sem `BYPASSRLS`) e `taxon_readonly` | Mínimo privilégio. |
| Auth | Access JWT de 15 min + refresh token rotativo (cookie httpOnly, SameSite=strict), argon2id, TOTP | MFA obrigatório para quem tem `report.sign`, `report.amend` ou `billing.manage`. |
| Bibliotecas de auth | JWT com `jose` (EdDSA/Ed25519, `kid` para rotação); argon2id pelo `crypto.argon2` nativo do Node (hash em formato PHC); TOTP com `otpauth` | Sem addon nativo para compilar; dependências mínimas e mantidas. |
| Etapas do login e sessão | Entre senha, TOTP e escolha do laboratório: token de etapa de 5 min (`step+jwt`), que não vale como access token. Refresh opaco (só o hash em `user_sessions`), trocado a cada uso; a sessão dura no máximo 12 h desde o login (a troca herda o prazo, não o estende); reuso revoga a família. Segredo TOTP cifrado com AES-256-GCM por chave da plataforma (`users` é global), amarrado ao id do usuário | Estações compartilhadas no lab: sessão cai a cada turno; MFA não depende de chave de tenant. |
| Sessão no front | Access token só em memória (nunca em `localStorage`); ao abrir a página, `/auth/refresh` recupera a sessão, e renovações simultâneas viram uma só. A API fica na mesma origem do front (`/api`; em dev, proxy do Vite, que reescreve o caminho do cookie). Trocar de laboratório ou sair limpa o cache de dados | O token não fica exposto a script injetado; o cookie SameSite=Strict exige mesma origem; o refresh rotativo derruba a família se for reusado. |
| Autorização por request | Guards globais (`APP_GUARD`): autenticação → 401; permissão → 403; requisitos extras da permissão (§6.2) → 403 com código próprio (`MFA_REQUIRED`), só para quem já tem a permissão. Perfis, status do vínculo e MFA configurado lidos do banco a cada request (o token não carrega permissões); recurso de outro tenant → 404 pelo RLS | Revogação vale na hora; rota sem declaração é negada em execução (fail-closed), não só no teste. |
| Eventos | **Transactional outbox** (`domain_events`) → relay → BullMQ | Nenhuma notificação se perde nem é enviada para uma transação revertida. |
| PDF | Playwright (Chromium headless) num worker separado, renderizando HTML/CSS próprio | Fidelidade tipográfica; isola o processo pesado. |
| Storage | S3-compatível com Object Lock em produção; adapter de sistema de arquivos com regras WORM em dev | WORM para laudos (§4.4). A edição comunitária do MinIO não distribui mais binários prontos. |
| Datas | Sempre `timestamptz`, gravadas em UTC pelo **servidor** (`now()` do banco); exibidas em `America/Sao_Paulo` ou no fuso do tenant | ALCOA: Contemporâneo. |
| Dinheiro | `numeric(12,2)` no banco, string/decimal no transporte (nunca float) | Precisão. |
| Validação | Zod em `packages/shared`, usado no front (RHF) e no back (pipe Nest) | Fonte única. |

### 5.3 Infra local
**Sem Docker** (decisão de 2026-12-10). Os serviços rodam nativos. Em 2026-12-15 o **WSL2 (Ubuntu 24.04)** passou a ser ambiente suportado ao lado do Windows; cada clone usa um só ambiente.
- **WSL:** Node 26 via nvm, pnpm instalado com `npm i -g` (o Node 26 não traz corepack), PostgreSQL 16 do pacote `postgresql-16` do Ubuntu e, na Fase 6, `redis-server` do Ubuntu. Com `networkingMode=mirrored` no `.wslconfig`, os serviços ficam em `localhost` também para o Windows.
- **Windows:**
  - PostgreSQL 16, como serviço do Windows;
  - Redis via **Memurai Developer 4.1.2** (compatível com Redis 7.2.5), como serviço do Windows em `127.0.0.1:6379`. A licença Developer só vale para desenvolvimento e teste.
    - **Atenção ao instalar:** o MSI do Memurai precisa ser iniciado **a partir de um processo já elevado** (terminal "Executar como administrador"). Iniciado de um terminal comum (por exemplo `winget install` sem elevação), as custom actions do instalador rodam com o token filtrado do usuário. Elas tentam extrair arquivos em `C:\Windows\Installer`, recebem acesso negado (`SFXCA: Failed to create temp directory. Error code 5`) e a instalação aborta com o erro 1603.
    - Comando que funciona, num terminal elevado: `msiexec /i Memurai-Developer-v4.1.2.msi /qn`;
- Em ambos:
  - Postgres com `btree_gist`, `citext` e `pgcrypto`; bancos `taxon` (dev) e `taxon_test` (testes), usuário `taxon` com `CREATEDB`/`CREATEROLE`;
  - storage de laudos em sistema de arquivos com regras WORM; o object lock real é testado no CI e em staging com S3/MinIO (Fase 5);
  - e-mail com Mailpit nativo (Fase 6).

O CI usa service containers no GitHub Actions. Stack de ferramentas: Node 26 LTS, pnpm 12 e TypeScript 6.0 fixado, porque o `typescript-eslint` ainda não suporta o TS 7.

---

## 6. Identidade, multi-tenancy e permissões

### 6.1 Identidade global
- `users` é uma tabela global (sem `tenant_id`). O e-mail é `citext UNIQUE`.
- `memberships (tenant_id, user_id, member_type: LAB | CLINIC, status)`: um usuário pode ter vínculos em vários tenants.
- Fluxo:
  1. Login com e-mail, senha e TOTP (quando exigido).
  2. Se houver mais de um vínculo, aparece a tela "Escolha o laboratório". A lista vem da função `auth_user_memberships` (SECURITY DEFINER, só vínculos ativos de tenants ativos do próprio usuário), porque sem tenant no contexto o RLS esconde `memberships`.
  3. O sistema emite um JWT com `sub`, `tenant_id` e `membership_id`.
  4. A troca de tenant já autenticado usa o refresh da sessão (cookie): emite um novo token e continua a mesma família de sessões no novo tenant, com o prazo do login; o refresh anterior deixa de valer.
- O convite de usuário é feito pelo lab: o usuário recebe o link e define a senha, ou só ganha o novo vínculo se já tiver conta.
  - O convite (`user_invitations`) já leva o tipo do vínculo e os perfis com escopo; convidar segue a regra "só concede o que já tem" (§6.2). Um convite pendente por e-mail no laboratório; quem já é membro não é convidado.
  - O token é opaco, vale 7 dias e uma vez só; o banco guarda só o hash. A API devolve o link uma única vez, na criação, e grava `UserInvited` na outbox; reenviar (Fase 6) gera token novo.
  - O aceite chega sem tenant: a função `auth_invitation_by_token` (SECURITY DEFINER) acha o convite pelo hash. Sem conta, o convidado informa nome e senha (mínimo de 15 caracteres, sem regra de composição) e a conta global nasce aí. Com conta, aceita logado com o mesmo e-mail.
  - A auditoria do aceite fica em nome do convidado, atribuída ao convite (não há permissão envolvida); o e-mail não entra na auditoria.
  - Desativar o vínculo corta o acesso no laboratório na hora; a conta global continua. Ninguém altera o próprio vínculo, e reativar exige poder conceder os perfis dele.
- `platform_admins` é separado e sem acesso a dados de tenant, salvo pela concessão de suporte (§3).

### 6.2 Modelo de permissões (D3)

```
permissions (catálogo global, seed)       ← código estável, ex.: "report.sign"
   ▲ N:N
access_profiles (por tenant, editáveis)   ← "Analista", "RT", "Vet"... (perfis-modelo clonados no onboarding)
   ▲ N:N com escopo
membership_profiles (membership × profile × escopo)
   escopo: TENANT | LAB_UNIT(lab_unit_id) | CLINIC(clinic_id) | CLINIC_BRANCH(clinic_branch_id)
```

- Cada permissão tem uma `audience`: `LAB` ou `CLINIC`. O perfil só aceita permissões da sua audiência e escopos compatíveis: perfil `LAB` → `TENANT` ou `LAB_UNIT`; perfil `CLINIC` → `CLINIC` ou `CLINIC_BRANCH` (garantido no banco e pela aplicação). O vínculo só recebe perfil da sua audiência: vínculo de clínica nunca recebe perfil `LAB`.
- **Só concede o que já tem:** criar perfil, acrescentar permissão a ele, reativá-lo ou atribuí-lo exige que quem faz tenha cada permissão `LAB` envolvida com escopo `TENANT`; para permissões `CLINIC`, basta `clinic.manage` com escopo `TENANT`, porque o laboratório administra os usuários das clínicas sem ter permissões de clínica. Ninguém atribui nem remove os próprios perfis. A audiência do perfil não muda depois de criado.
- **Avaliação:** `authorize(perfis, permission, resource)` verifica se algum perfil concede a permissão **e** se o escopo cobre o recurso, e devolve os perfis concedentes e os escopos usados (para a auditoria, §6.5). `can()` é o atalho booleano usado pelo front. Cobertura de escopo:
  - `TENANT` cobre qualquer recurso do tenant;
  - `LAB_UNIT = X` cobre recurso ligado à unidade X. O resolver de cada endpoint informa quais unidades contam (ex.: pedido → unidade de processamento; amostra em trânsito → unidade atual); basta cobrir uma delas;
  - `CLINIC = C` cobre recurso da clínica C, em qualquer filial; `CLINIC_BRANCH = F` cobre só recurso da filial F;
  - recurso de nível tenant (sem unidade nem clínica: catálogo, faixas, configurações) só é coberto por `TENANT`.
- **Requisitos extras** em algumas permissões, verificados num guard dedicado:
  - `report.sign` e `report.amend`: credencial profissional ativa e verificada + MFA + reautenticação no ato.
  - `billing.manage`: MFA.
  - **Reautenticação no ato (step-up):** `POST /auth/step-up` com o código TOTP e o access token atual devolve um token de 5 min, amarrado ao usuário e ao vínculo, enviado no cabeçalho `X-Step-Up-Token`. Vale para várias assinaturas dentro da janela. Quais permissões exigem step-up é atributo do catálogo (`requiresStepUp`).
- **Acesso do suporte da plataforma** (§3):
  - O Gerente concede (`POST /support-grants`, `support.grant`) a um usuário de `platform_admins`, com motivo (mínimo de 15 caracteres) e validade de 1 a 24 h. A concessão não é revogável antes do fim (tabela append-only).
  - O suporte entra com `POST /auth/support/enter` (e-mail, senha, código TOTP e laboratório). MFA é obrigatório. Recebe só access token de 15 min, sem refresh; o token leva a concessão no lugar do vínculo, e a vigência é conferida a cada request no relógio do banco.
  - Permissões: só as leituras do laboratório (`SUPPORT_PERMISSIONS` no catálogo). Sem step-up, então nunca assina nem retifica.
  - Auditoria: a concessão (`CREATE`), a entrada (`SUPPORT_ENTER`) e cada requisição (`SUPPORT_REQUEST`) viram linhas em `audit_logs`, com ator = usuário do suporte, sem vínculo, e `scope_used` = a concessão.
  - Sem concessão vigente, ou para quem não é do suporte, a resposta é a mesma (`SUPPORT_GRANT_REQUIRED`), para não revelar quem é admin da plataforma.
- O catálogo de permissões fica em `packages/shared`, e o front usa as mesmas constantes para mostrar ou esconder a UI.

### 6.3 Catálogo de permissões (MVP)

**Audiência LAB**

| Código | Descrição |
|---|---|
| `tenant.settings.manage` | Configurações do laboratório, cabeçalho padrão, políticas |
| `lab_unit.manage` | Unidades |
| `user.manage` | Convidar, desativar e atribuir perfis |
| `profile.manage` | Criar e editar perfis de acesso |
| `credential.verify` | Verificar credencial profissional (CRMV) |
| `clinic.manage` | Clínicas, filiais e usuários de clínica |
| `catalog.manage` | Espécies, tipos de amostra, analitos, exames |
| `reference_range.manage` | Faixas de referência |
| `price_table.manage` | Tabelas de preço |
| `patient.read` / `patient.write` | Tutores e pacientes |
| `order.read` / `order.create` | Pedidos |
| `order.validate` | SOLICITADO → AGUARDANDO_COLETA |
| `order.cancel` | Cancelar pedido ou item |
| `sample.receive` | Receber amostra e imprimir etiqueta |
| `sample.transfer` | Enviar e receber entre unidades |
| `sample.reject` | Rejeitar amostra |
| `result.enter` | Digitar e corrigir resultado (antes da liberação) |
| `result.submit` | Enviar o item para liberação |
| `result.review` | Conferência independente (quando exigida) |
| `report.sign` | Assinar e liberar laudo *(credencial + MFA)* |
| `report.amend` | Retificar laudo *(credencial + MFA)* |
| `report.read` | Ver laudos |
| `critical.acknowledge` | Registrar a comunicação de valor crítico |
| `billing.read` / `billing.manage` | Faturamento *(manage: MFA)* |
| `audit.read` | Trilha de auditoria |
| `support.grant` | Conceder acesso temporário ao suporte da plataforma |

**Audiência CLINIC**

| Código | Descrição |
|---|---|
| `clinic.patient.read` / `clinic.patient.write` | Pacientes da própria clínica |
| `clinic.order.create` | Abrir pedido |
| `clinic.order.read` | Acompanhar pedidos |
| `clinic.order.cancel` | Cancelar antes do recebimento da amostra |
| `clinic.report.read` | Ver e baixar laudos |
| `clinic.billing.read` | Ver demonstrativos (opcional) |

### 6.4 Perfis-modelo (seed, editáveis por tenant)

| Perfil | Permissões |
|---|---|
| **Técnico** | `patient.read`, `order.read`, `order.validate`, `sample.receive`, `sample.transfer`, `sample.reject`, `result.enter`* |
| **Analista** | `patient.read`, `order.read`, `sample.reject`, `result.enter`, `result.submit`, `result.review` |
| **RT** | todas as de Analista + `report.sign`, `report.amend`, `report.read`, `critical.acknowledge`, `reference_range.manage`, `audit.read` |
| **Gerente** | administrativas (`tenant.*`, `lab_unit`, `user`, `profile`, `credential.verify`, `clinic`, `catalog`, `price_table`), `order.*`, `patient.*`, `report.read`, `billing.*`, `audit.read`, `support.grant` |
| **Veterinário (clínica)** | todas as `clinic.*` exceto `clinic.billing.read` |
| **Assistente (clínica)** | `clinic.patient.*`, `clinic.order.create`, `clinic.order.read`, `clinic.report.read` |

\* O tenant decide se o Técnico digita resultados (o prompt diz "TECNICO conforme permissão"). O dono do laboratório recebe todos os perfis de LAB com escopo `TENANT`.

### 6.5 Atribuição na auditoria (substitui `actor_role`)
Cada evento auditado grava:
- `actor_user_id` e `actor_membership_id`
- `permission_used` (ex.: `report.sign`)
- `granting_profiles` (jsonb: id e nome dos perfis que concediam a permissão naquele momento)
- `scope_used`
- `credential_snapshot` (somente em assinatura e retificação: conselho, UF, número)

---

## 7. Modelo de dados

Convenções:
- Toda tabela de domínio tem `tenant_id uuid NOT NULL`, PK `(tenant_id, id)` e FKs compostas `(tenant_id, x_id) → (tenant_id, id)`.
- IDs `uuid` v7 (ordenáveis).
- Colunas padrão `created_at` e `created_by` (servidor). `updated_at` e `updated_by` aparecem apenas em tabelas mutáveis.
- **RLS habilitado** em todas as tabelas de domínio.
- Na lista abaixo, **(AO)** = append-only (trigger bloqueia `UPDATE/DELETE` e o papel do banco não tem esses privilégios) e **(IM)** = imutável depois de condição.

### 7.1 Plataforma (sem tenant)
| Tabela | Colunas principais |
|---|---|
| `users` | id, email citext unique, name, password_hash, mfa_secret_enc, mfa_enabled, status, last_login_at |
| `user_sessions` | id, user_id, refresh_token_hash, family_id, expires_at, revoked_at, ip, user_agent |
| `platform_admins` | user_id, level |
| `tenants` | id, legal_name, trade_name, cnpj, status, timezone, settings jsonb, data_key_enc (chave por tenant, cifrada por KMS) |
| `permissions` | code PK, audience, description, requires_mfa, requires_credential, requires_step_up |
| `support_access_grants` (AO) | id, tenant_id, granted_by, platform_admin_user_id, reason, starts_at, expires_at |

### 7.2 Organização e acesso
| Tabela | Colunas principais | Notas |
|---|---|---|
| `memberships` | tenant_id, id, user_id, member_type, status | unique(tenant_id, user_id) |
| `lab_units` | tenant_id, id, code, name, cnpj, crmv_registration, address jsonb, phone, logo_file_id, is_active | |
| `access_profiles` | tenant_id, id, name, audience, template_key, is_active | |
| `access_profile_permissions` | tenant_id, profile_id, permission_code | PK composta |
| `membership_profiles` | tenant_id, id, membership_id, profile_id, scope_type, lab_unit_id?, clinic_id?, clinic_branch_id? | CHECK: exatamente o campo do escopo preenchido |
| `professional_credentials` | tenant_id, id, user_id, council, uf, number, title, verified_by, verified_at, valid_until, status | unique(tenant_id, council, uf, number) |
| `clinics` | tenant_id, id, legal_name, trade_name, cnpj, billing_mode (`CONSOLIDATED`/`BY_BRANCH`), default_header_mode, logo_file_id, price_table_id?, is_active | |
| `clinic_branches` | tenant_id, id, clinic_id, name, cnpj?, address jsonb, phone, email, logo_file_id?, header_mode?, is_active | |
| `tenant_counters` | tenant_id, key, value | Numeração de pedido, amostra e lote (`SELECT … FOR UPDATE`) |
| `files` | tenant_id, id, object_key, sha256, mime, size, purpose, uploaded_by | Logos, PDFs |

### 7.3 Catálogo
| Tabela | Colunas principais | Notas |
|---|---|---|
| `species` | tenant_id, id, common_name, scientific_name, is_active | unique(tenant_id, lower(common_name)) |
| `sample_types` | tenant_id, id, name, container, instructions | |
| `analytes` | tenant_id, id, code, name, unit, result_type, decimals, methodology, qualitative_options jsonb, formula, is_notifiable, is_active | unique(tenant_id, code) |
| `exams` | tenant_id, id, code, name, sample_type_id, turnaround_hours, urgent_factor, is_notifiable, is_active | |
| `exam_analytes` | tenant_id, exam_id, analyte_id, display_order, section, is_required (padrão verdadeiro) | A submissão do item exige os obrigatórios preenchidos (§8.1) |
| `reference_ranges` (IM) | tenant_id, id, analyte_id, species_id, sex (`M`/`F`/`ANY`), min_age_months?, max_age_months?, optimal_min?, optimal_max?, critical_min?, critical_max?, reference_text, valid_from, valid_to?, created_by | EXCLUDE gist (tenant_id =, analyte_id =, species_id =, sex =, int4range(min,max) &&, tstzrange(valid_from, valid_to) &&). Só permite `UPDATE` em `valid_to` quando ele for nulo (trigger). CHECK `critical_min ≤ optimal_min ≤ optimal_max ≤ critical_max` (quando presentes) |
| `price_tables` | tenant_id, id, name, is_default | um default por tenant (índice parcial único) |
| `price_table_items` (IM) | tenant_id, id, price_table_id, exam_id, price numeric(12,2), valid_from, valid_to? | EXCLUDE na vigência |

### 7.4 Pacientes
| Tabela | Colunas principais | Notas |
|---|---|---|
| `tutors` | tenant_id, id, clinic_id, name, phone_enc?, email_enc?, dek_enc?, notes | dados pessoais cifrados |
| `patients` | tenant_id, id, clinic_id, tutor_id?, name, species_id, breed, sex (`M`/`F`/`UNKNOWN`), neutered?, birth_date?, birth_date_is_estimated, microchip?, notes | FK (tenant_id, clinic_id) |

### 7.5 Operação
| Tabela | Colunas principais | Notas |
|---|---|---|
| `exam_orders` | tenant_id, id, order_number, clinic_id, clinic_branch_id, patient_id, requesting_vet_user_id, origin_lab_unit_id, processing_lab_unit_id, status, priority, clinical_history, header_mode_override?, requisition_token (unique, opaco), validated_by/at, cancel_reason?, cancelled_by/at | unique(tenant_id, order_number) |
| `exam_order_items` | tenant_id, id, order_id, exam_id, status, exam_name_snapshot, unit_price_snapshot numeric(12,2), price_table_item_id, due_at, submitted_by/at, cancel_reason? | |
| `samples` | tenant_id, id, order_id, sample_type_id, sample_code, qr_payload (unique global), collected_at (informado), received_at, received_by, current_lab_unit_id, status, rejection_reason_code?, rejection_notes? | `qr_payload` = `TX1.` + 128 bits base32 |
| `sample_order_items` | tenant_id, sample_id, order_item_id | Uma amostra pode atender vários exames, e um exame pode ter recoleta |
| `sample_custody_events` (AO) | tenant_id, id, sample_id, event_type, from_unit_id?, to_unit_id?, actor_user_id, occurred_at, notes | |
| `exam_results` (IM) | tenant_id, id, order_item_id, analyte_id, revision, value_raw, value_numeric?, value_option?, value_text?, range_status, reference_range_id?, unit_snapshot, methodology_snapshot, optimal_min_snapshot, optimal_max_snapshot, critical_min_snapshot, critical_max_snapshot, reference_text_snapshot, patient_age_months_snapshot, patient_sex_snapshot, species_snapshot, entered_by/at, is_locked | unique(tenant_id, order_item_id, analyte_id, revision). Trigger: com `is_locked = true`, nenhum `UPDATE/DELETE` |
| `critical_communications` (AO) | tenant_id, id, order_item_id, result_id, communicated_to, channel, communicated_at, actor_user_id, notes | |
| `notifiable_disease_reports` (AO) | tenant_id, id, order_item_id, reported_at, channel, protocol, notes, actor_user_id | |

### 7.6 Laudos
| Tabela | Colunas principais | Notas |
|---|---|---|
| `lab_reports` (AO) | tenant_id, id, order_item_id, version_number, result_revision, report_snapshot jsonb, header_snapshot jsonb, signer_user_id, signer_credential_snapshot jsonb, signed_at, signature_method (`ADVANCED_PLATFORM` / `ICP_BRASIL` futuro), signature_manifest jsonb, signature_value, snapshot_sha256, verification_code (unique global), independent_review bool, amendment_reason?, supersedes_report_id?, nullified | unique(tenant_id, order_item_id, version_number). CHECK: `version_number = 1` ⇔ `amendment_reason IS NULL`. A versão vigente é a de maior número (derivada, sem UPDATE). `nullified` só é verdadeiro numa versão de anulação (§10.5), definido no insert |
| `lab_report_artifacts` (AO) | tenant_id, id, report_id, pdf_file_id, pdf_sha256 | unique(tenant_id, report_id). Gravada pelo worker de PDF depois da assinatura (§10.1), já que `lab_reports` não aceita `UPDATE` |

### 7.7 Notificações
| Tabela | Colunas principais |
|---|---|
| `domain_events` (outbox) | tenant_id, id, type, aggregate, aggregate_id, payload jsonb, occurred_at, dispatched_at? |
| `notification_logs` | tenant_id, id, event_id, channel, recipient_ref, template, status (`PENDING`/`SENT`/`FAILED`/`SKIPPED`), attempts, last_error, provider_message_id, sent_at |
| `in_app_notifications` | tenant_id, id, user_id, title, body, link, read_at |
| `notification_settings` | tenant_id, id, scope (tenant/clinic/branch/user), event_type, channels[] |
| `contact_consents` (AO) | tenant_id, id, contact_type, contact_value_hash, channel, granted/revoked, at, by |

### 7.8 Faturamento
| Tabela | Colunas principais | Notas |
|---|---|---|
| `billing_batches` | tenant_id, id, batch_number, clinic_id, clinic_branch_id?, period_start, period_end, status (`DRAFT`/`CLOSED`/`VOID`), billed_party_snapshot jsonb, subtotal, adjustments_total, total, closed_by/at, void_reason? | Imutável depois de `CLOSED` (trigger) |
| `billing_batch_items` | tenant_id, id, batch_id, exam_order_item_id, amount_snapshot, description_snapshot | **UNIQUE (tenant_id, exam_order_item_id)** |
| `billing_adjustments` | tenant_id, id, clinic_id, clinic_branch_id?, exam_order_item_id?, amount (negativo = crédito), reason, created_by, applied_batch_id? | |

### 7.9 Auditoria
| Tabela | Colunas principais |
|---|---|
| `audit_logs` (AO) | tenant_id, id (bigserial por tenant ou uuid v7), entity_name, entity_id, action, actor_user_id, actor_membership_id, permission_used, granting_profiles jsonb, scope_used, credential_snapshot?, occurred_at (default `now()`, não informável pelo cliente), reason?, old_data jsonb, new_data jsonb, request_id, ip, user_agent, prev_hash, row_hash |
| `access_logs` (AO) | tenant_id, id, actor_user_id, resource_type, resource_id, action (`VIEW`/`DOWNLOAD`/`VERIFY_PUBLIC`), occurred_at, ip |

---

## 8. Máquinas de estado

As máquinas ficam como **tabela declarativa** em `packages/shared/workflow`: `{from, event, to, requires[], reasonRequired, guards[]}`. `requires` lista as permissões exigidas juntas; permissões alternativas são linhas distintas para o mesmo estado e evento, avaliadas na ordem. As guardas são nomes que o `StateMachineService` do back confere, porque dependem de dados fora do agregado. Toda transição:
- acontece numa transação com `SELECT … FOR UPDATE` no agregado;
- grava em `audit_logs` e `domain_events`;
- exige `reason` quando marcada.

### 8.1 Item do pedido (`exam_order_items`)

```
                ┌──────────── cancel (order.cancel, motivo) ───────────┐
                │                                                     ▼
PENDENTE ──amostra recebida──► EM_ANALISE ──submit──► AGUARDANDO_LIBERACAO ──sign──► LIBERADO ⟲ amend
   ▲                             │   ▲                    │                              (nova versão)
   │                             │   └──devolver (motivo)─┘
   │                    amostra rejeitada
   │                             ▼
   └──── nova amostra ◄── AGUARDANDO_RECOLETA
```

| De → Para | Permissão | Guards / efeitos |
|---|---|---|
| PENDENTE → EM_ANALISE | `sample.receive` | Disparada automaticamente pelo recebimento de uma amostra vinculada |
| EM_ANALISE → AGUARDANDO_LIBERACAO | `result.submit` | Todos os analitos obrigatórios preenchidos; calculados resolvidos. Se `require_independent_review`: precisa de revisão por outra pessoa |
| AGUARDANDO_LIBERACAO → EM_ANALISE | `report.sign` | Devolução com motivo obrigatório |
| AGUARDANDO_LIBERACAO → LIBERADO | `report.sign` | Credencial + MFA + reautenticação; checklist de notificável resolvido. Efeitos: trava os resultados, gera o laudo v1, alerta crítico, evento `ItemReleased` |
| LIBERADO → LIBERADO | `report.amend` | Motivo obrigatório; nova revisão dos resultados; laudo v(n+1); evento `ReportAmended` |
| EM_ANALISE → AGUARDANDO_RECOLETA | `sample.reject` | Disparada pela rejeição da amostra, se não restar outra amostra válida para o item |
| AGUARDANDO_RECOLETA → EM_ANALISE | `sample.receive` | Nova amostra recebida |
| {PENDENTE, EM_ANALISE, AGUARDANDO_RECOLETA, AGUARDANDO_LIBERACAO} → CANCELADO | `order.cancel` (ou `clinic.order.cancel` só em PENDENTE com o pedido ainda não recebido) | Motivo obrigatório; item sai do faturamento |

### 8.2 Pedido (`exam_orders`)

Mantém os estados do prompt. Depois de `AGUARDANDO_COLETA`, o status é **recalculado a partir dos itens**.

| De → Para | Gatilho / permissão | Regra |
|---|---|---|
| (novo) → SOLICITADO | `order.create` / `clinic.order.create` | Preço congelado; evento `OrderRequested` → notifica a triagem do lab (quem tem `order.validate` no escopo da unidade de processamento) |
| SOLICITADO → AGUARDANDO_COLETA | `order.validate` | Gera a guia de requisição (D5); evento → notifica a filial da clínica |
| SOLICITADO / AGUARDANDO_COLETA → EM_ANALISE | Primeira amostra recebida (`sample.receive`; de SOLICITADO exige também `order.validate`) | |
| EM_ANALISE → CONCLUIDO | Automático | Todos os itens em {LIBERADO, CANCELADO} e pelo menos um LIBERADO; evento `OrderCompleted` |
| SOLICITADO / AGUARDANDO_COLETA → CANCELADO | `order.cancel` / `clinic.order.cancel` | Motivo obrigatório; cancela todos os itens |
| EM_ANALISE → CANCELADO | `order.cancel` | Somente se nenhum item estiver LIBERADO; se houver, os itens restantes são cancelados e o pedido vira CONCLUIDO |

Cada item liberado dispara a notificação da clínica (D2). Quando o pedido chega a `CONCLUIDO`, sai uma notificação de resumo.

### 8.3 Amostra (`samples`)

`RECEBIDA → EM_PROCESSAMENTO → (DESCARTADA)`, com os ramos `EM_TRANSITO ⇄ RECEBIDA` (entre unidades) e `REJEITADA` (terminal). Cada mudança gera um `sample_custody_events`.

| De → Para | Permissão | Regra |
|---|---|---|
| RECEBIDA → EM_TRANSITO → RECEBIDA | `sample.transfer` | Envio e recebimento entre unidades, com origem e destino na custódia |
| RECEBIDA → EM_PROCESSAMENTO | `result.enter` | Automática, no primeiro resultado digitado de um item atendido pela amostra |
| RECEBIDA / EM_PROCESSAMENTO → REJEITADA | `sample.reject` | Motivo padronizado obrigatório |
| RECEBIDA / EM_PROCESSAMENTO → DESCARTADA | `sample.transfer` | Descarte físico; de RECEBIDA cobre a amostra de pedido cancelado que não chegou a ser processada |

Recebimento (D1):
1. A recepção lê o QR da guia de requisição (ou busca pelo nº do pedido).
2. Seleciona, para cada tubo físico, o tipo de amostra e os exames atendidos.
3. Informa a data e hora da coleta declaradas pela clínica.
4. O sistema gera `sample_code` (`{UNIDADE}-{AAMMDD}-{seq}`) e `qr_payload`.
5. A etiqueta é impressa.

**Etiqueta** (térmica, 50×25 mm, ZPL ou PDF): QR (ECC **Q**), `sample_code`, nome do paciente, espécie, tipo de amostra e data. O QR contém apenas o token.

### 8.4 Lote de faturamento
`DRAFT → CLOSED` (imutável) e `DRAFT → VOID`. Um lote `CLOSED` não reabre; correções entram como `billing_adjustments` no lote seguinte.

---

## 9. Cálculo de faixa de referência

Fica implementado como **função pura** em `packages/shared/range`, com testes exaustivos e uso compartilhado entre front e back.

```
selectRange(ranges, {analyteId, speciesId, sex, ageMonths|null, at}):
  candidatos = ranges onde analyte=analyteId, species=speciesId, vigente em `at`
  se ageMonths == null: candidatos = candidatos com min_age e max_age nulos
  senão: candidatos = candidatos com (min_age ≤ ageMonths ou nulo) e (ageMonths < max_age ou nulo)
  se sex ∈ {M,F}: prefere sex == sex; senão usa sex == ANY
  se sex == UNKNOWN: só ANY
  retorna o único (garantido pela EXCLUDE constraint) ou null  → SEM_REFERENCIA
  // nunca busca outra espécie
```

```
classify(value, range, resultType):
  TEXT → NAO_APLICAVEL
  QUALITATIVE → opção.is_normal ? OK : ALTERADO
  NUMERIC/CALCULATED:
    sem range ou sem limites numéricos → SEM_REFERENCIA (exibe reference_text se houver)
    critical_min != null && v < critical_min → CRITICO_BAIXO
    critical_max != null && v > critical_max → CRITICO_ALTO
    optimal_min != null && v < optimal_min → ABAIXO
    optimal_max != null && v > optimal_max → ACIMA
    → OK
```

- A vigência é semiaberta: a faixa vale de `valid_from` (inclusivo) até `valid_to` (exclusivo), igual à EXCLUDE do banco. No instante em que uma faixa fecha, a nova já vale.
- Se o analito só tem faixas por idade e o paciente não tem idade informada, o resultado é `SEM_REFERENCIA`.
- A idade em meses é contada entre datas de calendário (nascimento e data local da coleta no fuso do tenant).
- A comparação usa **decimal** (biblioteca `decimal.js`), nunca float.
- O valor é arredondado para `decimals` **somente na exibição**; a classificação usa o valor digitado.
- Os limites são inclusivos: `optimal_min ≤ v ≤ optimal_max` é OK.
- O snapshot é gravado no momento da digitação e **recalculado na submissão**. Assim, uma faixa alterada entre a digitação e a submissão é detectada e destacada para o analista.

Badges e cores na UI:

| Status | Badge (texto) | Cor | Ícone |
|---|---|---|---|
| OK | `OK` | neutro/verde | — |
| ABAIXO | `ABAIXO` | âmbar | ↓ |
| ACIMA | `ACIMA` | âmbar | ↑ |
| CRITICO_BAIXO | `CRÍTICO ↓` | vermelho | ⚠ |
| CRITICO_ALTO | `CRÍTICO ↑` | vermelho | ⚠ |
| ALTERADO | `ALTERADO` | âmbar | ! |
| SEM_REFERENCIA | `SEM REFERÊNCIA` | cinza tracejado | ? |
| NAO_APLICAVEL | — | — | — |

---

## 10. Laudo: geração, assinatura, verificação e versionamento

### 10.1 Fluxo de liberação (`POST /order-items/:id/release`)
1. Verifica a permissão `report.sign`, a credencial e o MFA. Exige reautenticação recente (≤ 5 min, token de *step-up*).
2. Numa transação, com `FOR UPDATE` no item:
   - valida o estado `AGUARDANDO_LIBERACAO` e os checklists (notificável);
   - monta o `report_snapshot` **canônico**: JSON com chaves ordenadas (RFC 8785/JCS) contendo paciente, tutor (nome), espécie, idade, clínica, filial, vet solicitante, exame, resultados com snapshots, unidade de processamento e datas;
   - resolve o cabeçalho (§10.4) e grava o `header_snapshot`, que inclui as logos com `file_id` e `sha256`;
   - calcula `snapshot_sha256` e monta o `signature_manifest`;
   - assina com Ed25519 via KMS e obtém o `signature_value`;
   - gera o `verification_code` (12 caracteres base32, sem caracteres ambíguos);
   - grava `lab_reports` (sem o PDF ainda), marca `exam_results.is_locked = true`, muda o item para `LIBERADO` e grava `audit_logs` e `domain_events(ReportSigned)`.
3. Um worker de PDF consome `ReportSigned` e renderiza o HTML a partir **somente do snapshot**. O PDF inclui:
   - o QR de verificação (`https://<host>/v/<verification_code>`);
   - o hash do snapshot;
   - o texto "Assinado eletronicamente por … CRMV-UF nº … em …".

   O worker sobe o PDF para o bucket com object lock, calcula `pdf_sha256` e grava esses dados numa tabela auxiliar `lab_report_artifacts` (AO), porque `lab_reports` não aceita `UPDATE`. Depois emite `ReportIssued`.
4. `ReportIssued` dispara as notificações à clínica.

> O PDF não é determinístico entre renderizações. Por isso o **documento de referência jurídica é o snapshot assinado**, e o `pdf_sha256` comprova a integridade do arquivo armazenado. O PDF nunca é regerado para uma mesma versão.

### 10.2 Verificação pública
`GET /v/:code` é uma página pública com rate limit. Ela mostra laboratório, exame, data da assinatura, RT, versão, se a versão é a vigente ou foi substituída, hash e situação da assinatura.
- **Não mostra resultados nem dados do tutor.**
- Há uma opção de enviar o PDF para conferir o hash localmente: o cálculo é feito no navegador e o arquivo nunca é enviado ao servidor.
- Cada verificação gera um `access_logs` com `VERIFY_PUBLIC`.

### 10.3 Abstração de assinatura
```ts
interface SignatureProvider {
  method: 'ADVANCED_PLATFORM' | 'ICP_BRASIL_PADES';
  sign(manifest: CanonicalBytes, signer: SignerContext): Promise<SignatureResult>;
  verify(manifest: CanonicalBytes, sig: SignatureResult): Promise<boolean>;
}
```
O MVP implementa `ADVANCED_PLATFORM`. `ICP_BRASIL_PADES` fica para o roadmap.

### 10.4 Cabeçalho
- A ordem de resolução é: `exam_orders.header_mode_override` → `clinic_branches.header_mode` → `clinics.default_header_mode` → `LAB_DEFAULT`.
- Modos:
  - `LAB_DEFAULT`: logo e dados da unidade de processamento.
  - `CO_BRANDED`: logo do lab à esquerda e da clínica/filial à direita.
  - `CLINIC_TOP`: logo da clínica em destaque e o lab em faixa secundária.
- **Em qualquer modo** ficam inalterados: razão social, CNPJ e registro CRMV do laboratório executor, unidade, RT e credencial, assinatura e verificação. A clínica nunca aparece como executora.

### 10.5 Retificação (`POST /order-items/:id/amend`)
- Requisitos: `report.amend`, credencial, MFA e reautenticação, além de `amendment_reason` obrigatório (mínimo de 15 caracteres).
- Cria uma nova `revision` dos `exam_results`, copiando os valores e editando os corrigidos. Recalcula status e snapshots com a faixa vigente **na data da coleta**.
- Gera uma nova `lab_reports` com `version_number + 1` e `supersedes_report_id`. O PDF novo traz "Retificação nº N — motivo: … — substitui a versão N-1 de dd/mm/aaaa".
- A versão anterior continua acessível e a verificação pública mostra "SUBSTITUÍDA pela versão N".
- Notifica a clínica com destaque.
- "Tornar sem efeito" é uma retificação: uma nova versão gravada já com `nullified = true` (coluna e snapshot) e um PDF de cancelamento. Nenhuma versão existente é alterada.

### 10.6 Laudo consolidado do pedido
É um PDF gerado sob demanda que junta as versões vigentes de cada item liberado, numa capa com índice. **Não é assinado de novo**: ele referencia os códigos de verificação de cada laudo individual. É marcado como "documento de conveniência".

---

## 11. Notificações

**Pipeline:** transação de domínio → `domain_events` (outbox) → relay (a cada 1 s, `FOR UPDATE SKIP LOCKED`) → BullMQ `notifications` → `NotificationDispatcher` → resolve destinatários e canais → `ChannelStrategy` (`InAppChannel`, `EmailChannel`, `WhatsAppChannel`) → `notification_logs`.

| Evento | Destinatários | Canais padrão |
|---|---|---|
| `OrderRequested` | Usuários do lab com `order.validate` no escopo da unidade de processamento | in-app |
| `OrderValidated` | Usuários da filial com `clinic.order.read` | in-app, e-mail |
| `SampleRejected` | Vet solicitante + filial | in-app, e-mail (alta prioridade) |
| `ReportIssued` (item liberado) | Vet solicitante + filial | in-app, e-mail, WhatsApp (se opt-in) |
| `ReportAmended` | Vet solicitante + filial | in-app, e-mail (destaque) |
| `CriticalValueReleased` | Vet solicitante; RT recebe um lembrete se a comunicação não for registrada em 30 min | in-app, e-mail, WhatsApp |
| `OrderCompleted` | Vet solicitante | in-app |
| `ItemOverdue` | Gerente + usuários com `result.submit` no escopo | in-app |

Regras:
- Retry com backoff exponencial (5 tentativas). Depois disso a mensagem vai para a DLQ, com log `FAILED` visível ao Gerente.
- **Idempotência** pela chave `(event_id, channel, recipient)`.
- Os templates ficam versionados no código. As mensagens externas levam apenas um aviso e o link autenticado (§4.6).
- O WhatsApp fica atrás de uma feature flag por tenant. Sem opt-in, o log registra `SKIPPED`.

---

## 12. Faturamento

- **Preço:** é congelado na criação do item (`unit_price_snapshot` + `price_table_item_id`). Uma mudança na tabela de preços não afeta pedidos já existentes.
- **Item faturável:** status `LIBERADO`, sem `billing_batch_items` e com a data de liberação (v1) dentro do período.
- **Geração** (`billing.manage`, MFA):
  1. O Gerente escolhe o período e as clínicas.
  2. O sistema cria um lote por clínica (`CONSOLIDATED`) ou um por filial (`BY_BRANCH`), conforme `clinics.billing_mode`.
  3. Inclui os itens faturáveis e os ajustes pendentes.
  4. O lote nasce em `DRAFT`.
- **Revisão:** em `DRAFT`, é possível remover itens (com motivo) ou descartar o lote (`VOID`).
- **Fechamento:** `CLOSED` congela `billed_party_snapshot` (razão social, CNPJ e endereço da clínica ou filial) e os totais. Um trigger impede alterações a partir daí. É gerado o demonstrativo em PDF e CSV.
- **Cobrança duplicada:** `UNIQUE (tenant_id, exam_order_item_id)` em `billing_batch_items`. Um item removido de um rascunho tem a linha **apagada**, o que é permitido só em lote `DRAFT`, e volta a ficar disponível.
- **Ajustes:** a invalidação de um laudo já faturado gera automaticamente uma sugestão de crédito (`billing_adjustments`), que o Gerente confirma.
- **Fora do MVP:** NFS-e, boleto/PIX e baixa de pagamento. O status `PAID` fica no roadmap.

---

## 13. Auditoria ALCOA++

### 13.1 Implementação
- O caso de uso marcado com `@Mutation({ entity, action })` chama `AuditService.record()` **dentro da própria transação** (`UnitOfWork`). Se a auditoria falha, a operação é revertida. Vale igual para HTTP, workers e jobs. O `old_data` é lido com `FOR UPDATE` antes da mudança.
- A atribuição vem de um contexto da requisição (AsyncLocalStorage): aberto no início de cada requisição, com `request_id` gerado no servidor (devolvido em `X-Request-Id`), IP e user agent; completado pelos guards com ator, permissão usada, perfis concedentes e escopo. O caso de uso não informa nem pode falsificar esses campos.
- **Append-only no banco:**
  - trigger `BEFORE UPDATE OR DELETE` que lança exceção;
  - `REVOKE UPDATE, DELETE, TRUNCATE` para `taxon_app`;
  - mesma regra para as demais tabelas marcadas (AO).
- **Encadeamento de hash por tenant:** `row_hash = sha256(prev_hash || canonical(row))`. É calculado num trigger `BEFORE INSERT` com `pg_advisory_xact_lock(hashtext(tenant_id))`. Um job diário verifica a cadeia e alerta se houver ruptura.
- **Particionamento mensal** por `occurred_at` (roadmap, quando o volume justificar).
- Tela de auditoria (`audit.read`) com filtros por entidade, usuário e período, e exportação.

### 13.2 Mapeamento dos princípios

| Princípio | Como o sistema atende |
|---|---|
| **Atribuível** | Usuário individual (sem login compartilhado), permissão exercida, perfis concedentes, credencial na assinatura, IP e request_id |
| **Legível** | Laudo em PDF/A com tipografia legível; JSON canônico; a tela de auditoria mostra o diff |
| **Contemporâneo** | `occurred_at` = `now()` do servidor; a data da coleta é informada mas marcada como "declarada"; a data do recebimento vem do servidor |
| **Original** | `value_raw` guarda o que foi digitado; faixas e preços nunca são editados (vigência); revisões em vez de sobrescrita |
| **Preciso** | Decimal, validação Zod, faixas com CHECK e EXCLUDE, DSL de fórmula testada |
| **Completo** | `old_data`/`new_data`; cadeia de custódia; todas as versões preservadas; motivo obrigatório em cancelamento e retificação |
| **Consistente** | Máquinas de estado declarativas; transações; outbox; timestamps monotônicos; hash encadeado |
| **Duradouro** | Object lock (WORM), backups com PITR, retenção de 20 anos ou mais |
| **Disponível** | Verificação pública, exportação do tenant, portal da clínica, busca por QR e por código |

---

## 14. Frontend: telas por persona

Diretrizes visuais:
- Superfícies claras de alto contraste e bordas de 1px.
- `font-variant-numeric: tabular-nums` aplicado globalmente via classe utilitária `num` em todas as células numéricas, faixas e valores monetários.
- Badges sempre em texto (§9).
- Shell: barra lateral com navegação filtrada por `can()`, seletor de tenant (D4), busca global por QR ou código (D9) e central de notificações in-app.

### 14.1 Laboratório
| Tela | Conteúdo |
|---|---|
| **Início / Filas** (D7) | Cartões com contagem e lista por fila (a validar, a receber, em bancada, aguardando liberação, recoletas, atrasados, críticos sem comunicação) |
| **Pedidos** | Lista com filtros (status, clínica, unidade, prioridade, período) e detalhe com linha do tempo, itens, amostras e laudos |
| **Recebimento** | Leitura do QR da guia, registro dos tubos, impressão das etiquetas, rejeição |
| **Bancada** | Leitura do QR da amostra e digitação por exame em grade. Colunas: analito, metodologia, resultado, unidade, faixa e status ao vivo. Navegação por teclado (Enter = próximo); calculados preenchidos automaticamente |
| **Liberação (RT)** | Fila; visualização do laudo com destaque para os alterados e críticos; checklist de notificável; botão "Assinar e liberar" com modal de reautenticação e declaração; "Devolver" com motivo |
| **Laudo** | Visualização HTML idêntica ao PDF, histórico de versões, retificação, download e código de verificação |
| **Pacientes / Tutores** | CRUD e histórico de exames do paciente (com tendência por analito, roadmap) |
| **Cadastros** | Unidades, clínicas e filiais (com logo e modo de cabeçalho), espécies, tipos de amostra, analitos, exames, faixas de referência (editor por analito × espécie com pré-visualização de cobertura e lacunas), tabelas de preço |
| **Acesso** | Usuários e convites, perfis × matriz de permissões, atribuições com escopo, credenciais (verificação) |
| **Faturamento** | Gerar lotes, revisar rascunho, fechar, demonstrativos, ajustes |
| **Auditoria** | Busca, diff, exportação |
| **Configurações** | Dados do lab, cabeçalho padrão, `require_independent_review`, canais de notificação, retenção, concessões de suporte |

### 14.2 Clínica (portal)
| Tela | Conteúdo |
|---|---|
| **Início** | Pedidos recentes por status, laudos novos (não lidos), recoletas pendentes |
| **Novo pedido** | Paciente (busca ou cadastro rápido com tutor), vet solicitante, exames com preço, prioridade, histórico clínico, cabeçalho (se a clínica permitir) → confirmação → guia de requisição |
| **Pedidos** | Lista e detalhe com linha do tempo e status por exame |
| **Laudos** | Visualização com badges, download do PDF e do consolidado, histórico de versões |
| **Pacientes** | Lista e histórico |

### 14.3 Público
- Login, escolha de tenant, recuperação de senha, aceite de convite, configuração de MFA.
- Verificação de laudo `/v/:code`.

---

## 15. API: visão geral de endpoints

REST com prefixo `/api/v1`. Regras gerais:
- O tenant vem do JWT e **nunca** do path ou do corpo.
- Paginação por cursor.
- Erros em `application/problem+json`.
- Idempotency-Key em POSTs críticos (release, amend, billing close).
- Leitura do catálogo técnico (espécies, tipos de amostra, analitos, exames, faixas) é aberta a qualquer membro do tenant, do laboratório ou da clínica (`@Authenticated`): não tem dado pessoal e todos precisam dela para pedir e digitar. Escrita exige `catalog.manage` ou `reference_range.manage`. Preços ficam fora (tabelas de preço têm permissões próprias).
- Cadastros não têm `DELETE`: registros referenciados pelo histórico são desativados (`is_active = false`). Faixas de referência só têm `POST`, que encerra a vigência anterior e cria a nova (§5).
- Código e tipo de resultado do analito são imutáveis depois do cadastro: trocar o código quebraria fórmulas e trocar o tipo invalidaria resultados e faixas. Para mudar, cadastra-se um analito novo e desativa-se o antigo. Unidade e casas decimais só existem para numérico e calculado, fórmula só para calculado e opções só para qualitativo.
- A fórmula é validada em dois momentos. No cadastro e na alteração do analito, só ela mesma: sintaxe e auto-referência. Referências a analitos fora do exame e ciclos são checados por exame: ao montar o exame e ao alterar a fórmula de um analito, que é revalidada em todos os exames que o usam (RN-FORM-03). Resultados já gravados não mudam, porque usam o snapshot.
- Faixa nova (`POST /reference-ranges`) encerra, no mesmo instante, todas as faixas abertas do mesmo analito, espécie e sexo cuja idade se sobrepõe à dela, com a mesma regra de idade da EXCLUDE. A vigência começa no relógio do banco e o cliente não informa data de início: início retroativo mudaria a classificação de resultados já emitidos e de retificações (§10.5). A auditoria grava uma linha para a faixa criada, com a lista das faixas encerradas. Só analito numérico ou calculado recebe faixa (qualitativo usa a marca de normal da opção; texto não se classifica), e a faixa precisa de ao menos um limite ou um texto de referência. Os limites informados seguem a ordem crítico mínimo ≤ ótimo mínimo ≤ ótimo máximo ≤ crítico máximo, com os críticos distintos.
- O código do exame é normalizado para maiúsculas e único no tenant, mas pode ser corrigido: diferente do analito, nada o referencia pelo valor (pedidos, preços e faturamento usam o id, e o pedido congela o nome). A composição é enviada inteira e na ordem de exibição; alterá-la substitui a anterior, e pedidos já feitos não mudam porque guardam snapshot.
- Unidades, clínicas e filiais são lidas e escritas só com `lab_unit.manage` ou `clinic.manage`: diferente do catálogo técnico, a lista de clínicas é sigilo comercial entre clínicas concorrentes. A leitura para quem abre pedido, recebe ou transfere amostra entra na Fase 4, com o escopo de cada fluxo.
- O código da unidade é normalizado para maiúsculas, só letras e dígitos (até 10, sem hífen) e imutável: ele compõe o código da amostra (`{UNIDADE}-{AAMMDD}-{seq}`, §8.3).
- CNPJ é validado pelos dígitos verificadores, no formato numérico e no alfanumérico da Receita Federal (em vigor desde julho de 2026), e guardado sem máscara. Telefone guarda só os dígitos com DDD; endereço é estruturado (CEP, logradouro, número, complemento, bairro, cidade, UF). Na unidade, CNPJ, registro no CRMV e endereço são opcionais no cadastro; a liberação do laudo (Fase 5) é que exige os dados do executor (§4.2).
- A filial pertence à clínica da rota (`/clinics/:clinicId/branches`) e não muda de clínica; filial acessada por outra clínica responde 404. Filial sem modo de cabeçalho herda o da clínica (§10.4). Desativar a clínica não desativa as filiais. O logo entra com o cadastro de arquivos.
- Tabelas de preço são lidas e escritas só com `price_table.manage` (sigilo comercial); quem abre pedido vê o preço pelo próprio pedido. Marcar uma tabela como padrão desmarca a anterior. A tabela própria da clínica é definida no cadastro da clínica (`priceTableId`; nula usa a padrão).
- Preço novo (`POST /price-tables/:id/items`) encerra o vigente do mesmo exame e abre o novo no mesmo instante do banco, sem início retroativo, como nas faixas. Tirar o exame da tabela encerra a vigência (`/items/:itemId/close`), sem apagar. Preço é texto com 2 casas (`numeric(12,2)`); zero é permitido (cortesia).
- Tutores e pacientes, pelas rotas do lab, usam `patient.read` (leitura) e `patient.write` (cadastro e edição), e o lab precisa indicar a clínica (422 sem ela).
- Portal da clínica:
  - As rotas ficam sob `/clinic/...` (`/clinic/patients`, `/clinic/tutors`) e reaproveitam os casos de uso do lab. Cada rota declara uma só permissão, então lab e clínica não dividem rota.
  - A clínica sai do escopo do usuário. Com acesso a uma clínica só, ela é usada sozinha; com mais de uma, é preciso informá-la (422 sem ela), e clínica fora do escopo dá 403.
  - Paciente e tutor são da clínica: quem tem só uma filial alcança todos os pacientes e tutores da clínica dela.
  - Para quem tem a permissão em alguma clínica, paciente ou tutor de outra clínica responde 404, como se não existisse (RN-PAT-01). Sem a permissão em lugar nenhum, a resposta é 403.
- Pedidos pelo portal (`/clinic/orders`):
  - A clínica escolhe a filial e a unidade de processamento; a clínica do pedido sai da filial e não vem no corpo. Filial fora do escopo do usuário dá 403.
  - A listagem traz só os pedidos das clínicas e filiais alcançadas pelo usuário; pedido de outra clínica responde 404, como paciente (RN-PAT-01). A guia de requisição também sai pelo portal.
  - O cancelamento segue a máquina de estados: só antes do recebimento e com motivo; depois, a clínica recebe 403.
  - Listas de apoio do portal (`clinic.order.create`): `/clinic/lab-units` (unidades ativas), `/clinic/branches` (filiais alcançadas), `/clinic/vets?clinicBranchId=` (vets aptos da filial) e `/clinic/exams?clinicBranchId=` (exames ativos com o preço vigente da tabela da clínica ou da padrão; exame sem preço não aparece).
- Listas para o lab abrir pedido (`/order-options/...`): quem tem `order.create` em qualquer escopo lê id e nome de clínicas, filiais, unidades e vets aptos, sem precisar de `clinic.manage`.
- Histórico do paciente (`/patients/:id/history` com `patient.read`; `/clinic/patients/:id/history` com `clinic.patient.read`): pedidos com o status de cada exame, do mais novo ao mais antigo, paginados por cursor. Pelo portal, entram só os pedidos das clínicas e filiais alcançadas pelo usuário. Laudos entram na Fase 5.
- Quem abre o pedido escolhe a unidade de processamento; com uma unidade só, ela é preenchida sozinha. A unidade de origem começa igual à de processamento e passa a ser a unidade que recebe a primeira amostra.
- Pedidos pelo lab: o pedido vale nas unidades de origem e de processamento, na clínica e na filial (escopo das permissões). Quem só tem `order.read` numa unidade lista filtrando por ela (`?labUnitId=`); sem o filtro, a listagem é do tenant inteiro. A guia de requisição é gerada na hora a partir do pedido validado e não cancelado; não fica guardada.
- Recebimento:
  - O tubo só atende exames do próprio pedido cujo tipo de amostra seja o do tubo. O exame precisa estar PENDENTE, AGUARDANDO_RECOLETA ou EM_ANALISE; no último caso o tubo é só mais uma amostra e o status não muda.
  - O código da amostra tem a sequência com no mínimo 4 dígitos. O dia é o do fuso do laboratório.
  - O prazo (`due_at`) conta do primeiro recebimento do exame: `turnaround_hours`, dividido por `urgent_factor` quando o pedido é URGENTE. A recoleta não reinicia o prazo.
  - No balcão, a validação implícita fica na própria linha de auditoria do recebimento (`implicitValidation`) e preenche `validated_by`/`validated_at`.
  - Ler a guia (`/requisitions/:token`) e a amostra pelo QR exige `order.read`; imprimir a etiqueta exige `sample.receive`. A chegada na outra unidade vale no escopo da unidade de destino.
  - Rejeição com motivo `OUTRO` exige a descrição.
- Bancada de resultados:
  - `PUT /order-items/:id/results` recebe um lote: só os analitos enviados mudam, `null` ou valor em branco apaga, e calculado não é enviado (sai da fórmula). Qualitativo aceita só uma opção cadastrada.
  - O snapshot (faixa, analito e paciente) é gravado quando o valor é digitado e só é refeito na submissão, se a faixa mudou (RN-RANGE-11).
  - O primeiro resultado digitado leva as amostras RECEBIDAS do item a EM_PROCESSAMENTO. Isso não gera evento de custódia, porque não há tipo para o início do processamento.
  - A conferência (`POST /order-items/:id/review`, `result.review`) exige resultados completos e alguém que não digitou nenhum valor atual. Qualquer correção depois dela a desfaz.
  - A exigência de conferência independente (D10) fica em `tenants.settings.requireIndependentReview`, com padrão falso. A tela de configuração entra na Fase 7.
  - A devolução usa `report.sign` e, portanto, também exige credencial, MFA e step-up.
  - `exam_analytes.is_required` ainda não aparece no cadastro de exames: todo analito é obrigatório até a tela de exames ganhar o campo.
- O vet solicitante (D6) é um usuário da clínica com acesso à filial do pedido (perfil com escopo na clínica ou na filial) e credencial CRMV cadastrada e ativa. A verificação da credencial só é exigida para assinar laudo. Vet sem conta no sistema precisa ser convidado antes de constar como solicitante.
- A idade congelada no resultado é calculada pela data de coleta da amostra válida mais recente do item; na recoleta, a da nova amostra.
- Paciente e tutor não mudam de clínica; o tutor do paciente é sempre da mesma clínica. Espécie, sexo, tutor e os demais campos do paciente podem ser corrigidos. A data de nascimento não pode estar no futuro (no fuso do laboratório); o microchip é guardado sem espaços, em maiúsculas, com até 20 caracteres.

```
POST   /auth/login | /auth/mfa/verify | /auth/refresh | /auth/logout | /auth/switch-tenant | /auth/step-up
GET    /me  (usuário, vínculos, permissões efetivas com escopos)

POST   /invitations/:id/revoke | /invitations/accept (público) | /invitations/accept-as-member

/lab-units, /clinics, /clinics/:id/branches, /users, /invitations, /profiles, /profiles/:id/permissions,
/memberships/:id/profiles, /credentials, /credentials/:id/verify
/species, /sample-types, /analytes, /exams, /reference-ranges (POST cria nova vigência), /price-tables
/tutors, /patients, /patients/:id/history

POST   /orders                       GET /orders, /orders/:id
POST   /orders/:id/validate | /cancel
GET    /orders/:id/requisition.pdf
GET    /requisitions/:token           (resolve o QR da guia → pedido)
POST   /orders/:id/samples            (recebimento → cria amostras, retorna etiquetas)
GET    /samples/by-qr/:payload
POST   /samples/:id/transfer | /receive-at-unit | /reject | /discard
GET    /samples/:id/label.(pdf|zpl)

GET    /order-items/:id/results       PUT /order-items/:id/results (lote de analitos)
POST   /order-items/:id/submit | /review | /return | /release | /amend | /cancel
POST   /order-items/:id/critical-communications | /notifiable-reports
GET    /reports/:id | /reports/:id/pdf | /order-items/:id/reports
GET    /orders/:id/consolidated.pdf

GET    /notifications (in-app)  POST /notifications/:id/read
GET    /billing/preview  POST /billing/batches  POST /billing/batches/:id/close | /void
DELETE /billing/batches/:id/items/:itemId  (somente DRAFT)
GET    /billing/batches/:id/statement.(pdf|csv)
/billing/adjustments
GET    /audit-logs  GET /access-logs
POST   /support-grants

GET    /public/verify/:code           (sem auth, rate limit)
```

---

## 16. Plano de execução por fases

Cada fase termina com `pnpm typecheck` (`tsc --noEmit` em todos os pacotes), `pnpm lint`, `pnpm test` e migrations aplicadas do zero num banco limpo, tudo verde no CI. Cada fase é executada em TDD: os testes que vêm primeiro em cada uma estão no `PLANO_DE_TESTES.md` §15.

### Fase 0 — Fundação (monorepo)
- pnpm + Turborepo, `packages/tsconfig` (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`), ESLint, Prettier, Husky com lint-staged, commitlint.
- `apps/api`: NestJS com config (Zod para env), logger estruturado (pino), healthcheck.
- `apps/web`: Vite, React, Tailwind, shadcn/ui (tema claro de alto contraste, utilitário `num`), TanStack Router (rotas em código), TanStack Query.
- `packages/shared`: esqueleto de enums e catálogo de permissões.
- Serviços locais nativos (PostgreSQL 16) e CI do GitHub Actions (formatação, typecheck, lint, test, com Postgres em service container).

**Aceite:** `pnpm dev` sobe api e web; o CI passa; `pnpm typecheck` passa.

### Fase 1 — Schema do banco
- Schema Drizzle de todas as tabelas do §7, com FKs compostas e índices: tenant + status + datas nas tabelas de fila, `qr_payload`, `verification_code`, `requisition_token`.
- Migrations SQL manuais:
  - extensões (`btree_gist`, `citext`, `pgcrypto`);
  - EXCLUDE constraints;
  - CHECKs;
  - triggers append-only e de imutabilidade condicional (`exam_results.is_locked`, lote `CLOSED`, `reference_ranges.valid_to`);
  - trigger de hash encadeado da auditoria;
  - RLS e políticas;
  - papéis do banco e GRANT/REVOKE.
- Seed: permissões, perfis-modelo, tenant demo, espécies comuns, exame de hemograma com faixas de cão e gato.

**Aceite:** os testes de banco da fase (`PLANO_DE_TESTES.md` §15) passam; schema e migrations sem divergência.

### Fase 2 — Identidade, tenancy, permissões e auditoria
- Login, MFA (TOTP), refresh rotativo, troca de tenant, *step-up*.
- `TenantContext` (AsyncLocalStorage) + `SET LOCAL app.tenant_id` por transação.
- `PermissionGuard` com `@RequirePermission(code, resourceResolver)`, avaliação de escopo e requisitos extras.
- `AuditService` (caso de uso `@Mutation`, na mesma transação).
- Endpoint `/me` com permissões efetivas.
- `access_logs` fica para a Fase 5, junto com os laudos que ele registra.

**Aceite:** testes e2e cobrindo isolamento de tenant, escopo por unidade e filial, assinatura bloqueada sem credencial ou MFA, e auditoria gravada com permissão e perfis.

### Fase 3 — Cadastros base
- CRUDs: unidades, clínicas, filiais, usuários, convites, perfis, credenciais, espécies, tipos de amostra, analitos (com DSL de fórmula validada), exames, faixas (vigência), tabelas de preço, tutores (dados cifrados), pacientes.
- `packages/shared/range` (seleção e classificação) e `formula` (parser e avaliador) com cobertura ≥ 95%.

**Aceite:** testes unitários, de integração da API e de componente das telas (com axe); telas administrativas mínimas no front. O E2E no navegador (Playwright) entra na Fase 7, com a infraestrutura da jornada completa (`PLANO_DE_TESTES.md` §12).

### Fase 4 — Fluxo operacional
- Motor de máquinas de estado e transições de pedido, item e amostra.
- Criação de pedido com congelamento de preço; validação com guia de requisição (PDF).
- Recebimento: amostras, `sample_code` e `qr_payload`, etiqueta (PDF e ZPL); custódia, transferência e rejeição.
- Digitação de resultados com classificação ao vivo e snapshots; submissão, revisão e devolução.

**Aceite:** e2e do caminho feliz e dos alternativos (rejeição → recoleta; cancelamentos permitidos e negados; pedido de balcão), como teste de API do fluxo completo. A fase é só API: as telas de pedido, recebimento e bancada entram na Fase 7, usando a mesma classificação do `shared`.

### Fase 5 — Laudo e assinatura
- `access_logs` na visualização e no download do laudo (RN-AUD-08).
- Snapshot canônico, manifesto, `SignatureProvider` Ed25519 (KMS em produção, chave local em dev).
- Worker de PDF (Playwright) com os três modos de cabeçalho; upload WORM; hash.
- Verificação pública; retificação e anulação; laudo consolidado.
- Valores críticos e notificáveis.

**Aceite:** o hash do PDF bate com o registro; adulterar o snapshot faz a verificação falhar; uma retificação preserva a v1; os três cabeçalhos são validados por snapshot visual.

### Fase 6 — Notificações e faturamento
- Outbox e relay, BullMQ, canais in-app e e-mail (WhatsApp por adapter com mock), `notification_logs`, retry e DLQ.
- Faturamento: preview, geração consolidada ou por filial, rascunho, fechamento, demonstrativo e ajustes.

**Aceite:** um evento perdido não é possível (teste com crash entre commit e envio); a cobrança duplicada é bloqueada; o lote fechado é imutável.

### Fase 7 — Frontend ponta a ponta
- Shell, login e troca de tenant, filas, pedido (clínica), recebimento, bancada, liberação, visualização do laudo, portal da clínica, faturamento e auditoria.

**Aceite:** teste Playwright e2e do fluxo completo: a clínica pede → o lab valida → recebe e etiqueta → digita → o RT assina → a clínica recebe a notificação e vê o laudo → o gerente fatura.

### Fase 8 — Endurecimento para piloto
- Rate limiting, headers de segurança, CSP.
- Registro de eventos de sessão (login, logout, revogação por reuso de refresh); ficam fora de `audit_logs`, que é por tenant, porque o login acontece antes da escolha do laboratório.
- Backup e restore testados; verificação diária da cadeia de hash.
- Exportação do tenant e do tutor (LGPD).
- Observabilidade: métricas de fila, de prazo de entrega e erros.
- Revisão de segurança (`/security-review`) e teste de carga básico.
- Documentos jurídicos (termos, privacidade, DPA) validados 🔎.

---

## 17. Estratégia de testes e qualidade

O projeto é desenvolvido em **TDD estrito**. A estratégia completa está em **`PLANO_DE_TESTES.md`**: níveis, ferramentas, a matriz requisito → teste (IDs `RN-*`), os guardiões de introspecção, testes de propriedade, mutation testing, gates de CI e a ordem TDD por fase. As convenções de código ficam no **`CLAUDE.md`**.

Em resumo:
- cobertura ≥ 95% em `packages/shared` e no domínio;
- mutation score ≥ 80%;
- todos os gates bloqueiam o merge.

---

## 18. Riscos e pendências

| # | Item | Tipo | Ação |
|---|---|---|---|
| R1 | Nível de assinatura exigido (avançada × qualificada) para laudo veterinário | Jurídico 🔎 | Consultar o CRMV regional e o jurídico. A arquitetura já suporta a troca |
| R2 | Prazo de guarda de laudos veterinários | Jurídico 🔎 | Confirmar a norma do CFMV. Padrão provisório: 20 anos |
| R3 | Profissionais além do vet habilitados como RT ou signatários em laboratório veterinário | Jurídico 🔎 | Campo do conselho parametrizável. Confirmar com o CFMV |
| R4 | Lista vigente de doenças de notificação obrigatória | Regulatório 🔎 | Cadastrar o flag por analito e exame com base na lista oficial do MAPA |
| R5 | Termos de uso, política de privacidade e DPA | Jurídico 🔎 | Bloqueia a produção |
| R6 | Contenção no hash encadeado da auditoria em alto volume | Técnico | Lock por tenant. Se virar gargalo, migrar para encadeamento assíncrono por lote (Merkle diário) |
| R7 | Impressoras térmicas variadas na recepção | Operacional | Oferecer PDF (universal) e ZPL. Testar com o modelo do laboratório piloto |
| R8 | Volume do MVP | Escopo | Seguir as fases. WhatsApp, laudo consolidado e tendência histórica podem cair para pós-piloto sem quebrar o modelo |
| R9 | Coleta informada pela clínica (data e hora declaradas) | Dado | Marcada como "declarada" no laudo. O recebimento usa o horário do servidor |

---

> **Próximo passo:** executar a **Fase 0** e a **Fase 1** (monorepo e schema completo com migrations e testes de banco), conforme o `prompt.md`, aplicando as decisões deste documento.
