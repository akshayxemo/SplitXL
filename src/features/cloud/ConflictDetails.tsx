import { useLiveQuery } from "dexie-react-hooks"
import { db } from "@/lib/db"
import { formatINR } from "@/lib/money"
import { formatDateTime } from "@/components/DateTimePickerModal"
export function ConflictDetails({ data }: { data?: Record<string, unknown> | null }) {
  const members = useLiveQuery(
    () =>
      data?.groupId ? db.groupMembers.where("groupId").equals(String(data.groupId)).toArray() : [],
    [data?.groupId]
  )
  if (!data) return <p className="mt-2 text-muted-foreground">Deleted or not present.</p>
  const name = (id: unknown) => members?.find((m) => m.id === id)?.displayName ?? "Member"
  const rows = [
    { label: "Description", value: data.title ?? data.name ?? data.displayName },
    {
      label: "Amount",
      value: typeof data.amountPaise === "number" ? formatINR(data.amountPaise) : undefined
    },
    { label: "Paid by", value: data.paidByMemberId ? name(data.paidByMemberId) : undefined },
    { label: "To", value: data.settlementToMemberId ? name(data.settlementToMemberId) : undefined },
    {
      label: "Date",
      value: data.transactionDateTime ? formatDateTime(String(data.transactionDateTime)) : undefined
    },
    { label: "Notes", value: data.notes }
  ].filter((row) => row.value !== undefined)
  return (
    <dl className="mt-2 space-y-2">
      {rows.map((row) => (
        <div key={row.label}>
          <dt className="text-muted-foreground">{row.label}</dt>
          <dd className="whitespace-pre-wrap break-words">{String(row.value)}</dd>
        </div>
      ))}
      {data.allocatedShares != null && typeof data.allocatedShares === "object" && (
        <div>
          <dt className="text-muted-foreground">Shares</dt>
          <dd>
            {Object.entries(data.allocatedShares).map(([id, amount]) => (
              <p key={id}>
                {name(id)}: {formatINR(Number(amount))}
              </p>
            ))}
          </dd>
        </div>
      )}
    </dl>
  )
}
