import type pg from 'pg';
import { v7 as uuidv7 } from 'uuid';

/**
 * Fixtures de banco para os testes de schema (Fase 1). Inserem direto como dono das tabelas
 * para montar cenários mínimos. A partir da Fase 2, testes de comportamento usam as fábricas
 * que passam pelos casos de uso (PLANO_DE_TESTES §12).
 */
export class DbFixtures {
  private seq = 0;

  constructor(private readonly db: pg.Pool | pg.PoolClient) {}

  private next(): number {
    this.seq += 1;
    return this.seq;
  }

  private async insert(table: string, values: Record<string, unknown>): Promise<string> {
    const id = (values.id as string | undefined) ?? uuidv7();
    const row = { id, ...values };
    const cols = Object.keys(row);
    const params = cols.map((_, i) => `$${i + 1}`);
    await this.db.query(
      `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${params.join(', ')})`,
      Object.values(row),
    );
    return id;
  }

  async user(over: Record<string, unknown> = {}): Promise<string> {
    const n = this.next();
    return this.insert('users', {
      email: `usuario${n}@teste.local`,
      name: `Usuário ${n}`,
      ...over,
    });
  }

  async tenant(over: Record<string, unknown> = {}): Promise<string> {
    const n = this.next();
    return this.insert('tenants', {
      legal_name: `Laboratório ${n} LTDA`,
      trade_name: `Lab ${n}`,
      cnpj: String(10000000000000 + n),
      ...over,
    });
  }

  async labUnit(tenantId: string, over: Record<string, unknown> = {}): Promise<string> {
    const n = this.next();
    return this.insert('lab_units', {
      tenant_id: tenantId,
      code: `U${n}`,
      name: `Unidade ${n}`,
      ...over,
    });
  }

  async clinic(tenantId: string, over: Record<string, unknown> = {}): Promise<string> {
    const n = this.next();
    return this.insert('clinics', {
      tenant_id: tenantId,
      legal_name: `Clínica ${n} LTDA`,
      trade_name: `Clínica ${n}`,
      ...over,
    });
  }

  async branch(
    tenantId: string,
    clinicId: string,
    over: Record<string, unknown> = {},
  ): Promise<string> {
    const n = this.next();
    return this.insert('clinic_branches', {
      tenant_id: tenantId,
      clinic_id: clinicId,
      name: `Filial ${n}`,
      ...over,
    });
  }

  async species(tenantId: string, over: Record<string, unknown> = {}): Promise<string> {
    const n = this.next();
    return this.insert('species', { tenant_id: tenantId, common_name: `Espécie ${n}`, ...over });
  }

  async tutor(
    tenantId: string,
    clinicId: string,
    over: Record<string, unknown> = {},
  ): Promise<string> {
    const n = this.next();
    return this.insert('tutors', {
      tenant_id: tenantId,
      clinic_id: clinicId,
      name: `Tutor ${n}`,
      ...over,
    });
  }

  async patient(
    tenantId: string,
    clinicId: string,
    speciesId: string,
    over: Record<string, unknown> = {},
  ): Promise<string> {
    const n = this.next();
    return this.insert('patients', {
      tenant_id: tenantId,
      clinic_id: clinicId,
      species_id: speciesId,
      name: `Paciente ${n}`,
      sex: 'F',
      ...over,
    });
  }

  async sampleType(tenantId: string): Promise<string> {
    const n = this.next();
    return this.insert('sample_types', {
      tenant_id: tenantId,
      name: `Soro ${n}`,
      container: 'Tubo seco',
    });
  }

  async analyte(tenantId: string, over: Record<string, unknown> = {}): Promise<string> {
    const n = this.next();
    return this.insert('analytes', {
      tenant_id: tenantId,
      code: `A${n}`,
      name: `Analito ${n}`,
      unit: 'mg/dL',
      result_type: 'NUMERIC',
      ...over,
    });
  }

