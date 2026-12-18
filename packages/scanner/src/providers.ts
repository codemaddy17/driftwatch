import type { Provider } from "./types.ts";

export const stripe: Provider = { id: "stripe", packages: ["stripe"] };

export const defaultProviders: readonly Provider[] = [stripe];
