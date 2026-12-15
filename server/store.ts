export interface Filter {
  field: string
  value: unknown
  op?: "==" | ">" | "<=" | ">=" | "array-contains"
}
export interface StoreTransaction {
  get<T>(path: string): Promise<T | undefined>
  list<T>(
    path: string,
    filters?: Filter[],
    limit?: number,
    options?: { orderBy?: string[]; after?: unknown[] }
  ): Promise<T[]>
  set(path: string, value: unknown): void
  delete(path: string): void
}
export interface CloudStore {
  transaction<T>(body: (transaction: StoreTransaction) => Promise<T>): Promise<T>
}