  async exam(tenantId: string, over: Record<string, unknown> = {}): Promise<string> {
    const n = this.next();
    const sampleTypeId =
      (over.sample_type_id as string | undefined) ?? (await this.sampleType(tenantId));
    return this.insert('exams', {
      tenant_id: tenantId,
      code: `E${n}`,
      name: `Exame ${n}`,
      sample_type_id: sampleTypeId,
      turnaround_hours: 24,
      ...over,
    });
  }

  async referenceRange(
    tenantId: string,
    analyteId: string,
    speciesId: string,
    createdBy: string,
    over: Record<string, unknown> = {},
  ): Promise<string> {
    return this.insert('reference_ranges', {
      tenant_id: tenantId,
      analyte_id: analyteId,
      species_id: speciesId,
      sex: 'ANY',
      optimal_min: '5.5',
      optimal_max: '8.5',
      critical_min: '3.0',
      critical_max: '10.0',
      created_by: createdBy,
      ...over,
    });
  }

  async priceTable(tenantId: string, over: Record<string, unknown> = {}): Promise<string> {
    const n = this.next();
    return this.insert('price_tables', { tenant_id: tenantId, name: `Tabela ${n}`, ...over });
  }

  async priceTableItem(
    tenantId: string,
    priceTableId: string,
    examId: string,
    over: Record<string, unknown> = {},
  ): Promise<string> {
    return this.insert('price_table_items', {
      tenant_id: tenantId,
      price_table_id: priceTableId,
      exam_id: examId,
      price: '45.00',
      ...over,
    });
  }

  /** Monta um cenário completo de um tenant até um item de pedido. */
  async orderScenario(tenantId?: string) {
    const tenant = tenantId ?? (await this.tenant());
    const user = await this.user();
    const unit = await this.labUnit(tenant);
    const clinic = await this.clinic(tenant);
    const branch = await this.branch(tenant, clinic);
    const species = await this.species(tenant);
    const patient = await this.patient(tenant, clinic, species);
    const analyte = await this.analyte(tenant);
    const exam = await this.exam(tenant);
    const n = this.next();
    const order = await this.insert('exam_orders', {
      tenant_id: tenant,
      order_number: n,
      clinic_id: clinic,
      clinic_branch_id: branch,
      patient_id: patient,
      requesting_vet_user_id: user,
      created_by: user,
      origin_lab_unit_id: unit,
      processing_lab_unit_id: unit,
      requisition_token: `REQ-${uuidv7()}`,
    });
    const item = await this.insert('exam_order_items', {
      tenant_id: tenant,
      order_id: order,
      exam_id: exam,
      exam_name_snapshot: 'Exame',
      unit_price_snapshot: '45.00',
    });
    return { tenant, user, unit, clinic, branch, species, patient, analyte, exam, order, item };
  }

  /** Pedido em análise com uma amostra RECEBIDA atendendo o item. */
  async sampleScenario(tenantId?: string) {
    const o = await this.orderScenario(tenantId);
    await this.db.query(`UPDATE exam_orders SET status = 'EM_ANALISE' WHERE id = $1`, [o.order]);
    await this.db.query(`UPDATE exam_order_items SET status = 'EM_ANALISE' WHERE id = $1`, [
      o.item,
    ]);
    const { rows } = await this.db.query<{ sample_type_id: string }>(
      'SELECT sample_type_id FROM exams WHERE id = $1',
      [o.exam],
    );
    const n = this.next();
    const sample = await this.insert('samples', {
      tenant_id: o.tenant,
      order_id: o.order,
      sample_type_id: rows[0]?.sample_type_id,
      sample_code: `S-${String(n)}`,
      qr_payload: `TX1.${uuidv7()}`,
      collected_at: '2026-01-01T00:00:00Z',
      received_by: o.user,
      current_lab_unit_id: o.unit,
    });
    await this.db.query(
      'INSERT INTO sample_order_items (tenant_id, sample_id, order_item_id) VALUES ($1, $2, $3)',
      [o.tenant, sample, o.item],
    );
    return { ...o, sample };
  }

