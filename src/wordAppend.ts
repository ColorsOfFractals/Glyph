import JSZip from 'jszip'
import type { JSONContent } from '@tiptap/core'
import { forgeWord } from './wordForge'

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const P = 'http://schemas.openxmlformats.org/package/2006/relationships'
const C = 'http://schemas.openxmlformats.org/package/2006/content-types'
const WP = 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing'
const PIC = 'http://schemas.openxmlformats.org/drawingml/2006/picture'

const MAIN = 'word/document.xml'
const RELS = 'word/_rels/document.xml.rels'
const TYPES = '[Content_Types].xml'

function parse(xml: string): XMLDocument {
    const doc = new DOMParser().parseFromString(xml, 'application/xml')
    if (doc.querySelector('parsererror') || doc.doctype) {
        throw new Error('Unsupported or invalid Word XML.')
    }
    return doc
}

async function readXml(zip: JSZip, path: string) {
    const part = zip.file(path)
    if (!part) throw new Error(`Missing package part: ${path}`)
    return parse(await part.async('string'))
}

function serialize(doc: XMLDocument) {
    return new XMLSerializer().serializeToString(doc)
}

function bodyOf(doc: XMLDocument): Element {
    const body = doc.getElementsByTagNameNS(W, 'body')[0]
    if (!body) throw new Error('Missing Word body.')
    return body
}

export function appendedNodes(
    baseline: JSONContent,
    edited: JSONContent
): JSONContent[] | null {
    const before = baseline.content || []
    const after = edited.content || []

    if (after.length <= before.length) return null

    for (let i = 0; i < before.length; i++) {
        if (JSON.stringify(before[i]) !== JSON.stringify(after[i])) {
            return null
        }
    }

    return after.slice(before.length)
}

