import type { CloudStore, StoreTransaction, Filter } from "../../../server/store"
function field(row: unknown, path: string): unknown {
  return path
    .split(".")
    .reduce<unknown>(
      (value, key) =>
        value && typeof value === "object" ? (value as Record<string, unknown>)[key] : undefined,
      row
    )
}
export class MemoryCloudStore implements CloudStore {
  data = new Map<string, unknown>()
  private tail: Promise<unknown> = Promise.resolve()
  transaction<T>(body: (tx: StoreTransaction) => Promise<T>): Promise<T> {
    const run = this.tail.then(async () => {
      const working = new Map([...this.data].map(([key, value]) => [key, structuredClone(value)]))
      const tx: StoreTransaction = {
        get: async <T>(path: string) => structuredClone(working.get(path)) as T | undefined,
        list: async <T>(
          path: string,
          filters: Filter[] = [],
          limit = 50000,
          options?: { orderBy?: string[]; after?: unknown[] }
        ) =>
          [...working]
            .filter(
              ([key, row]) =>
                key.startsWith(path + "/") &&
                !key.slice(path.length + 1).includes("/") &&
                filters.every((f) => {
                  const value = field(row, f.field)
                  return f.op === "array-contains"
                    ? Array.isArray(value) && value.includes(f.value)
                    : f.op === ">"
                      ? Number(value) > Number(f.value)
                      : f.op === ">="
                        ? Number(value) >= Number(f.value)
                        : f.op === "<="
                          ? Number(value) <= Number(f.value)
                          : value === f.value
                })
            )
            .sort(([, a], [, b]) => {
              for (const key of options?.orderBy ?? []) {
                const x = field(a, key) as string | number,
                  y = field(b, key) as string | number
                if (x !== y) return x < y ? -1 : 1
              }
              return 0
            })
            .filter(([, row]) => {
              if (!options?.after) return true
              for (let i = 0; i < (options.orderBy?.length ?? 0); i++) {
                const a = field(row, options.orderBy![i]) as string | number,
                  b = options.after[i] as string | number
                if (a !== b) return a > b
              }
              return false
            })
            .slice(0, limit)
            .map(([, row]) => structuredClone(row) as T),
        set: (path, value) => {
          working.set(path, structuredClone(value))
        },
        delete: (path) => {
          working.delete(path)
        }
      }
      const result = await body(tx)
      this.data = working
      return result
    })
    this.tail = run.catch(() => {})
    return run
  }
}
