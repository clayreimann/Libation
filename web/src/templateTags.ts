import type { TemplateTag } from "./api/types";
import { TEMPLATE_LABELS, type TemplateKind } from "./namingPreview";

const GROUPS: [id: string, title: string][] = [
  ["book", "Book"],
  ["series", "Series"],
  ["account", "Account"],
  ["audioFile", "Audio file"],
  ["chapter", "Chapter"],
  ["conditional", "Conditionals"],
];

export interface TagGroup {
  id: string;
  title: string;
  tags: TemplateTag[];
}

/** Non-empty groups in display order; a group this build does not know is listed last under its own name. */
export function groupTags(tags: readonly TemplateTag[]): TagGroup[] {
  const titles = new Map(GROUPS);
  for (const t of tags) if (!titles.has(t.group)) titles.set(t.group, t.group);
  return [...titles]
    .map(([id, title]) => ({ id, title, tags: tags.filter((t) => t.group === id) }))
    .filter((g) => g.tags.length > 0);
}

export function acceptedBy(kinds: readonly string[]): string {
  const all = Object.keys(TEMPLATE_LABELS) as TemplateKind[];
  if (all.every((k) => kinds.includes(k))) return "All templates";
  return all
    .filter((k) => kinds.includes(k))
    .map((k) => `${TEMPLATE_LABELS[k].marker} ${TEMPLATE_LABELS[k].label.replace(" template", "")}`)
    .join(", ");
}
