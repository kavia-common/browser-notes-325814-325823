import React, { useEffect, useMemo, useRef, useState } from "react";
import "./App.css";
import {
  notesCreateEmpty,
  notesDerivePreview,
  notesStorageLoad,
  notesStorageSave,
  notesUpdateContent,
} from "./notesStorage";

/**
 * @typedef {import("./notesStorage").Note} Note
 */

/**
 * Small UI logger for flow traceability.
 * @param {"info"|"warn"|"error"} level
 * @param {string} op
 * @param {Record<string, unknown>} context
 */
function log(level, op, context) {
  // eslint-disable-next-line no-console
  console[level](`[NotesApp] ${op}`, context);
}

/**
 * Named reusable flow for notes app state operations.
 * Flow name: NotesAppFlow
 * Entrypoint: NotesAppFlow.run(...)
 *
 * Contract:
 * Inputs:
 *  - action: "init" | "create" | "select" | "delete" | "updateContent"
 *  - state: { notes: Note[], selectedId: string|null }
 *  - payload: varies by action
 * Outputs:
 *  - nextState: updated state
 *  - didPersist: boolean (whether localStorage was written)
 * Errors:
 *  - Throws only for unexpected internal errors; storage failures are surfaced via boundary try/catch.
 * Side effects:
 *  - None here (pure-ish); persistence is invoked by the boundary based on didPersist.
 */
const NotesAppFlow = {
  // PUBLIC_INTERFACE
  run(action, state, payload) {
    /** @type {{ nextState: { notes: Note[], selectedId: string|null }, didPersist: boolean }} */
    let result = { nextState: state, didPersist: false };

    switch (action) {
      case "init": {
        const { notes, selectedId } = payload;
        result = {
          nextState: {
            notes,
            selectedId: selectedId ?? (notes[0]?.id ?? null),
          },
          didPersist: false,
        };
        break;
      }

      case "create": {
        const created = notesCreateEmpty();
        const nextNotes = [created, ...state.notes].sort((a, b) => b.updatedAt - a.updatedAt);
        result = {
          nextState: { notes: nextNotes, selectedId: created.id },
          didPersist: true,
        };
        break;
      }

      case "select": {
        const { id } = payload;
        result = {
          nextState: { ...state, selectedId: id },
          didPersist: false,
        };
        break;
      }

      case "delete": {
        const { id } = payload;
        const nextNotes = state.notes.filter((n) => n.id !== id);

        const nextSelectedId =
          state.selectedId === id ? (nextNotes[0]?.id ?? null) : state.selectedId;

        result = {
          nextState: { notes: nextNotes, selectedId: nextSelectedId },
          didPersist: true,
        };
        break;
      }

      case "updateContent": {
        const { id, content } = payload;
        const existing = state.notes.find((n) => n.id === id);
        if (!existing) {
          // No-op; keep flow canonical and explicit.
          result = { nextState: state, didPersist: false };
          break;
        }
        const updated = notesUpdateContent(existing, content);
        const nextNotes = state.notes
          .map((n) => (n.id === id ? updated : n))
          .sort((a, b) => b.updatedAt - a.updatedAt);

        result = {
          nextState: { ...state, notes: nextNotes },
          didPersist: true,
        };
        break;
      }

      default: {
        // Defensive: enforce exhaustiveness without scattered conditionals.
        throw new Error(`Unknown NotesAppFlow action: ${String(action)}`);
      }
    }

    return result;
  },
};

function formatDateTime(ts) {
  try {
    return new Date(ts).toLocaleString();
  } catch {
    return "";
  }
}

