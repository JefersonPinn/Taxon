/** IDs com brand (CLAUDE.md §5): impedem trocar um ID por outro em tempo de compilação. */
type Brand<T, B extends string> = T & { readonly __brand: B };

export type LabUnitId = Brand<string, 'LabUnitId'>;
export type ClinicId = Brand<string, 'ClinicId'>;
export type ClinicBranchId = Brand<string, 'ClinicBranchId'>;
export type ProfileId = Brand<string, 'ProfileId'>;
