import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Controller, useFieldArray, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { AccessibilityInfo, Share, View } from "react-native";
import {
  EXTERNAL_LOOKUP_FIELD_TYPES,
  EXTERNAL_LOOKUP_FIELDS_MAX,
  EXTERNAL_LOOKUP_TIMEOUT_MS_DEFAULT,
  presetExternalLookupFormSchema,
  type ExternalLookupResponse,
  type PresetExternalLookupFormValues,
} from "@magic-vault/shared";
import { AppText } from "@/components/ui/app-text";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { PageHeader } from "@/components/ui/page-header";
import { PageSkeleton } from "@/components/ui/page-skeleton";
import { PinnedActionsLayout } from "@/components/ui/pinned-actions-layout";
import { QueryErrorState } from "@/components/ui/query-error-state";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Surface } from "@/components/ui/surface";
import { TextField } from "@/components/ui/text-field";
import { binSetsQueryOptions } from "@/features/devices/api/devices";
import {
  regeneratePresetExternalLookupSecret,
  removePresetExternalLookup,
  requestPresetExternalLookup,
  savePresetExternalLookup,
} from "@/features/rules/api/bin-sets";
import { SettingsSection } from "@/features/settings/components/settings-section";
import { useActiveOrgId } from "@/hooks/use-org";
import { useTheme } from "@/hooks/use-theme";
import { EXTERNAL_LOOKUP_EMPTY_FIELD } from "@/lib/constants/rules";
import { SPACING } from "@/lib/constants/theme";
import { translateFormErrorMessage } from "@/lib/form-validation";
import type { PresetDescriptionRouteParams } from "@/lib/interfaces/rules";

