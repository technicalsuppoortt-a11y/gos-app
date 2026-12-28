import type { PlanBlock } from "@/modules/brand-engine/data/businessPlan";

function One({ block }: { block: PlanBlock }) {
  switch (block.type) {
    case "h": return <h3>{block.text}</h3>;
    case "h3": return <h4>{block.text}</h4>;
    case "p": return <p>{block.text}</p>;
    case "lead": return <p className="is-lead">{block.text}</p>;
    case "quote": return <blockquote>{block.text}</blockquote>;
    case "note": return <p className="is-note">{block.text}</p>;
    case "list": { const List = block.ordered ? "ol" : "ul"; return <List>{block.items.map((item, index) => <li key={index}>{item.text}</li>)}</List>; }
    case "todo": return <ul>{block.items.map((item, index) => <li key={index}>{item}</li>)}</ul>;
    case "facts": return <dl>{block.items.map((item, index) => <div key={index}><dt>{item.label}</dt><dd>{item.value || "–"}</dd></div>)}</dl>;
    case "table": return <div className="is-table" tabIndex={0} role="region" aria-label={block.head.join(" · ")}><table><thead><tr>{block.head.map((cell, index) => <th key={index} scope="col">{cell}</th>)}</tr></thead>
      <tbody>{block.rows.map((row, index) => <tr key={index} className={index === block.marked ? "is-marked" : undefined}>{row.map((cell, at) => <td key={at}>{cell.text}</td>)}</tr>)}</tbody></table></div>;
    case "cards": return <div className="is-cards">{block.items.map((item, index) => <section key={index}><h5>{item.title}</h5>{item.tag && <small>{item.tag}</small>}{item.lines.map((line, at) => <p key={at}>{line}</p>)}</section>)}</div>;
    case "steps": return <ol className="is-steps">{block.items.map((item, index) => <li key={index}><h5>{item.title}</h5>{item.meta && <small>{item.meta}</small>}{item.lines.map((line, at) => <p key={at}>{line}</p>)}</li>)}</ol>;
    case "message": return <figure><figcaption>{block.label}{block.meta && ` · ${block.meta}`}</figcaption><p>{block.main}</p>{block.second && <p dir="ltr" lang="en">{block.second}</p>}</figure>;
    case "swatches": return <div className="is-swatches">{block.colors.map((color) => <span key={color.hex + color.name}><i style={{ background: color.hex }} />{color.name}<bdi dir="ltr">{color.hex}</bdi></span>)}</div>;
    default: return null;
  }
}
/** Sections of the Business Builder plan, as they were written. For reading only. */
export function PlanBlocks({ blocks }: { blocks: PlanBlock[] }) {
  return <div className="business-plan-blocks">{blocks.map((block, index) => <One key={index} block={block} />)}</div>;
}
