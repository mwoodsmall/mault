import type {
  BinConfig,
  BinSet,
  EmptyAllBinsInput,
  EmptyAllBinsOptions,
  ExternalLookupResponse,
  ExternalLookupScanRequest,
  PickListFoundInput,
  PickListFoundResult,
  PresetExternalLookupFormValues,
  Result,
  SavedPresetExternalLookup,
  ScanOnlyConfig,
} from "@magic-vault/shared";
import { apiDelete, apiPost, apiPut, unwrap } from "@/lib/api/client";
import type {
  AlphabetConfigInput,
  BinSaveInput,
  ChaosConfigInput,
  RepackConfigInput,
  SavedPresetExternalLookupResult,
} from "@/lib/interfaces/rules";

export function activateBinSet(guid: string): Promise<BinSet[]> {
  return unwrap(apiPut<Result<BinSet[]>>(`/api/bins/${guid}/active`));
}

export function markPickListFound(binGuid: string, input: PickListFoundInput): Promise<PickListFoundResult> {
  return unwrap(apiPost<Result<PickListFoundResult>>(`/api/bins/bins/${binGuid}/pick-list/found`, input));
}

export function emptyBins(
  binNumbers: number[],
  gameGuid: string | undefined,
  options: EmptyAllBinsOptions = {},
): Promise<BinSet[]> {
  const params = gameGuid ? `?${new URLSearchParams({ gameGuid })}` : "";
  const input: EmptyAllBinsInput = { ...options, binNumbers };
  return unwrap(apiPost<Result<BinSet[]>>(`/api/bins/bins/empty-all${params}`, input));
}

export function saveBinConfig({ binNumber, gameGuid, ...body }: BinSaveInput): Promise<BinConfig[]> {
  const params = gameGuid ? `?${new URLSearchParams({ gameGuid })}` : "";
  return unwrap(apiPut<Result<BinConfig[]>>(`/api/bins/bins/${binNumber}${params}`, body));
}

export function setScanOnly(guid: string, config: ScanOnlyConfig): Promise<BinSet[]> {
  return unwrap(apiPut<Result<BinSet[]>>(`/api/bins/${guid}/scan-only`, config));
}

export function setAutoAssignField(guid: string, field: string | null): Promise<BinSet[]> {
  return unwrap(apiPut<Result<BinSet[]>>(`/api/bins/${guid}/auto-assign`, { field }));
}

export function resetAutoAssign(guid: string): Promise<BinSet[]> {
  return unwrap(apiPost<Result<BinSet[]>>(`/api/bins/${guid}/auto-assign/reset`));
}

export function setRepackConfig(guid: string, config: RepackConfigInput): Promise<BinSet[]> {
  return unwrap(apiPut<Result<BinSet[]>>(`/api/bins/${guid}/repack`, config));
}

export function setAlphabetConfig(guid: string, { isAlphabetMode, pass, prefix }: AlphabetConfigInput): Promise<BinSet[]> {
  return unwrap(
    apiPut<Result<BinSet[]>>(`/api/bins/${guid}/alphabet`, { isAlphabetMode, alphabetPass: pass, alphabetPrefix: prefix }),
  );
}

export function setChaosMode(guid: string, config: ChaosConfigInput): Promise<BinSet[]> {
  return unwrap(apiPut<Result<BinSet[]>>(`/api/bins/${guid}/chaos`, config));
}

export function setResortMode(guid: string, isResortMode: boolean): Promise<BinSet[]> {
  return unwrap(apiPut<Result<BinSet[]>>(`/api/bins/${guid}/resort-mode`, { isResortMode }));
}

export function setMatchGames(guid: string, gameKeys: string[]): Promise<BinSet[]> {
  return unwrap(apiPut<Result<BinSet[]>>(`/api/bins/${guid}/match-games`, { gameKeys }));
}

export function setFillStorageLocations(guid: string, storageLocationGuids: string[]): Promise<BinSet[]> {
  return unwrap(apiPut<Result<BinSet[]>>(`/api/bins/${guid}/fill-locations`, { storageLocationGuids }));
}

export function setSkipSaving(guid: string, skipSaving: boolean): Promise<BinSet[]> {
  return unwrap(apiPut<Result<BinSet[]>>(`/api/bins/${guid}/skip-saving`, { skipSaving }));
}

export function updateBinSetDetails(guid: string, name: string, description: string): Promise<BinSet[]> {
  return unwrap(apiPut<Result<BinSet[]>>(`/api/bins/${guid}`, { name, description }));
}

export async function savePresetExternalLookup(
  guid: string,
  values: PresetExternalLookupFormValues,
): Promise<SavedPresetExternalLookupResult> {
  const result = await apiPut<Result<BinSet[]> & SavedPresetExternalLookup>(`/api/bins/${guid}/external-lookup`, values);
  return { presets: await unwrap(Promise.resolve(result)), secret: result.secret ?? null };
}

export function removePresetExternalLookup(guid: string): Promise<BinSet[]> {
  return unwrap(apiDelete<Result<BinSet[]>>(`/api/bins/${guid}/external-lookup`));
}

export function regeneratePresetExternalLookupSecret(guid: string): Promise<{ secret: string }> {
  return unwrap(apiPost<Result<{ secret: string }>>(`/api/bins/${guid}/external-lookup/secret`));
}

export function requestPresetExternalLookup(guid: string, request: ExternalLookupScanRequest): Promise<ExternalLookupResponse> {
  return unwrap(apiPost<Result<ExternalLookupResponse>>(`/api/bins/${guid}/external-lookup/requests`, request));
}
