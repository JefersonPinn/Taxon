import { argon2, randomBytes, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const argon2Async = promisify(argon2);

export interface Argon2Params {
  readonly memoryKiB: number;
  readonly passes: number;
  readonly parallelism: number;
}

export interface Argon2Input extends Argon2Params {
  readonly password: Buffer;
  readonly salt: Buffer;
  readonly secret?: Buffer;
  readonly associatedData?: Buffer;
  readonly tagLength: number;
}

/** OWASP Password Storage Cheat Sheet: argon2id, 19 MiB, 2 passadas, paralelismo 1. */
const PADRAO: Argon2Params = { memoryKiB: 19_456, passes: 2, parallelism: 1 };
const VERSAO = 19;
const SAL_BYTES = 16;
const TAG_BYTES = 32;
/** Limites ao ler um hash gravado: evita que um valor corrompido consuma memória/CPU sem fim. */
const MAXIMO: Argon2Params = { memoryKiB: 262_144, passes: 10, parallelism: 16 };

const PHC = /^\$argon2id\$v=(\d+)\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/;

export async function deriveArgon2id(input: Argon2Input): Promise<Buffer> {
  return await argon2Async('argon2id', {
    message: input.password,
    nonce: input.salt,
    memory: input.memoryKiB,
    passes: input.passes,
    parallelism: input.parallelism,
    tagLength: input.tagLength,
    ...(input.secret === undefined ? {} : { secret: input.secret }),
    ...(input.associatedData === undefined ? {} : { associatedData: input.associatedData }),
  });
}

const b64 = (b: Buffer) => b.toString('base64').replace(/=+$/, '');

interface HashLido extends Argon2Params {
  readonly salt: Buffer;
  readonly tag: Buffer;
}

function ler(stored: string): HashLido | undefined {
  const m = PHC.exec(stored);
  if (m === null) {
    return undefined;
  }
  const [, v, mem, t, p, sal, tag] = m.map(String);
  const params = { memoryKiB: Number(mem), passes: Number(t), parallelism: Number(p) };
  const salt = Buffer.from(sal ?? '', 'base64');
  const hash = Buffer.from(tag ?? '', 'base64');
  const dentroDosLimites =
    Number(v) === VERSAO &&
    params.passes >= 1 &&
    params.passes <= MAXIMO.passes &&
    params.parallelism >= 1 &&
    params.parallelism <= MAXIMO.parallelism &&
    params.memoryKiB >= 8 * params.parallelism &&
    params.memoryKiB <= MAXIMO.memoryKiB &&
    salt.length >= SAL_BYTES &&
    hash.length === TAG_BYTES;
  return dentroDosLimites ? { ...params, salt, tag: hash } : undefined;
}

/** Hash de senha com argon2id do próprio Node, gravado em formato PHC (`$argon2id$v=19$…`). */
export class PasswordHasher {
  constructor(private readonly params: Argon2Params = PADRAO) {}

  async hash(password: string): Promise<string> {
    const salt = randomBytes(SAL_BYTES);
    const tag = await deriveArgon2id({
      ...this.params,
      password: Buffer.from(password, 'utf8'),
      salt,
      tagLength: TAG_BYTES,
    });
    const { memoryKiB, passes, parallelism } = this.params;
    return `$argon2id$v=${VERSAO}$m=${memoryKiB},t=${passes},p=${parallelism}$${b64(salt)}$${b64(tag)}`;
  }

  /** Hash malformado conta como senha incorreta — o chamador não distingue os casos. */
  async verify(stored: string, password: string): Promise<boolean> {
    const lido = ler(stored);
    if (lido === undefined) {
      return false;
    }
    const tag = await deriveArgon2id({
      memoryKiB: lido.memoryKiB,
      passes: lido.passes,
      parallelism: lido.parallelism,
      password: Buffer.from(password, 'utf8'),
      salt: lido.salt,
      tagLength: TAG_BYTES,
    });
    return timingSafeEqual(tag, lido.tag);
  }

  needsRehash(stored: string): boolean {
    const lido = ler(stored);
    if (lido === undefined) {
      return true;
    }
    const { memoryKiB, passes, parallelism } = this.params;
    return (
      lido.memoryKiB !== memoryKiB || lido.passes !== passes || lido.parallelism !== parallelism
    );
  }
}
