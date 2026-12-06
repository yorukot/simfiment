import { createContext, useContext } from "react";

export type ShellActions = {
  /** Opens the record-transaction dialog. */
  openEntry: () => void;
  /** Opens the ⌘K command menu. */
  openCommand: () => void;
  readOnly: boolean;
};

const noop = () => {};

export const ShellContext = createContext<ShellActions>({
  openEntry: noop,
  openCommand: noop,
  readOnly: true,
});

export function useShell() {
  return useContext(ShellContext);
}
