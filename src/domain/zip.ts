export interface ZipFile {
    path: string
    data: Blob
    /** YYYY-MM-DD；解壓縮後的檔案日期 */
    date: string
}

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
    for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1
    return n
})

function crc32(bytes: Uint8Array): number {
    let crc = ~0
    for (let i = 0; i < bytes.length; i++) crc = TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8)
    return ~crc >>> 0
}

/** 依序寫入 little-endian 欄位：[位元組數, 值] */
function record(fields: [2 | 4, number][]): Uint8Array<ArrayBuffer> {
    const bytes = new Uint8Array(fields.reduce((sum, [size]) => sum + size, 0))
    const view = new DataView(bytes.buffer)
    let at = 0
    for (const [size, value] of fields) {
        if (size === 2) view.setUint16(at, value, true)
        else view.setUint32(at, value, true)
        at += size
    }
    return bytes
}

/** ZIP 只能表示 1980 年之後的日期 */
function dosDate(date: string): number {
    const [y, m, d] = date.split('-').map(Number)
    return y >= 1980 && y <= 2107 ? ((y - 1980) << 9) | (m << 5) | d : 0x21
}

/**
 * 把檔案原樣（不壓縮）放進 ZIP，照片本來就壓縮過了。
 * 內容以 Blob 引用，只有計算檢查碼時逐一讀進記憶體，手機才不會不夠用。
 */
export async function createZip(files: ZipFile[]): Promise<Blob> {
    const parts: BlobPart[] = []
    const directory: BlobPart[] = []
    let offset = 0
    let directorySize = 0
    for (const { path, data, date } of files) {
        const name = new TextEncoder().encode(path)
        const crc = crc32(new Uint8Array(await data.arrayBuffer()))
        const common: [2 | 4, number][] = [
            [2, 20], // 解壓縮需要的版本
            [2, 0x0800], // 檔名是 UTF-8
            [2, 0], // 不壓縮
            [2, 12 << 11], // 中午 12 點
            [2, dosDate(date)],
            [4, crc],
            [4, data.size],
            [4, data.size],
            [2, name.length],
            [2, 0],
        ]
        const header = record([[4, 0x04034b50], ...common])
        const listing = record([[4, 0x02014b50], [2, 20], ...common, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]])
        parts.push(header, name, data)
        directory.push(listing, name)
        offset += header.length + name.length + data.size
        directorySize += listing.length + name.length
    }
    if (files.length > 0xfffe || offset + directorySize > 0xfffffffe) throw new Error('檔案太大，無法放進一個 ZIP')
    const end = record([
        [4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, directorySize], [4, offset], [2, 0],
    ])
    return new Blob([...parts, ...directory, end], { type: 'application/zip' })
}

export interface ZipEntry {
    path: string
    /** 讀出並檢查內容；maxBytes 是能接受的大小 */
    read: (maxBytes: number) => Promise<Blob>
}

/** 檔案本身的問題，訊息可以直接給使用者看 */
export class ZipError extends Error {}

const BROKEN = 'ZIP 檔不完整或已經損壞，請重新下載或重新選擇。'
const END_SIZE = 22

const viewOf = async (blob: Blob) => new DataView(await blob.arrayBuffer())

/** 重新壓縮的工具不一定會標示檔名編碼：先試 UTF-8，再試繁體中文 Windows 使用的 Big5 */
function decodeName(bytes: Uint8Array): string {
    try {
        return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    } catch {
        return new TextDecoder('big5').decode(bytes)
    }
}

async function inflate(data: Blob, size: number): Promise<Uint8Array<ArrayBuffer>> {
    if (typeof DecompressionStream === 'undefined') {
        throw new ZipError('這個瀏覽器打不開重新壓縮過的 ZIP，請改用網站原本下載的 ZIP，或更新瀏覽器。')
    }
    const bytes = new Uint8Array(size)
    const reader = data.stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader()
    let at = 0
    try {
        for (;;) {
            const { done, value } = await reader.read()
            if (done) break
            // 比標示的還大：不繼續解，避免惡意檔案耗盡記憶體
            if (at + value.length > size) throw new ZipError(BROKEN)
            bytes.set(value, at)
            at += value.length
        }
    } catch {
        void reader.cancel().catch(() => {})
        throw new ZipError(BROKEN)
    }
    if (at !== size) throw new ZipError(BROKEN)
    return bytes
}

/**
 * 只讀 ZIP 尾端的目錄，檔案內容等到 read() 才逐一讀取，手機才不會不夠用。
 * 也支援使用者解壓縮後重新壓縮的檔案（deflate）。
 */
export async function openZip(zip: Blob): Promise<ZipEntry[]> {
    const tailStart = Math.max(0, zip.size - END_SIZE - 0xffff)
    const tail = await viewOf(zip.slice(tailStart))
    let end = tail.byteLength - END_SIZE
    while (end >= 0 && !(tail.getUint32(end, true) === 0x06054b50 && end + END_SIZE + tail.getUint16(end + 20, true) === tail.byteLength)) end--
    if (end < 0) throw new ZipError(BROKEN)
    const count = tail.getUint16(end + 10, true)
    const size = tail.getUint32(end + 12, true)
    const start = tail.getUint32(end + 16, true)
    if (count === 0xffff || size === 0xffffffff || start === 0xffffffff) {
        throw new ZipError('這個 ZIP 太大了，請改用網站原本下載的檔案，不要把好幾包合併成一包。')
    }
    if (start + size > tailStart + end) throw new ZipError(BROKEN)

    const directory = await viewOf(zip.slice(start, start + size))
    const entries: ZipEntry[] = []
    for (let i = 0, at = 0; i < count; i++) {
        if (at + 46 > size || directory.getUint32(at, true) !== 0x02014b50) throw new ZipError(BROKEN)
        const flags = directory.getUint16(at + 8, true)
        const method = directory.getUint16(at + 10, true)
        const crc = directory.getUint32(at + 16, true)
        const packed = directory.getUint32(at + 20, true)
        const unpacked = directory.getUint32(at + 24, true)
        const nameLength = directory.getUint16(at + 28, true)
        const offset = directory.getUint32(at + 42, true)
        const next = at + 46 + nameLength + directory.getUint16(at + 30, true) + directory.getUint16(at + 32, true)
        if (next > size) throw new ZipError(BROKEN)
        const path = decodeName(new Uint8Array(directory.buffer, at + 46, nameLength))
        at = next

        entries.push({
            path,
            read: async (maxBytes) => {
                if (flags & 1) throw new ZipError('這個 ZIP 有密碼保護，請先移除密碼。')
                if (unpacked > maxBytes) throw new ZipError(BROKEN)
                const header = await viewOf(zip.slice(offset, offset + 30))
                if (header.byteLength < 30 || header.getUint32(0, true) !== 0x04034b50) throw new ZipError(BROKEN)
                const from = offset + 30 + header.getUint16(26, true) + header.getUint16(28, true)
                const data = zip.slice(from, from + packed)
                if (data.size !== packed) throw new ZipError(BROKEN)
                let bytes: Uint8Array<ArrayBuffer>
                if (method === 0) bytes = new Uint8Array(await data.arrayBuffer())
                else if (method === 8) bytes = await inflate(data, unpacked)
                else throw new ZipError('這個 ZIP 的壓縮方式不支援，請改用網站原本下載的檔案。')
                if (bytes.length !== unpacked || crc32(bytes) !== crc) throw new ZipError(BROKEN)
                return new Blob([bytes])
            },
        })
    }
    return entries
}
