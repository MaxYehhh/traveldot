export function MapSkeleton() {
    return (
        <div className="flex h-dvh items-center justify-center bg-sea" role="status" aria-label="載入中">
            <span className="h-4 w-4 animate-ping rounded-full bg-coral" />
        </div>
    )
}
