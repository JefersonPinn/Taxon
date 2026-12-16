import { RequestMethod, type INestApplication } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants.js';
import { MetadataScanner, ModulesContainer, Reflector } from '@nestjs/core';
import {
  PERMISSION_METADATA,
  PUBLIC_METADATA,
  AUTHENTICATED_METADATA,
  type PermissionRequirement,
} from '../../../src/core/auth/permission.decorators.js';

export interface RouteInfo {
  /** Ex.: `GET`. */
  readonly method: string;
  /** Ex.: `/fixture/unidades/:id`. */
  readonly path: string;
  readonly isPublic: boolean;
  readonly isAuthenticatedOnly: boolean;
  readonly permission: PermissionRequirement | undefined;
}

export interface RouteViolation {
  readonly route: string;
  readonly problem: 'SEM_DECLARACAO' | 'DECLARACAO_CONFLITANTE';
}

type Classe = abstract new (...args: never[]) => unknown;

function caminhos(valor: unknown): string[] {
  const lista = Array.isArray(valor) ? valor : [valor];
  return lista.filter((v): v is string => typeof v === 'string');
}

function juntar(prefixo: string, caminho: string): string {
  const partes = [prefixo, caminho].flatMap((p) => p.split('/')).filter((p) => p !== '');
  return `/${partes.join('/')}`;
}

/** Todas as rotas registradas no app, com o que declaram no método ou na classe. */
export function listRoutes(app: INestApplication): RouteInfo[] {
  const reflector = new Reflector();
  const scanner = new MetadataScanner();
  const rotas: RouteInfo[] = [];

  for (const modulo of app.get(ModulesContainer).values()) {
    for (const { metatype } of modulo.controllers.values()) {
      if (typeof metatype !== 'function') {
        continue;
      }
      const classe = metatype as Classe;
      const prefixos = caminhos(Reflect.getMetadata(PATH_METADATA, classe));
      const prototipo = classe.prototype as Record<string, unknown>;

      for (const nome of scanner.getAllMethodNames(prototipo)) {
        const handler = prototipo[nome];
        if (typeof handler !== 'function') {
          continue;
        }
        const sufixos = caminhos(Reflect.getMetadata(PATH_METADATA, handler));
        if (sufixos.length === 0) {
          continue;
        }
        const method =
          RequestMethod[Reflect.getMetadata(METHOD_METADATA, handler) as RequestMethod];
        const alvos = [handler, classe];
        const isPublic =
          reflector.getAllAndOverride<boolean | undefined>(PUBLIC_METADATA, alvos) === true;
        const isAuthenticatedOnly =
          reflector.getAllAndOverride<boolean | undefined>(AUTHENTICATED_METADATA, alvos) === true;
        const permission = reflector.getAllAndOverride<PermissionRequirement | undefined>(
          PERMISSION_METADATA,
          alvos,
        );
        for (const prefixo of prefixos.length > 0 ? prefixos : ['']) {
          for (const sufixo of sufixos) {
            rotas.push({
              method,
              path: juntar(prefixo, sufixo),
              isPublic,
              isAuthenticatedOnly,
              permission,
            });
          }
        }
      }
    }
  }
  return rotas;
}

/**
 * Guardião de rotas (RN-PRM-01): toda rota registrada no app declara exatamente uma entre
 * `@RequirePermission`, `@Authenticated` e `@Public` — no método ou na classe.
 */
export function findRouteViolations(app: INestApplication): RouteViolation[] {
  return listRoutes(app).flatMap((r): RouteViolation[] => {
    const route = `${r.method} ${r.path}`;
    const declaracoes = [r.isPublic, r.isAuthenticatedOnly, r.permission !== undefined].filter(
      Boolean,
    ).length;
    if (declaracoes === 0) {
      return [{ route, problem: 'SEM_DECLARACAO' }];
    }
    if (declaracoes > 1) {
      return [{ route, problem: 'DECLARACAO_CONFLITANTE' }];
    }
    return [];
  });
}
