"""Motion preview of The Dream world from the saved .blend: the painting, then a slow look all the
way round the jungle, then a few steps in while the animals come forward.
Run: Blender -b visuals/build/the-dream-world/the-dream.blend --python visuals/scripts/td_world_video.py"""
import bpy, os, math
from mathutils import Vector
scene = bpy.context.scene; FPS = scene.render.fps; SECONDS = 22
caps = {"capture_lions": 16.5, "capture_elephant": 17.5, "capture_birds": 18.0, "capture_monkeys": 18.5, "capture_snake": 19.0}
loops = ("idle", "react_leaves", "react_lotus", "react_flute", "react_moon")
for owner in list(bpy.data.objects) + list(bpy.data.shape_keys):
    ad = owner.animation_data
    if not ad: continue
    for tr in ad.nla_tracks:
        st = tr.strips[0]; length = st.action_frame_end - st.action_frame_start
        if tr.name in caps:
            st.frame_start = 1 + caps[tr.name] * FPS; st.frame_end = st.frame_start + length; st.extrapolation = 'HOLD'; tr.mute = False
        elif tr.name in loops:
            st.repeat = math.ceil(SECONDS * FPS / length); tr.mute = False
cam = scene.camera; home = Vector((0, 0, 1.6)); lens = cam.data.lens
wide = 12.0 / math.tan(math.radians(30))
bpy.context.preferences.edit.keyframe_new_interpolation_type = 'LINEAR'
cam.rotation_mode = 'XYZ'
def key(sec, pos, yaw_deg, pitch_deg=0.0, ln=None):
    cam.location = pos; cam.rotation_euler = (math.radians(90 + pitch_deg), 0, -math.radians(yaw_deg)); cam.data.lens = ln or lens
    f = 1 + int(sec * FPS); cam.keyframe_insert("location", frame=f); cam.keyframe_insert("rotation_euler", frame=f); cam.data.keyframe_insert("lens", frame=f)
key(0, home, 0); key(2.5, home, 0)
key(4, home, 40, 4, wide)
for i in range(1, 9): key(4 + i * 1.1, home, 40 + i * 40, 4 + 10 * math.sin(i * 0.8), wide)     # all the way round
key(14, home, 360, 0, lens); key(15, home, 360, 0, lens)
key(18, Vector((0.5, 1.6, 1.55)), 356, -2, lens); key(22, Vector((-0.4, 2.4, 1.5)), 368, -2, lens)
scene.frame_start, scene.frame_end = 1, SECONDS * FPS
scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = 1180, 800, 100
try: scene.render.image_settings.media_type = 'VIDEO'
except Exception: pass
scene.render.image_settings.file_format = 'FFMPEG'
scene.render.ffmpeg.format = 'MPEG4'; scene.render.ffmpeg.codec = 'H264'; scene.render.ffmpeg.constant_rate_factor = 'HIGH'
out = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(bpy.data.filepath))), "previews")
scene.render.filepath = os.path.join(out, "the-dream-world_5_motion.mp4")
bpy.ops.render.render(animation=True)
print("VIDEO_OK")