// PUBLIC_INTERFACE
function App() {
  const [notesState, setNotesState] = useState(() => ({ notes: [], selectedId: null }));
  const [loadError, setLoadError] = useState(null);

  const selectedNote = useMemo(() => {
    return notesState.notes.find((n) => n.id === notesState.selectedId) ?? null;
  }, [notesState.notes, notesState.selectedId]);

  const editorRef = useRef(null);

  // Boundary: initial load from localStorage.
  useEffect(() => {
    log("info", "NotesAppFlow.init.start", {});
    const { notes, error } = notesStorageLoad();
    setLoadError(error);

    const init = NotesAppFlow.run("init", { notes: [], selectedId: null }, { notes });
    setNotesState(init.nextState);

    log("info", "NotesAppFlow.init.end", { count: notes.length, selectedId: init.nextState.selectedId });
  }, []);

  // Keep selected note visible / cursor-friendly on selection.
  useEffect(() => {
    if (editorRef.current) {
      editorRef.current.focus();
    }
  }, [notesState.selectedId]);

  function persistIfNeeded(flowResult) {
    if (!flowResult.didPersist) return;
    try {
      notesStorageSave(flowResult.nextState.notes);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      log("error", "persist.failed", { error: msg });
      setLoadError(`Failed to save notes to localStorage: ${msg}`);
    }
  }

  // PUBLIC_INTERFACE
  function handleCreateNote() {
    log("info", "NotesAppFlow.create.start", {});
    setNotesState((prev) => {
      const res = NotesAppFlow.run("create", prev, {});
      persistIfNeeded(res);
      log("info", "NotesAppFlow.create.end", { selectedId: res.nextState.selectedId, count: res.nextState.notes.length });
      return res.nextState;
    });
  }

  // PUBLIC_INTERFACE
  function handleSelectNote(id) {
    setNotesState((prev) => NotesAppFlow.run("select", prev, { id }).nextState);
  }

  // PUBLIC_INTERFACE
  function handleDeleteNote(id) {
    const note = notesState.notes.find((n) => n.id === id);
    const title = note?.title ?? "this note";
    // eslint-disable-next-line no-alert
    const ok = window.confirm(`Delete "${title}"? This cannot be undone.`);
    if (!ok) return;

    log("info", "NotesAppFlow.delete.start", { id });
    setNotesState((prev) => {
      const res = NotesAppFlow.run("delete", prev, { id });
      persistIfNeeded(res);
      log("info", "NotesAppFlow.delete.end", { id, count: res.nextState.notes.length, selectedId: res.nextState.selectedId });
      return res.nextState;
    });
  }

  // PUBLIC_INTERFACE
  function handleEditorChange(e) {
    const value = e.target.value;
    if (!notesState.selectedId) return;

    setNotesState((prev) => {
      const res = NotesAppFlow.run("updateContent", prev, { id: prev.selectedId, content: value });
      persistIfNeeded(res);
      return res.nextState;
    });
  }

  return (
    <div className="AppShell">
      <header className="TopBar">
        <div className="Brand">
          <div className="BrandMark" aria-hidden="true" />
          <div className="BrandText">
            <div className="BrandTitle">Notes</div>
            <div className="BrandSubtitle">Local, fast, private (stored in your browser)</div>
          </div>
        </div>

        <div className="TopBarActions">
          <button className="Button ButtonPrimary" onClick={handleCreateNote} type="button">
            New note
          </button>
        </div>
      </header>

      {loadError ? (
        <div className="Banner BannerWarn" role="status">
          <div className="BannerTitle">Storage notice</div>
          <div className="BannerBody">{loadError}</div>
        </div>
      ) : null}

      <main className="MainLayout">
        <aside className="Sidebar" aria-label="Notes list">
          <div className="SidebarHeader">
            <div className="SidebarTitle">Your notes</div>
            <div className="SidebarMeta">{notesState.notes.length} total</div>
          </div>

          <div className="NotesList" role="list">
            {notesState.notes.length === 0 ? (
              <div className="EmptyState">
                <div className="EmptyTitle">No notes yet</div>
                <div className="EmptyBody">Create your first note to get started.</div>
                <button className="Button ButtonPrimary" onClick={handleCreateNote} type="button">
                  Create a note
                </button>
              </div>
            ) : (
              notesState.notes.map((n) => {
                const isActive = n.id === notesState.selectedId;
                const preview = notesDerivePreview(n.content);

                return (
                  <div
                    key={n.id}
                    className={`NoteCard ${isActive ? "NoteCardActive" : ""}`}
                    role="listitem"
                    tabIndex={0}
                    onClick={() => handleSelectNote(n.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") handleSelectNote(n.id);
                    }}
                    aria-label={`Open note ${n.title}`}
                  >
                    <div className="NoteCardTop">
                      <div className="NoteCardTitle">{n.title}</div>
                      <button
                        className="IconButton"
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteNote(n.id);
                        }}
                        aria-label={`Delete note ${n.title}`}
                        title="Delete"
                      >
                        <span aria-hidden="true">🗑️</span>
                      </button>
                    </div>
                    <div className="NoteCardPreview">{preview || "—"}</div>
                    <div className="NoteCardMeta">Updated {formatDateTime(n.updatedAt)}</div>
                  </div>
                );
              })
            )}
          </div>
        </aside>

        <section className="Editor" aria-label="Note editor">
          {selectedNote ? (
            <>
              <div className="EditorHeader">
                <div className="EditorTitleBlock">
                  <div className="EditorTitle">{selectedNote.title}</div>
                  <div className="EditorMeta">
                    Created {formatDateTime(selectedNote.createdAt)} • Updated {formatDateTime(selectedNote.updatedAt)}
                  </div>
                </div>
                <div className="EditorActions">
                  <button
                    className="Button ButtonDanger"
                    type="button"
                    onClick={() => handleDeleteNote(selectedNote.id)}
                  >
                    Delete
                  </button>
                </div>
              </div>

              <label className="EditorLabel" htmlFor="noteEditor">
                Content
              </label>
              <textarea
                id="noteEditor"
                ref={editorRef}
                className="EditorTextarea"
                value={selectedNote.content}
                onChange={handleEditorChange}
                placeholder="Write your note here..."
                spellCheck
              />
              <div className="EditorHint">Tip: The note title is taken from the first non-empty line.</div>
            </>
          ) : (
            <div className="EmptyEditor">
              <div className="EmptyTitle">Select a note</div>
              <div className="EmptyBody">Choose a note from the list, or create a new one.</div>
              <button className="Button ButtonPrimary" onClick={handleCreateNote} type="button">
                New note
              </button>
            </div>
          )}
        </section>
      </main>

      <footer className="Footer">
        <span>Stored locally in your browser via localStorage.</span>
      </footer>
    </div>
  );
}

export default App;
