import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useMap } from '@vis.gl/react-google-maps'
import type { LatLng } from '@/domain/types'

export interface MarkerItem extends LatLng {
    id: string
    label: string
    /** 數字大的優先顯示完整標記，其餘在擁擠時縮成圓點 */
    priority: number
    selected: boolean
    render: (compact: boolean) => ReactNode
}

interface Props {
    items: MarkerItem[]
    /** 兩個標記小於這個距離（px）時，優先度低的縮成圓點 */
    spacing: number
    onSelect: (id: string) => void
}

/** 單一 OverlayView 承載所有標記，縮放與拖曳時只更新 transform，不重新 render。 */
export function MarkerLayer({ items, spacing, onSelect }: Props) {
    const map = useMap()
    const [pane, setPane] = useState<HTMLElement | null>(null)
    const [compact, setCompact] = useState<Set<string>>(() => new Set())
    const nodes = useRef(new Map<string, HTMLElement>())
    const itemsRef = useRef(items)
    const spacingRef = useRef(spacing)
    const drawRef = useRef<() => void>(() => {})

    const ordered = useMemo(
        () => [...items].sort((a, b) => Number(b.selected) - Number(a.selected) || b.priority - a.priority),
        [items],
    )

    useEffect(() => {
        if (!map) return
        const container = document.createElement('div')
        const overlay = new google.maps.OverlayView()
        google.maps.OverlayView.preventMapHitsFrom(container)

        const draw = () => {
            const projection = overlay.getProjection()
            if (!projection) return
            const placed: { x: number; y: number }[] = []
            const next = new Set<string>()
            for (const item of itemsRef.current) {
                const point = projection.fromLatLngToDivPixel(new google.maps.LatLng(item.lat, item.lng))
                if (!point) continue
                const node = nodes.current.get(item.id)
                if (node) node.style.transform = `translate(${point.x}px, ${point.y}px)`
                if (!item.selected && placed.some((p) => Math.hypot(p.x - point.x, p.y - point.y) < spacingRef.current)) {
                    next.add(item.id)
                } else placed.push(point)
            }
            setCompact((prev) => (prev.size === next.size && [...next].every((id) => prev.has(id)) ? prev : next))
        }

        overlay.onAdd = () => {
            overlay.getPanes()!.overlayMouseTarget.appendChild(container)
            setPane(container)
        }
        overlay.draw = draw
        overlay.onRemove = () => container.remove()
        overlay.setMap(map)
        drawRef.current = draw
        return () => {
            overlay.setMap(null)
            setPane(null)
        }
    }, [map])

    useEffect(() => {
        itemsRef.current = ordered
        spacingRef.current = spacing
        drawRef.current()
    }, [ordered, spacing, pane])

    if (!pane) return null
    return createPortal(
        ordered.map((item, i) => (
            <div
                key={item.id}
                ref={(el) => {
                    if (el) nodes.current.set(item.id, el)
                    else nodes.current.delete(item.id)
                }}
                className="pin"
                data-selected={item.selected}
                data-pin={item.id}
                style={{ zIndex: ordered.length - i }}
                role="button"
                aria-label={item.label}
                title={item.label}
                onClick={() => onSelect(item.id)}
            >
                {item.render(compact.has(item.id))}
            </div>
        )),
        pane,
    )
}
