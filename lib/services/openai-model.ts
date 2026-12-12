/** Both Food4Thought adapters used to default to GPT-4.1 mini. Some hosts also pin it. */
export const FOOD_MODEL = "gpt-6-luna";

export function foodModelOptions(configured?: string) {
  const model = configured?.trim();
  if (!model || model === FOOD_MODEL || model === "gpt-4.1-mini" || model === "gpt-4.1-mini-2025-04-14") {
    // Preserve the short, non-reasoning requests used by the time-limited scan pipeline.
    return { model: FOOD_MODEL, reasoning: { effort: "none" } };
  }
  // Other models may not accept reasoning parameters.
  return { model };
}
