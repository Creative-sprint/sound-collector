"""Layout data for The Dream. (u, v) are in the ORIGINAL source image, v from the top."""
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # visuals/
SRC = os.path.join(ROOT, "source", "the-dream_commons_3840.jpg")
BUILD = os.path.join(ROOT, "build", "the-dream")
TEX = os.path.join(BUILD, "textures")

ARTWORK = "the-dream"
CROP = (0.006, 0.008, 0.994, 0.992)
PAD = 0.05
CAM_DIST = 2.6
FRAME = 0.94  # cam_main shows this much of the painting, keeping real paint in reserve for parallax
DEPTH = {"front": 0.0, "leaf": -0.13, "animals": -0.16, "flowers": -0.18, "trees": -0.27, "moon": -0.40, "sky": -0.42}

MOON = (0.800, 0.078, 0.0235)          # u, v, radius as a fraction of image width
SKY_BOTTOM = 0.34                       # no sky below this v
BIRD_A_BOX = (0.118, 0.090, 0.195, 0.255)

# name, box (u0, v0, u1, v1), number of leaves hiding it
ANIMALS = [
    ("lions",    (0.505, 0.560, 0.670, 0.735), 3),
    ("elephant", (0.325, 0.330, 0.430, 0.460), 2),
    ("birds_a",  (0.123, 0.098, 0.190, 0.250), 2),
    ("birds_b",  (0.503, 0.172, 0.542, 0.252), 2),
    ("monkeys",  (0.625, 0.165, 0.685, 0.270), 2),
    ("snake",    (0.680, 0.750, 0.880, 0.875), 3),
]
SOUND_OF = {"birds_a": "birds", "birds_b": "birds"}

# suffix, u, v, radius (fraction of width)
LOTUS = [
    ("a", 0.063, 0.363, 0.046), ("b", 0.090, 0.425, 0.050), ("c", 0.182, 0.363, 0.042),
    ("d", 0.260, 0.372, 0.046), ("e", 0.403, 0.452, 0.042), ("f", 0.500, 0.530, 0.044),
    ("g", 0.690, 0.432, 0.046), ("h", 0.817, 0.540, 0.046),
]
FLUTE_BOX = (0.552, 0.300, 0.668, 0.575)

# top edge of the foreground foliage
FRONT_LINE = [
    (0.0, 0.74), (0.12, 0.78), (0.28, 0.82), (0.42, 0.84), (0.47, 0.79), (0.56, 0.78),
    (0.66, 0.80), (0.69, 0.89), (0.80, 0.90), (0.83, 0.78), (0.86, 0.68), (0.92, 0.64), (1.0, 0.62),
]

# name, source box for the paint, green shift
LEAF_SOURCES = [
    ("leaf_a", (0.600, 0.770, 0.700, 0.870), 0.0),    # the veined leaves bottom centre
    ("leaf_b", (0.540, 0.030, 0.620, 0.130), 0.015),  # big dark leaves top centre
    ("leaf_c", (0.050, 0.700, 0.120, 0.780), 0.0),    # round leaves bottom left
]
