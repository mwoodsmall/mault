import { Callout } from "@/components/callout";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { DynamicDialog } from "@/components/ui/responsive-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  binsQueryOptions,
  regeneratePresetExternalLookupSecret,
  removePresetExternalLookup,
  requestPresetExternalLookup,
  savePresetExternalLookup,
} from "@/features/bins/api/sort-bins";
import { useBinConfigs } from "@/features/bins/api/use-bin-configs";
import { copyWithToast } from "@/lib/clipboard";
import {
  EXTERNAL_LOOKUP_EMPTY_FIELD,
  EXTERNAL_LOOKUP_FORM_ID,
} from "@/lib/constants/bins";
import type { PresetExternalLookupDialogProps } from "@/lib/interfaces/bins";
import { toast } from "@/lib/toast";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  EXTERNAL_LOOKUP_FIELD_TYPES,
  EXTERNAL_LOOKUP_FIELDS_MAX,
  EXTERNAL_LOOKUP_TIMEOUT_MS_DEFAULT,
  EXTERNAL_LOOKUP_TIMEOUT_MS_MAX,
  EXTERNAL_LOOKUP_TIMEOUT_MS_MIN,
  presetExternalLookupFormSchema,
  type ExternalLookupFieldType,
  type ExternalLookupResponse,
  type PresetExternalLookupFormValues,
} from "@magic-vault/shared";
import {
  IconCopy,
  IconLoader2,
  IconPlus,
  IconX,
} from "@tabler/icons-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Controller, useFieldArray, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";

