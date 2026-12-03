"""Render the motion preview of the Starry Night world from the saved .blend.
Run: Blender -b visuals/build/starry-night-world/starry-night.blend --python visuals/scripts/sn_world_video.py
Intro (paint flecks assemble) -> sky turning -> look up -> glide down into the village."""
import bpy, os, math
from mathutils import Vector
scene = bpy.context.scene
FPS = scene.render.fps
SECONDS = 16
for owner in list(bpy.data.objects) + list(bpy.data.shape_keys):
    ad = owner.animation_data
    if not ad: continue
    for tr in ad.nla_tracks:
        st = tr.strips[0]
        length = st.action_frame_end - st.action_frame_start
        if tr.name == "intro":
            st.extrapolation = 'HOLD'; tr.mute = False
        elif tr.name == "flow":
            st.scale = 0.5; tr.mute = False            # twice normal speed so it reads in a short clip
        elif tr.name == "idle":
            st.repeat = math.ceil(SECONDS * FPS / length); tr.mute = False
cam = scene.camera
home_loc, home_rot, home_lens = cam.location.copy(), cam.rotation_euler.copy(), cam.data.lens
def key(sec, pos, target=None, rot=None, lens=None):
    cam.location = pos
    cam.rotation_euler = rot if rot is not None else (Vector(target) - Vector(pos)).to_track_quat('-Z', 'Y').to_euler()
    cam.data.lens = lens or home_lens
    f = 1 + int(sec * FPS)
    cam.keyframe_insert("location", frame=f); cam.keyframe_insert("rotation_euler", frame=f); cam.data.keyframe_insert("lens", frame=f)
bpy.context.preferences.edit.keyframe_new_interpolation_type = 'BEZIER'
key(0, home_loc, rot=home_rot); key(7, home_loc, rot=home_rot)
key(10, (0, 0, 14), target=(25, 100, 80), lens=home_lens * 0.9)
key(12.5, (6, 20, 13), target=(14, 130, 22), lens=home_lens)
key(16, (20, 66, 9), target=(14, 130, 13), lens=home_lens * 0.95)
scene.frame_start, scene.frame_end = 1, SECONDS * FPS
scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = 960, 540, 100
try: scene.render.image_settings.media_type = 'VIDEO'
except Exception: pass
scene.render.image_settings.file_format = 'FFMPEG'
scene.render.ffmpeg.format = 'MPEG4'; scene.render.ffmpeg.codec = 'H264'; scene.render.ffmpeg.constant_rate_factor = 'HIGH'
out = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(bpy.data.filepath))), "previews")
scene.render.filepath = os.path.join(out, "starry-night-world_5_motion.mp4")
bpy.ops.render.render(animation=True)
# a few stills from the same timeline so the motion can be checked without playing the video
scene.render.image_settings.media_type = 'IMAGE'
scene.render.image_settings.file_format = 'JPEG'
for sec in (0.5, 2.5, 4.5):
    scene.frame_set(1 + int(sec * FPS))
    scene.render.filepath = os.path.join(out, f"_intro_{sec}.jpg")
    bpy.ops.render.render(write_still=True)
print("VIDEO_OK")
