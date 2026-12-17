"""A local pipe, owned by Spring. No network socket, logs or remote inference."""

import json
import sys
from pathlib import Path

import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

cache = Path(__file__).resolve().parent.parent / ".data/atlas"
options = ort.SessionOptions()
options.intra_op_num_threads = 2
options.inter_op_num_threads = 1
options.enable_cpu_mem_arena = False
model = ort.InferenceSession(
    str(cache / "model_quantized.onnx"), options, providers=["CPUExecutionProvider"]
)
tokenizer = Tokenizer.from_file(str(cache / "tokenizer.json"))
tokenizer.enable_truncation(max_length=128)
tokenizer.enable_padding(pad_id=1, pad_token="<pad>")


def encode(batch):
    tokens = tokenizer.encode_batch(batch)
    ids = np.array([x.ids for x in tokens], dtype=np.int64)
    mask = np.array([x.attention_mask for x in tokens], dtype=np.int64)
    states = model.run(
        None,
        {
            "input_ids": ids,
            "attention_mask": mask,
            "token_type_ids": np.zeros_like(ids),
        },
    )[0]
    pooled = (states * mask[..., None]).sum(axis=1)
    return (
        (pooled / np.linalg.norm(pooled, axis=1, keepdims=True).clip(min=1e-6))
        .round(7)
        .tolist()
    )


for line in sys.stdin:
    texts = json.loads(line)
    print(
        json.dumps(
            [v for i in range(0, len(texts), 8) for v in encode(texts[i : i + 8])]
        ),
        flush=True,
    )
