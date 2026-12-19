import React, { useEffect, useMemo, useState } from 'react';
import { Check, Loader2, RotateCcw, Save, SlidersHorizontal } from 'lucide-react';
import type { PluginSettingField } from '../../core/plugins/manifest';
import { useI18n, type ResolvedLocale } from '../../i18n';

export interface PluginSettingsFormProps {
  pluginId: string;
  schema: readonly PluginSettingField[];
  value: Record<string, unknown>;
  isDark: boolean;
  disabled?: boolean;
  onSave: (nextConfig: Record<string, unknown>) => Promise<boolean> | boolean;
}

/**
 * Resolves a localized string from an optional i18n map using exact locale match,
 * base language prefix fallback, and finally the canonical default text.
 */
export function resolveLocalizedFieldText(
  fallback: string,
  i18nMap: Record<string, string> | undefined,
  locale: ResolvedLocale | string
): string {
  if (!i18nMap) return fallback;
  if (typeof i18nMap[locale] === 'string' && i18nMap[locale].trim()) {
    return i18nMap[locale].trim();
  }
  const lower = locale.toLowerCase();
  for (const [k, v] of Object.entries(i18nMap)) {
    if (k.toLowerCase() === lower && typeof v === 'string' && v.trim()) {
      return v.trim();
    }
  }
  const baseLang = lower.split('-')[0];
  if (baseLang) {
    for (const [k, v] of Object.entries(i18nMap)) {
      if (k.toLowerCase() === baseLang && typeof v === 'string' && v.trim()) {
        return v.trim();
      }
    }
  }
  return fallback;
}

/**
 * Builds the default configuration record from a plugin's declarative settingsSchema.
 */
export function buildDefaultPluginConfig(
  schema: readonly PluginSettingField[]
): Record<string, unknown> {
  const defaults: Record<string, unknown> = {};
  for (const field of schema) {
    if (field.default !== undefined) {
      defaults[field.key] = field.default;
      continue;
    }
    switch (field.type) {
      case 'boolean':
        defaults[field.key] = false;
        break;
      case 'string':
        defaults[field.key] = '';
        break;
      case 'number':
        defaults[field.key] = field.min ?? 0;
        break;
      case 'select':
        defaults[field.key] = field.options[0]?.value ?? '';
        break;
    }
  }
  return defaults;
}

export interface PluginConfigDraftValidation {
  ok: boolean;
  config: Record<string, unknown>;
  errors: Record<string, { code: 'number' | 'min' | 'max' | 'maxLength'; limit?: number }>;
}

/**
 * Validates and coerces draft form values against the manifest settingsSchema.
 */
export function validatePluginConfigDraft(
  schema: readonly PluginSettingField[],
  draft: Record<string, unknown>
): PluginConfigDraftValidation {
  const config: Record<string, unknown> = {};
  const errors: Record<string, { code: 'number' | 'min' | 'max' | 'maxLength'; limit?: number }> =
    {};

  for (const field of schema) {
    const raw = draft[field.key];
    switch (field.type) {
      case 'boolean': {
        config[field.key] = Boolean(raw);
        break;
      }
      case 'string': {
        const str = typeof raw === 'string' ? raw : raw == null ? '' : String(raw);
        if (field.maxLength !== undefined && str.length > field.maxLength) {
          errors[field.key] = { code: 'maxLength', limit: field.maxLength };
        } else {
          config[field.key] = str;
        }
        break;
      }
      case 'number': {
        const num =
          typeof raw === 'number'
            ? raw
            : typeof raw === 'string' && raw.trim() !== ''
              ? Number(raw)
              : Number.NaN;
        if (!Number.isFinite(num)) {
          errors[field.key] = { code: 'number' };
        } else if (field.min !== undefined && num < field.min) {
          errors[field.key] = { code: 'min', limit: field.min };
        } else if (field.max !== undefined && num > field.max) {
          errors[field.key] = { code: 'max', limit: field.max };
        } else {
          config[field.key] = num;
        }
        break;
      }
      case 'select': {
        const str = typeof raw === 'string' ? raw : '';
        const matched = field.options.some((opt) => opt.value === str);
        config[field.key] = matched ? str : (field.default ?? field.options[0]?.value ?? '');
        break;
      }
    }
  }

  return {
    ok: Object.keys(errors).length === 0,
    config,
    errors,
  };
}

