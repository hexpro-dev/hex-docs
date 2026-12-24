---
name: docs-authoring
description: Write, illustrate, translate and review a documentation page. Use when adding or editing a page under docs/site, when translating one into the project's other languages, when reviewing a translation, or when adding an image to a page.
---

# Authoring a documentation page

One workflow in five sections, done in order by the same agent in one session. It is one
skill rather than four because that is how the work actually happens: you write a page,
you illustrate it, you translate it, you check the translation, and stopping halfway
leaves the tree in a state the checks report on.

## 1. See what is there before adding to it

```hexdocs-cli
hexdocs pages
```

Two state columns, and they are not the same question:

- `state` is the page's own translation state, which is what the coverage counts and what
  tells you which files to open.
- `effectiveState` is the worst of the page and every snippet it transcludes, which is
  what a reader actually gets. A `current` page full of stale snippets is not current to
  the person reading it.

Read the existing pages in the section you are adding to before writing. Terminology
consistency across a manual matters more than any individual sentence, and the project's
glossary in `docs/site/docs.json` is the authority on it.

## 2. Create the page

```hexdocs-cli
hexdocs scaffold page --slug guide/writing-a-tag --title "Writing a tag" --locale en
```

It returns file contents. Write them with the Write tool; the command does not touch the
filesystem, so every change is visible in the transcript and in git.

**`scaffold page` never overwrites.** If the file exists it is omitted from the result and
a note says so. Editing an existing page is Read then Edit, not a scaffold.

The slug is the filename and is not a front matter field, so a page cannot disagree with
its own address. `index.md` is the section root and serves the section's address with no
trailing slash, spelled like any leaf: `content/en/guide/index.md` is at `<mount>/guide`.
So `guide.md` beside `guide/index.md` would be two pages at one address, and the compiler
reports it as a `slug-reserved` error naming both files. That holds across languages too:
`content/ja/guide.md` beside `content/en/guide/index.md` is the same collision.

### Front matter

`title` and `description` are required. `description` has a maximum and no minimum: a
floor measured in characters is a floor on Latin, and correct Japanese is roughly half the
character count for the same content. The same reasoning already applied to `title`, where
a three-character minimum rejected 指南, which is two characters and is correct.

Ordering is `nav.json`, never a number in front matter. `nav.json` is language neutral and
references slugs, and titles come from each locale's own front matter. That is what makes
"a page cannot exist in one language and not another" a checkable property.

### Writing the body

Start at heading level two. The page title is already the only `h1`, and a second one
gives the page two document outlines, which is what a screen reader and a crawler each
read to decide what the page is about.

The house rules are not preferences and several are protected, meaning a project cannot
lower them:

- **No em dashes.** Use commas, parentheses, colons or separate sentences. The one
  exception is narrow and deliberate: an em dash is recognised as a status glyph when it
  is the **entire content of a table cell**, meaning "not applicable". Anywhere else it is
  a finding, including in a heading and including in a list item.
- **No en dashes in prose.** Numeric ranges only.
- **No decorative unicode.** Check marks, crosses, warning signs, arrows used as bullets
  or emphasis, and emoji. A check mark in a support matrix is different: the compiler turns
  a recognised status glyph into a `status` node before any prose rule runs, so it is data
  and it is fine. One in a sentence is decoration and is not.
- No "it's not just X, it's Y", no "whether you're X or Y", no "unlock", "leverage",
  "seamless", "robust", "delve", "elevate", "empower". No rhetorical question openers
  answered by the next sentence. No three-adjective triads.
- Australian English: organise, licence as a noun, centre.

Vary sentence length deliberately. State things directly. Let a plain sentence stand
without a flourish, and cut any sentence that exists only to introduce the next one.

### Folding a long table cell

A row is as tall as its tallest cell, so one long note pushes every status in the row, and
every row after it, down the screen. Fold the detail behind a question mark with
`:more[...]`, written inline:

```markdown
| NTAG213 | 144 bytes user memory. :more[Write protection confirmed on real tags after the September 2026 rework; read protection has not been run on the reworked code.] |
```

