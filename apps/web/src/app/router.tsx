import {
  createRootRoute,
  createRoute,
  createRouter,
  type RouterHistory,
} from '@tanstack/react-router';
import type React from 'react';
import { AnalytesPage } from '@/features/analytes/analytes-page';
import { ClinicsPage } from '@/features/clinics/clinics-page';
import { CredentialsPage } from '@/features/credentials/credentials-page';
import { ExamsPage } from '@/features/exams/exams-page';
import { InvitationsPage } from '@/features/invitations/invitations-page';
import { LabUnitsPage } from '@/features/lab-units/lab-units-page';
import { PatientsPage } from '@/features/patients/patients-page';
import { PriceTablesPage } from '@/features/price-tables/price-tables-page';
import { ProfilesPage } from '@/features/profiles/profiles-page';
import { ReferenceRangesPage } from '@/features/reference-ranges/reference-ranges-page';
import { SampleTypesPage } from '@/features/sample-types/sample-types-page';
import { SpeciesPage } from '@/features/species/species-page';
import { TutorsPage } from '@/features/tutors/tutors-page';
import { UsersPage } from '@/features/users/users-page';
import { AppShell, HomePage } from './app-shell';

/** Rotas das telas autenticadas, declaradas em código (sem gerador de arquivos). */
const rootRoute = createRootRoute({ component: AppShell });

const rota = <P extends string>(path: P, component: () => React.ReactNode) =>
  createRoute({ getParentRoute: () => rootRoute, path, component });

const routeTree = rootRoute.addChildren([
  rota('/', HomePage),
  rota('/lab-units', LabUnitsPage),
  rota('/clinics', ClinicsPage),
  rota('/users', UsersPage),
  rota('/invitations', InvitationsPage),
  rota('/profiles', ProfilesPage),
  rota('/credentials', CredentialsPage),
  rota('/species', SpeciesPage),
  rota('/sample-types', SampleTypesPage),
  rota('/analytes', AnalytesPage),
  rota('/exams', ExamsPage),
  rota('/reference-ranges', ReferenceRangesPage),
  rota('/price-tables', PriceTablesPage),
  rota('/tutors', TutorsPage),
  rota('/patients', PatientsPage),
]);

export function createAppRouter(history?: RouterHistory) {
  return createRouter({ routeTree, ...(history === undefined ? {} : { history }) });
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
