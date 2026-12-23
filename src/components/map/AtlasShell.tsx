import { APIProvider } from '@vis.gl/react-google-maps'
import { LANGUAGE } from '@/services/googlePlaces'
import { useAtlasNav } from '@/hooks/useAtlasNav'
import { useBackLayers } from '@/hooks/useBackLayers'
import { useKeyboardInset } from '@/hooks/useKeyboardInset'
import { useAtlasStore } from '@/stores/atlasStore'
import { useUiStore } from '@/stores/uiStore'
import { CardPanel } from '../card/CardPanel'
import { Lightbox } from '../card/Lightbox'
import { ImportDialog } from '../dialogs/ImportDialog'
import { ShareDialog } from '../dialogs/ShareDialog'
import { TripEditor } from '../dialogs/TripEditor'
import { LibraryPanel } from '../library/LibraryPanel'
import { cn } from '@/lib/utils'
import { FilterBar } from './FilterBar'
import { SearchBar } from './SearchBar'
import { WorldMap } from './WorldMap'

/** 地圖主畫面。自己的地圖與別人分享的地圖共用。 */
export function AtlasShell({ banner }: { banner?: React.ReactNode }) {
    return (
        <APIProvider apiKey={import.meta.env.VITE_GOOGLE_MAPS_API_KEY} language={LANGUAGE} region="TW">
            <Layout banner={banner} />
        </APIProvider>
    )
}

function Layout({ banner }: { banner?: React.ReactNode }) {
    const { status, readOnly, atlas } = useAtlasStore()
    const { libraryOpen, tripEditor, shareTarget, importOpen } = useUiStore()
    const { selectedId } = useAtlasNav()
    useBackLayers()
    useKeyboardInset()
    const empty = status === 'ready' && !readOnly && !Object.keys(atlas.locations).length && !selectedId

    return (
        <div className="relative h-dvh w-full overflow-hidden bg-sea">
            <WorldMap />
            <LibraryPanel />

            <div
                className={cn(
                    'pointer-events-none absolute inset-x-3 top-[max(.75rem,env(safe-area-inset-top))] z-10 flex flex-col items-start gap-2 transition-[left] md:right-auto md:w-[380px]',
                    libraryOpen ? 'md:left-[360px]' : 'md:left-3',
                )}
            >
                <div className="pointer-events-auto w-full">{readOnly ? banner : <SearchBar />}</div>
                <div className="pointer-events-auto max-w-full"><FilterBar /></div>
            </div>

            {empty && (
                <div className="pointer-events-none absolute inset-x-6 bottom-40 z-10 mx-auto max-w-sm animate-rise text-center md:bottom-16">
                    <div className="rounded-2xl bg-white px-6 py-5 shadow-panel">
                        <p className="font-journal text-xl font-bold">從一間你還記得的店開始</p>
                        <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">在上方搜尋店名，或直接點地圖上的店家。去過的國家和城市會自動亮起來。</p>
                    </div>
                </div>
            )}
            {status === 'error' && (
                <p className="absolute inset-x-6 bottom-28 z-10 mx-auto max-w-sm rounded-2xl bg-white px-6 py-4 text-center text-sm shadow-panel">讀取回憶時發生問題，請重新整理頁面。</p>
            )}

            <CardPanel />
            {tripEditor && <TripEditor key={tripEditor.id ?? 'new'} />}
            {shareTarget && <ShareDialog />}
            {importOpen && <ImportDialog />}
            <Lightbox />
        </div>
    )
}