The reader sees the lead and a circled question mark. Hovering shows the folded text as a
popover; clicking or tapping replaces the mark with the text, in the cell. With no script
and in print it is simply shown. It is still searched, still in the raw markdown and still
read by every house rule, so folding is never a way to hide a sentence from a check.

- Keep the lead self-sufficient: the fact a reader scans the column for (a size, whether
  it was tested, a yes or a no) stays visible, and only the supporting detail folds.
- Fold at a sentence boundary, and put a space before `:more[` in Latin text. A CJK or
  Arabic letter may sit directly before it; an ASCII letter or digit may not, which is what
  keeps `key:value[0]` literal.
- Inside it, a link and inline code work as usual. A literal `]` that does not close a link
  is escaped `\]`, and in a table a literal `|` is `\|`, as everywhere in a table.
- It is refused, as an `unsupported-syntax` error, in a heading, inside link text, in image
  alt text, inside another `:more`, in a directive's label, when empty, with `{...}`
  attributes, and wherever removing its markers would change the text around it: first on a
  line before `#`, `-`, `>`, a fence or `:::`, right after `]` before `(`, or between two
  backtick runs. Put a word between the marker and the punctuation.
- `table-cell-width` warns on a cell whose visible text, the folded part excluded, is
  wider than 200 display columns, or 400 in a table of two columns (a CJK character counts
  as two). That warning is the cue
  to fold.
- Fold supporting detail, never a step, a warning or the only statement of a limitation:
  a reader who never hovers has to come away with everything they need to act safely.

## 3. Add an image, if the page needs one

Put it under `docs/site/assets/` and reference it from the page. Two things are checked
and both are refusals rather than conversions:

**Colour space.** An iOS screenshot comes off the device in Display P3, tagged with a PNG
`cICP` chunk, and that tag is the only record of what the numbers mean. Dropping it without
converting makes P3 numbers get read as sRGB, so every colour lands short and the asset
looks flat. `asset-colour-space` refuses an unconverted P3 asset rather than converting it,
because the conversion has to be deterministic for the bundle to be byte reproducible and
every encoder available here is a shell out whose output varies by build. Convert before
adding: `ffmpeg` with `zscale` from `smpte432` to `bt709`, and check what the file declares
first, per file, never in a batch. Forcing the conversion on a file already in sRGB
oversaturates it by roughly forty per cent, which is the same bug in reverse.

**SVG.** An SVG asset is a same-origin document on the consuming site, not only an `<img>`
source, so `asset-svg-unsafe` publishes only what is on an allowlist: drawing elements in the
SVG namespace, geometry and presentation attributes, and `href` or `url()` pointing at a
fragment of the same file. Scripts, links, images, animation, foreign content and editor
metadata are refused. Export as plain SVG and remove the editor namespaces before adding one.

Write real alt text. An image with an empty alt attribute is announced as nothing, which
is right for decoration and wrong for a screenshot the paragraph refers to.

### Screenshots and diagrams

An image alone in its paragraph is a figure, and `:::figure[Caption]` around one gives it a
caption. Every figure is drawn no wider than 20rem, so every screenshot shows the app at one
scale. A diagram, chart or drawing made for the page is not a screen and has no scale to
keep: at 20rem its labels shrink to under half the size they were drawn at. Mark it as a
diagram and it is drawn up to the reading measure, 42rem, and across the whole column on a
phone, centred, with the same border and caption:

```markdown
:::diagram[How far a phone's field reaches]
![A phone above a tag, with the field fading out about four centimetres from the antenna](../../../assets/field-range.svg)
:::
```

- Use it only for an image drawn for the column. A screenshot stays a figure even when it is
  a wide crop: the shape of the file never decides the width.
- Draw it 672 CSS pixels across or wider: an SVG with `width="672"`, or a raster 1344 pixels
  across for a sharp 2x display. A narrower image is drawn at its own size and never stretched.
