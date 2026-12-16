export const hqContractorScope = { role: "CONTRACTOR" } as const;
export const hqContractorFields = { id: true, name: true, company: true } as const;

export function hqContractor(person: { id: string; name: string; company: string | null }) {
  return {
    id: person.id,
    name: person.name.trim().slice(0, 250) || "Unnamed contractor",
    brand: person.company?.trim().slice(0, 250) || null,
  };
}
