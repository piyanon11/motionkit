# MotionKit panel for After Effects

A small CEP panel that imports a MotionKit **AE kit** (Export → AE kit) and
saves an `.aep`. It runs the same `Create Project.jsx` that is inside every kit,
so the panel is optional: *File → Scripts → Run Script File…* does the same.

## Install (unsigned, for testing)

1. Enable unsigned extensions once (CSXS 11 covers AE 2022 and later; add other
   numbers if your AE uses another CEP version):
   - macOS: `defaults write com.adobe.CSXS.11 PlayerDebugMode 1`
   - Windows: registry `HKEY_CURRENT_USER\Software\Adobe\CSXS.11`, string `PlayerDebugMode` = `1`
2. Copy the `MotionKit` folder to
   - macOS: `~/Library/Application Support/Adobe/CEP/extensions/`
   - Windows: `%APPDATA%\Adobe\CEP\extensions\`
3. Restart After Effects, then open *Window → Extensions → MotionKit*.
4. In *Preferences → Scripting & Expressions*, allow scripts to write files and
   access the network (needed to save the `.aep` and to unzip).

For distribution, sign the folder as a `.zxp` with Adobe's ZXPSignCmd.

## Status

Not yet tested inside After Effects. The script uses only documented
ExtendScript APIs (comps, footage import, `setValueAtTime`,
`setTemporalEaseAtKey`, masks, text documents, `app.project.save`).
