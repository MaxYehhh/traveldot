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
