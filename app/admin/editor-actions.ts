import type { DraftWorkspace } from "./draft-session";
export type EditorSaveResult = { ok: boolean; workspace?: DraftWorkspace };
export type EditorActions = {
  validate: () => boolean;
  save: (workspace?: DraftWorkspace) => Promise<EditorSaveResult>;
  cancel: () => void;
  busy: boolean;
};
