export type AnswerRule = {
  questionId: string;
  label: string;
  op: 'gte' | 'lte' | 'gt' | 'lt' | 'equals' | 'not_equals' | 'contains' | 'in' | 'is_set';
  value?: string | number;
  values?: (string | number)[];
  required?: boolean;
};
export type AnswerRules = { questions: AnswerRule[]; match: 'all' | 'any' | 'at_least'; count?: number };
export type AutomationResult = { passed: boolean; matched: number; total: number; evaluatedAt: string };
export type CalendarAutomation = {
  enabled: boolean;
  rules: AnswerRules;
  onPass: { flowId: string | null };
  onFail: { booking: 'block' | 'pending'; flowId: string | null };
};
export function validAnswerRules(value: unknown): value is AnswerRules;
export function evaluateAnswerRules(rules: unknown, booking: unknown): Omit<AutomationResult, 'evaluatedAt'>;
export function stripCalendarAutomation<T>(value: T): T;
