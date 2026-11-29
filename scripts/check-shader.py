#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
# SPDX-FileCopyrightText: 2026 jbaker3004
# Compiles the DuoTint shader snippet inside a Cogl-like fragment shader with the
# real Mesa driver, through a headless (surfaceless) EGL context. Checks both
# Cogl paths: desktop GL with GLSL 1.40 and GLES 2 with GLSL 1.00.
# Read-only: draws nothing and does not touch the desktop.
# Usage: gjs -m scripts/dump-shader.js | python3 -I scripts/check-shader.py -
import ctypes as C, json, sys
src = json.load(sys.stdin if len(sys.argv) < 2 or sys.argv[1] == "-" else open(sys.argv[1]))
egl = C.CDLL("libEGL.so.1")
egl.eglGetProcAddress.restype = C.c_void_p
egl.eglGetPlatformDisplay = None
EGL_PLATFORM_SURFACELESS_MESA = 0x31DD
getPlat = C.CFUNCTYPE(C.c_void_p, C.c_uint, C.c_void_p, C.c_void_p)(egl.eglGetProcAddress(b"eglGetPlatformDisplayEXT"))
dpy = getPlat(EGL_PLATFORM_SURFACELESS_MESA, None, None)
maj, mn = C.c_int(), C.c_int()
assert egl.eglInitialize(C.c_void_p(dpy), C.byref(maj), C.byref(mn)), "eglInitialize failed"

def run(api, ctx_attrs, header, tex):
    egl.eglBindAPI(api)
    cfg = C.c_void_p(); n = C.c_int()
    EGL_RENDERABLE_TYPE = 0x3040; bit = 0x0008 if api == 0x30A2 else 0x0004  # GL / GLES2
    attrs = (C.c_int * 3)(EGL_RENDERABLE_TYPE, bit, 0x3038)
    egl.eglChooseConfig(C.c_void_p(dpy), attrs, C.byref(cfg), 1, C.byref(n))
    egl.eglCreateContext.restype = C.c_void_p
    ctx = egl.eglCreateContext(C.c_void_p(dpy), cfg, None, (C.c_int * len(ctx_attrs))(*ctx_attrs))
    assert ctx, "eglCreateContext failed"
    assert egl.eglMakeCurrent(C.c_void_p(dpy), None, None, C.c_void_p(ctx)), "eglMakeCurrent failed"
    gp = lambda name, *sig: C.CFUNCTYPE(*sig)(egl.eglGetProcAddress(name))
    glGetString = gp(b"glGetString", C.c_char_p, C.c_uint)
    glCreateShader = gp(b"glCreateShader", C.c_uint, C.c_uint)
    glShaderSource = gp(b"glShaderSource", None, C.c_uint, C.c_int, C.POINTER(C.c_char_p), C.c_void_p)
    glCompileShader = gp(b"glCompileShader", None, C.c_uint)
    glGetShaderiv = gp(b"glGetShaderiv", None, C.c_uint, C.c_uint, C.POINTER(C.c_int))
    glGetShaderInfoLog = gp(b"glGetShaderInfoLog", None, C.c_uint, C.c_int, C.c_void_p, C.c_char_p)
    print("  renderer:", glGetString(0x1F01).decode(), "|", glGetString(0x1F02).decode())
    body = header + """
#ifdef GL_ES
precision highp float;
#endif
#define COGL_VERSION 100
uniform mat4 cogl_modelview_matrix;
uniform mat4 cogl_modelview_projection_matrix;
uniform mat4 cogl_projection_matrix;
varying vec4 _cogl_color;
#define cogl_color_in _cogl_color
#define cogl_tex_coord_in _cogl_tex_coord
#define cogl_color_out gl_FragColor
varying vec4 _cogl_tex_coord[1];
uniform sampler2D cogl_sampler0;
""" + src["DECLARATIONS"] + """
void cogl_snippet_hook (void) {
""" + src["CODE"] + """
}
void main () {
  cogl_color_out = cogl_color_in * """ + tex + """(cogl_sampler0, cogl_tex_coord_in[0].st);
  cogl_snippet_hook ();
}
"""
    sh = glCreateShader(0x8B30)
    s = C.c_char_p(body.encode())
    glShaderSource(sh, 1, C.byref(s), None)
    glCompileShader(sh)
    ok = C.c_int(); glGetShaderiv(sh, 0x8B81, C.byref(ok))
    log = C.create_string_buffer(8192); glGetShaderInfoLog(sh, 8192, None, log)
    print("  compile:", "OK" if ok.value else "FAILED", log.value.decode().strip())
    egl.eglMakeCurrent(C.c_void_p(dpy), None, None, None)
    return ok.value

GL, GLES = 0x30A2, 0x30A0
print("Desktop GL, GLSL 1.40 (Cogl gl3 driver):")
a = run(GL, [0x3098, 3, 0x30FB, 1, 0x3038], "#version 140\n#define varying in\nout vec4 _gl_FragColor;\n#define gl_FragColor _gl_FragColor\n", "texture")
print("GLES 2, GLSL 1.00 (Cogl gles2 driver):")
b = run(GLES, [0x3098, 2, 0x3038], "#version 100\n", "texture2D")
sys.exit(0 if a and b else 1)
