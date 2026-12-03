export type DirectAIOptions = {
  signal?: AbortSignal | undefined;
  workspacePages?: Array<{ pageId: string; parameters: Record<string, unknown>; revision?: string }> | undefined;
  onImmediateResult?: ((partial: {
    suggestions: unknown[];
    promptVersion: string;
    inputFingerprint: string;
  }) => void) | undefined;
};
export function invokeDirectAI(name: string, input: unknown, options?: DirectAIOptions): Promise<unknown>;
