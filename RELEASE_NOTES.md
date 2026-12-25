# Glyph v0.1.1 - The Illustrator's Seal

Glyph expands beyond native scrolls with direct saving
to existing Microsoft Word documents.

## New Features

- Direct DOCX saving through Ctrl+S and File > Save.
- Retention of the original Word document filename.
- Append text and embedded PNG/JPEG illustrations.
- Package-preserving Word document updates.
- Basic text editing for compatible plain-text documents.
- Native recovery backups before DOCX replacement.
- External modification detection.
- Automatic clean-state tracking after successful saves.

## Preservation Architecture

- Word Forge: native DOCX content generation.
- Compatibility Gate: unsupported-content detection.
- Preservation Vault: verified replacement and recovery.
- Illustrator's Seal: image and relationship integration.

## Validation

- Six native preservation tests passed.
- Nineteen compatibility gate trials passed.
- Illustrated DOCX persistence verified through a full
  Glyph application restart using a real development notebook.

- Microsoft Word interoperability verified using the updated illustrated DOCX.

## Current Limitations

- Illustrated DOCX updates currently support appended content.
- Arbitrary edits to existing complex Word structures are
  not yet supported.
- Save As continues to use the native .glyph format.
- Full Microsoft Word formatting fidelity is not guaranteed.
- Recovery backups are retained alongside updated documents.

The enchanted scriptorium continues to evolve.