<!-- © 2026 Dtwo, Inc. -->

# Page length (reference)

**One page is the target, not a rule.** A gateway with four or five systems fits comfortably. A gateway with
ten does not, and squeezing it in produces a document nobody can read. When the content does not fit, let it
run to a second page.

### Type floors — never go below these to save a page

| element | minimum |
|---|---|
| headline | 24pt |
| opening paragraph | 10pt |
| card description | 8.5pt |
| step body | 8.5pt |
| example ask | 8.5pt |
| code block | 8pt |

Trimming spacing is fine. Going under these sizes is not. If it still doesn't fit, add the page.

### Card grid by server count

| systems | layout | expect |
|---|---|---|
| 1–4 | one row, `flex:1` each | one page |
| 5–8 | wrap to rows of four, `flex:0 0 calc(25% - 10px)` | one page, tight |
| 9+ | rows of four, same as above | two pages |

`.systems` already carries `flex-wrap:wrap` in the template, so wrapping only needs the per-card `flex` basis
above. With four or fewer, leave `flex:1` and they fill the row.

### Going to two pages

The single-page template pins the page to `11in` with `overflow:hidden` and absolutely positions the footer,
so a second page's content is silently **clipped**, not flowed. Switch these before rendering anything longer:

```css
.page{
  width:8.5in;
  min-height:11in;   /* was: height:11in */
  height:auto;
  overflow:visible;  /* was: hidden — this is what clips page 2 */
}
.foot{
  position:static;   /* was: absolute with bottom:.34in */
  margin:.5in .68in .34in;
}
.sys, .step, .exq{ break-inside:avoid; }
.sec{ break-inside:avoid; }
```

Put the break between **What's in the package** and **Setup instructions**, so the masthead and the system
cards carry page one and the steps start clean on page two. Never split a row of cards, a row of steps, or a
single step across the break. Force it with `break-before:page` on the setup section if the natural break
lands badly.

The footer flows to the end of the last page. That is correct — it is a sign-off, not a running footer.

### Always look at the result

Render to PNG and Read every page. Prefer poppler, which shows the PDF exactly as printed:

```bash
pdftoppm -png -r 90 guide.pdf op        # one op-N.png per page
```

If `pdftoppm` is not installed, fall back to the Chrome you already found — don't ask the user to install
anything:

```bash
"$CHROME" --headless --no-sandbox --disable-gpu --hide-scrollbars \
  --window-size=816,1056 --screenshot=op.png "file:///ABSOLUTE/PATH/guide.html"
```

Replace `/ABSOLUTE/PATH` with the full path of the directory that holds `guide.html`.

`816×1056` is one Letter page at 96 dpi. For a two-page document use `--window-size=816,2112`. The screenshot
renders screen layout, not print, so it catches clipping, overflow and footer collisions but does **not** show
where the print page break falls — on a two-page document, also confirm the PDF has two pages
(`grep -ao '/Count [0-9]*' guide.pdf | awk '{print $2}' | sort -n | tail -1` prints the page count) and tell the user the break
position was checked from the CSS rather than the rendered PDF.

Confirm: nothing clipped at a page edge, no card or step orphaned alone at the top of page two, no text
colliding with the footer, and page one not left half empty by a premature break.

If the result is one page with a lot of empty space at the bottom, push `.sec` margin-top, `.body`
padding-top, and card padding up until the content fills it. Starting points for the common shapes:

| cards / steps | `.sec` margin-top | `.body` padding-top | card padding |
|---|---|---|---|
| 4 cards, 4 steps | `.28in` | `.3in` | `14px 13px 15px` |
| 4 cards, 3 steps | `.36in` | `.36in` | `15px 13px 16px` |
| 3 cards, 3 steps | `.42in` | `.4in` | `17px 16px 18px` |
