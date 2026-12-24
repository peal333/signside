from pathlib import Path
import subprocess
out = Path(__file__).with_name("test-video.mp4")
if out.exists():
    print("Already available:", out)
else:
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-f", "lavfi",
        "-i", "testsrc2=size=640x360:rate=24", "-t", "30", "-an",
        "-c:v", "libx264", "-threads", "1", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-n", str(out)], check=True)
    print("Generated silent synthetic video:", out)