- The caption is optional (`:::diagram` on its own line), and it is translated like any other.
  Each language links its own copy of a worded image.
- These misspellings are each an `unsupported-syntax` error on the line to fix, with the
  corrected line where there is one: two colons (`::diagram`, `::Diagram[...]`, and a `::`
  close), full-width colons (`：：：diagram[...]` and its close), a name a letter or two out
  (`:::diagramm` is offered `:::diagram`), a capital (`:::Diagram[...]`), a space
  (`:::diagram [...]`), a bare label (`:::diagram Caption`) and attributes
  (`:::figure[...]{.wide}`). A diagram inside a figure, or a figure inside a diagram, is
  refused too, including one a snippet brings in through `::include`.

### Figures beside the text

`:::figure-start[Caption]` and `:::figure-end[Caption]` put a figure at one side of the
column, at most 16rem wide, and the paragraphs and lists after it wrap around its rectangle.
`:::cutout-end` does the same at the end side for a picture on a transparent background, and
the ends of the lines follow its outline. Start and end follow the page's direction, so
`figure-end` is on the right in English and on the left in Arabic.

```markdown
:::figure-end[An NTAG213 sticker, shown about actual size.]
![A round white NFC sticker with its coiled antenna visible through the paper](../../../assets/ntag213-sticker.png)
:::

The coil around the edge is the antenna. Hold the middle of the sticker
over the phone's reader and keep it still until the phone responds.
```

- Put the marker directly above the paragraph the figure belongs beside. A heading, table,
  fence, callout or another figure starts below it, and `figure-wrap-text` refuses a marker
  with no text after it.
- Give it text to stand beside: about ten lines, roughly 400 characters of English, for a
  16rem figure as tall as it is wide. `figure-wrap-length` warns, per language, when the text
  stops more than four lines above the figure's foot.
- Draw the image for 16rem: a raster 512 or 768 pixels wide, or an SVG with `width="256"`. A
  cutout is a PNG with a transparent background, cropped close to the object, that reads on
  the dark page and on white paper; `figure-cutout-image` refuses a JPEG, a PNG with no
  transparent pixel and an interlaced PNG. A cutout takes no caption.
- On a phone, in a window between about 960 and 1250 pixels wide, and in print, the figure is
  drawn centred in the column instead. Never write "on the right" or "on the left" about it.
- Only at the top level of a page. Inside a callout, a list, a step, a quotation or a
  snippet, use `figure` or `diagram`.
- `left` and `right` are refused, and the finding names the side for the page's direction:
  `:::figure-right` is offered `figure-end` on an English page and `figure-start` on an Arabic
  one. `:::cutout-start` is refused with no suggestion, because a cutout sits at the end side
  only; use `figure-start` there.

## 4. Check before claiming it is done

```hexdocs-cli
hexdocs check --category house-style
hexdocs check
```

Read `consequence` on anything you are tempted to dismiss. Run the unfiltered check as
well: a filter narrows the report and the summary is re-derived over what is left, so a
clean filtered run says nothing about the categories it excluded.

## 5. Translate, into the project's other languages

A project's languages are `i18n.locales` in `docs/site/docs.json`. Scaffold the page in every one
of them but English; this is the command for a project in the first seven:

```hexdocs-cli
hexdocs scaffold page --slug guide/writing-a-tag --locale zh --locale ar --locale es --locale ja --locale fr --locale pt-BR
```

Each scaffolded file carries `translated: false` in its front matter and a body that is the
source's headings with a TODO under each. **It is never a copy of the English prose**, and
that is the single most important property of this step. A scaffolder that copied the
English and marked it translated would put English prose into production in every locale as
Chinese, Arabic and Japanese documentation, permanently, with nothing able to report it,
because there would be no state between "missing" and "done".

Two independent things then make the compiler grade the file `scaffolded`, and either
alone is enough: the flag, and a body that is byte-identical to the source. Remove the
flag when you have actually translated the file, and not before.

A translation goes stale when its English page changes. Retranslate it, or, when you have read
the change against the translation and nothing needs to follow it, say so in the translation's
front matter:

