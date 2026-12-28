/** OpenAI switches gpt-4o and gpt-4.1 off on 14 January 2027 and names this model as the one to use instead. */
const REPLACEMENT = 'gpt-6-luna';

/**
 * The model part of a request to OpenAI. The project's settings file can still name a model that is switched off,
 * so an old name is replaced here. The new model thinks before it answers, and that thinking counts against
 * `max_output_tokens`. It is off, so every answer keeps the room it had.
 * @param {string} [name]
 * @returns {{ model: string, reasoning?: { effort: 'none' } }}
 */
export function writingModel(name) {
  const model = !name || /^gpt-4(o|\.1)/i.test(name) ? REPLACEMENT : name;
  return model === REPLACEMENT ? { model, reasoning: { effort: 'none' } } : { model };
}
