"""Export the upstream Real-ESRGAN RRDB models for the CPU executor."""

from argparse import ArgumentParser
from pathlib import Path

import onnx
import torch
from spandrel import ModelLoader


def export(directory, scale, checkpoint):
    source = directory / checkpoint
    destination = directory / f"realesrgan-x{scale}.onnx"
    state = torch.load(source, map_location="cpu", weights_only=True)
    model = ModelLoader(device="cpu").load_from_state_dict(state["params_ema"]).model.eval()
    example = torch.zeros(1, 3, 48, 64)
    with torch.inference_mode():
        if tuple(model(example).shape) != (1, 3, 48 * scale, 64 * scale):
            raise ValueError(f"Unexpected output dimensions from {source.name}")
        torch.onnx.export(
            model, example, destination, opset_version=18, dynamo=False,
            input_names=["image"], output_names=["restored"], external_data=False,
            dynamic_axes={"image": {2: "height", 3: "width"}, "restored": {2: "out_height", 3: "out_width"}},
        )
    onnx.checker.check_model(destination)
    print(destination)


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path, help="Directory containing the official Real-ESRGAN .pth checkpoints")
    path = parser.parse_args().directory
    torch.set_num_threads(2)
    export(path, 2, "RealESRGAN_x2plus.pth")
    export(path, 4, "RealESRGAN_x4plus.pth")


if __name__ == "__main__":
    main()