  async examResult(
    tenantId: string,
    itemId: string,
    analyteId: string,
    userId: string,
    over: Record<string, unknown> = {},
  ): Promise<string> {
    return this.insert('exam_results', {
      tenant_id: tenantId,
      order_item_id: itemId,
      analyte_id: analyteId,
      value_raw: '7.1',
      value_numeric: '7.1',
      range_status: 'OK',
      species_snapshot: 'Cão',
      entered_by: userId,
      ...over,
    });
  }

  async billingBatch(
    tenantId: string,
    clinicId: string,
    over: Record<string, unknown> = {},
  ): Promise<string> {
    const n = this.next();
    return this.insert('billing_batches', {
      tenant_id: tenantId,
      batch_number: n,
      clinic_id: clinicId,
      period_start: '2026-11-01',
      period_end: '2026-11-30',
      ...over,
    });
  }

  async billingBatchItem(tenantId: string, batchId: string, itemId: string): Promise<string> {
    return this.insert('billing_batch_items', {
      tenant_id: tenantId,
      batch_id: batchId,
      exam_order_item_id: itemId,
      amount_snapshot: '45.00',
      description_snapshot: 'Exame',
    });
  }

  async labReport(
    tenantId: string,
    itemId: string,
    signerId: string,
    over: Record<string, unknown> = {},
  ): Promise<string> {
    return this.insert('lab_reports', {
      tenant_id: tenantId,
      order_item_id: itemId,
      version_number: 1,
      result_revision: 1,
      report_snapshot: {},
      header_snapshot: {},
      signer_user_id: signerId,
      signer_credential_snapshot: { council: 'CRMV', uf: 'GO', number: '1234' },
      signature_method: 'ADVANCED_PLATFORM',
      signature_manifest: {},
      signature_value: 'assinatura',
      snapshot_sha256: 'a'.repeat(64),
      // Sufixo aleatório: os primeiros 48 bits do UUID v7 são o timestamp (colidiriam no mesmo ms).
      verification_code: `V${uuidv7().replaceAll('-', '').slice(-16).toUpperCase()}`,
      independent_review: false,
      ...over,
    });
  }

  async auditLog(tenantId: string, over: Record<string, unknown> = {}): Promise<string> {
    return this.insert('audit_logs', {
      tenant_id: tenantId,
      entity_name: 'teste',
      entity_id: uuidv7(),
      action: 'CREATE',
      ...over,
    });
  }

  async accessProfile(tenantId: string, audience: 'LAB' | 'CLINIC'): Promise<string> {
    const n = this.next();
    return this.insert('access_profiles', { tenant_id: tenantId, name: `Perfil ${n}`, audience });
  }

  async membership(tenantId: string, memberType: 'LAB' | 'CLINIC' = 'LAB'): Promise<string> {
    const userId = await this.user();
    return this.insert('memberships', {
      tenant_id: tenantId,
      user_id: userId,
      member_type: memberType,
    });
  }

  /** Credencial profissional; por padrão VERIFICADA, sem data de validade. */
  async credential(
    tenantId: string,
    userId: string,
    over: Record<string, unknown> = {},
  ): Promise<string> {
    const n = this.next();
    const verificada = (over.status ?? 'VERIFICADA') === 'VERIFICADA';
    return this.insert('professional_credentials', {
      tenant_id: tenantId,
      user_id: userId,
      uf: 'SP',
      number: String(10000 + n),
      status: 'VERIFICADA',
      ...(verificada ? { verified_by: await this.user(), verified_at: new Date() } : {}),
      ...over,
    });
  }

  async grantPermission(tenantId: string, profileId: string, code: string): Promise<void> {
    await this.db.query(
      'INSERT INTO access_profile_permissions (tenant_id, profile_id, permission_code) VALUES ($1, $2, $3)',
      [tenantId, profileId, code],
    );
  }

  async assignProfile(
    tenantId: string,
    membershipId: string,
    profileId: string,
    scope: Record<string, unknown>,
  ): Promise<string> {
    return this.insert('membership_profiles', {
      tenant_id: tenantId,
      membership_id: membershipId,
      profile_id: profileId,
      ...scope,
    });
  }
}
