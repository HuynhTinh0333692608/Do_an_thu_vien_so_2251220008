import { createContext, useContext } from "react";

export const LibraryContext = createContext(null);

export function useLibrary() {
  const ctx = useContext(LibraryContext);
  if (!ctx) throw new Error("useLibrary phải được dùng bên trong <LibraryProvider>");
  return ctx;
}
