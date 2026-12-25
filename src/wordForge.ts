import {
    Document,
    Packer,
    Paragraph,
    TextRun,
    ImageRun,
    HeadingLevel
} from 'docx'

import JSZip from 'jszip'
import type { JSONContent } from '@tiptap/core'

type InlineRun = TextRun | ImageRun

function textRun(node: JSONContent): TextRun {
    const marks = new Set(
        (node.marks || []).map(mark => mark.type)
    )

    const supported = [
        'bold', 'italic', 'underline', 'strike'
    ]

    for (const mark of marks) {
        if (!supported.includes(mark)) {
            throw new Error(`Unsupported Word mark: ${mark}`)
        }
    }

    return new TextRun({
        text: node.text || '',
        bold: marks.has('bold'),
        italics: marks.has('italic'),
        strike: marks.has('strike'),
        underline: marks.has('underline') ? {} : undefined
    })
}

async function imageRun(node: JSONContent): Promise<ImageRun> {
    const src = String(node.attrs?.src || '')

    const match = src.match(
        /^data:image\/(png|jpeg|gif);base64,([A-Za-z0-9+/=]+)$/i
    )

    if (!match) {
        throw new Error('Unsupported Word illustration format.')
    }

    const binary = atob(match[2])
    const data = Uint8Array.from(binary, c => c.charCodeAt(0))

    const image = new Image()
    image.src = src
    await image.decode()

    const width = Number(node.attrs?.width) || image.naturalWidth
    const height = Number(node.attrs?.height) ||
        width * image.naturalHeight / image.naturalWidth

    const scale = Math.min(1, 600 / width, 800 / height)

    const type = match[1].toLowerCase() === 'jpeg'
        ? 'jpg'
        : match[1].toLowerCase() as 'png' | 'gif'

    return new ImageRun({
        type,
        data,
        transformation: {
            width: Math.max(1, Math.round(width * scale)),
            height: Math.max(1, Math.round(height * scale))
        }
    })
}

async function inlineRuns(
    nodes: JSONContent[]
): Promise<InlineRun[]> {
    const runs: InlineRun[] = []

    for (const node of nodes) {
        switch (node.type) {
            case 'text':
                runs.push(textRun(node))
                break

            case 'hardBreak':
                runs.push(new TextRun({ break: 1 }))
                break

            case 'image':
                runs.push(await imageRun(node))
                break

            default:
                throw new Error(
                    `Unsupported inline Word node: ${node.type}`
                )
        }
    }

    return runs
}

export async function forgeWord(
    content: JSONContent,
    title: string
): Promise<Uint8Array> {
    if (content.type !== 'doc') {
        throw new Error('Invalid document root.')
    }

    const paragraphs: Paragraph[] = []

    const headings = [
        HeadingLevel.HEADING_1,
        HeadingLevel.HEADING_2,
        HeadingLevel.HEADING_3,
        HeadingLevel.HEADING_4,
        HeadingLevel.HEADING_5,
        HeadingLevel.HEADING_6
    ]

    for (const node of content.content || []) {
        switch (node.type) {
            case 'paragraph':
                paragraphs.push(new Paragraph({
                    children: await inlineRuns(node.content || [])
                }))
                break

            case 'heading':
                paragraphs.push(new Paragraph({
                    heading: headings[
                        Math.max(0, Math.min(5,
                            Number(node.attrs?.level || 1) - 1
                        ))
                    ],
                    children: await inlineRuns(node.content || [])
                }))
                break

            case 'image':
                paragraphs.push(new Paragraph({
                    children: [await imageRun(node)]
                }))
                break

            default:
                throw new Error(
                    `Unsupported Word block: ${node.type}`
                )
        }
    }

    if (!paragraphs.length) {
        paragraphs.push(new Paragraph(''))
    }

    const document = new Document({
        creator: 'Glyph',
        title,
        sections: [{
            children: paragraphs
        }]
    })

    const blob = await Packer.toBlob(document)
    const bytes = new Uint8Array(await blob.arrayBuffer())

    const zip = await JSZip.loadAsync(bytes, {
        checkCRC32: true
    })

    for (const part of [
        '[Content_Types].xml',
        '_rels/.rels',
        'word/document.xml'
    ]) {
        if (!zip.file(part)) {
            throw new Error(`Missing Word package part: ${part}`)
        }
    }

    const xml = await zip.file('word/document.xml')!.async('string')
    const parsed = new DOMParser().parseFromString(xml, 'application/xml')

    if (parsed.querySelector('parsererror')) {
        throw new Error('Invalid Word document XML.')
    }

    return bytes
}