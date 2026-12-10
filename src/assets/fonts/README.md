# Bundled fonts

The app's typefaces, bundled so the PWA keeps its look offline and never has
to go online for a font. Latin subset, woff2, from Google Fonts. All are
licensed under the SIL Open Font License 1.1 (https://openfontlicense.org).

`inter-normal.woff2` is further trimmed to the weights the CSS declares
(400–800) and to Latin-1 plus common punctuation, 48 → 29 kB, with fontTools:

```sh
fonttools varLib.instancer inter.woff2 wght=400:800 -o inter.ttf
pyftsubset inter.ttf --flavor=woff2 --layout-features='*' --output-file=inter-normal.woff2 \
  --unicodes='U+0020-007E,U+00A0-00FF,U+0131,U+0152-0153,U+02C6,U+02DA,U+02DC,U+2013-2014,U+2018-201A,U+201C-201E,U+2022,U+2026,U+2039-203A,U+20AC,U+2122,U+2190-2193,U+2212'
```

Check that no character the app uses gets dropped before replacing a file.

| File | Family | Used for |
|---|---|---|
| `fraunces-normal.woff2`, `fraunces-italic.woff2` | Fraunces | Mat labels, signs, the menu card |
| `caveat-normal.woff2` | Caveat | Chalk and handwriting |
| `inter-normal.woff2` | Inter | Game UI and body text (`styles/tokens.css`) |
