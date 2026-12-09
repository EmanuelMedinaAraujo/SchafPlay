import { useRef, useState } from "react";
import { Language } from "../types";
import { translations } from "../lib/i18n";
import { AVATAR_PRESETS, presetValue, resolveAvatarSrc } from "../lib/avatars";
import { fileToAvatarDataUrl } from "../lib/image";
import { CheckIcon, ImagePlusIcon, TrashIcon } from "./icons";

interface AvatarPickerProps {
  /** The selected avatar value (see `lib/avatars.ts`). */
  value: string;
  onChange: (value: string) => void;
  /** The uploaded picture as a data URL, or "" when there is none (#104). */
  customImage: string;
  onCustomImageChange: (value: string) => void;
  language: Language;
}

interface Choice {
  key: string;
  value: string;
  src: string;
  label: string;
}

/** Preset ids are the characters' names: "resi" → "Resi". */
const presetLabel = (id: string) => id.charAt(0).toUpperCase() + id.slice(1);

/**
 * Profile-picture chooser (#14, #104): one row of round tiles (the default
 * portrait, the presets, the uploaded picture if any) with exactly one of
 * them selected, followed by an upload tile that always looks the same.
 */
export default function AvatarPicker({ value, onChange, customImage, onCustomImageChange, language }: AvatarPickerProps) {
  const t = translations[language];
  const fileRef = useRef<HTMLInputElement>(null);
  const uploadRef = useRef<HTMLButtonElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const choices: Choice[] = [
    { key: "default", value: "", src: resolveAvatarSrc("", true), label: t.avatarDefault },
    ...AVATAR_PRESETS.map((preset) => ({ key: preset.id, value: presetValue(preset.id), src: preset.src, label: presetLabel(preset.id) })),
  ];
  if (customImage) choices.push({ key: "custom", value: customImage, src: customImage, label: t.avatarCustom });

  // A value no tile matches (a since-removed preset) shows as the default
  // portrait, so the default tile is the selected one then.
  const selectedKey = choices.find((choice) => choice.value === value)?.key ?? "default";

  async function onFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Allow re-picking the same file next time.
    event.target.value = "";
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      const dataUrl = await fileToAvatarDataUrl(file);
      // Selection first: if storage then refuses the second write (quota),
      // the next load rebuilds the slot from the selection (`loadSettings`),
      // keeping the new picture rather than reverting to the old one.
      onChange(dataUrl);
      onCustomImageChange(dataUrl);
    } catch {
      setError(t.avatarUploadFailed);
    } finally {
      setBusy(false);
    }
  }

  function onDelete() {
    setError(null);
    if (value === customImage) onChange("");
    onCustomImageChange("");
    // The delete button unmounts; keep keyboard focus in the picker.
    uploadRef.current?.focus();
  }

  return (
    <div className="avatar-picker">
      <div className="avatar-picker-choices" role="radiogroup" aria-label={t.avatarChoose}>
        {choices.map((choice) => {
          const selected = choice.key === selectedKey;
          return (
            <button
              key={choice.key}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={choice.label}
              data-avatar={choice.key}
              className={`avatar-option ${selected ? "selected" : ""}`}
              onClick={() => {
                setError(null);
                onChange(choice.value);
              }}
            >
              <img src={choice.src} alt="" />
              {selected && (
                <span className="avatar-option-check">
                  <CheckIcon size={14} />
                </span>
              )}
            </button>
          );
        })}

        <button
          ref={uploadRef}
          type="button"
          className="avatar-option avatar-upload"
          aria-label={t.avatarUpload}
          title={t.avatarUpload}
          disabled={busy}
          onClick={() => fileRef.current?.click()}
        >
          <ImagePlusIcon size={22} />
        </button>

        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="avatar-file-input"
          onChange={onFile}
        />
      </div>

      {customImage && (
        <button type="button" className="text-button avatar-delete" onClick={onDelete}>
          <TrashIcon size={14} />
          {t.avatarDelete}
        </button>
      )}

      {error && <p className="error-message muted avatar-picker-error">{error}</p>}
    </div>
  );
}
