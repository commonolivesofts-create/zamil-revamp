/// <reference types="vite/client" />

/** A Lucide 0.468 SVG node: [tag, attributes, children]. */
type LucideNode = [string, Record<string, string | number>, LucideNode[]?];

interface ImportMetaEnv {
  readonly VITE_ZAMIL_LOGIN_URL?: string;
}
