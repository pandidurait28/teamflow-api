import { prisma } from "@/lib/prisma";

export const PROJECT_KEY_PATTERN = /^[A-Z][A-Z0-9]{1,9}$/;

// "Customer portal" -> CP, "Website" -> WEB
export function keyFromName(name: string): string {
  const words = name.toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean);
  const key =
    words.length >= 2
      ? words.slice(0, 4).map((w) => w[0]).join("")
      : (words[0] ?? "").slice(0, 3);
  return PROJECT_KEY_PATTERN.test(key) ? key : "PRJ";
}

// CP, then CP2, CP3... when it is taken
export async function freeKeyFor(workspaceId: string, name: string): Promise<string> {
  const base = keyFromName(name);
  const rows = await prisma.project.findMany({
    where: { workspaceId, key: { startsWith: base } },
    select: { key: true },
  });
  const taken = new Set(rows.map((r) => r.key));
  let key = base;
  for (let suffix = 2; taken.has(key); suffix++) key = `${base}${suffix}`;
  return key;
}
