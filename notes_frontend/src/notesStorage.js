const STORAGE_KEY = "browser_notes_v1";

/**
 * @typedef {Object} Note
 * @property {string} id - Stable unique identifier.
 * @property {string} title - Derived title (first line or fallback).
 * @property {string} content - Full note content.
 * @property {number} updatedAt - Epoch ms timestamp.
 * @property {number} createdAt - Epoch ms timestamp.
 */

/**
 * @typedef {Object} NotesLoadResult
 * @property {Note[]} notes
 * @property {string|null} error - Error message if load failed (non-throwing), else null.
 */

/**
 * Create a short, deterministic preview from note content.
 * Keeps the UI logic consistent in one place.
 * @param {string} content
 * @returns {{ title: string, preview: string }}
 */
function deriveTitleAndPreview(content) {
  const normalized = (content ?? "").replace(/\r\n/g, "\n");
  const lines = normalized.split("\n");
  const firstNonEmpty = lines.find((l) => l.trim().length > 0) ?? "";
  const title = firstNonEmpty.trim().slice(0, 60) || "Untitled note";

  const preview = normalized
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);

  return { title, preview };
}

/**
 * Best-effort parse of notes from localStorage.
 * Returns empty array when nothing exists; returns error string on parse/shape issues.
 * @param {unknown} raw
 * @returns {NotesLoadResult}
 */
function parseNotesPayload(raw) {
  if (raw == null || raw === "") {
    return { notes: [], error: null };
  }

  try {
    const parsed = JSON.parse(String(raw));
    if (!Array.isArray(parsed)) {
      return { notes: [], error: "Stored notes payload is not an array." };
    }

    /** @type {Note[]} */
    const notes = parsed
      .filter(Boolean)
      .map((n) => {
        const id = typeof n.id === "string" ? n.id : "";
        const content = typeof n.content === "string" ? n.content : "";
        const createdAt = typeof n.createdAt === "number" ? n.createdAt : Date.now();
        const updatedAt = typeof n.updatedAt === "number" ? n.updatedAt : createdAt;
        const { title } = deriveTitleAndPreview(content);

        return {
          id: id || `note_${createdAt}_${Math.random().toString(16).slice(2)}`,
          title,
          content,
          createdAt,
          updatedAt,
        };
      });

    // Invariant: updatedAt desc for consistent display.
    notes.sort((a, b) => b.updatedAt - a.updatedAt);
    return { notes, error: null };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { notes: [], error: `Failed to parse notes from localStorage: ${msg}` };
  }
}

/**
 * Serialize notes to the localStorage payload shape.
 * @param {Note[]} notes
 * @returns {string}
 */
function serializeNotesPayload(notes) {
  // Keep storage stable and future-friendly by persisting a minimal, explicit shape.
  return JSON.stringify(
    (notes ?? []).map((n) => ({
      id: n.id,
      content: n.content,
      createdAt: n.createdAt,
      updatedAt: n.updatedAt,
    }))
  );
}

/**
 * Lightweight logging helper; can be grepped by flow name.
 * @param {"info"|"warn"|"error"} level
 * @param {string} op
 * @param {Record<string, unknown>} context
 */
function log(level, op, context) {
  // eslint-disable-next-line no-console
  console[level](`[NotesStorage] ${op}`, context);
}

// PUBLIC_INTERFACE
export function notesStorageLoad() {
  /** @type {NotesLoadResult} */
  const result = parseNotesPayload(window.localStorage.getItem(STORAGE_KEY));
  if (result.error) {
    log("warn", "notesStorageLoad.failed", { error: result.error, storageKey: STORAGE_KEY });
  } else {
    log("info", "notesStorageLoad.ok", { count: result.notes.length, storageKey: STORAGE_KEY });
  }
  return result;
}

// PUBLIC_INTERFACE
export function notesStorageSave(notes) {
  /**
   * Contract:
   * Inputs: array of Note-like objects.
   * Output: void
   * Errors: throws only if localStorage write fails (quota / blocked).
   * Side effects: writes STORAGE_KEY.
   */
  const payload = serializeNotesPayload(notes);
  window.localStorage.setItem(STORAGE_KEY, payload);
  log("info", "notesStorageSave.ok", { count: (notes ?? []).length, bytes: payload.length });
}

// PUBLIC_INTERFACE
export function notesCreateEmpty() {
  /**
   * Contract:
   * Output: Note with empty content and initialized timestamps.
   */
  const now = Date.now();
  /** @type {Note} */
  const note = {
    id: `note_${now}_${Math.random().toString(16).slice(2)}`,
    title: "Untitled note",
    content: "",
    createdAt: now,
    updatedAt: now,
  };
  return note;
}

// PUBLIC_INTERFACE
export function notesUpdateContent(note, newContent) {
  /**
   * Contract:
   * Inputs: existing Note, newContent string
   * Output: updated Note (new object)
   * Invariants: updatedAt is set to now; title derived from content.
   */
  const now = Date.now();
  const { title } = deriveTitleAndPreview(newContent);
  return {
    ...note,
    title,
    content: newContent,
    updatedAt: now,
  };
}

// PUBLIC_INTERFACE
export function notesDerivePreview(content) {
  /** Public UI helper so list + search-like views stay consistent. */
  return deriveTitleAndPreview(content).preview;
}
