# Login entrance assets

Regenerates `src/features/login-entrance/assets`, `panes.json` and the login background,
`public/assets/zamil-plastics-entrance.webp`. Only needed when the photograph, the entrance or the
lobby changes.

The method is camera projection mapping. The original photograph's camera is solved from measured
points, the entrance is modelled in Blender to those dimensions, and five views along the walk are
path-traced. The browser projects the photograph and the views back onto the same geometry, so
perspective and parallax are real while the image quality is that of an offline render.

The login background is the live scene's own first frame. The entrance on the sign-in page and the
entrance the camera walks to are therefore the same one, and nothing changes when the card fades.

```sh
pip install -r requirements.txt                       # Python 3.12
python solve_camera.py                                # 1. work/cam.npy (also "photo" in views.json)
python environment.py                                 # 2. work/env.hdr, work/env.png
blender -b -P scene.py -- export                      # 3. work/solid.npy, work/glass.json
blender -b -P scene.py -- photo 1.0 48 .25            #    the entrance as the photograph sees it
blender -b -P scene.py -- view-1,view-2,view-3,view-4,view-5 1.0 40 .25
python package_assets.py                              # 4. writes the scene assets
python lobby_sign.py                                  #    the lit sign, only if the logo changes
# 5. run the client dev server, open /scripts/login-entrance/capture.html and save the picture
python package_assets.py login-background.png         # 6. installs it as the login background
```

Made with Blender 5.2 LTS. The renders take about 40 minutes on a four-core CPU. Repeat steps 5
and 6 whenever the scene, its shaders or `view-0.webp` change, or the first frame will no longer
match the page.

`source/login-photograph.jpg` is the original photograph. `views.json` holds each view's position,
heading and lens; the views sit on the camera path in `entranceSpace.js`, so move them together.
Glass panes and door leaves are left out of the renders because the live scene draws them, so their
reflections move and the doors can open. The forecourt pergola is live geometry too, because it
stands close to the walk: step 4 paints it out of the photograph. The company sign and the light
of the wall display are live as well, since the page on the display can be light or dark.

To match materials and lights to the photograph, run
`blender -b -P scene.py -- photo .4 16 .25 whole`: it takes half a minute and renders the
photograph's whole frame to `work/photo-whole-draft.png`, to compare side by side.
