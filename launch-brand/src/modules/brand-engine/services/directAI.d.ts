export type DirectAIOptions = {
  signal?: AbortSignal | undefined;
  workspacePages?: Array<{ pageId: string; parameters: Record<string, unknown>; revision?: string }> | undefined;
};
export function invokeDirectAI(name: string, input: unknown, options?: DirectAIOptions): Promise<unknown>;
