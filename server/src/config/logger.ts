export const logger = {
  info: (msg: string) => console.log(`[info] ${msg}`),
  error: (msg: string, err?: unknown) =>
    console.error(`[error] ${msg}`, err instanceof Error ? err.message : ""),
};