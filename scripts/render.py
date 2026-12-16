import bpy as B, sys, os, time

s = B.context.scene
p = B.context.preferences.addons["cycles"].preferences
try:
    p.compute_device_type = "METAL"
    p.refresh_devices()
except TypeError:
    pass
for d in p.devices:
    d.use = d.type == "METAL"
s.cycles.device = "GPU" if any(d.use for d in p.devices) and not os.getenv("CPU") else "CPU"
s.render.use_persistent_data = True
s.render.image_settings.file_format = "PNG"
s.render.image_settings.color_mode = "RGB"
s.render.image_settings.compression = 12
if os.getenv("UHD"):
    s.render.resolution_x, s.render.resolution_y = 3840, 2160
s.render.resolution_percentage = int(os.getenv("SCALE", 40))
s.cycles.samples = int(os.getenv("SPP", 4))
s.cycles.max_bounces = 2
s.cycles.use_adaptive_sampling = False
s.cycles.use_denoising = True
s.cycles.denoising_use_gpu = s.cycles.device == "GPU"
s.cycles.denoiser = "OPENIMAGEDENOISE"
args = sys.argv[sys.argv.index("--") + 1 :]
flight = args == ["travel"]
moves = [(122, 176), (220, 268), (322, 367), (560, 601)]
heroes = [1, 176, 268, 367, 601, 642, 683]
for f in (
    [i for a, b in moves for i in range(a + 4, b - 3)] + heroes if flight else map(int, args)
):
    path = os.path.abspath(os.getenv("DEST", "renders") + f"/{f:04d}.png")
    if flight:
        if os.path.exists(path):
            continue
        if f in heroes:
            s.render.resolution_percentage = 100
            s.cycles.samples = 12
        else:
            e = min(abs(f - k) for pair in moves for k in pair)
            s.render.resolution_percentage = 65 if e <= 8 else 52
            s.cycles.samples = 4 if e <= 8 else 3
        if os.getenv("NATIVE"):
            s.render.resolution_percentage = 100
            s.cycles.samples = int(os.getenv("SPP", 12))
    print("RENDER", f, flush=True)
    st = time.time()
    s.frame_set(f)
    s.render.filepath = path
    B.ops.render.render(write_still=True)
    print("DONE", f, time.time() - st, flush=True)
