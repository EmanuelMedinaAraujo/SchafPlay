import { useCallback, useState } from "react";
import { Language } from "../types";

/** The three ways to start a session from the home screen. */
export type GameMode = "host" | "join" | "solo";

/** List lengths offered on the home screen / settings, in rounds. */
export const ROUND_OPTIONS = [4, 8, 12] as const;

/**
 * Every persisted local-device preference (#44). Small scalars only, in
 * synchronous storage so the right value is on screen at first paint.
 */
export interface Settings {
  language: Language;
  playerName: string;
  /** Own profile picture (#14); see `lib/avatars.ts`. Synced to the other human. */
  avatar: string;
  /**
   * The uploaded picture (#104), kept apart from `avatar` so picking a preset
   * does not lose it. `avatar` holds a copy of it while it is the selection.
   */
  customAvatar: string;
  totalRounds: number;
  disableLaufende: boolean;
  /** House rule #11. The HOST's setting governs a game. */
  enableRamsch: boolean;
  /** House rule #57. The HOST's setting governs a game. */
  enableStoss: boolean;
}

const DEFAULT_SETTINGS: Settings = {
  language: "de",
  playerName: "Bazi",
  avatar: "",
  customAvatar: "",
  totalRounds: 8,
  disableLaufende: false,
  enableRamsch: false,
  enableStoss: true,
};

/**
 * Per-field `localStorage` key plus tolerant parse/serialize. Add a new
 * preference here, never hand-rolled in a component (#37). Keys match the
 * historical `schafplay.*` names so stored preferences keep working.
 */
interface FieldCodec<T> {
  key: string;
  parse(raw: string): T;
  serialize(value: T): string;
}

const identity = (value: string) => value;

const CODECS: { [K in keyof Settings]: FieldCodec<Settings[K]> } = {
  language: {
    key: "schafplay.language",
    parse: (raw) => (raw === "en" ? "en" : "de"),
    serialize: identity,
  },
  playerName: {
    key: "schafplay.name",
    parse: (raw) => raw || DEFAULT_SETTINGS.playerName,
    serialize: identity,
  },
  avatar: {
    key: "schafplay.avatar",
    parse: identity,
    serialize: identity,
  },
  customAvatar: {
    key: "schafplay.customAvatar",
    // Only an uploaded picture belongs here, never a preset reference.
    parse: (raw) => (raw.startsWith("data:") ? raw : ""),
    serialize: identity,
  },
  totalRounds: {
    key: "schafplay.totalRounds",
    parse: (raw) => {
      const n = Number(raw);
      return (ROUND_OPTIONS as readonly number[]).includes(n) ? n : DEFAULT_SETTINGS.totalRounds;
    },
    serialize: String,
  },
  disableLaufende: {
    key: "schafplay.disableLaufende",
    parse: (raw) => raw === "true",
    serialize: String,
  },
  enableRamsch: {
    key: "schafplay.enableRamsch",
    parse: (raw) => raw === "true",
    serialize: String,
  },
  enableStoss: {
    key: "schafplay.enableStoss",
    // Defaults to enabled; only an explicit "false" turns it off.
    parse: (raw) => raw !== "false",
    serialize: String,
  },
};

const KEYS = Object.keys(CODECS) as Array<keyof Settings>;

/** Total: always a full `Settings`, defaulting any missing or unparseable field. */
function loadSettings(): Settings {
  const result = { ...DEFAULT_SETTINGS };
  for (const key of KEYS) {
    try {
      const raw = localStorage.getItem(CODECS[key].key);
      if (raw !== null) {
        // Each codec's parse is typed to its own field; the map ties them
        // together but TS can't track the per-key correlation in this loop.
        (result[key] as Settings[typeof key]) = CODECS[key].parse(raw) as Settings[typeof key];
      }
    } catch {
      // Storage unavailable or a single bad value — keep the default.
    }
  }
  // Before #104 an upload lived only in `avatar`; give it its own slot so it
  // stays in the picker after another picture is chosen. Also repairs a
  // mismatch (two tabs uploading different pictures): the selected upload wins.
  if (result.avatar.startsWith("data:") && result.avatar !== result.customAvatar) {
    result.customAvatar = result.avatar;
    saveSetting("customAvatar", result.avatar);
  }
  return result;
}

function saveSetting<K extends keyof Settings>(key: K, value: Settings[K]): void {
  try {
    const serialized = CODECS[key].serialize(value);
    // An emptied value is removed, not kept as "" — deleting an uploaded
    // picture must really delete it (#104). Every codec reads a missing key
    // and "" the same way.
    if (serialized === "") localStorage.removeItem(CODECS[key].key);
    else localStorage.setItem(CODECS[key].key, serialized);
  } catch {
    // Storage unavailable (private mode, quota) — the change just won't survive.
  }
}

/** Seeds state synchronously from `localStorage` (no flash) and writes through. */
export function useSettings() {
  const [settings, setSettings] = useState<Settings>(loadSettings);

  const update = useCallback(<K extends keyof Settings>(key: K, value: Settings[K]) => {
    setSettings((prev) => (prev[key] === value ? prev : { ...prev, [key]: value }));
    saveSetting(key, value);
  }, []);

  return [settings, update] as const;
}
