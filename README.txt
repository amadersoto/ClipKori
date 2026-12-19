ClipKori - README
=================

WHAT IS IT
  ClipKori is a CapCut-style video editor that runs as a portable Windows app.
  Export uses a native FFmpeg engine with GPU encoding (NVIDIA NVENC, Intel QSV,
  AMD AMF), and falls back to the CPU (x264) automatically.

HOW TO BUILD THE APP (once)
  1. Unzip ClipKori-Setup.zip to a folder (for example D:\ClipKori-Setup).
  2. Double-click 1-Click-Build.bat.
  3. Wait. It downloads Electron and FFmpeg (about 300 MB total), so you need internet.
  4. When it finishes, open the ClipKori-Portable folder and run ClipKori.exe.
  You can move or copy the ClipKori-Portable folder anywhere.
  To update to a new version, unzip the new package and run 1-Click-Build.bat again.

BASIC USE
  Add files        Add video, image or audio files. Each file becomes a clip on a layer.
  Click a file     Adds it to the timeline. You can also drag it onto a layer.
  Playhead         Drag the red playhead with the mouse.
  Zoom / Fit       Zoom the timeline; "Fit" shows the whole project.
  Split            Press S to cut at the playhead.
  Detach audio     Separates the audio from a video clip.
  Compound clip    Select clips, then press Alt+G.
  Snap guides      Lines appear when a clip reaches the end, the playhead or the preview center.

PROJECTS
  Save             Ctrl+S saves to the same .clipkori file. Ctrl+Shift+S saves with a new name.
  Open             Open a .clipkori file. The timeline and media files come back together.
  Autosave         Your session is saved automatically. When you start the app again,
                   click "Restore" to get your last edits back.
  Important        A project stores the PATH of each media file, not a copy.
                   If you move or delete a media file, the app lists it when you open
                   the project. Use "Add files" to point to it again and the clip reconnects.

EXPORT
  Click Export, then choose:
    Format      MP4 (video), WAV or M4A (audio only)
    Engine      Native (fast, recommended) or Web (fallback)
    Parallel    How many chunks render at the same time (2/3/4/6).
                Default is 3. If export is slow, try another value on the same project.
    Resolution and FPS
  The result shows the speed (for example 8x) and the encoder used.

IF EXPORT FAILS
  Copy the full error text. It includes the FFmpeg version, the encoders tried and the log.
  Update your NVIDIA driver if you see "OpenEncodeSessionEx" or "no capable devices".
  Try a lower Parallel value (2) if the GPU runs out of memory.

KNOWN LIMITS
  Zoom, wipe and circle transitions, and text pop/type animations, are exported as fades.
  Windows only (the build script downloads the Windows version of Electron and FFmpeg).
