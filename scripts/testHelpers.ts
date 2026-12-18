import { codeRegistry, unmappedCheck, validateDotcareCode } from "../src/domain/engine/mapping";
import type { Setup } from "../src/domain/types";

export const buildCodeRegistryForTest = (s: Setup) => codeRegistry(s, { bu: (id) => id });
export { unmappedCheck, validateDotcareCode };