function buildInitialDraft(
  schema: readonly PluginSettingField[],
  value: Record<string, unknown>
): Record<string, unknown> {
  const defaults = buildDefaultPluginConfig(schema);
  const next: Record<string, unknown> = { ...defaults };
  for (const field of schema) {
    if (value[field.key] !== undefined) {
      next[field.key] = value[field.key];
    }
  }
  return next;
}

export const PluginSettingsForm: React.FC<PluginSettingsFormProps> = ({
  pluginId,
  schema,
  value,
  isDark,
  disabled = false,
  onSave,
}) => {
  const { t, locale } = useI18n();
  const [draft, setDraft] = useState<Record<string, unknown>>(() =>
    buildInitialDraft(schema, value)
  );
  const [saving, setSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);

  const baselineSignature = useMemo(
    () => JSON.stringify(buildInitialDraft(schema, value)),
    [schema, value]
  );

  useEffect(() => {
    setDraft(buildInitialDraft(schema, value));
    setJustSaved(false);
  }, [pluginId, baselineSignature, schema, value]);

  const validation = useMemo(() => validatePluginConfigDraft(schema, draft), [schema, draft]);

  const isDirty = useMemo(() => {
    const currentSig = JSON.stringify(
      Object.fromEntries(schema.map((f) => [f.key, draft[f.key]]))
    );
    const baseObj = buildInitialDraft(schema, value);
    const baseSig = JSON.stringify(Object.fromEntries(schema.map((f) => [f.key, baseObj[f.key]])));
    return currentSig !== baseSig;
  }, [draft, schema, value]);

  if (schema.length === 0) {
    return (
      <div
        className={`rounded-lg border px-3 py-2.5 text-xs opacity-70 ${
          isDark ? 'border-slate-800 bg-slate-950/50' : 'border-slate-200 bg-slate-50'
        }`}
        data-plugin-settings-empty={pluginId}
      >
        {t('settings.plugins.form.empty')}
      </div>
    );
  }

  const inputCls = isDark
    ? 'border-slate-700 bg-slate-900 text-slate-100 placeholder:text-slate-500 focus:border-indigo-500'
    : 'border-slate-200 bg-white text-slate-800 placeholder:text-slate-400 focus:border-indigo-500';

  const rowDividerCls = isDark ? 'border-slate-800/80' : 'border-slate-200/80';

  const handleFieldChange = (key: string, nextVal: unknown) => {
    setDraft((prev) => ({ ...prev, [key]: nextVal }));
    setJustSaved(false);
  };

  const handleResetDefaults = () => {
    setDraft(buildDefaultPluginConfig(schema));
    setJustSaved(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validation.ok || disabled || saving) return;
    setSaving(true);
    try {
      const ok = await onSave(validation.config);
      if (ok) {
        setJustSaved(true);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={(e) => {
        void handleSubmit(e);
      }}
      data-plugin-settings-form={pluginId}
      className={`rounded-xl border p-3.5 ${
        isDark ? 'border-slate-800 bg-slate-950/60' : 'border-slate-200/90 bg-slate-50/75'
      }`}
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold">
          <SlidersHorizontal className="h-3.5 w-3.5 text-indigo-500" />
          <span>{t('settings.plugins.form.title')}</span>
          {isDirty && (
            <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-600 dark:text-amber-400">
              {t('settings.plugins.form.unsavedBadge')}
            </span>
          )}
          {justSaved && !isDirty && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
              <Check className="h-2.5 w-2.5" />
              <span>{t('settings.plugins.form.savedBadge')}</span>
            </span>
          )}
        </div>
        <button
          type="button"
          disabled={disabled || saving}
          onClick={handleResetDefaults}
          data-plugin-settings-reset={pluginId}
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium opacity-75 transition hover:bg-slate-500/15 hover:opacity-100 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <RotateCcw className="h-3 w-3" />
          <span>{t('settings.plugins.form.resetDefaultsBtn')}</span>
        </button>
      </div>

      <div className={`divide-y ${rowDividerCls}`}>
        {schema.map((field) => {
          const label = resolveLocalizedFieldText(field.label, field.labelI18n, locale);
          const description = field.description
            ? resolveLocalizedFieldText(field.description, field.descriptionI18n, locale)
            : undefined;
          const fieldErr = validation.errors[field.key];
          const fieldId = `jb-plugin-${pluginId}-field-${field.key}`;

          let errMsg: string | null = null;
          if (fieldErr) {
            if (fieldErr.code === 'number') {
              errMsg = t('settings.plugins.form.errorNumber');
            } else if (fieldErr.code === 'min') {
              errMsg = t('settings.plugins.form.errorMin', { min: String(fieldErr.limit ?? 0) });
            } else if (fieldErr.code === 'max') {
              errMsg = t('settings.plugins.form.errorMax', { max: String(fieldErr.limit ?? 0) });
            } else if (fieldErr.code === 'maxLength') {
              errMsg = t('settings.plugins.form.errorMaxLength', {
                max: String(fieldErr.limit ?? 0),
              });
            }
          }

          if (field.type === 'boolean') {
            const checked = Boolean(draft[field.key]);
            return (
              <div
                key={field.key}
                className="flex items-center justify-between gap-4 py-2.5 first:pt-0 last:pb-0"
                data-plugin-field={field.key}
              >
                <div className="min-w-0 flex-1">
                  <label htmlFor={fieldId} className="block text-xs font-medium">
                    {label}
                  </label>
                  {description && <p className="mt-0.5 text-[11px] opacity-65">{description}</p>}
                </div>
                <button
                  id={fieldId}
                  type="button"
                  role="switch"
                  aria-checked={checked}
                  aria-label={label}
                  disabled={disabled || saving}
                  onClick={() => handleFieldChange(field.key, !checked)}
                  className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50 ${
                    checked ? 'bg-indigo-600' : 'bg-slate-400/40 dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition-transform duration-150 ${
                      checked ? 'translate-x-[18px]' : 'translate-x-[3px]'
                    }`}
                  />
                </button>
              </div>
            );
          }

          return (
            <div
              key={field.key}
              className="flex flex-col gap-1.5 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
              data-plugin-field={field.key}
            >
              <div className="min-w-0 flex-1">
                <label htmlFor={fieldId} className="block text-xs font-medium">
                  {label}
                </label>
                {description && <p className="mt-0.5 text-[11px] opacity-65">{description}</p>}
                {errMsg && (
                  <p className="mt-0.5 text-[11px] font-medium text-rose-500" role="alert">
                    {errMsg}
                  </p>
                )}
              </div>

              <div className="w-full shrink-0 sm:w-52">
                {field.type === 'string' && (
                  <input
                    id={fieldId}
                    type="text"
                    disabled={disabled || saving}
                    value={typeof draft[field.key] === 'string' ? (draft[field.key] as string) : ''}
                    placeholder={field.placeholder ?? ''}
                    maxLength={field.maxLength}
                    onChange={(e) => handleFieldChange(field.key, e.target.value)}
                    className={`w-full rounded-lg border px-2.5 py-1.5 text-xs outline-none transition ${inputCls}`}
                  />
                )}

                {field.type === 'number' && (
                  <input
                    id={fieldId}
                    type="number"
                    disabled={disabled || saving}
                    min={field.min}
                    max={field.max}
                    step={field.step ?? 'any'}
                    value={
                      draft[field.key] === undefined || draft[field.key] === null
                        ? ''
                        : String(draft[field.key])
                    }
                    onChange={(e) => handleFieldChange(field.key, e.target.value)}
                    className={`w-full rounded-lg border px-2.5 py-1.5 text-xs outline-none transition ${inputCls}`}
                  />
                )}

                {field.type === 'select' && (
                  <select
                    id={fieldId}
                    disabled={disabled || saving}
                    value={
                      typeof draft[field.key] === 'string'
                        ? (draft[field.key] as string)
                        : (field.default ?? field.options[0]?.value ?? '')
                    }
                    onChange={(e) => handleFieldChange(field.key, e.target.value)}
                    className={`w-full rounded-lg border px-2.5 py-1.5 text-xs outline-none transition ${inputCls}`}
                  >
                    {field.options.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {resolveLocalizedFieldText(opt.label, opt.labelI18n, locale)}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className={`mt-3 flex items-center justify-end gap-2 border-t pt-2.5 ${rowDividerCls}`}>
        <button
          type="submit"
          disabled={disabled || saving || !isDirty || !validation.ok}
          data-plugin-settings-save={pluginId}
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-45"
        >
          {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
          <span>
            {saving ? t('settings.plugins.form.savingBtn') : t('settings.plugins.form.saveBtn')}
          </span>
        </button>
      </div>
    </form>
  );
};
