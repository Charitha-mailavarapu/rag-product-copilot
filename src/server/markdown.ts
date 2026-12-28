import { type Project, SECTIONS } from "../shared/types";
import { SECTION_NAMES, VERDICT_NAMES } from "../shared/words";

/** The plan as a Markdown file, with its sources. */
export function toMarkdown(project: Project): string {
  const revision = project.revisions.find((r) => r.number === project.shown);
  const lines = [`# ${project.title}`, "", `Revision ${project.shown}, made with Blueprint.`, ""];
  if (revision) lines.push(`**What to build:** ${VERDICT_NAMES[revision.verdict]}. ${revision.verdictReason}`, "");
  const sources: string[] = [];
  for (const section of SECTIONS) {
    lines.push(`## ${SECTION_NAMES[section]}`, "");
    const items = project.items.filter((i) => i.section === section);
    if (!items.length) lines.push("Nothing yet.");
    for (const item of items) {
      let note = item.origin === "assumption" ? " *(assumption, please check)*" : "";
      if (item.origin === "document" && item.source) {
        sources.push(`${item.source}: “${item.quote}”`);
        note = ` [${sources.length}]`;
      }
      lines.push(`- ${item.text}${note}`);
    }
    lines.push("");
  }
  if (sources.length) lines.push("## Sources", "", ...sources.map((s, i) => `${i + 1}. ${s}`), "");
  return lines.join("\n");
}
