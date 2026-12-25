# Before-and-after pictures

`npm run pictures -- <folder>` takes a picture of every page for one made-up rider on one fixed day (Wednesday 16 December 2026, midday), at Mac, iPad and iPhone sizes, in light and dark. `npm run pictures:compare -- <before> <after> [<sheets>]` makes a sheet for every page, before on the left and after on the right, and lists the pages that differ (`differ.txt`, `index.html`).

- `--app <copy of the code>` takes them of an earlier copy, with this copy's tool. `--only`, `--size` and `--light` take fewer.
- Pictures are drawn by Chrome (`CHROME_PATH`). On the build machine, `APPLE_ENGINE=1` draws the iPad and iPhone ones with Apple's own engine; compare only sets drawn by the same engine.
- `not-settled.txt` in each folder names any page that was still changing when its picture was taken, or could not be found.