export default function PresetExternalLookupScreen() {
  const { guid } = useLocalSearchParams<PresetDescriptionRouteParams>();
  const { t } = useTranslation();
  const colors = useTheme();
  const queryClient = useQueryClient();
  const orgId = useActiveOrgId();
  const setsQuery = binSetsQueryOptions(orgId);
  const sets = useQuery(setsQuery);
  const preset = sets.data?.find((set) => set.guid === guid);
  const saved = preset?.externalLookup ?? null;
  const [secret, setSecret] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<ExternalLookupResponse | null>(null);
  const form = useForm<PresetExternalLookupFormValues>({
    resolver: zodResolver(presetExternalLookupFormSchema),
    defaultValues: { url: "", timeoutMs: EXTERNAL_LOOKUP_TIMEOUT_MS_DEFAULT, fields: [EXTERNAL_LOOKUP_EMPTY_FIELD] },
    values: saved ? { url: saved.url, timeoutMs: saved.timeoutMs, fields: saved.fields } : undefined,
    resetOptions: { keepDirtyValues: true },
  });
  const fields = useFieldArray({ control: form.control, name: "fields" });
  const fieldsError = form.formState.errors.fields?.root?.message ?? form.formState.errors.fields?.message;

  const revealSecret = (nextSecret: string) => {
    setSecret(nextSecret);
    AccessibilityInfo.announceForAccessibility(t("rules.externalLookup.secretTitle"));
  };

  const save = useMutation({
    mutationFn: (values: PresetExternalLookupFormValues) => savePresetExternalLookup(guid, values),
    onSuccess: (result) => {
      queryClient.setQueryData(setsQuery.queryKey, result.presets);
      if (result.secret) {
        revealSecret(result.secret);
        return;
      }
      AccessibilityInfo.announceForAccessibility(t("rules.externalLookup.saved"));
      router.back();
    },
  });
  const remove = useMutation({
    mutationFn: () => removePresetExternalLookup(guid),
    onSuccess: (presets) => {
      queryClient.setQueryData(setsQuery.queryKey, presets);
      AccessibilityInfo.announceForAccessibility(t("rules.externalLookup.removed"));
      router.back();
    },
  });
  const regenerateSecret = useMutation({
    mutationFn: () => regeneratePresetExternalLookupSecret(guid),
    onSuccess: (result) => revealSecret(result.secret),
  });
  const test = useMutation({
    mutationFn: () => requestPresetExternalLookup(guid, { isFoil: false, foilType: null, matchPercent: null }),
    onSuccess: (result) => {
      setTestResult(result);
      AccessibilityInfo.announceForAccessibility(
        result.status === "ok" ? t("rules.externalLookup.testOk") : t("rules.externalLookup.testFailed"),
      );
    },
  });
  const failure = save.error ?? remove.error ?? regenerateSecret.error ?? test.error;
  const isBusy = save.isPending || remove.isPending || regenerateSecret.isPending || test.isPending;
  const testFieldEntries = Object.entries(testResult?.fields ?? {});

  if (secret) {
    return (
      <View collapsable={false} style={{ flex: 1, backgroundColor: colors.background }}>
        <PageHeader title={t("rules.externalLookup.secretTitle")} subtitle={preset?.name} />
        <PinnedActionsLayout
          actions={
            <>
              <Button size="lg" icon="share" label={t("rules.externalLookup.shareSecret")} onPress={() => void Share.share({ message: secret })} />
              <Button variant="secondary" label={t("rules.externalLookup.secretDone")} onPress={() => router.back()} />
            </>
          }
        >
          <AppText size="sm" tone="secondary">
            {t("rules.externalLookup.secretDescription")}
          </AppText>
          <Surface>
            <AppText mono selectable>
              {secret}
            </AppText>
          </Surface>
        </PinnedActionsLayout>
      </View>
    );
  }

  return (
    <View collapsable={false} style={{ flex: 1, backgroundColor: colors.background }}>
      <PageHeader title={t("rules.externalLookup.title")} subtitle={preset?.name} />
      <PinnedActionsLayout
        actions={
          <>
            <Button
              size="lg"
              label={t("rules.externalLookup.save")}
              loading={save.isPending}
              disabled={!preset || isBusy}
              onPress={form.handleSubmit((values) => save.mutate(values))}
            />
            {saved ? (
              <Button
                variant="secondary"
                label={t("rules.externalLookup.test")}
                loading={test.isPending}
                disabled={isBusy || form.formState.isDirty}
                onPress={() => test.mutate()}
              />
            ) : null}
          </>
        }
      >
        {failure ? <Callout tone="destructive" title={failure.message} /> : null}
        {sets.isError && !sets.data ? (
          <QueryErrorState onRetry={() => void sets.refetch()} isRetrying={sets.isFetching} />
        ) : sets.isLoading ? (
          <PageSkeleton />
        ) : (
          <>
            <AppText size="sm" tone="secondary">
              {t("rules.externalLookup.description")}
            </AppText>
            <Controller
              control={form.control}
              name="url"
              render={({ field, fieldState }) => (
                <TextField
                  label={t("rules.externalLookup.urlLabel")}
                  placeholder="https://shop.example.com/mault-lookup"
                  value={field.value}
                  onBlur={field.onBlur}
                  onChangeText={field.onChange}
                  autoCapitalize="none"
                  error={translateFormErrorMessage(t, fieldState.error?.message)}
                />
              )}
            />
            <Controller
              control={form.control}
              name="timeoutMs"
              render={({ field, fieldState }) => (
                <TextField
                  label={t("rules.externalLookup.timeoutLabel")}
                  value={Number.isFinite(field.value) ? String(field.value) : ""}
                  onBlur={field.onBlur}
                  onChangeText={(text) => field.onChange(text.trim() === "" ? Number.NaN : Number(text))}
                  keyboardType="number-pad"
                  error={translateFormErrorMessage(t, fieldState.error?.message)}
                />
              )}
            />
            <SettingsSection title={t("rules.externalLookup.fieldsLabel")}>
              <AppText size="sm" tone="secondary">
                {t("rules.externalLookup.fieldsHint")}
              </AppText>
              {fields.fields.map((row, index) => (
                <Surface key={row.id}>
                  <View style={{ gap: SPACING.md }}>
                    <Controller
                      control={form.control}
                      name={`fields.${index}.key`}
                      render={({ field, fieldState }) => (
                        <TextField
                          label={t("rules.externalLookup.fieldKeyLabel")}
                          placeholder={t("rules.externalLookup.fieldKeyPlaceholder")}
                          value={field.value}
                          onBlur={field.onBlur}
                          onChangeText={field.onChange}
                          autoCapitalize="none"
                          error={translateFormErrorMessage(t, fieldState.error?.message)}
                        />
                      )}
                    />
                    <Controller
                      control={form.control}
                      name={`fields.${index}.label`}
                      render={({ field, fieldState }) => (
                        <TextField
                          label={t("rules.externalLookup.fieldNameLabel")}
                          placeholder={t("rules.externalLookup.fieldNamePlaceholder")}
                          value={field.value}
                          onBlur={field.onBlur}
                          onChangeText={field.onChange}
                          error={translateFormErrorMessage(t, fieldState.error?.message)}
                        />
                      )}
                    />
                    <Controller
                      control={form.control}
                      name={`fields.${index}.type`}
                      render={({ field }) => (
                        <View accessibilityLabel={t("rules.externalLookup.fieldTypeLabel")} style={{ gap: SPACING.xs }}>
                          <AppText size="sm" tone="secondary" weight="medium">
                            {t("rules.externalLookup.fieldTypeLabel")}
                          </AppText>
                          <SegmentedControl
                            options={EXTERNAL_LOOKUP_FIELD_TYPES.map((type) => ({
                              value: type,
                              label: t(`rules.externalLookup.types.${type}`),
                            }))}
                            value={field.value}
                            onChange={field.onChange}
                          />
                        </View>
                      )}
                    />
                    <Button
                      variant="ghost"
                      icon="trash"
                      label={t("rules.externalLookup.removeField")}
                      disabled={fields.fields.length <= 1}
                      onPress={() => fields.remove(index)}
                    />
                  </View>
                </Surface>
              ))}
              {fieldsError ? (
                <AppText size="xs" accessibilityRole="alert" style={{ color: colors.destructiveForeground }}>
                  {translateFormErrorMessage(t, fieldsError)}
                </AppText>
              ) : null}
              <Button
                variant="secondary"
                icon="plus"
                label={t("rules.externalLookup.addField")}
                disabled={fields.fields.length >= EXTERNAL_LOOKUP_FIELDS_MAX}
                onPress={() => fields.append(EXTERNAL_LOOKUP_EMPTY_FIELD)}
              />
            </SettingsSection>
            <Callout tone="info" title={t("rules.externalLookup.howItWorksTitle")} description={t("rules.externalLookup.howItWorks")} />
            {testResult ? (
              testResult.status === "ok" ? (
                <Callout
                  tone="success"
                  title={t("rules.externalLookup.testOk")}
                  description={
                    testFieldEntries.length === 0
                      ? t("rules.externalLookup.testOkEmpty")
                      : testFieldEntries.map(([key, value]) => `${key}: ${value}`).join(" · ")
                  }
                />
              ) : (
                <Callout tone="warning" title={t("rules.externalLookup.testFailed")} description={testResult.error ?? undefined} />
              )
            ) : null}
            {saved ? (
              <>
                <Button
                  variant="secondary"
                  label={t("rules.externalLookup.newSecret")}
                  loading={regenerateSecret.isPending}
                  disabled={isBusy}
                  onPress={() => regenerateSecret.mutate()}
                />
                <Button
                  variant="destructive"
                  label={t("rules.externalLookup.remove")}
                  loading={remove.isPending}
                  disabled={isBusy}
                  onPress={() => remove.mutate()}
                />
              </>
            ) : null}
          </>
        )}
      </PinnedActionsLayout>
    </View>
  );
}
