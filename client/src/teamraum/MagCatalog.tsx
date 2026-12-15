import { createContext, useContext, type ReactNode } from "react";
import { findMagTopic, type MagTopic } from "@shared/mag";
import { useApp } from "./store";

/**
 * The workspace's own MAG points. The standard catalogue is fixed in the program; own points live
 * in the manager's workspace and reach employees with each conversation, so both sides use this.
 */
const MagCatalogContext = createContext<readonly MagTopic[]>([]);

export function MagCatalogProvider({
  custom,
  children,
}: {
  custom: readonly MagTopic[] | undefined;
  children: ReactNode;
}) {
  return (
    <MagCatalogContext.Provider value={custom ?? []}>
      {children}
    </MagCatalogContext.Provider>
  );
}
/** Supplies the manager's own points to everything inside the workspace. */
export function WorkspaceMagCatalog({ children }: { children: ReactNode }) {
  const { workspace } = useApp();
  return (
    <MagCatalogProvider custom={workspace.magTemplate?.custom}>
      {children}
    </MagCatalogProvider>
  );
}
export const useMagCustom = () => useContext(MagCatalogContext);
/** A point by id: standard, or one of the workspace's own. */
export const useMagTopic = (id: string | undefined) =>
  findMagTopic(id, useContext(MagCatalogContext));
