# Third-party notices

ForgeMapToolkit ships React, React DOM and three.js (MIT) as packages; their
licences travel with them in `node_modules`. This file covers code that was
*copied or derived* into this repository, where no package carries the licence.

## Supreme Commander: Forged Alliance and FAF

The GLSL in `src/shared/terrain3d`, `src/shared/water3d` and `src/shared/scene3d` is ported
from the shaders of the game as FAF ships them (https://github.com/FAForever/fa,
`effects/`), and `public/assets` holds icons made after the game's. They belong to their
owners and are not covered by this project's licence; they are here so that a preview shows
what the game will show.

## Tailwind CSS 3 Preflight

`src/styles/base.css` is the CSS that Tailwind CSS 3.4.19 generated for this
project (its Preflight reset and the utility rules the project used), frozen
when Tailwind was removed. Preflight builds on modern-normalize
(https://github.com/sindresorhus/modern-normalize, MIT, Copyright (c) Sindre
Sorhus).

```
MIT License

Copyright (c) Tailwind Labs, Inc.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Anser

The 16-colour ANSI palette and the reverse-video defaults in
`src/components/shared/Ui/Ansi/ansi.jsx` follow Anser
(https://github.com/IonicaBizau/anser), which the CLI terminal used before.

```
The MIT License (MIT)

Copyright (c) 2012-25 Ionică Bizău <bizauionica@gmail.com> (https://ionicabizau.net)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