```yaml
comparedWith: 3f2a9c1d4e5b6a78
unchangedBecause: The English only corrected a spelling.
```

`hexdocs check` prints the id to copy, without quotes. It is git's id for the English file as it
stands. The page reads current for as long as the English is that text, and goes stale by itself
when it changes. The finding then gives the `git diff` that shows what changed since the text you
compared. If git does not know the id, that text was never kept, which happens when it was only
ever on a branch that was squashed: compare the whole page.

Write the reason for the person reviewing the page. It is not published, but anybody who can read
the file can read it. Never add the two lines to a page you have not compared: no command writes
them, on purpose. When you do retranslate the page, remove both. A snippet takes the same two
lines.

While translating:

- The glossary in `docs/site/docs.json` is binding. A `do-not-translate` term stays in
  English, because localising a chip part number makes the page unfindable by the person
  reading the part number off the chip. A `translate` term has exactly one spelling per
  language, which is what stops one manual written across three sessions using three words
  for the same object.
- Keep the heading set. `heading-set-matches-source` is an error when the translation is
  current and a warning when it is already stale, because the alternative deadlocks: add
  one heading to an English page and the only ways to publish would be to retranslate six
  pages immediately or delete them.
- Arabic is right to left, and the source order of a bidirectional run matters. Do not
  strip U+200F.
- Keep every figure line as the source has it: the same container name, in the same place.
  `figure-end` is drawn on the left of an Arabic page by itself, so never swap `start` and
  `end` in a translation. Each language is checked on its own for text beside a figure
  (`figure-wrap-length`): a translation that runs shorter than the source may need a figure
  moved above a longer passage, which is a change to make in every language.
- Wrap a source line anywhere in Chinese and Japanese, between words in Korean and every
  language written with spaces, and in Thai only where the text already has a space. A line
  break inside a paragraph becomes a space on the page, and Thai puts one between phrases, not
  words. When in doubt, leave a Thai paragraph on one line.
- `zh` on the web is `zh-Hans` in an app's string catalogue, and `zh-Hant` is Traditional
  Chinese in both. Normalise at the boundary. The codes are the ones in
  `src/contracts/locales.ts` (`nb` not `no`, `he` not `iw`, `id` not `in`); a language missing
  from that list has to be added there with its strings before a directory for it compiles.
- Adding a language to `i18n.locales` makes every group label in `nav.json` and every
  `translate` term in the glossary owe a word in it. `hexdocs check` lists them.

## 6. Review a translation

```hexdocs-cli
hexdocs check --locale ja
hexdocs page guide/writing-a-tag --locale ja
```

Read the page itself, not only the report. What the checks cannot tell you is whether
the Japanese reads like documentation or like translated English, whether the Arabic
reading order is right, and whether a table makes sense to somebody using a screen reader.
Those are the three things marked as a person's job, and saying so is more useful than a
green report that implies otherwise.

`hexdocs page` returns the markdown the bundle stores, which is not the file on disk. The
includes are expanded, and every link and image destination has been rewritten to a token
the site replaces with a real address when it serves the file: a page link reads
`hexdocs:page/<slug>.md` and an image reads `hexdocs:asset/<sha256>.<ext>`. Never copy one
of those into a source file. In source, a link is relative to the file it is written in
and an image is a relative path to `docs/site/assets/`, and `link-resolves` refuses the
token as an error.

The directives are written out as plain markdown too, because this is the text agents read
at `<slug>.md` and in `llms-full.txt`. A procedure is a numbered list with each step's title
in bold, a callout is a quotation that opens with its label (`> **Warning:** ...`), a
caption is a bold line, `{#id}` is gone from the heading, and `:more[...]` loses its
markers and keeps its text where it was written. That is output, not a way to write source:
keep writing `::::steps`, `:::warning[Title]`, `{#id}` and `:more[...]`, because to the
compiler a numbered list is not a procedure, a quotation is not a callout and a sentence is
not folded, so none of them gets the structured data or the styling the directive gets.
