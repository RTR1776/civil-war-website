# Franklin walkthrough credits

[Listen to the recording](public/walkthrough/franklin.mp3) · [Read the script and historical sources](docs/walkthrough.md) · [Read the bundled licenses](docs/THIRD_PARTY_NOTICES.txt)

## Narration

The script and recorded performance were created for this project. A local neural
speech model read an original phonetic score. The voice combines two American
male presets, `expr-voice-3-m` and `expr-voice-2-m`, in a 65 to 35 ratio.
It does not portray an identified person. A specific regional accent has not
been independently authenticated.

- [KittenML, KittenTTS Nano 0.1](https://huggingface.co/KittenML/kitten-tts-nano-0.1) lists Apache 2.0. [Read its license](https://github.com/KittenML/KittenTTS/blob/364849a60c7584da5c4b3bd612df88551076876c/LICENSE).
- The [web distribution by clowerweb](https://github.com/clowerweb/kitten-tts-web-demo/tree/c174b1f5499100197b74e240df9e143bf6132840/public/tts-model) supplies the quantized ONNX model, voice embeddings and token vocabulary under [Apache 2.0](https://github.com/clowerweb/kitten-tts-web-demo/blob/c174b1f5499100197b74e240df9e143bf6132840/LICENSE).
- Only the finished MP3 plays in the walkthrough. The model and voice files are not distributed here. The background sounds in Explore are generated in the browser.

The three production inputs match these Git blob identifiers from the linked distribution.

| Input | Git blob |
| --- | --- |
| `model_quantized.onnx` | `92617fcb983a5629c85087db1e3f7b6016fb11bb` |
| `voices.json` | `0d5ac37d0ec166024defe07dcee37e5a4b7c6eab` |
| `tokenizer.json` | `89a298df73db112f6b2b3c4da02195ee51b12902` |

## Original art

The [Blender generator](scripts/blender/franklin.py) creates the figures, buildings,
landscape assets, tree and ground textures, title image and Carter House image.
The eleven [walkthrough stills](public/walkthrough) are renders from the site's
own [Three.js scene](src/features/battlefield/three) using its cameras.
The views illustrate the history. They are not historical photographs.
[Reconstruction notes and references](README.md#rebuilding-the-blender-assets)
describe where the interpretation begins.

The project supplies the original visuals, text and recording for this site.
The third-party licenses below apply to their respective components. No separate
reuse license is granted here for the project's original work.

## Fonts and code in the standalone edition

- [Cormorant Garamond](https://github.com/google/fonts/blob/main/ofl/cormorantgaramond/OFL.txt), copyright 2015 the Cormorant Project Authors, and [Spectral](https://github.com/google/fonts/blob/main/ofl/spectral/OFL.txt), copyright 2017 the Spectral Project Authors, use the SIL Open Font License 1.1.
- [Three.js](https://github.com/mrdoob/three.js/blob/r185/LICENSE), [React, React DOM and Scheduler](https://github.com/facebook/react/blob/main/LICENSE), and [Zustand](https://github.com/pmndrs/zustand/blob/main/LICENSE) use the MIT license.

The [complete font and runtime notices](docs/THIRD_PARTY_NOTICES.txt) are also
embedded in the standalone HTML. Historical sources are listed under
**Transcript & sources** within the walkthrough.
