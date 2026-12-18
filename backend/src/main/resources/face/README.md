# Local face models

All three original ONNX files are bundled in the Spring Boot application. No model download, API token or remote vision provider is involved at scan time. OpenCV 4.9.0 is provided by org.openpnp through Maven.

| Model | Source and license | SHA-256 |
|---|---|---|
| YuNet 2023mar | [OpenCV Zoo](https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet) · MIT | 8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4 |
| SFace 2021dec INT8 | [OpenCV Zoo](https://github.com/opencv/opencv_zoo/tree/main/models/face_recognition_sface) · Apache 2.0 | 2b0e941e6f16cc048c20aee0c8e31f569118f65d702914540f7bfdc14048d78a |
| anti-spoof-mn3 | [Open Model Zoo weights and source metadata](https://github.com/openvinotoolkit/open_model_zoo/blob/master/models/public/anti-spoof-mn3/model.yml) · [upstream model](https://github.com/kprokofi/light-weight-face-anti-spoofing) | c4c99af04603b62d7e44f6f4daeb33e0daeccc696008c0b1d62f6f5cebbb3262 |

License texts are included beside each file. The Open Model Zoo metadata links to an Apache 2.0 license. The original anti-spoofing project provides an MIT license. Both are included.

The server uses [OpenCV’s detector and aligned SFace features](https://docs.opencv.org/4.x/d0/dd4/tutorial_dnn_face.html) and the original [anti-spoof-mn3 image normalization and class order](https://docs.openvino.ai/2023.3/omz_models_model_anti_spoof_mn3.html). Thresholds are local demo settings. They have not been calibrated on a representative user population, lighting range or attack dataset.
