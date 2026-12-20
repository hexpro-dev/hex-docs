# Scan your first tag

A first read takes about ten seconds once the tag is in your hand. Most
of that is finding the spot on the phone where the antenna sits, which
is further up the back than people expect.

![The back of a phone with the antenna band across its top edge, and a tag held against it](hexdocs:asset/b832e125091db7ba2f73d2df14ce9ac4e7559e3811283f647930502ace9dada5.svg)

**Where the antenna sits on the back of the phone**

## Before you start

Fixture App uses the NFC reader in the phone, so there is nothing to
pair and nothing to charge. Any iPhone from the iPhone 7 onwards,
running iOS 16 or later, can read a tag.

You need a tag the reader can talk to, and a clear path to it:

- [x] An iPhone 7 or later running iOS 16 or newer
- [x] Fixture App 1.0 or later, installed from the App Store
- [ ] An NTAG 213, NTAG 215 or MIFARE Ultralight tag
- [ ] A case thinner than 3 mm, or no case at all

> **Caution: Do not force a tag against the phone**
>
> Fixture App needs about two seconds of contact to finish a write. Pressing
> harder does not shorten that, and a tag creased against a metal case can
> crack the antenna inside the inlay.

Keep the tag flat and still until the Scan sheet shows the green confirm
bar. If the write is interrupted the tag keeps its previous contents, so a
failed write is safe to retry.

Not every tag answers. MIFARE Classic tags stay silent on iPhone
because the reader does not speak their protocol, and some access
control tags answer only after a password exchange. The
[Chip support matrix](hexdocs:page/reference/chip-support.md) lists the chips
that have been tested against version 1.0.

## Read the tag

1. **Open the Scan sheet**

   Tap the large circle in the middle of the Library screen, or press and
   hold the app icon on the Home Screen and choose Scan. The sheet slides
   up and the status line reads "Ready for a tag".

   The reader stays awake for 60 seconds. If nothing comes within range
   the sheet closes itself, and nothing is added to the Library.

2. **Hold the tag against the top of the phone**

   Rest the top edge of the phone flat against the tag and keep both
   still. The status line changes to "Tag detected" and the phone plays a
   short tick.

   Position matters more than pressure:

   - The antenna runs across the top edge, about a centimetre below the
     camera bar.
   - Keep the tag square to the phone rather than at an angle.
   - Move a MagSafe wallet or a metal card out of the way first.

3. **Check the records and save**

   When the read finishes the sheet lists every NDEF record on the tag, in
   the order they are stored. Fixture App recognises URL, text and Wi-Fi
   records and shows a preview of each one. Anything else is listed as raw
   bytes.

   Tap Save to keep the tag, or Discard to close the sheet without writing
   anything to the Library.

![The Scan sheet waiting for a tag](hexdocs:asset/b9922ff72601d007f508e4b11a31c7cd3215b8115dfd0ab2da6a584f98bbacb7.png)

**The Scan sheet, waiting for a tag to come within range**

> **Warning: A partial read looks like a success**
>
> Tags with a password-protected area answer the first part of a read and
> refuse the rest. Fixture App shows what it got and puts "Records
> incomplete" under the tag name. Look for that line before you trust a
> read of an access control tag.

> **Tip:** Turn on Settings > Scanning > Keep sheet open to read several tags in
> one go. The Library groups everything from that session under a single
> heading.

## After the read

Saved tags land in the Library, newest first, with the chip type and
the time of the read under the name. Tapping one opens Tag detail,
which shows the raw bytes beside the decoded records.

![A completed read listing three NDEF records](hexdocs:asset/b9922ff72601d007f508e4b11a31c7cd3215b8115dfd0ab2da6a584f98bbacb7.png)

Renaming a tag changes only what you see in the Library. Nothing is
written back to the tag itself unless you use the Write sheet, which is
a separate procedure.

## If the read does not finish

The reader retries on its own. The first two attempts happen quietly,
within about a second of each other. From the third attempt the sheet
starts reporting what it is doing:

3. "Still looking" appears in the status line and the tick stops.
4. The reader falls back to a slower polling rate.
5. The session ends with "Tag lost before the read finished".

A read that reaches the fifth attempt twice in a row is usually the
tag, not the phone. [When a scan does not work](hexdocs:page/guide/troubleshooting.md)
walks through the causes in the order worth checking them.
