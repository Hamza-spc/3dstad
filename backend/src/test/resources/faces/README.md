# Camera test inputs

Six JPEG previews from [Synthetic Identity Faces by willalexm](https://huggingface.co/datasets/willalexm/synthetic-identity-faces/tree/871946d0dfd1fb9a1ff82df644d3729386fb68a8), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). These show fictitious adults. The test split provides identities id0002 and id0015 with poses base, v00 and v01. The dataset server supplied the JPEG encodings. The Java and Playwright tests resize, reposition and tilt the images in memory. The example screenshots of the scanner in renders/ticket-access use the same synthetic inputs with the app interface overlaid.

The production jar excludes these files. The tests check behavior and integration. They do not measure the accuracy of liveness detection on real hardware.
