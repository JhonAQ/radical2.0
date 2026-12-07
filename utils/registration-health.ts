export const healthAnswers = {
  no: "No",
  yes: "Sí",
  contact: "Prefiero hablarlo con el equipo",
} as const;

export type HealthAnswer = keyof typeof healthAnswers;
export type HealthInfo = { answer: HealthAnswer | ""; details: string };

export const emptyHealth: HealthInfo = { answer: "", details: "" };
export const healthDetailsLimit = 500;

export function readHealth(answer: string | null | undefined, details?: string | null): HealthInfo {
  if (answer === "yes") return { answer, details: details ?? "" };
  if (answer === "no" || answer === "contact") return { answer, details: "" };
  return emptyHealth;
}

export function healthRpcFields(info: HealthInfo) {
  return {
    p_health_answer: info.answer,
    p_health_details: info.answer === "yes" ? info.details.trim() : "",
  };
}
