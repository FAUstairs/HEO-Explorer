import { useId, useState, type ReactNode } from 'react'
import FloatingResourcePreview from './FloatingResourcePreview'
import { Maximize, Minus, Plus } from 'lucide-react'

type Relationship = {
    direction: 'incoming' | 'outgoing'
    predicate: string
    value: string
    label: string
    open?: () => void
    externalUrl?: string
}

const canvasWidth = 1000
const nodeWidth = 196
const nodeHeight = 42
const rowHeight = 62

function shortLabel(label: string, limit: number) {
    return label.length > limit ? `${label.slice(0, limit - 1)}…` : label
}

export default function InstanceDiagram({ label, iri, relationships, preview, onPreview, onClearPreview }: {
    label: string
    iri: string
    relationships: Relationship[]
    preview: ReactNode
    onPreview: (resource: { iri: string; label: string }) => void
    onClearPreview: () => void
}) {
    const arrow = useId()
    const [zoom, setZoom] = useState<number | null>(null)
    const [previewAnchor, setPreviewAnchor] = useState<SVGGElement | null>(null)
    function hidePreview() {
        setPreviewAnchor(null)
        onClearPreview()
    }

    const incoming = relationships.filter((item) => item.direction === 'incoming')
    const outgoing = relationships.filter((item) => item.direction === 'outgoing')
    const height = Math.max(220, Math.max(incoming.length, outgoing.length) * rowHeight + 40)
    const centerY = height / 2
    const centerLeft = (canvasWidth - nodeWidth) / 2
    const centerRight = centerLeft + nodeWidth

    return <div className="instance-diagram">
        <div className="instance-diagram-toolbar">
            <div className="diagram-legend"><span>Incoming → Instance → Outgoing</span></div>
            <div className="diagram-controls" aria-label="Instance diagram zoom controls">
                <button type="button" aria-label="Zoom out" disabled={zoom === .4}
                    onClick={() => setZoom(Math.max(.4, (zoom ?? 1) / 1.25))}><Minus size={15} /></button>
                <button type="button" aria-label="Zoom in" disabled={zoom === 2.5}
                    onClick={() => setZoom(Math.min(2.5, (zoom ?? 1) * 1.25))}><Plus size={15} /></button>
                <button type="button" className="diagram-fit-button" onClick={() => setZoom(null)}><Maximize size={15} /> Fit</button>
            </div>
        </div>
        {preview && previewAnchor && <FloatingResourcePreview anchor={previewAnchor}>{preview}</FloatingResourcePreview>}
        <div className="instance-diagram-viewport" tabIndex={0} role="region" aria-label="Scrollable instance diagram">
            <svg className="instance-diagram-graph" width={`${(zoom ?? 1) * 100}%`}
                viewBox={`0 0 ${canvasWidth} ${height}`} aria-label={`Relationships for ${label}`}>
                <defs>
                    {(['incoming', 'outgoing'] as const).map((direction) => (
                        <marker key={direction} id={`${arrow}-${direction}`} className={`instance-diagram-${direction}`}
                            markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                            <path d="M0,0 L8,4 L0,8 z" fill="var(--relationship-stroke)" />
                        </marker>
                    ))}
                </defs>
                {[incoming, outgoing].map((side, sideIndex) => side.map((item, row) => {
                    const isIncoming = sideIndex === 0
                    const nodeX = isIncoming ? 20 : canvasWidth - nodeWidth - 20
                    const y = centerY + (row - (side.length - 1) / 2) * rowHeight
                    const startX = isIncoming ? nodeX + nodeWidth : centerRight
                    const endX = isIncoming ? centerLeft : nodeX
                    const startY = isIncoming ? y : centerY
                    const endY = isIncoming ? centerY : y
                    const middleX = (startX + endX) / 2
                    const predicate = shortLabel(item.predicate, 23)
                    return <g className={`instance-diagram-relationship instance-diagram-${item.direction}`} key={JSON.stringify([item.direction, item.predicate, item.value, row])}>
                        <path className="diagram-edge" markerEnd={`url(#${arrow}-${item.direction})`}
                            d={`M${startX},${startY} C${middleX},${startY} ${middleX},${endY} ${endX},${endY}`} />
                        <g transform={`translate(${isIncoming ? startX + 6 : endX - 6},${y - 7})`}>
                            <title>{item.predicate}</title>
                            <text className="instance-diagram-predicate" textAnchor={isIncoming ? 'start' : 'end'}>{predicate}</text>
                        </g>
                        {item.externalUrl
                            ? <a className="instance-diagram-external" href={item.externalUrl} target="_blank" rel="noopener noreferrer" aria-label={`Open ${item.value} in a new tab`}>
                                <g className="diagram-node" transform={`translate(${nodeX},${y - nodeHeight / 2})`}>
                                    <title>{item.value}</title>
                                    <rect width={nodeWidth} height={nodeHeight} rx="8" />
                                    <text className="diagram-node-label" x="12" y="25">Open link ↗</text>
                                </g>
                            </a>
                            : <g className={`diagram-node${item.open ? '' : ' instance-diagram-value'}`}
                                transform={`translate(${nodeX},${y - nodeHeight / 2})`}
                                role={item.open ? 'button' : undefined} tabIndex={item.open ? 0 : undefined}
                                aria-label={item.open ? item.label : undefined}
                                onPointerEnter={item.open ? (event) => {
                                    if (event.pointerType === 'touch') return
                                    setPreviewAnchor(event.currentTarget)
                                    onPreview({ iri: item.value, label: item.label })
                                } : undefined}
                                onPointerLeave={item.open ? hidePreview : undefined}
                                onFocus={item.open ? (event) => {
                                    if (!event.currentTarget.matches(':focus-visible')) return
                                    setPreviewAnchor(event.currentTarget)
                                    onPreview({ iri: item.value, label: item.label })
                                } : undefined}
                                onBlur={item.open ? hidePreview : undefined}
                                onClick={item.open} onKeyDown={(event) => {
                                    if (item.open && (event.key === 'Enter' || event.key === ' ')) {
                                        event.preventDefault()
                                        item.open()
                                    }
                                }}>
                                {!item.open && <title>{item.label === item.value ? item.label : `${item.label}\n${item.value}`}</title>}
                                <rect width={nodeWidth} height={nodeHeight} rx="8" />
                                <text className="diagram-node-label" x="12" y="25">{shortLabel(item.label, 25)}</text>
                            </g>}
                    </g>
                }))}
                <g className="diagram-node hovered instance-diagram-value" transform={`translate(${centerLeft},${centerY - nodeHeight / 2})`}>
                    <title>{`${label}\n${iri}`}</title>
                    <rect width={nodeWidth} height={nodeHeight} rx="8" />
                    <text className="diagram-node-label" x="12" y="25">{shortLabel(label, 25)}</text>
                </g>
            </svg>
        </div>
    </div>
}