export async function appendWord(
    original: Uint8Array,
    additions: JSONContent[]
): Promise<Uint8Array> {
    const limit = 50 * 1024 * 1024

    if (original.length > limit) {
        throw new Error('Original exceeds save size limit.')
    }

    if (!additions.length) {
        throw new Error('No appended content.')
    }

    for (const node of additions) {
        if (!['paragraph', 'image'].includes(node.type || '')) {
            throw new Error('Unsupported appended block.')
        }
    }

    const zip = await JSZip.loadAsync(original, {
        checkCRC32: true
    })

    for (const name of Object.keys(zip.files)) {
        if (
            /(^|\/)_xmlsignatures\//i.test(name) ||
            /vbaProject/i.test(name)
        ) {
            throw new Error('Signed or macro-enabled document protected.')
        }
    }

    if (zip.file('word/settings.xml')) {
        const settings = await readXml(zip, 'word/settings.xml')
        if (settings.getElementsByTagNameNS(W, 'documentProtection').length) {
            throw new Error('Protected Word document.')
        }
    }

    const target = await readXml(zip, MAIN)
    const targetBody = bodyOf(target)
    const targetRels = await readXml(zip, RELS)
    const targetTypes = await readXml(zip, TYPES)

    const sections = Array.from(targetBody.children)
        .filter(el => el.namespaceURI === W && el.localName === 'sectPr')

    if (sections.length > 1 ||
        (sections.length && sections[0] !== targetBody.lastElementChild)) {
        throw new Error('Unsupported final section placement.')
    }

    const section = sections[0] || null

    const originalChildren = Array.from(targetBody.children)
    const originalXml = originalChildren.map(
        el => new XMLSerializer().serializeToString(el)
    )

    const donorBytes = await forgeWord({
        type: 'doc',
        content: additions
    }, 'Glyph Appendix')

    const donor = await JSZip.loadAsync(donorBytes, {
        checkCRC32: true
    })

    const donorDoc = await readXml(donor, MAIN)
    const donorRels = await readXml(donor, RELS)
    const donorBody = bodyOf(donorDoc)

    const relationshipIds = new Set(
        Array.from(targetRels.getElementsByTagNameNS(P, 'Relationship'))
            .map(el => el.getAttribute('Id') || '')
    )

    const relationshipMap = new Map<string, string>()

    let counter = 1

    function nextRelationship() {
        let id: string
        do { id = `rIdGlyph${counter++}` }
        while (relationshipIds.has(id))
        relationshipIds.add(id)
        return id
    }

    let drawingId = 1

    for (const el of Array.from(
        target.getElementsByTagNameNS(WP, 'docPr')
    ).concat(Array.from(
        target.getElementsByTagNameNS(PIC, 'cNvPr')
    ))) {
        drawingId = Math.max(
            drawingId,
            Number(el.getAttribute('id') || 0) + 1
        )
    }

    function ensureContentType(ext: string, mime: string) {
        const defaults = Array.from(
            targetTypes.getElementsByTagNameNS(C, 'Default')
        )

        const existing = defaults.find(el =>
            el.getAttribute('Extension')?.toLowerCase() === ext
        )

        if (existing) {
            if (existing.getAttribute('ContentType') !== mime) {
                throw new Error('Conflicting image content type.')
            }
            return
        }

        const element = targetTypes.createElementNS(C, 'Default')
        element.setAttribute('Extension', ext)
        element.setAttribute('ContentType', mime)
        targetTypes.documentElement.appendChild(element)
    }

    async function mapImage(oldId: string): Promise<string> {
        const mapped = relationshipMap.get(oldId)
        if (mapped) return mapped

        const rel = Array.from(
            donorRels.getElementsByTagNameNS(P, 'Relationship')
        ).find(el => el.getAttribute('Id') === oldId)

        if (!rel ||
            rel.getAttribute('Type') !== R + '/image' ||
            rel.getAttribute('TargetMode') === 'External') {
            throw new Error('Unsupported appended relationship.')
        }

        const source = rel.getAttribute('Target') || ''

        if (!/^media\/[A-Za-z0-9_.-]+\.(png|jpe?g)$/i.test(source)) {
            throw new Error('Only embedded PNG and JPEG images are supported.')
        }

        const ext = source.split('.').pop()!.toLowerCase()
        const mime = ext === 'png' ? 'image/png' : 'image/jpeg'

        const part = donor.file('word/' + source)
        if (!part) throw new Error('Missing appended image.')

        const bytes = await part.async('uint8array')

        let filename: string
        do {
            filename = `glyph-${crypto.randomUUID()}.${ext}`
        } while (zip.file('word/media/' + filename))

        zip.file('word/media/' + filename, bytes)

        ensureContentType(ext, mime)

        const id = nextRelationship()
        const relationship = targetRels.createElementNS(P, 'Relationship')

        relationship.setAttribute('Id', id)
        relationship.setAttribute('Type', R + '/image')
        relationship.setAttribute('Target', 'media/' + filename)

        targetRels.documentElement.appendChild(relationship)
        relationshipMap.set(oldId, id)

        return id
    }

    for (const child of Array.from(donorBody.children)) {
        if (child.namespaceURI === W && child.localName === 'sectPr') {
            continue
        }

        if (child.namespaceURI !== W || child.localName !== 'p') {
            throw new Error('Unsupported generated appendix.')
        }

        const node = target.importNode(child, true)

        for (const el of [node, ...Array.from(node.querySelectorAll('*'))]) {
            for (const attr of Array.from(el.attributes)) {
                if (attr.namespaceURI !== R) continue

                if (attr.localName !== 'embed') {
                    throw new Error('Unsupported relationship attribute.')
                }

                el.setAttributeNS(
                    R,
                    'r:embed',
                    await mapImage(attr.value)
                )
            }

            if (
                (el.namespaceURI === WP && el.localName === 'docPr') ||
                (el.namespaceURI === PIC && el.localName === 'cNvPr')
            ) {
                el.setAttribute('id', String(drawingId++))
            }
        }

        targetBody.insertBefore(node, section)
    }

    for (let i = 0; i < originalChildren.length; i++) {
        if (new XMLSerializer().serializeToString(
            originalChildren[i]
        ) !== originalXml[i]) {
            throw new Error('Original document content changed.')
        }
    }

    zip.file(MAIN, serialize(target))
    zip.file(RELS, serialize(targetRels))
    zip.file(TYPES, serialize(targetTypes))

    const result = await zip.generateAsync({
        type: 'uint8array',
        compression: 'DEFLATE'
    })

    if (result.length > limit) {
        throw new Error('Updated document exceeds save size limit.')
    }

    const verified = await JSZip.loadAsync(result, {
        checkCRC32: true
    })

    const originalZip = await JSZip.loadAsync(original)
    const changed = new Set([MAIN, RELS, TYPES])

    for (const name of Object.keys(originalZip.files)) {
        if (originalZip.files[name].dir || changed.has(name)) continue

        const oldPart = await originalZip.file(name)!.async('uint8array')
        const newPart = verified.file(name)

        if (!newPart) {
            throw new Error(`Original package part missing: ${name}`)
        }

        const bytes = await newPart.async('uint8array')

        if (
            bytes.length !== oldPart.length ||
            oldPart.some((value, index) => value !== bytes[index])
        ) {
            throw new Error(`Original package part changed: ${name}`)
        }
    }

    await readXml(verified, MAIN)
    await readXml(verified, RELS)
    await readXml(verified, TYPES)

    return result
}