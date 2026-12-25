import { open, save } from '@tauri-apps/plugin-dialog'
import {
    readFile,
    readTextFile,
    writeTextFile
} from '@tauri-apps/plugin-fs'

import type { JSONContent } from '@tiptap/core'
import mammoth from 'mammoth'
import DOMPurify from 'dompurify'

export interface GlyphDocument {
    format: 'glyph'
    version: 1
    title: string
    createdAt: string
    updatedAt: string
    content: JSONContent
}

export function scrollName(path: string): string {
    return (path.split(/[\\/]/).pop() || 'Untitled Scroll')
        .replace(/\.(glyph|docx)$/i, '')
}

export async function chooseScroll() {
    return await open({
        multiple: false,
        directory: false,
        filters: [
            {
                name: 'Supported Documents',
                extensions: ['glyph', 'docx']
            },
            {
                name: 'Glyph Scroll',
                extensions: ['glyph']
            },
            {
                name: 'Word Document',
                extensions: ['docx']
            }
        ]
    })
}

export async function chooseSavePath(title: string) {
    return await save({
        defaultPath: `${title}.glyph`,
        filters: [
            {
                name: 'Glyph Scroll',
                extensions: ['glyph']
            }
        ]
    })
}

export async function readGlyph(
    path: string
): Promise<GlyphDocument> {
    const raw = await readTextFile(path)
    const data = JSON.parse(raw)

    if (
        data.format !== 'glyph' ||
        data.version !== 1 ||
        typeof data.title !== 'string' ||
        typeof data.createdAt !== 'string' ||
        typeof data.updatedAt !== 'string' ||
        data.content?.type !== 'doc'
    ) {
        throw new Error('Invalid or unsupported Glyph document.')
    }

    return data as GlyphDocument
}

export async function writeGlyph(
    path: string,
    title: string,
    content: JSONContent,
    createdAt?: string
): Promise<GlyphDocument> {
    const now = new Date().toISOString()

    const document: GlyphDocument = {
        format: 'glyph',
        version: 1,
        title,
        createdAt: createdAt || now,
        updatedAt: now,
        content
    }

    await writeTextFile(
        path,
        JSON.stringify(document, null, 2)
    )

    return document
}

export async function importWord(path: string) {
    const bytes = await readFile(path)
    const buffer = new ArrayBuffer(bytes.byteLength)
    new Uint8Array(buffer).set(bytes)

    const result = await mammoth.convertToHtml(
        { arrayBuffer: buffer },
        { externalFileAccess: false }
    )

    const html = DOMPurify.sanitize(result.value, {
        ALLOWED_TAGS: [
            'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
            'strong', 'b', 'em', 'i', 'u', 's',
            'ul', 'ol', 'li', 'blockquote',
            'pre', 'code', 'br', 'hr', 'img',
            'table', 'thead', 'tbody', 'tr', 'td', 'th'
        ],
        ALLOWED_ATTR: ['src', 'alt', 'title'],
        ALLOW_DATA_ATTR: false
    })

    // Retain only embedded raster images.
    const parsed = new DOMParser().parseFromString(
        html, 'text/html'
    )

    for (const image of parsed.querySelectorAll('img')) {
        const src = image.getAttribute('src') || ''

        if (!/^data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$/i.test(src)) {
            image.remove()
        }
    }

    return {
        title: scrollName(path),
        html: parsed.body.innerHTML,
        bytes,
        messages: result.messages
    }
}