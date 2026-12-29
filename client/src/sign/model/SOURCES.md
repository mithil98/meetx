# Where the sign model comes from

- `isl_transformer.onnx`, `centroids.bin` and the names in `signs.json`: [aJoshiG/isl-recognition](https://github.com/aJoshiG/isl-recognition),
  commit `fe5f45ede321d6c9825e8bbb1e026fde13cd3f2c`, MIT license (see `LICENSE`). A few names in `signs.json` were tidied.
- Training data: **INCLUDE**, a dataset of Indian Sign Language by A. Sridhar, R. G. Ganesan, P. Kumar and M. Khapra,
  ACM Multimedia 2020, [doi:10.1145/3394171.3413528](https://doi.org/10.1145/3394171.3413528),
  [Zenodo 4010759](https://zenodo.org/records/4010759), CC BY 4.0.
- Training started from **Google Isolated Sign Language Recognition**, [Kaggle](https://www.kaggle.com/competitions/asl-signs), CC BY 4.0.

The videos of these datasets are not part of this project.

## What was measured

| Videos | Result |
| --- | --- |
| 21 clips from INCLUDE. The model learned from this dataset | 21 right words, no wrong word |
| 94 videos of known words from the ISLRTC dictionary: other signers, not used to choose the limits | 24 words shown, 16 right. 16 of the 94 words were found |
| 30 videos from the same dictionary with words outside the list | 26 stayed without a word, 4 got a wrong word |

The dictionary sometimes shows another variant of a sign than INCLUDE, so some misses are not mistakes of the model.
Below about five pictures per second most signs are missed. The panel says so when a device is too slow.
Nobody who signs every day has tested it live yet.
