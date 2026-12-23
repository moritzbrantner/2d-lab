const number = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });

/** Vello does not say how many triangles or draw calls it uses. */
const missing = "not reported";

export const formatCount = (value: number | null) =>
  value === null ? missing : number.format(value);

export const formatTime = (milliseconds: number | null) =>
  milliseconds === null ? missing : `${milliseconds.toFixed(3)} ms`;

export function formatBytes(bytes: number | null): string {
  if (bytes === null) return missing;
  if (bytes < 1000) return `${number.format(bytes)} B`;
  if (bytes < 1_000_000) return `${number.format(bytes / 1000)} kB`;
  return `${number.format(bytes / 1_000_000)} MB`;
}

export const messageOf = (cause: unknown) =>
  cause instanceof Error ? cause.message : String(cause);
