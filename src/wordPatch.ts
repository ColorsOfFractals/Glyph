import JSZip from 'jszip'
import type { JSONContent } from '@tiptap/core'
import { inspectWord } from './wordCompatibility'

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const XML = 'http://www.w3.org/XML/1998/namespace'

function plainText(node: JSONContent): string {
    if (node.type !== 'paragraph') {
        throw new Error('Direct save currently supports plain paragraphs only.')
    }

    return (node.content || []).map(child => {
        if (child.type !== 'text' || child.marks?.length) {
            throw new Error('Unsupported direct-save formatting.')
        }

        const text = child.text || ''

        if (/[\x00-\x1f]/.test(text)) {
            throw new Error('Unsupported text control character.')
        }

        return text
    }).join('')
}

export async function patchWord(
    original: Uint8Array,
    baseline: JSONContent,
    edited: JSONContent
): Promise<Uint8Array> {
    const inspection = await inspectWord(original)

    if (inspection.status !== 'candidate') {
        throw new Error(
            'Original Word document protected: ' +
            inspection.reasons.join('; ')
        )
    }

    const zip = await JSZip.loadAsync(original, {
        checkCRC32: true
    })

    const path = 'word/document.xml'
    const xml = await zip.file(path)!.async('string')

    const doc = new DOMParser().parseFromString(
        xml, 'application/xml'
    )

    const body = doc.getElementsByTagNameNS(W, 'body')[0]
    const children = Array.from(body.children)

    if (children.some(el =>
        el.namespaceURI !== W ||
        !['p', 'sectPr'].includes(el.localName)
    )) {
        throw new Error('Unsupported original document structure.')
    }

    const paragraphs = children.filter(el => el.localName === 'p')
    const before = baseline.content || []
    const after = edited.content || []

    if (paragraphs.length !== before.length ||
        after.length < before.length) {
        throw new Error('Paragraph mapping cannot be preserved.')
    }

    const section = children.find(el => el.localName === 'sectPr')

    if (section && section !== body.lastElementChild) {
        throw new Error('Unsupported section placement.')
    }

    for (let i = 0; i < paragraphs.length; i++) {
        const paragraph = paragraphs[i]

        if (Array.from(paragraph.children).some(el =>
            el.namespaceURI !== W ||
            !['pPr', 'r'].includes(el.localName)
        )) {
            throw new Error('Unsupported paragraph structure.')
        }

        const runs = Array.from(paragraph.children)
            .filter(el => el.localName === 'r')

        for (const run of runs) {
            if (Array.from(run.children).some(el =>
                el.namespaceURI !== W ||
                el.localName !== 't'
            )) {
                throw new Error('Original run formatting protected.')
            }
        }

        const texts = Array.from(
            paragraph.getElementsByTagNameNS(W, 't')
        )

        const originalText = texts.map(
            el => el.textContent || ''
        ).join('')

        const previous = plainText(before[i])
        const next = plainText(after[i])

        if (originalText !== previous) {
            throw new Error('Original text differs from imported text.')
        }

        if (previous === next) continue

        // Only modify a uniquely mapped text node.
        if (texts.length !== 1) {
            throw new Error('Multiple original text runs protected.')
        }

        texts[0].textContent = next
        texts[0].setAttributeNS(XML, 'xml:space', 'preserve')
    }

    for (const node of after.slice(before.length)) {
        const paragraph = doc.createElementNS(W, 'w:p')
        const run = doc.createElementNS(W, 'w:r')
        const text = doc.createElementNS(W, 'w:t')

        text.textContent = plainText(node)
        text.setAttributeNS(XML, 'xml:space', 'preserve')

        run.appendChild(text)
        paragraph.appendChild(run)
        body.insertBefore(paragraph, section || null)
    }

    zip.file(path, new XMLSerializer().serializeToString(doc))

    const result = await zip.generateAsync({
        type: 'uint8array',
        compression: 'DEFLATE'
    })

    const verified = await JSZip.loadAsync(result, {
        checkCRC32: true
    })

    const originalZip = await JSZip.loadAsync(original)

    for (const name of Object.keys(originalZip.files)) {
        if (originalZip.files[name].dir || name === path) continue

        const oldBytes = await originalZip.file(name)!.async('uint8array')
        const part = verified.file(name)

        if (!part) throw new Error(`Missing preserved part: ${name}`)

        const newBytes = await part.async('uint8array')

        if (
            oldBytes.length !== newBytes.length ||
            oldBytes.some((value, i) => value !== newBytes[i])
        ) {
            throw new Error(`Preservation check failed: ${name}`)
        }
    }

    return result
}