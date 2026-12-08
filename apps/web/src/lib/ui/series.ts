export interface TimeSeries {
  name: string;
  points: readonly (readonly [string | number, number | null])[];
  color?: string;
}

export type StatusTone = "neutral" | "good" | "warning" | "critical";
