import { CornerDownRight, Zap } from 'lucide-react'
import { translateText } from '../../../i18n/display'
import { stepLook, triggerTitle } from '../canvas/icons'
import { layoutTree, stepTitle, type LayoutItem } from '../canvas/tree'
import type { Graph } from '../types'

/** A read-only list of a flow's trigger and steps, used to preview templates and AI drafts. */
export function Outline({ graph }: { graph: Graph }) {
  const { main } = layoutTree(graph)
  const Item = ({ item }: { item: LayoutItem | null }) => {
    if (!item) return null
    if (item.kind === 'goto') {
      const n = graph.nodes[item.id]
      return <li className="fbt-line is-goto"><CornerDownRight size={14} />{translateText('Go to')}: <bdi>{n ? (stepTitle(n) || translateText(stepLook(n).label)) : '…'}</bdi></li>
    }
    const { Icon, label } = stepLook(item.node)
    const text = stepTitle(item.node)
    const split = item.outs.length > 1 || (item.outs.length === 1 && item.outs[0].handle !== 'next')
    return (
      <>
        <li className="fbt-line"><span className="fbt-tile"><Icon size={14} /></span><b>{translateText(label)}</b>{text && <span className="fbt-text" dir="auto">{text}</span>}</li>
        {!split && <Item item={item.outs[0]?.child ?? null} />}
        {split && item.outs.map(o => (
          <li key={o.handle} className="fbt-branch">
            <span className="fbt-lbl" dir="auto">{o.authored ? o.label : translateText(item.node.type === 'condition' ? (o.handle === 'true' ? 'Yes' : 'No') : o.label)}</span>
            <ol className="fbt-outline">{o.child ? <Item item={o.child} /> : <li className="fbt-line fbt-end">{translateText('End')}</li>}</ol>
          </li>
        ))}
      </>
    )
  }
  return (
    <ol className="fbt-outline">
      {graph.triggers.map((t, i) => <li key={i} className="fbt-line is-trigger"><span className="fbt-tile"><Zap size={14} /></span><b>{translateText(triggerTitle(t))}</b>{t.type === 'keyword' && t.keywords.length > 0 && <span className="fbt-text" dir="auto">{t.keywords.join(' · ')}</span>}{t.rules?.[0]?.key && <bdi className="fbt-text">{t.rules[0].key}</bdi>}</li>)}
      <Item item={main} />
    </ol>
  )
}