export function PresetExternalLookupDialog({
  open,
  onOpenChange,
}: PresetExternalLookupDialogProps) {
  const { t } = useTranslation("bins");
  const queryClient = useQueryClient();
  const { selectedSet } = useBinConfigs();
  const presetGuid = selectedSet?.guid;
  const saved = selectedSet?.externalLookup ?? null;
  const [newSecret, setNewSecret] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<ExternalLookupResponse | null>(
    null,
  );

  const form = useForm<PresetExternalLookupFormValues>({
    resolver: zodResolver(presetExternalLookupFormSchema),
    defaultValues: {
      url: "",
      timeoutMs: EXTERNAL_LOOKUP_TIMEOUT_MS_DEFAULT,
      fields: [EXTERNAL_LOOKUP_EMPTY_FIELD],
    },
  });
  const { errors, isDirty } = form.formState;
  const fields = useFieldArray({ control: form.control, name: "fields" });

  useEffect(() => {
    if (!open) return;
    setTestResult(null);
    form.reset({
      url: saved?.url ?? "",
      timeoutMs: saved?.timeoutMs ?? EXTERNAL_LOOKUP_TIMEOUT_MS_DEFAULT,
      fields: saved?.fields.length
        ? saved.fields
        : [EXTERNAL_LOOKUP_EMPTY_FIELD],
    });
  }, [open, saved, form]);

  const save = useMutation({
    mutationFn: (values: PresetExternalLookupFormValues) =>
      savePresetExternalLookup(presetGuid!, values),
    onSuccess: (result) => {
      if (!result.success || !result.data) {
        toast.error(result.message || t("externalLookup.saveFailed"));
        return;
      }
      queryClient.setQueryData(binsQueryOptions.queryKey, result.data);
      toast.success(t("externalLookup.saved"));
      if (result.secret) {
        setNewSecret(result.secret);
        onOpenChange(false);
      }
    },
    onError: () => toast.error(t("externalLookup.saveFailed")),
  });

  const remove = useMutation({
    mutationFn: () => removePresetExternalLookup(presetGuid!),
    onSuccess: (result) => {
      if (!result.success || !result.data) {
        toast.error(result.message || t("externalLookup.removeFailed"));
        return;
      }
      queryClient.setQueryData(binsQueryOptions.queryKey, result.data);
      toast.success(t("externalLookup.removed"));
      onOpenChange(false);
    },
    onError: () => toast.error(t("externalLookup.removeFailed")),
  });

  const regenerateSecret = useMutation({
    mutationFn: () => regeneratePresetExternalLookupSecret(presetGuid!),
    onSuccess: (result) => {
      if (!result.success || !result.data) {
        toast.error(result.message || t("externalLookup.saveFailed"));
        return;
      }
      setNewSecret(result.data.secret);
      onOpenChange(false);
    },
    onError: () => toast.error(t("externalLookup.saveFailed")),
  });

  const test = useMutation({
    mutationFn: () =>
      requestPresetExternalLookup(presetGuid!, {
        isFoil: false,
        foilType: null,
        matchPercent: null,
      }),
    onSuccess: (result) => {
      if (!result.success || !result.data) {
        toast.error(result.message || t("externalLookup.testFailed"));
        return;
      }
      setTestResult(result.data);
    },
    onError: () => toast.error(t("externalLookup.testFailed")),
  });

  const isBusy =
    save.isPending ||
    remove.isPending ||
    regenerateSecret.isPending ||
    test.isPending;
  const testFieldEntries = Object.entries(testResult?.fields ?? {});

  return (
    <>
      <DynamicDialog
        open={open}
        onOpenChange={onOpenChange}
        title={t("externalLookup.title")}
        description={t("externalLookup.description")}
        footer={
          <>
            {saved && (
              <Button
                type="button"
                variant="destructive"
                disabled={isBusy}
                onClick={() => remove.mutate()}
              >
                {t("externalLookup.remove")}
              </Button>
            )}
            {saved && (
              <Button
                type="button"
                variant="outline"
                disabled={isBusy || isDirty}
                onClick={() => test.mutate()}
              >
                {test.isPending && <IconLoader2 className="animate-spin" />}
                {t("externalLookup.test")}
              </Button>
            )}
            <Button
              type="submit"
              form={EXTERNAL_LOOKUP_FORM_ID}
              disabled={isBusy || !presetGuid}
            >
              {save.isPending && <IconLoader2 className="animate-spin" />}
              {t("externalLookup.save")}
            </Button>
          </>
        }
        footerClassName="flex-col-reverse md:flex-row"
      >
        <form
          id={EXTERNAL_LOOKUP_FORM_ID}
          className="flex flex-col gap-4 md:gap-2"
          onSubmit={form.handleSubmit((values) => save.mutate(values))}
        >
          <Field data-invalid={!!errors.url}>
            <FieldLabel htmlFor="external-lookup-url">
              {t("externalLookup.urlLabel")}
            </FieldLabel>
            <Input
              id="external-lookup-url"
              type="url"
              placeholder="https://shop.example.com/mault-lookup"
              autoFocus
              {...form.register("url")}
            />
            <FieldError errors={[errors.url]} />
          </Field>
          <Field data-invalid={!!errors.timeoutMs}>
            <FieldLabel htmlFor="external-lookup-timeout">
              {t("externalLookup.timeoutLabel")}
            </FieldLabel>
            <Input
              id="external-lookup-timeout"
              type="number"
              min={EXTERNAL_LOOKUP_TIMEOUT_MS_MIN}
              max={EXTERNAL_LOOKUP_TIMEOUT_MS_MAX}
              step={100}
              {...form.register("timeoutMs", { valueAsNumber: true })}
            />
            <p className="text-xs text-foreground/70">
              {t("externalLookup.timeoutHint")}
            </p>
            <FieldError errors={[errors.timeoutMs]} />
          </Field>
          <fieldset className="flex flex-col gap-2 md:gap-1.5">
            <legend className="text-control font-medium text-foreground">
              {t("externalLookup.fieldsLabel")}
            </legend>
            <p className="text-xs text-foreground/70">
              {t("externalLookup.fieldsHint")}
            </p>
            {fields.fields.map((row, index) => {
              const rowErrors = errors.fields?.[index];
              return (
                <div
                  key={row.id}
                  className="flex flex-col gap-1 rounded-lg bg-foreground/6 p-2"
                >
                  <div className="flex flex-wrap items-start gap-1.5">
                    <Input
                      aria-label={t("externalLookup.fieldKeyLabel")}
                      placeholder={t("externalLookup.fieldKeyPlaceholder")}
                      className="min-w-28 flex-1 bg-card font-mono"
                      autoCapitalize="none"
                      spellCheck={false}
                      aria-invalid={!!rowErrors?.key}
                      {...form.register(`fields.${index}.key`)}
                    />
                    <Input
                      aria-label={t("externalLookup.fieldNameLabel")}
                      placeholder={t("externalLookup.fieldNamePlaceholder")}
                      className="min-w-28 flex-1 bg-card"
                      aria-invalid={!!rowErrors?.label}
                      {...form.register(`fields.${index}.label`)}
                    />
                    <Controller
                      control={form.control}
                      name={`fields.${index}.type`}
                      render={({ field }) => (
                        <Select
                          value={field.value}
                          onValueChange={(value) =>
                            field.onChange(value as ExternalLookupFieldType)
                          }
                        >
                          <SelectTrigger
                            aria-label={t("externalLookup.fieldTypeLabel")}
                            className="min-w-24 bg-card"
                          >
                            <SelectValue>
                              {t(`externalLookup.types.${field.value}`)}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            {EXTERNAL_LOOKUP_FIELD_TYPES.map((type) => (
                              <SelectItem key={type} value={type}>
                                {t(`externalLookup.types.${type}`)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={t("externalLookup.removeField")}
                      disabled={fields.fields.length <= 1}
                      onClick={() => fields.remove(index)}
                      className="shrink-0"
                    >
                      <IconX />
                    </Button>
                  </div>
                  <FieldError errors={[rowErrors?.key, rowErrors?.label]} />
                </div>
              );
            })}
            <FieldError errors={[errors.fields?.root ?? errors.fields]} />
            <Button
              type="button"
              variant="outline"
              className="self-start"
              disabled={fields.fields.length >= EXTERNAL_LOOKUP_FIELDS_MAX}
              onClick={() => fields.append(EXTERNAL_LOOKUP_EMPTY_FIELD)}
            >
              <IconPlus />
              {t("externalLookup.addField")}
            </Button>
          </fieldset>
          <Callout>{t("externalLookup.howItWorks")}</Callout>
          {saved && (
            <Button
              type="button"
              variant="outline"
              className="self-start"
              disabled={isBusy}
              onClick={() => regenerateSecret.mutate()}
            >
              {t("externalLookup.newSecret")}
            </Button>
          )}
          <div role="status">
            {testResult &&
              (testResult.status === "ok" ? (
                <Callout
                  variant="success"
                  title={t("externalLookup.testOk")}
                >
                  {testFieldEntries.length === 0
                    ? t("externalLookup.testOkEmpty")
                    : testFieldEntries
                        .map(([key, value]) => `${key}: ${value}`)
                        .join(" · ")}
                </Callout>
              ) : (
                <Callout
                  variant="warning"
                  title={t("externalLookup.testFailed")}
                >
                  {testResult.error}
                </Callout>
              ))}
          </div>
        </form>
      </DynamicDialog>

      <DynamicDialog
        open={!!newSecret}
        onOpenChange={(isOpen) => {
          if (!isOpen) setNewSecret(null);
        }}
        dismissible={false}
        title={t("externalLookup.secretTitle")}
        description={t("externalLookup.secretDescription")}
        footer={
          <Button
            type="button"
            className="w-full"
            onClick={() => setNewSecret(null)}
          >
            {t("externalLookup.secretDone")}
          </Button>
        }
      >
        <div className="flex items-center gap-2 rounded-lg bg-foreground/6 p-2">
          <code className="flex-1 overflow-x-auto whitespace-nowrap text-sm">
            {newSecret}
          </code>
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={t("externalLookup.copySecret")}
            onClick={() => {
              if (!newSecret) return;
              void copyWithToast(
                newSecret,
                t("externalLookup.secretCopied"),
                t("externalLookup.copyFailed"),
              );
            }}
          >
            <IconCopy />
          </Button>
        </div>
      </DynamicDialog>
    </>
  );
}
